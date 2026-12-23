use crate::ApiError;
use chrono::{Datelike, TimeZone, Utc};
use polv_agents::{
    assistant_messages, create_remote_session, delete_remote_session, discover_config, interrupt,
    pending_asks, prompt, remote_session_exists, sandbox_dir, wait_idle, OpenCodeConfig,
};
use polv_core::gen_id;
use polv_factory::{
    config_hash_and_snapshot, cron, inspect_factory, line_config_from_snapshot, load_line,
    parse_decision, resolve_factory_line_root, validate_factory_root, worker_prompt, FileError,
    LineConfig, StageConfig, TransitionSpec, WorkerConfig,
};
use polv_store::{
    count_busy_runs, count_busy_runs_for_line, count_pending_gates_for_stage, current_time_ms,
    delete_factory_sessions, get_factory, get_factory_attempt, get_factory_decision,
    get_factory_gate, get_factory_run, get_factory_session, get_factory_stage_run, get_meta_value,
    get_pending_decision, get_schedule_last_fired, list_all_factory_sessions, list_factories,
    list_factory_attempts, list_factory_events, list_factory_events_since, list_factory_runs,
    list_factory_sessions, list_factory_stage_runs, list_pending_gates, list_run_decisions,
    list_run_gates, list_run_scopes, list_run_transitions, list_stage_attempts, list_step_runs,
    save_factory_attempt, save_factory_decision, save_factory_gate, save_factory_run,
    save_factory_scope, save_factory_session, save_factory_stage_run, save_factory_transition,
    set_schedule_last_fired, Connection, FactoryAttemptRow, FactoryDecisionRow, FactoryGateRow,
    FactoryRegistration, FactoryRunRow, FactoryScopeRow, FactoryStageRunRow, FactoryTransitionRow,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Condvar, Mutex, MutexGuard, OnceLock};
use std::time::Duration;

static SEQ: AtomicU64 = AtomicU64::new(0);
static RUNTIME_LOCK: Mutex<()> = Mutex::new(());

fn runtime_lock() -> MutexGuard<'static, ()> {
    RUNTIME_LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

fn now_ms() -> i64 {
    current_time_ms()
}

fn new_id(prefix: &str) -> String {
    gen_id(prefix)
}

fn new_message_id() -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seq = SEQ.fetch_add(1, Ordering::Relaxed);
    format!("msg_factory{nanos:x}{seq:x}")
}

fn fnv1a(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in bytes {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

fn api_err(msg: impl Into<String>) -> ApiError {
    ApiError::new("factory", msg.into())
}

fn truncate(text: &str, limit: usize) -> String {
    let mut out: String = text.chars().take(limit).collect();
    if text.chars().count() > limit {
        out.push('…');
    }
    out
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct StageOutput {
    stage: String,
    output: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
struct WaitingState {
    kind: String,
    worker_key: String,
    session_id: String,
    message_id: String,
    #[serde(default)]
    allowed: Vec<String>,
    #[serde(default)]
    retry: u32,
    #[serde(default)]
    stage_run_id: Option<String>,
    #[serde(default)]
    attempt_id: Option<String>,
    #[serde(default)]
    prompt_kind: String,
    #[serde(default)]
    stage: Option<String>,
    #[serde(default)]
    decision_id: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
struct RunState {
    #[serde(default)]
    phase: String,
    #[serde(default)]
    stage: Option<String>,
    #[serde(default)]
    stage_run_id: Option<String>,
    #[serde(default)]
    waiting: Option<WaitingState>,
    #[serde(default)]
    stage_outputs: Vec<StageOutput>,
    #[serde(default)]
    last_output: Option<String>,
    #[serde(default)]
    start_stage: Option<String>,
    #[serde(default)]
    gate_answers: BTreeMap<String, String>,
    #[serde(default)]
    gate_stage: Option<String>,
    #[serde(default)]
    retry_stage_run_id: Option<String>,
    #[serde(default)]
    entry_kind: Option<String>,
}

fn parse_state(run: &FactoryRunRow) -> Result<RunState, ApiError> {
    if run.state_json.trim().is_empty() {
        return Ok(RunState::default());
    }
    serde_json::from_str(&run.state_json)
        .map_err(|e| api_err(format!("estado inválido da execução: {e}")))
}

fn write_state(run: &mut FactoryRunRow, state: &RunState) -> Result<(), ApiError> {
    run.state_json = serde_json::to_string(state).map_err(|e| api_err(e.to_string()))?;
    run.updated_at = now_ms();
    Ok(())
}

fn event(
    conn: &Connection,
    run: &FactoryRunRow,
    kind: &str,
    payload: Value,
) -> Result<(), ApiError> {
    polv_store::insert_factory_event(conn, &run.id, &run.factory_id, &run.line_id, kind, &payload)
        .map_err(|e| api_err(e.to_string()))?;
    Ok(())
}

fn registration_or_err(conn: &Connection, id: &str) -> Result<FactoryRegistration, ApiError> {
    get_factory(conn, id)
        .map_err(|e| api_err(e.to_string()))?
        .ok_or_else(|| ApiError::new("not_found", format!("fábrica não registrada: {id}")))
}

fn file_api_err(err: FileError) -> ApiError {
    ApiError::new(err.code(), err.to_string())
}

fn line_root(reg: &FactoryRegistration, line_path: &str) -> Result<std::path::PathBuf, ApiError> {
    resolve_factory_line_root(Path::new(&reg.path), line_path).map_err(file_api_err)
}

fn load_run_line(conn: &Connection, run: &FactoryRunRow) -> Result<LineConfig, ApiError> {
    if let Some(raw) = run
        .config_snapshot_json
        .as_deref()
        .filter(|raw| !raw.trim().is_empty())
    {
        if let Ok(cfg) = line_config_from_snapshot(raw) {
            return Ok(cfg);
        }
    }
    let reg = registration_or_err(conn, &run.factory_id)?;
    let view = inspect_factory(Path::new(&reg.path))
        .map_err(|e| api_err(format!("não foi possível ler a fábrica: {e}")))?;
    let Some(line_view) = view.lines.iter().find(|l| l.id == run.line_id) else {
        return Err(api_err(format!(
            "linha '{}' não existe mais na fábrica",
            run.line_id
        )));
    };
    let blockers: Vec<String> = line_view
        .diagnostics
        .iter()
        .filter(|i| i.blocks_run)
        .map(|i| format!("{}: {}", i.path, i.message))
        .collect();
    if !line_view.valid {
        let errors: Vec<String> = line_view
            .diagnostics
            .iter()
            .filter(|i| i.severity == "error")
            .take(3)
            .map(|i| format!("{}: {}", i.path, i.message))
            .collect();
        return Err(api_err(format!(
            "linha inválida: {}",
            if errors.is_empty() {
                "diagnósticos pendentes".to_string()
            } else {
                errors.join("; ")
            }
        )));
    }
    if !blockers.is_empty() {
        return Err(api_err(format!(
            "execução bloqueada por recursos não suportados localmente: {}",
            blockers.join("; ")
        )));
    }
    let root = line_root(&reg, &line_view.path)?;
    let data = load_line(&root);
    if !data.view.run_support.supported {
        return Err(api_err(format!(
            "linha não pode executar localmente: {}",
            data.view.run_support.blockers.join("; ")
        )));
    }
    Ok(data.config)
}

fn model_for_worker(
    worker: &WorkerConfig,
) -> Result<Option<(String, String, Option<String>)>, ApiError> {
    let Some(model) = worker.model.as_deref() else {
        return Ok(None);
    };
    let Some((provider, model_id)) = model.split_once('/') else {
        return Err(api_err(format!(
            "model '{}' do worker '{}' deve estar no formato provider/model",
            model, worker.name
        )));
    };
    if provider.trim().is_empty() || model_id.trim().is_empty() {
        return Err(api_err(format!(
            "model inválido no worker '{}'",
            worker.name
        )));
    }
    Ok(Some((provider.to_string(), model_id.to_string(), None)))
}

fn ensure_worker_session(
    conn: &Connection,
    cfg: &OpenCodeConfig,
    run: &FactoryRunRow,
    worker_key: &str,
    worker: &WorkerConfig,
) -> Result<(String, bool), ApiError> {
    if let Some(existing) =
        get_factory_session(conn, &run.id, worker_key).map_err(|e| api_err(e.to_string()))?
    {
        return Ok((existing.remote_session_id, false));
    }
    let hash = format!(
        "{:016x}",
        fnv1a(format!("{}|{}|{}", run.id, worker_key, worker.name).as_bytes())
    );
    let remote_id = format!("ses_polf{}", &hash[..16.min(hash.len())]);
    if remote_session_exists(cfg, &remote_id) {
        let _ = delete_remote_session(cfg, &remote_id);
    }
    let sandbox = sandbox_dir(&hash);
    let sandbox_str = sandbox.to_string_lossy().to_string();
    let model = model_for_worker(worker)?;
    let model_ref = model
        .as_ref()
        .map(|(p, m, v)| (p.as_str(), m.as_str(), v.as_deref()));
    let title = format!("{} · {}", run.factory_id, worker_key);
    let remote = create_remote_session(cfg, &remote_id, &title, &sandbox_str, model_ref)
        .map_err(|e| api_err(format!("não foi possível criar sessão do worker: {e}")))?;
    let session = polv_store::FactorySessionRow {
        run_id: run.id.clone(),
        worker_key: worker_key.to_string(),
        remote_session_id: remote.id.clone(),
        sandbox_dir: remote.directory.clone(),
        created_at: now_ms(),
    };
    save_factory_session(conn, &session).map_err(|e| api_err(e.to_string()))?;
    Ok((remote.id, true))
}

fn build_stage_task_prompt(stage: &StageConfig, run: &FactoryRunRow, state: &RunState) -> String {
    let mut out = String::new();
    out.push_str(&format!("Estágio atual: {}\n\n", stage.name));
    out.push_str("Instruções do estágio:\n");
    out.push_str(stage.prompt.trim());
    out.push_str("\n\n");
    if let Some(inputs) = &stage.inputs {
        out.push_str(&format!("Entradas esperadas: {inputs}\n"));
    }
    if let Some(outputs) = &stage.outputs {
        out.push_str(&format!("Saídas esperadas: {outputs}\n"));
    }
    out.push_str(&format!(
        "\nSolicitação recebida:\n{}\n\n",
        run.prompt.trim()
    ));
    if let Some(prev) = &state.last_output {
        out.push_str("Saída do estágio anterior:\n");
        out.push_str(&truncate(prev, 6000));
        out.push_str("\n\n");
    } else if !state.stage_outputs.is_empty() {
        out.push_str("Saídas anteriores:\n");
        for so in &state.stage_outputs {
            out.push_str(&format!(
                "### {}\n{}\n\n",
                so.stage,
                truncate(&so.output, 2000)
            ));
        }
    }
    if !state.gate_answers.is_empty() {
        out.push_str("Respostas humanas de gates:\n");
        for (gate, answer) in &state.gate_answers {
            out.push_str(&format!("- {gate}: {answer}\n"));
        }
        out.push('\n');
    }
    out.push_str("Ao concluir, responda com o resultado final deste estágio de forma objetiva.");
    out
}

fn allowed_from(spec: &TransitionSpec) -> Vec<String> {
    let mut out = Vec::new();
    for target in spec.targets() {
        let t = target.to_string();
        if !out.contains(&t) {
            out.push(t);
        }
    }
    out
}

fn decision_instruction(allowed: &[String]) -> String {
    format!(
        "Responda somente com um objeto JSON válido no formato {{\"next\": \"<destino>\", \"reason\": \"<motivo curto>\"}}.\nDestinos permitidos (use exatamente um): {}.\nUse \"end\" para encerrar a execução.",
        allowed.join(", ")
    )
}

fn build_transition_decision_prompt(
    stage_name: &str,
    spec: &TransitionSpec,
    state: &RunState,
) -> String {
    let mut out =
        format!("Você coordena a linha de produção. O estágio '{stage_name}' terminou.\n\n");
    if let Some(output) = &state.last_output {
        out.push_str("Resultado do estágio:\n");
        out.push_str(&truncate(output, 6000));
        out.push_str("\n\n");
    }
    match spec {
        TransitionSpec::Unconditional(to) => {
            out.push_str(&format!("Próximo destino obrigatório: {to}\n"));
        }
        TransitionSpec::Conditional(rules) => {
            out.push_str("Avalie as condições abaixo em ordem e escolha UM próximo destino:\n");
            for rule in rules {
                out.push_str(&format!("- {} quando: {}\n", rule.to, rule.when));
            }
            out.push('\n');
        }
    }
    if !state.gate_answers.is_empty() {
        out.push_str("Respostas humanas dos gates:\n");
        for (gate, answer) in &state.gate_answers {
            out.push_str(&format!("- {gate}: {answer}\n"));
        }
        out.push('\n');
    }
    let allowed = allowed_from(spec);
    out.push_str(&decision_instruction(&allowed));
    out
}

fn build_start_decision_prompt(spec: &TransitionSpec, run: &FactoryRunRow) -> String {
    let mut out = format!(
        "Você coordena a linha de produção. Uma nova execução foi iniciada.\n\nSolicitação:\n{}\n\n",
        truncate(&run.prompt, 4000)
    );
    match spec {
        TransitionSpec::Unconditional(to) => {
            out.push_str(&format!("Primeiro destino obrigatório: {to}\n"));
        }
        TransitionSpec::Conditional(rules) => {
            out.push_str(
                "Avalie as condições de entrada em ordem e escolha UM primeiro estágio:\n",
            );
            for rule in rules {
                out.push_str(&format!("- {} quando: {}\n", rule.to, rule.when));
            }
            out.push('\n');
        }
    }
    let allowed = allowed_from(spec);
    out.push_str(&decision_instruction(&allowed));
    out
}

fn cleanup_run_sessions(conn: &Connection, cfg: Option<&OpenCodeConfig>, run_id: &str) {
    if let Ok(sessions) = list_factory_sessions(conn, run_id) {
        if let Some(cfg) = cfg {
            for session in sessions {
                let _ = delete_remote_session(cfg, &session.remote_session_id);
            }
        }
    }
    let _ = delete_factory_sessions(conn, run_id);
}

pub fn cleanup_all_sessions(db_path: &Path) {
    let Ok(conn) = polv_store::open(db_path) else {
        return;
    };
    let Ok(sessions) = list_all_factory_sessions(&conn) else {
        return;
    };
    if let Some(cfg) = discover_config() {
        for session in sessions {
            let _ = delete_remote_session(&cfg, &session.remote_session_id);
        }
    }
}

fn ensure_root_scope(
    conn: &Connection,
    run: &FactoryRunRow,
    line_cfg: &LineConfig,
) -> Result<(), ApiError> {
    let scopes = list_run_scopes(conn, &run.id).map_err(|e| api_err(e.to_string()))?;
    if !scopes.is_empty() {
        return Ok(());
    }
    let worker = line_cfg
        .blueprint
        .as_ref()
        .map(|bp| bp.worker.clone())
        .or_else(|| line_cfg.foreman.clone())
        .unwrap_or_else(|| "foreman".into());
    let scope = FactoryScopeRow {
        id: new_id("fscope"),
        run_id: run.id.clone(),
        parent_scope_id: None,
        scope_path: "root".into(),
        worker,
        status: "running".into(),
        created_at: now_ms(),
        started_at: Some(now_ms()),
        finished_at: None,
    };
    save_factory_scope(conn, &scope).map_err(|e| api_err(e.to_string()))?;
    event(conn, run, "scope_started", json!({ "scopePath": "root" }))?;
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn record_transition(
    conn: &Connection,
    run: &FactoryRunRow,
    from_stage_run_id: Option<String>,
    from_stage: Option<String>,
    to_stage: &str,
    kind: &str,
    rule_index: Option<i64>,
    when_text: Option<&str>,
    reason: Option<&str>,
    decision_id: Option<&str>,
) -> Result<FactoryTransitionRow, ApiError> {
    let transition = FactoryTransitionRow {
        id: new_id("ftrans"),
        run_id: run.id.clone(),
        scope_path: "root".into(),
        from_stage_run_id,
        from_stage,
        to_stage: to_stage.to_string(),
        kind: kind.to_string(),
        rule_index,
        when_text: when_text.map(str::to_string),
        reason: reason.map(str::to_string),
        decision_id: decision_id.map(str::to_string),
        created_at: now_ms(),
    };
    save_factory_transition(conn, &transition).map_err(|e| api_err(e.to_string()))?;
    event(
        conn,
        run,
        "transition_taken",
        json!({
            "transitionId": transition.id,
            "from": transition.from_stage,
            "to": transition.to_stage,
            "kind": transition.kind,
            "ruleIndex": transition.rule_index,
            "when": transition.when_text,
            "reason": transition.reason,
            "decisionId": transition.decision_id,
        }),
    )?;
    Ok(transition)
}

fn resolve_rule(
    line_cfg: &LineConfig,
    stage: Option<&str>,
    prompt_kind: &str,
    next: &str,
) -> (Option<i64>, Option<String>) {
    let Some(bp) = line_cfg.blueprint.as_ref() else {
        return (None, None);
    };
    let spec = if prompt_kind == "start" {
        Some(&bp.start)
    } else {
        stage.and_then(|s| bp.stages.get(s)).map(|st| &st.to)
    };
    let Some(TransitionSpec::Conditional(rules)) = spec else {
        return (None, None);
    };
    for (idx, rule) in rules.iter().enumerate() {
        if rule.to == next {
            return (Some(idx as i64), Some(rule.when.clone()));
        }
    }
    (None, None)
}

fn compute_position(conn: &Connection, run: &FactoryRunRow) -> Result<Value, ApiError> {
    let err = |e: polv_store::StoreError| api_err(e.to_string());
    match run.status.as_str() {
        "succeeded" | "failed" | "cancelled" => Ok(json!({
            "kind": "finished",
            "outcome": run.status,
            "error": run.error,
            "since": run.finished_at.unwrap_or(run.updated_at),
        })),
        "queued" => {
            let line_busy =
                count_busy_runs_for_line(conn, &run.factory_id, &run.line_id).map_err(err)?;
            let global_busy = count_busy_runs(conn).map_err(err)?;
            let max_global = get_meta_value(conn, "pref:factoryMaxConcurrentRuns")
                .ok()
                .flatten()
                .and_then(|v| v.trim().parse::<i64>().ok())
                .unwrap_or(1)
                .max(1);
            let reason = if line_busy > 0 {
                "line_busy"
            } else if global_busy >= max_global {
                "global_limit"
            } else {
                "waiting_runner"
            };
            Ok(json!({
                "kind": "queued",
                "reason": reason,
                "since": run.created_at,
            }))
        }
        "waiting_gate" => {
            let gates = list_run_gates(conn, &run.id)
                .map_err(err)?
                .into_iter()
                .filter(|g| g.status == "pending")
                .collect::<Vec<_>>();
            let stage_run = list_factory_stage_runs(conn, &run.id)
                .map_err(err)?
                .into_iter()
                .rev()
                .find(|s| s.status == "succeeded");
            let since = gates
                .iter()
                .map(|g| g.created_at)
                .min()
                .unwrap_or(run.updated_at);
            Ok(json!({
                "kind": "gate_open",
                "stageRunId": stage_run.as_ref().map(|s| s.id.clone()),
                "stage": stage_run.as_ref().map(|s| s.stage.clone()),
                "worker": stage_run.as_ref().map(|s| s.worker.clone()),
                "gates": gates,
                "since": since,
            }))
        }
        _ => {
            if let Some(decision) = get_pending_decision(conn, &run.id).map_err(err)? {
                let stage = decision
                    .from_stage_run_id
                    .as_ref()
                    .and_then(|id| get_factory_stage_run(conn, id).ok().flatten())
                    .map(|s| s.stage);
                let allowed: Vec<String> =
                    serde_json::from_str(&decision.allowed_json).unwrap_or_default();
                Ok(json!({
                    "kind": "decision_pending",
                    "decisionId": decision.id,
                    "stageRunId": decision.from_stage_run_id,
                    "stage": stage,
                    "promptKind": decision.prompt_kind,
                    "allowedTargets": allowed,
                    "retry": (decision.attempt - 1).max(0),
                    "since": decision.created_at,
                }))
            } else if let Some(stage_run) = list_factory_stage_runs(conn, &run.id)
                .map_err(err)?
                .into_iter()
                .rev()
                .find(|s| s.status == "running")
            {
                let attempts = list_stage_attempts(conn, &stage_run.id).unwrap_or_default();
                Ok(json!({
                    "kind": "stage_running",
                    "stageRunId": stage_run.id,
                    "stage": stage_run.stage,
                    "worker": stage_run.worker,
                    "visit": stage_run.visit,
                    "attempt": attempts.len() as i64,
                    "since": stage_run.started_at.unwrap_or(stage_run.created_at),
                }))
            } else {
                Ok(json!({ "kind": "idle", "since": run.updated_at }))
            }
        }
    }
}

fn finish_run(
    conn: &Connection,
    cfg: Option<&OpenCodeConfig>,
    run: &mut FactoryRunRow,
    state: &mut RunState,
    status: &str,
    error: Option<&str>,
) -> Result<(), ApiError> {
    let ts = now_ms();
    run.status = status.to_string();
    run.error = error.map(str::to_string);
    run.finished_at = Some(ts);
    state.phase = "finished".into();
    state.waiting = None;
    write_state(run, state)?;
    save_factory_run(conn, run).map_err(|e| api_err(e.to_string()))?;

    let stage_status = if status == "cancelled" {
        "cancelled"
    } else {
        "failed"
    };
    let attempt_status = stage_status;
    for mut stage in list_factory_stage_runs(conn, &run.id).map_err(|e| api_err(e.to_string()))? {
        if stage.status == "running" || stage.status == "pending" {
            stage.status = stage_status.into();
            stage.error = error.map(str::to_string);
            stage.finished_at = Some(ts);
            let _ = save_factory_stage_run(conn, &stage);
        }
    }
    for mut attempt in list_factory_attempts(conn, &run.id).map_err(|e| api_err(e.to_string()))? {
        if attempt.status == "running" || attempt.status == "pending" {
            attempt.status = attempt_status.into();
            attempt.error = error.map(str::to_string);
            attempt.finished_at = Some(ts);
            let _ = save_factory_attempt(conn, &attempt);
        }
    }
    for mut gate in list_run_gates(conn, &run.id).map_err(|e| api_err(e.to_string()))? {
        if gate.status == "pending" {
            gate.status = "dismissed".into();
            let _ = save_factory_gate(conn, &gate);
        }
    }
    for mut scope in list_run_scopes(conn, &run.id).unwrap_or_default() {
        if scope.status == "running" {
            scope.status = status.to_string();
            scope.finished_at = Some(ts);
            let _ = save_factory_scope(conn, &scope);
        }
    }
    for mut decision in list_run_decisions(conn, &run.id).unwrap_or_default() {
        if decision.status == "pending" {
            decision.status = "cancelled".into();
            decision.decided_at = Some(ts);
            let _ = save_factory_decision(conn, &decision);
        }
    }
    let kind = match status {
        "succeeded" => "run_succeeded",
        "cancelled" => "run_cancelled",
        _ => "run_failed",
    };
    event(conn, run, kind, json!({ "status": status, "error": error }))?;
    cleanup_run_sessions(conn, cfg, &run.id);
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn send_decision_request(
    conn: &Connection,
    cfg: &OpenCodeConfig,
    run: &mut FactoryRunRow,
    state: &mut RunState,
    line_cfg: &LineConfig,
    prompt_kind: &str,
    prompt_text: String,
    allowed: Vec<String>,
    retry: u32,
) -> Result<(), ApiError> {
    let blueprint = line_cfg
        .blueprint
        .as_ref()
        .ok_or_else(|| api_err("blueprint ausente para decisão"))?;
    let worker = line_cfg.workers.get(&blueprint.worker).ok_or_else(|| {
        api_err(format!(
            "worker do blueprint inexistente: {}",
            blueprint.worker
        ))
    })?;
    let (remote_id, created) = ensure_worker_session(conn, cfg, run, &worker.name, worker)?;
    let full_prompt = worker_prompt(worker, created, &prompt_text);
    let msg_id = new_message_id();
    prompt(cfg, &remote_id, &msg_id, &full_prompt)
        .map_err(|e| api_err(format!("falha ao pedir decisão ao worker: {e}")))?;
    let decision_id = new_id("fdecision");
    let decision = FactoryDecisionRow {
        id: decision_id.clone(),
        run_id: run.id.clone(),
        scope_path: "root".into(),
        from_stage_run_id: if prompt_kind == "start" {
            None
        } else {
            state.stage_run_id.clone()
        },
        prompt_kind: prompt_kind.to_string(),
        attempt: retry as i64 + 1,
        status: "pending".into(),
        allowed_json: serde_json::to_string(&allowed).unwrap_or_else(|_| "[]".into()),
        raw_response: None,
        parsed_next: None,
        reason: None,
        validation_error: None,
        rule_index: None,
        chosen_target: None,
        worker_key: Some(worker.name.clone()),
        session_id: Some(remote_id.clone()),
        message_id: Some(msg_id.clone()),
        created_at: now_ms(),
        decided_at: None,
    };
    save_factory_decision(conn, &decision).map_err(|e| api_err(e.to_string()))?;
    state.phase = "waiting".into();
    state.waiting = Some(WaitingState {
        kind: "decision".into(),
        worker_key: worker.name.clone(),
        session_id: remote_id,
        message_id: msg_id,
        allowed,
        retry,
        stage_run_id: state.stage_run_id.clone(),
        attempt_id: None,
        prompt_kind: prompt_kind.to_string(),
        stage: state.stage.clone(),
        decision_id: Some(decision_id),
    });
    write_state(run, state)?;
    save_factory_run(conn, run).map_err(|e| api_err(e.to_string()))?;
    event(
        conn,
        run,
        "decision_requested",
        json!({ "promptKind": prompt_kind, "retry": retry }),
    )?;
    Ok(())
}

fn start_stage(
    conn: &Connection,
    cfg: &OpenCodeConfig,
    run: &mut FactoryRunRow,
    state: &mut RunState,
    line_cfg: &LineConfig,
    stage_name: &str,
) -> Result<(), ApiError> {
    let blueprint = line_cfg
        .blueprint
        .as_ref()
        .ok_or_else(|| api_err("execução de estágio exige blueprint"))?;
    let stage = blueprint
        .stages
        .get(stage_name)
        .cloned()
        .ok_or_else(|| api_err(format!("estágio inexistente: {stage_name}")))?;
    let worker = line_cfg
        .workers
        .get(&stage.worker)
        .cloned()
        .ok_or_else(|| api_err(format!("worker inexistente: {}", stage.worker)))?;
    let ts = now_ms();

    let retry_reuse = state.retry_stage_run_id.clone().filter(|id| {
        get_factory_stage_run(conn, id)
            .ok()
            .flatten()
            .map(|s| s.stage == stage_name)
            .unwrap_or(false)
    });
    let stage_run = if let Some(existing_id) = retry_reuse {
        let mut existing = get_factory_stage_run(conn, &existing_id)
            .map_err(|e| api_err(e.to_string()))?
            .ok_or_else(|| api_err("estágio de retry não encontrado"))?;
        existing.status = "running".into();
        existing.output = None;
        existing.error = None;
        existing.finished_at = None;
        existing.started_at = Some(ts);
        save_factory_stage_run(conn, &existing).map_err(|e| api_err(e.to_string()))?;
        state.retry_stage_run_id = None;
        existing
    } else {
        let existing_stages =
            list_factory_stage_runs(conn, &run.id).map_err(|e| api_err(e.to_string()))?;
        let ordinal = existing_stages.len() as i64;
        let visit = existing_stages
            .iter()
            .filter(|s| s.stage == stage_name)
            .count() as i64
            + 1;
        let entry_kind = state
            .entry_kind
            .take()
            .unwrap_or_else(|| "transition".into());
        let stage_run = FactoryStageRunRow {
            id: new_id("fstage"),
            run_id: run.id.clone(),
            stage: stage_name.to_string(),
            worker: worker.name.clone(),
            ordinal,
            scope_path: "root".into(),
            visit,
            entry_kind,
            status: "running".into(),
            output: None,
            error: None,
            created_at: ts,
            started_at: Some(ts),
            finished_at: None,
        };
        save_factory_stage_run(conn, &stage_run).map_err(|e| api_err(e.to_string()))?;
        stage_run
    };

    let attempt_num = list_stage_attempts(conn, &stage_run.id)
        .map_err(|e| api_err(e.to_string()))?
        .len() as i64
        + 1;
    let (remote_id, created) = ensure_worker_session(conn, cfg, run, &worker.name, &worker)?;
    let task_text = build_stage_task_prompt(&stage, run, state);
    let full_prompt = worker_prompt(&worker, created, &task_text);
    let msg_id = new_message_id();
    let attempt_id = new_id("fatm");
    let attempt = FactoryAttemptRow {
        id: attempt_id.clone(),
        stage_run_id: stage_run.id.clone(),
        run_id: run.id.clone(),
        attempt: attempt_num,
        status: "running".into(),
        session_id: remote_id.clone(),
        message_id: msg_id.clone(),
        prompt: full_prompt.clone(),
        output: None,
        error: None,
        input_tokens: None,
        output_tokens: None,
        cost_usd: None,
        created_at: ts,
        started_at: Some(ts),
        finished_at: None,
    };
    save_factory_attempt(conn, &attempt).map_err(|e| api_err(e.to_string()))?;
    if let Err(err) = prompt(cfg, &remote_id, &msg_id, &full_prompt) {
        let message = format!("falha ao enviar prompt do estágio: {err}");
        let mut failed = attempt;
        failed.status = "failed".into();
        failed.error = Some(message.clone());
        failed.finished_at = Some(now_ms());
        let _ = save_factory_attempt(conn, &failed);
        let mut failed_stage = stage_run;
        failed_stage.status = "failed".into();
        failed_stage.error = Some(message.clone());
        failed_stage.finished_at = Some(now_ms());
        let _ = save_factory_stage_run(conn, &failed_stage);
        return Err(api_err(message));
    }
    state.phase = "waiting".into();
    state.stage = Some(stage_name.to_string());
    state.stage_run_id = Some(stage_run.id.clone());
    state.waiting = Some(WaitingState {
        kind: "stage".into(),
        worker_key: worker.name.clone(),
        session_id: remote_id,
        message_id: msg_id,
        allowed: Vec::new(),
        retry: 0,
        stage_run_id: Some(stage_run.id.clone()),
        attempt_id: Some(attempt_id),
        prompt_kind: "stage".into(),
        stage: Some(stage_name.to_string()),
        decision_id: None,
    });
    write_state(run, state)?;
    save_factory_run(conn, run).map_err(|e| api_err(e.to_string()))?;
    event(
        conn,
        run,
        "stage_started",
        json!({
            "stage": stage_name,
            "worker": worker.name,
            "stageRunId": stage_run.id,
            "attempt": attempt_num,
        }),
    )?;
    Ok(())
}

fn start_direct_task(
    conn: &Connection,
    cfg: &OpenCodeConfig,
    run: &mut FactoryRunRow,
    state: &mut RunState,
    line_cfg: &LineConfig,
) -> Result<(), ApiError> {
    let foreman_name = line_cfg
        .foreman
        .clone()
        .or_else(|| line_cfg.blueprint.as_ref().map(|b| b.worker.clone()))
        .ok_or_else(|| api_err("worker foreman não encontrado"))?;
    let worker = line_cfg
        .workers
        .get(&foreman_name)
        .cloned()
        .ok_or_else(|| api_err(format!("worker foreman inexistente: {foreman_name}")))?;
    let ts = now_ms();
    let stage_run = FactoryStageRunRow {
        id: new_id("fstage"),
        run_id: run.id.clone(),
        stage: "task".into(),
        worker: worker.name.clone(),
        ordinal: 0,
        scope_path: "root".into(),
        visit: 1,
        entry_kind: "task".into(),
        status: "running".into(),
        output: None,
        error: None,
        created_at: ts,
        started_at: Some(ts),
        finished_at: None,
    };
    save_factory_stage_run(conn, &stage_run).map_err(|e| api_err(e.to_string()))?;
    let (remote_id, created) = ensure_worker_session(conn, cfg, run, &worker.name, &worker)?;
    let task_text = format!(
        "Execute a solicitação abaixo e responda com o resultado final:\n\n{}",
        run.prompt.trim()
    );
    let full_prompt = worker_prompt(&worker, created, &task_text);
    let msg_id = new_message_id();
    let attempt_id = new_id("fatm");
    let attempt = FactoryAttemptRow {
        id: attempt_id.clone(),
        stage_run_id: stage_run.id.clone(),
        run_id: run.id.clone(),
        attempt: 1,
        status: "running".into(),
        session_id: remote_id.clone(),
        message_id: msg_id.clone(),
        prompt: full_prompt.clone(),
        output: None,
        error: None,
        input_tokens: None,
        output_tokens: None,
        cost_usd: None,
        created_at: ts,
        started_at: Some(ts),
        finished_at: None,
    };
    save_factory_attempt(conn, &attempt).map_err(|e| api_err(e.to_string()))?;
    prompt(cfg, &remote_id, &msg_id, &full_prompt)
        .map_err(|e| api_err(format!("falha ao enviar prompt: {e}")))?;
    state.phase = "waiting".into();
    state.stage = Some("task".into());
    state.stage_run_id = Some(stage_run.id.clone());
    state.waiting = Some(WaitingState {
        kind: "task".into(),
        worker_key: worker.name.clone(),
        session_id: remote_id,
        message_id: msg_id,
        allowed: Vec::new(),
        retry: 0,
        stage_run_id: Some(stage_run.id.clone()),
        attempt_id: Some(attempt_id),
        prompt_kind: "task".into(),
        stage: Some("task".into()),
        decision_id: None,
    });
    write_state(run, state)?;
    save_factory_run(conn, run).map_err(|e| api_err(e.to_string()))?;
    event(
        conn,
        run,
        "stage_started",
        json!({ "stage": "task", "worker": worker.name, "stageRunId": stage_run.id, "attempt": 1 }),
    )?;
    Ok(())
}

fn advance_after_stage(
    conn: &Connection,
    cfg: &OpenCodeConfig,
    run: &mut FactoryRunRow,
    state: &mut RunState,
    line_cfg: &LineConfig,
) -> Result<(), ApiError> {
    let stage_name = state
        .stage
        .clone()
        .or_else(|| {
            state
                .stage_run_id
                .as_ref()
                .and_then(|id| get_factory_stage_run(conn, id).ok().flatten())
                .map(|s| s.stage)
        })
        .ok_or_else(|| api_err("estágio atual desconhecido"))?;
    let blueprint = line_cfg
        .blueprint
        .as_ref()
        .ok_or_else(|| api_err("blueprint ausente"))?;
    let stage = blueprint
        .stages
        .get(&stage_name)
        .cloned()
        .ok_or_else(|| api_err(format!("estágio inexistente: {stage_name}")))?;
    match &stage.to {
        TransitionSpec::Unconditional(to) if to == "end" => {
            record_transition(
                conn,
                run,
                state.stage_run_id.clone(),
                Some(stage_name.clone()),
                "end",
                "unconditional",
                None,
                None,
                None,
                None,
            )?;
            finish_run(conn, Some(cfg), run, state, "succeeded", None)
        }
        TransitionSpec::Unconditional(to) => {
            record_transition(
                conn,
                run,
                state.stage_run_id.clone(),
                Some(stage_name.clone()),
                to,
                "unconditional",
                None,
                None,
                None,
                None,
            )?;
            state.entry_kind = Some("unconditional".into());
            start_stage(conn, cfg, run, state, line_cfg, to)
        }
        spec @ TransitionSpec::Conditional(_) => {
            let allowed = allowed_from(spec);
            let prompt_text = build_transition_decision_prompt(&stage_name, spec, state);
            send_decision_request(
                conn,
                cfg,
                run,
                state,
                line_cfg,
                "after_stage",
                prompt_text,
                allowed,
                0,
            )
        }
    }
}

fn complete_stage_wait(
    conn: &Connection,
    cfg: &OpenCodeConfig,
    run: &mut FactoryRunRow,
    state: &mut RunState,
    line_cfg: &LineConfig,
    waiting: &WaitingState,
    output: String,
) -> Result<(), ApiError> {
    let ts = now_ms();
    let is_task = waiting.kind == "task";
    if let Some(attempt_id) = &waiting.attempt_id {
        if let Some(mut attempt) =
            get_factory_attempt(conn, attempt_id).map_err(|e| api_err(e.to_string()))?
        {
            attempt.status = "succeeded".into();
            attempt.output = Some(output.clone());
            attempt.error = None;
            attempt.finished_at = Some(ts);
            save_factory_attempt(conn, &attempt).map_err(|e| api_err(e.to_string()))?;
        }
    }
    let mut stage_row = None;
    if let Some(stage_run_id) = &waiting.stage_run_id {
        if let Some(mut stage_run) =
            get_factory_stage_run(conn, stage_run_id).map_err(|e| api_err(e.to_string()))?
        {
            stage_run.status = "succeeded".into();
            stage_run.output = Some(output.clone());
            stage_run.error = None;
            stage_run.finished_at = Some(ts);
            save_factory_stage_run(conn, &stage_run).map_err(|e| api_err(e.to_string()))?;
            stage_row = Some(stage_run);
        }
    }
    let stage_name = stage_row
        .as_ref()
        .map(|s| s.stage.clone())
        .unwrap_or_else(|| waiting.stage.clone().unwrap_or_else(|| "task".into()));
    state.stage_outputs.push(StageOutput {
        stage: stage_name.clone(),
        output: output.clone(),
    });
    state.last_output = Some(output);
    state.waiting = None;
    state.phase = "after_stage".into();
    event(
        conn,
        run,
        "stage_succeeded",
        json!({
            "stage": stage_name,
            "stageRunId": waiting.stage_run_id,
            "attemptId": waiting.attempt_id,
        }),
    )?;
    if is_task {
        return finish_run(conn, Some(cfg), run, state, "succeeded", None);
    }
    let stage = line_cfg
        .blueprint
        .as_ref()
        .and_then(|bp| bp.stages.get(&stage_name))
        .cloned();
    if let (Some(stage), Some(stage_run_id)) = (stage, waiting.stage_run_id.clone()) {
        if !stage.gates.is_empty() {
            let already: Vec<FactoryGateRow> = list_run_gates(conn, &run.id)
                .map_err(|e| api_err(e.to_string()))?
                .into_iter()
                .filter(|g| g.stage_run_id == stage_run_id)
                .collect();
            if already.is_empty() {
                for gate in &stage.gates {
                    let row = FactoryGateRow {
                        id: new_id("fgate"),
                        run_id: run.id.clone(),
                        stage_run_id: stage_run_id.clone(),
                        stage: stage_name.clone(),
                        gate: gate.name.clone(),
                        prompt: gate.prompt.clone(),
                        outputs: gate.outputs.clone(),
                        status: "pending".into(),
                        answer: None,
                        created_at: now_ms(),
                        answered_at: None,
                    };
                    save_factory_gate(conn, &row).map_err(|e| api_err(e.to_string()))?;
                    event(
                        conn,
                        run,
                        "gate_opened",
                        json!({ "gateId": row.id, "stage": stage_name, "gate": gate.name }),
                    )?;
                }
            }
            run.status = "waiting_gate".into();
            state.phase = "waiting_gate".into();
            state.gate_stage = Some(stage_name.clone());
            state.gate_answers.clear();
            state.stage = Some(stage_name);
            state.stage_run_id = Some(stage_run_id);
            write_state(run, state)?;
            save_factory_run(conn, run).map_err(|e| api_err(e.to_string()))?;
            return Ok(());
        }
    }
    write_state(run, state)?;
    save_factory_run(conn, run).map_err(|e| api_err(e.to_string()))?;
    advance_after_stage(conn, cfg, run, state, line_cfg)
}

fn step_run(
    conn: &Connection,
    cfg: &OpenCodeConfig,
    run: &mut FactoryRunRow,
    line_cfg: &LineConfig,
) -> Result<(), ApiError> {
    let mut state = parse_state(run)?;

    if let Some(waiting) = state.waiting.clone() {
        match waiting.kind.as_str() {
            "stage" | "task" => {
                wait_idle(cfg, &waiting.session_id)
                    .map_err(|e| api_err(format!("falha ao aguardar worker: {e}")))?;
                let asks = pending_asks(cfg, &waiting.session_id).unwrap_or_default();
                if !asks.is_empty() {
                    return Err(api_err(
                        "o worker pediu aprovação/permissão; execuções locais da fábrica não têm interface de aprovação de ferramentas",
                    ));
                }
                let messages = assistant_messages(cfg, &waiting.session_id)
                    .map_err(|e| api_err(format!("falha ao ler mensagens do worker: {e}")))?;
                let Some(last) = messages.last() else {
                    return Err(api_err("worker não produziu resposta"));
                };
                if last.text.trim().is_empty() {
                    return Err(api_err("worker produziu resposta vazia"));
                }
                let output = last.text.trim().to_string();
                complete_stage_wait(conn, cfg, run, &mut state, line_cfg, &waiting, output)?;
            }
            "decision" => {
                wait_idle(cfg, &waiting.session_id)
                    .map_err(|e| api_err(format!("falha ao aguardar decisão: {e}")))?;
                let messages = assistant_messages(cfg, &waiting.session_id)
                    .map_err(|e| api_err(format!("falha ao ler decisão: {e}")))?;
                let text = messages.last().map(|m| m.text.clone()).unwrap_or_default();
                let decision_row = waiting
                    .decision_id
                    .as_deref()
                    .and_then(|id| get_factory_decision(conn, id).ok().flatten());
                match parse_decision(&text, &waiting.allowed) {
                    Ok(decision) => {
                        let (rule_index, when_text) = resolve_rule(
                            line_cfg,
                            state.stage.as_deref(),
                            &waiting.prompt_kind,
                            &decision.next,
                        );
                        if let Some(mut row) = decision_row.clone() {
                            row.status = "accepted".into();
                            row.raw_response = Some(text.clone());
                            row.parsed_next = Some(decision.next.clone());
                            row.reason = decision.reason.clone();
                            row.validation_error = None;
                            row.rule_index = rule_index;
                            row.chosen_target = Some(decision.next.clone());
                            row.decided_at = Some(now_ms());
                            save_factory_decision(conn, &row)
                                .map_err(|e| api_err(e.to_string()))?;
                        }
                        let (kind, from_stage_run_id, from_stage) =
                            if waiting.prompt_kind == "start" {
                                ("start_conditional", None, None)
                            } else {
                                (
                                    "conditional",
                                    state.stage_run_id.clone(),
                                    state.stage.clone(),
                                )
                            };
                        record_transition(
                            conn,
                            run,
                            from_stage_run_id,
                            from_stage,
                            &decision.next,
                            kind,
                            rule_index,
                            when_text.as_deref(),
                            decision.reason.as_deref(),
                            waiting.decision_id.as_deref(),
                        )?;
                        event(
                            conn,
                            run,
                            "decision_accepted",
                            json!({
                                "next": decision.next,
                                "reason": decision.reason,
                                "promptKind": waiting.prompt_kind,
                                "ruleIndex": rule_index,
                            }),
                        )?;
                        state.waiting = None;
                        if decision.next == "end" {
                            finish_run(conn, Some(cfg), run, &mut state, "succeeded", None)?;
                        } else {
                            state.stage = None;
                            state.entry_kind = Some(if waiting.prompt_kind == "start" {
                                "start".into()
                            } else {
                                "conditional".into()
                            });
                            start_stage(conn, cfg, run, &mut state, line_cfg, &decision.next)?;
                        }
                    }
                    Err(err) => {
                        if let Some(mut row) = decision_row.clone() {
                            row.status = "rejected".into();
                            row.raw_response = Some(text.clone());
                            row.validation_error = Some(err.clone());
                            row.decided_at = Some(now_ms());
                            save_factory_decision(conn, &row)
                                .map_err(|e| api_err(e.to_string()))?;
                        }
                        if waiting.retry >= 2 {
                            return Err(api_err(format!(
                                "decisão inválida após 2 retentativas: {err}"
                            )));
                        }
                        let next_retry = waiting.retry + 1;
                        let correction = format!(
                            "Sua resposta anterior não pôde ser usada: {err}.\n{}",
                            decision_instruction(&waiting.allowed)
                        );
                        let msg_id = new_message_id();
                        prompt(cfg, &waiting.session_id, &msg_id, &correction)
                            .map_err(|e| api_err(format!("falha ao pedir nova decisão: {e}")))?;
                        event(
                            conn,
                            run,
                            "decision_retry",
                            json!({ "error": err, "retry": next_retry }),
                        )?;
                        let new_decision_id = new_id("fdecision");
                        let row = FactoryDecisionRow {
                            id: new_decision_id.clone(),
                            run_id: run.id.clone(),
                            scope_path: "root".into(),
                            from_stage_run_id: if waiting.prompt_kind == "start" {
                                None
                            } else {
                                waiting.stage_run_id.clone()
                            },
                            prompt_kind: waiting.prompt_kind.clone(),
                            attempt: next_retry as i64 + 1,
                            status: "pending".into(),
                            allowed_json: serde_json::to_string(&waiting.allowed)
                                .unwrap_or_else(|_| "[]".into()),
                            raw_response: None,
                            parsed_next: None,
                            reason: None,
                            validation_error: None,
                            rule_index: None,
                            chosen_target: None,
                            worker_key: Some(waiting.worker_key.clone()),
                            session_id: Some(waiting.session_id.clone()),
                            message_id: Some(msg_id.clone()),
                            created_at: now_ms(),
                            decided_at: None,
                        };
                        save_factory_decision(conn, &row).map_err(|e| api_err(e.to_string()))?;
                        if let Some(w) = state.waiting.as_mut() {
                            w.retry = next_retry;
                            w.message_id = msg_id;
                            w.decision_id = Some(new_decision_id);
                        }
                        write_state(run, &state)?;
                        save_factory_run(conn, run).map_err(|e| api_err(e.to_string()))?;
                    }
                }
            }
            _ => {
                return Err(api_err(format!(
                    "tipo de espera desconhecido: {}",
                    waiting.kind
                )))
            }
        }
        return Ok(());
    }

    match state.phase.as_str() {
        "after_stage" => advance_after_stage(conn, cfg, run, &mut state, line_cfg),
        "init" | "" => {
            let Some(blueprint) = line_cfg.blueprint.as_ref() else {
                return start_direct_task(conn, cfg, run, &mut state, line_cfg);
            };
            if let Some(stage) = state.start_stage.clone() {
                if blueprint.stages.contains_key(&stage) {
                    record_transition(
                        conn,
                        run,
                        None,
                        None,
                        &stage,
                        "direct_entry",
                        None,
                        None,
                        None,
                        None,
                    )?;
                    state.entry_kind = Some("direct_entry".into());
                    if state.stage.is_none() {
                        state.stage = Some(stage.clone());
                    }
                    return start_stage(conn, cfg, run, &mut state, line_cfg, &stage);
                }
                return Err(api_err(format!("estágio inicial inexistente: {stage}")));
            }
            match &blueprint.start {
                TransitionSpec::Unconditional(to) if to == "end" => {
                    record_transition(
                        conn,
                        run,
                        None,
                        None,
                        "end",
                        "start_unconditional",
                        None,
                        None,
                        None,
                        None,
                    )?;
                    finish_run(conn, Some(cfg), run, &mut state, "succeeded", None)
                }
                TransitionSpec::Unconditional(to) => {
                    record_transition(
                        conn,
                        run,
                        None,
                        None,
                        to,
                        "start_unconditional",
                        None,
                        None,
                        None,
                        None,
                    )?;
                    state.entry_kind = Some("start".into());
                    start_stage(conn, cfg, run, &mut state, line_cfg, to)
                }
                spec @ TransitionSpec::Conditional(_) => {
                    let allowed = allowed_from(spec);
                    let prompt_text = build_start_decision_prompt(spec, run);
                    send_decision_request(
                        conn,
                        cfg,
                        run,
                        &mut state,
                        line_cfg,
                        "start",
                        prompt_text,
                        allowed,
                        0,
                    )
                }
            }
        }
        "waiting_gate" | "finished" => Ok(()),
        other => Err(api_err(format!("fase de execução desconhecida: {other}"))),
    }
}

struct RunOrigin {
    config_hash: String,
    config_snapshot_json: String,
    instance_node_id: Option<String>,
    board_id: Option<String>,
    task_node_id: Option<String>,
    context_json: Option<String>,
}

#[allow(clippy::too_many_arguments)]
fn create_run_row(
    conn: &Connection,
    factory_id: &str,
    line_id: &str,
    line_path: &str,
    trigger: &str,
    prompt_text: &str,
    start_stage: Option<String>,
    origin: Option<&RunOrigin>,
) -> Result<FactoryRunRow, ApiError> {
    let ts = now_ms();
    let state = RunState {
        phase: "init".into(),
        start_stage,
        ..Default::default()
    };
    let run = FactoryRunRow {
        id: new_id("frun"),
        factory_id: factory_id.to_string(),
        line_id: line_id.to_string(),
        line_path: line_path.to_string(),
        trigger: trigger.to_string(),
        prompt: prompt_text.to_string(),
        status: "queued".into(),
        error: None,
        state_json: serde_json::to_string(&state).map_err(|e| api_err(e.to_string()))?,
        config_hash: origin.map(|o| o.config_hash.clone()),
        config_snapshot_json: origin.map(|o| o.config_snapshot_json.clone()),
        instance_node_id: origin.and_then(|o| o.instance_node_id.clone()),
        board_id: origin.and_then(|o| o.board_id.clone()),
        task_node_id: origin.and_then(|o| o.task_node_id.clone()),
        context_json: origin.and_then(|o| o.context_json.clone()),
        created_at: ts,
        started_at: None,
        finished_at: None,
        updated_at: ts,
    };
    save_factory_run(conn, &run).map_err(|e| api_err(e.to_string()))?;
    event(
        conn,
        &run,
        "run_queued",
        json!({ "trigger": trigger, "startStage": run_start_stage(&run) }),
    )?;
    Ok(run)
}

fn run_start_stage(run: &FactoryRunRow) -> Option<String> {
    parse_state(run).ok().and_then(|s| s.start_stage)
}

pub fn run_start(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    ensure_engine(db_path);
    let factory_id = args.get("factoryId").and_then(|v| v.as_str()).unwrap_or("");
    if factory_id.is_empty() {
        return Err(ApiError::new("invalid", "fábrica obrigatória"));
    }
    let conn = polv_store::open(db_path).map_err(|e| api_err(e.to_string()))?;
    let reg = registration_or_err(&conn, factory_id)?;
    validate_factory_root(Path::new(&reg.path)).map_err(file_api_err)?;
    let view = inspect_factory(Path::new(&reg.path))
        .map_err(|e| ApiError::new("invalid", format!("não foi possível ler a fábrica: {e}")))?;
    let line_id = args.get("lineId").and_then(|v| v.as_str()).unwrap_or("");
    let line = if line_id.is_empty() {
        if view.lines.len() == 1 {
            &view.lines[0]
        } else {
            return Err(ApiError::new("invalid", "escolha uma linha de produção"));
        }
    } else {
        view.lines
            .iter()
            .find(|l| l.id == line_id)
            .ok_or_else(|| ApiError::new("not_found", format!("linha não encontrada: {line_id}")))?
    };
    if !line.valid {
        let errors: Vec<String> = line
            .diagnostics
            .iter()
            .filter(|i| i.severity == "error")
            .take(4)
            .map(|i| format!("{}: {}", i.path, i.message))
            .collect();
        return Err(ApiError::new(
            "factory_invalid",
            format!("a linha tem erros de validação: {}", errors.join("; ")),
        ));
    }
    if !line.run_support.supported {
        return Err(ApiError::new(
            "factory_unsupported",
            format!(
                "a linha usa recursos não suportados localmente: {}",
                line.run_support.blockers.join("; ")
            ),
        ));
    }
    let prompt_text = args
        .get("prompt")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();
    if prompt_text.is_empty() {
        return Err(ApiError::new(
            "invalid",
            "descreva a solicitação da execução",
        ));
    }
    let start_stage = args
        .get("stage")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    if let Some(stage) = &start_stage {
        let exists = line.graph.stages.iter().any(|s| &s.name == stage);
        if !exists {
            return Err(ApiError::new(
                "invalid",
                format!("estágio inicial não existe: {stage}"),
            ));
        }
    }
    let line_path = line_root(&reg, &line.path)?;
    let line_cfg = load_line(&line_path).config;
    let (config_hash, config_snapshot_json) =
        config_hash_and_snapshot(&line_cfg).map_err(api_err)?;
    let instance_node_id = args
        .get("instanceNodeId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let board_id = args
        .get("boardId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let task_node_id = args
        .get("taskNodeId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    let context_json = args
        .get("contextNodeIds")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(str::to_string))
                .collect::<Vec<_>>()
        })
        .filter(|list| !list.is_empty())
        .map(|list| serde_json::to_string(&list).unwrap_or_else(|_| "[]".into()));
    let origin = RunOrigin {
        config_hash,
        config_snapshot_json,
        instance_node_id,
        board_id,
        task_node_id,
        context_json,
    };
    let run = create_run_row(
        &conn,
        &reg.id,
        &line.id,
        &line.path,
        "manual",
        prompt_text,
        start_stage,
        Some(&origin),
    )?;
    wake_engine();
    run_detail(&conn, &run)
}

pub fn run_cancel(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    let run_id = args.get("runId").and_then(|v| v.as_str()).unwrap_or("");
    if run_id.is_empty() {
        return Err(ApiError::new("invalid", "execução obrigatória"));
    }
    let conn = polv_store::open(db_path).map_err(|e| api_err(e.to_string()))?;
    let run = get_factory_run(&conn, run_id)
        .map_err(|e| api_err(e.to_string()))?
        .ok_or_else(|| ApiError::new("not_found", "execução não encontrada"))?;
    if matches!(run.status.as_str(), "succeeded" | "failed" | "cancelled") {
        return run_detail(&conn, &run);
    }
    let cfg = discover_config();
    if run.status == "running" {
        if let Some(cfg) = &cfg {
            if let Ok(sessions) = list_factory_sessions(&conn, run_id) {
                for s in sessions {
                    let _ = interrupt(cfg, &s.remote_session_id);
                }
            }
        }
    }
    let _guard = runtime_lock();
    let mut run = get_factory_run(&conn, run_id)
        .map_err(|e| api_err(e.to_string()))?
        .ok_or_else(|| ApiError::new("not_found", "execução não encontrada"))?;
    if matches!(run.status.as_str(), "succeeded" | "failed" | "cancelled") {
        return run_detail(&conn, &run);
    }
    let mut state = parse_state(&run)?;
    finish_run(&conn, cfg.as_ref(), &mut run, &mut state, "cancelled", None)?;
    run_detail(&conn, &run)
}

pub fn run_retry(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    let run_id = args.get("runId").and_then(|v| v.as_str()).unwrap_or("");
    if run_id.is_empty() {
        return Err(ApiError::new("invalid", "execução obrigatória"));
    }
    let conn = polv_store::open(db_path).map_err(|e| api_err(e.to_string()))?;
    let mut run = get_factory_run(&conn, run_id)
        .map_err(|e| api_err(e.to_string()))?
        .ok_or_else(|| ApiError::new("not_found", "execução não encontrada"))?;
    if run.status != "failed" {
        return Err(ApiError::new(
            "invalid",
            "somente execuções falhas podem ser repetidas",
        ));
    }
    let old_state = parse_state(&run)?;
    let stage_runs = list_factory_stage_runs(&conn, &run.id).map_err(|e| api_err(e.to_string()))?;
    let target_stage_run = old_state
        .stage_run_id
        .clone()
        .and_then(|id| stage_runs.iter().find(|s| s.id == id).cloned())
        .or_else(|| {
            stage_runs
                .iter()
                .rev()
                .find(|s| s.status == "failed")
                .cloned()
        })
        .ok_or_else(|| {
            ApiError::new(
                "invalid",
                "a falha ocorreu antes de qualquer estágio; inicie uma nova execução",
            )
        })?;
    if target_stage_run.stage == "task" {
        return Err(ApiError::new(
            "invalid",
            "não há estágio de blueprint para repetir; inicie uma nova execução",
        ));
    }
    // valida que a linha ainda pode rodar
    let _ = load_run_line(&conn, &run)?;
    let mut state = RunState {
        phase: "init".into(),
        start_stage: Some(target_stage_run.stage.clone()),
        retry_stage_run_id: Some(target_stage_run.id.clone()),
        ..Default::default()
    };
    let ts = now_ms();
    run.status = "queued".into();
    run.error = None;
    run.finished_at = None;
    run.updated_at = ts;
    state.phase = "init".into();
    state.stage = None;
    write_state(&mut run, &state)?;
    save_factory_run(&conn, &run).map_err(|e| api_err(e.to_string()))?;
    event(
        &conn,
        &run,
        "run_retried",
        json!({ "stage": target_stage_run.stage, "stageRunId": target_stage_run.id }),
    )?;
    wake_engine();
    run_detail(&conn, &run)
}

pub fn gate_answer(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    let gate_id = args.get("gateId").and_then(|v| v.as_str()).unwrap_or("");
    let answer = args
        .get("answer")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if gate_id.is_empty() {
        return Err(ApiError::new("invalid", "gate obrigatório"));
    }
    if answer.is_empty() {
        return Err(ApiError::new(
            "invalid",
            "responda o gate antes de continuar",
        ));
    }
    let conn = polv_store::open(db_path).map_err(|e| api_err(e.to_string()))?;
    let mut gate = get_factory_gate(&conn, gate_id)
        .map_err(|e| api_err(e.to_string()))?
        .ok_or_else(|| ApiError::new("not_found", "gate não encontrado"))?;
    if gate.status != "pending" {
        return Err(ApiError::new("invalid", "este gate já foi respondido"));
    }
    let ts = now_ms();
    gate.status = "answered".into();
    gate.answer = Some(answer.clone());
    gate.answered_at = Some(ts);
    save_factory_gate(&conn, &gate).map_err(|e| api_err(e.to_string()))?;
    let mut run = get_factory_run(&conn, &gate.run_id)
        .map_err(|e| api_err(e.to_string()))?
        .ok_or_else(|| ApiError::new("not_found", "execução não encontrada"))?;
    event(
        &conn,
        &run,
        "gate_answered",
        json!({ "gateId": gate.id, "gate": gate.gate, "stage": gate.stage }),
    )?;
    let pending = count_pending_gates_for_stage(&conn, &gate.stage_run_id)
        .map_err(|e| api_err(e.to_string()))?;
    let mut state = parse_state(&run)?;
    state.gate_answers.insert(gate.gate.clone(), answer);
    state.gate_stage = Some(gate.stage.clone());
    if run.status == "waiting_gate" && pending == 0 {
        state.phase = "after_stage".into();
        state.waiting = None;
        state.stage = Some(gate.stage.clone());
        state.stage_run_id = Some(gate.stage_run_id.clone());
        run.status = "running".into();
        event(&conn, &run, "run_resumed", json!({ "stage": gate.stage }))?;
    }
    write_state(&mut run, &state)?;
    save_factory_run(&conn, &run).map_err(|e| api_err(e.to_string()))?;
    wake_engine();
    run_detail(&conn, &run)
}

fn run_detail(conn: &Connection, run: &FactoryRunRow) -> Result<Value, ApiError> {
    let stages = list_factory_stage_runs(conn, &run.id).map_err(|e| api_err(e.to_string()))?;
    let attempts = list_factory_attempts(conn, &run.id).map_err(|e| api_err(e.to_string()))?;
    let gates = list_run_gates(conn, &run.id).map_err(|e| api_err(e.to_string()))?;
    let events = list_factory_events(conn, &run.id).map_err(|e| api_err(e.to_string()))?;
    let transitions = list_run_transitions(conn, &run.id).map_err(|e| api_err(e.to_string()))?;
    let decisions = list_run_decisions(conn, &run.id).map_err(|e| api_err(e.to_string()))?;
    let scopes = list_run_scopes(conn, &run.id).map_err(|e| api_err(e.to_string()))?;
    let position = compute_position(conn, run)?;
    Ok(json!({
        "run": run,
        "stages": stages,
        "attempts": attempts,
        "gates": gates,
        "events": events,
        "transitions": transitions,
        "decisions": decisions,
        "scopes": scopes,
        "position": position,
    }))
}

pub fn runs_list(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    let conn = polv_store::open(db_path).map_err(|e| api_err(e.to_string()))?;
    let factory_id = args
        .get("factoryId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let limit = args
        .get("limit")
        .and_then(|v| v.as_i64())
        .unwrap_or(40)
        .clamp(1, 200);
    let runs = list_factory_runs(&conn, factory_id, limit).map_err(|e| api_err(e.to_string()))?;
    let mut details = Vec::new();
    for run in &runs {
        details.push(run_detail(&conn, run)?);
    }
    let pending = list_pending_gates(&conn, factory_id).map_err(|e| api_err(e.to_string()))?;
    Ok(json!({ "runs": details, "pendingGates": pending }))
}

pub fn run_get(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    let run_id = args.get("runId").and_then(|v| v.as_str()).unwrap_or("");
    let conn = polv_store::open(db_path).map_err(|e| api_err(e.to_string()))?;
    let run = get_factory_run(&conn, run_id)
        .map_err(|e| api_err(e.to_string()))?
        .ok_or_else(|| ApiError::new("not_found", "execução não encontrada"))?;
    run_detail(&conn, &run)
}

fn process_schedules(conn: &Connection, factory_id: Option<&str>) -> Result<bool, ApiError> {
    let regs = list_factories(conn).map_err(|e| api_err(e.to_string()))?;
    let regs: Vec<FactoryRegistration> = regs
        .into_iter()
        .filter(|r| factory_id.map(|f| f == r.id).unwrap_or(true))
        .collect();
    let now_dt = Utc::now();
    let now = now_dt.timestamp_millis();
    let minute_start = cron::minute_start_ms(now_dt);
    let mut has_schedules = false;
    for reg in regs {
        let Ok(view) = inspect_factory(Path::new(&reg.path)) else {
            continue;
        };
        for line in view.lines {
            if !line.valid || !line.run_support.supported {
                continue;
            }
            let Ok(line_root) = line_root(&reg, &line.path) else {
                continue;
            };
            let data = load_line(&line_root);
            if data.config.blueprint.is_none() {
                continue;
            }
            for auto in data.config.automations.values() {
                if !auto.enabled {
                    continue;
                }
                for (idx, trigger) in auto.triggers.iter().enumerate() {
                    if trigger.provider != "schedule" || trigger.event != "cron_fired" {
                        continue;
                    }
                    let Some(expr) = &trigger.cron else {
                        continue;
                    };
                    if cron::parse(expr).is_ok() {
                        has_schedules = true;
                    }
                    let schedule_key = trigger
                        .schedule_name
                        .clone()
                        .unwrap_or_else(|| format!("default-{idx}"));
                    let last =
                        get_schedule_last_fired(conn, &reg.id, &line.id, &auto.name, &schedule_key)
                            .map_err(|e| api_err(e.to_string()))?;
                    let should_fire = match cron::parse(expr) {
                        Ok(cron::CronSpec::Fields {
                            minute,
                            hour,
                            day,
                            month,
                            weekday,
                        }) => {
                            let Some(last) = last else {
                                let _ = set_schedule_last_fired(
                                    conn,
                                    &reg.id,
                                    &line.id,
                                    &auto.name,
                                    &schedule_key,
                                    minute_start,
                                );
                                continue;
                            };
                            if last >= minute_start {
                                false
                            } else {
                                let _ = (minute, hour, day, month, weekday);
                                cron::matches(expr, now_dt)
                            }
                        }
                        Ok(cron::CronSpec::EverySeconds(seconds)) => {
                            let interval = (seconds as i64) * 1000;
                            let Some(last) = last else {
                                let _ = set_schedule_last_fired(
                                    conn,
                                    &reg.id,
                                    &line.id,
                                    &auto.name,
                                    &schedule_key,
                                    now,
                                );
                                continue;
                            };
                            now - last >= interval
                        }
                        Err(_) => false,
                    };
                    if !should_fire {
                        continue;
                    }
                    let (config_hash, config_snapshot_json) =
                        config_hash_and_snapshot(&data.config).map_err(api_err)?;
                    let origin = RunOrigin {
                        config_hash,
                        config_snapshot_json,
                        instance_node_id: None,
                        board_id: None,
                        task_node_id: None,
                        context_json: None,
                    };
                    let _ = create_run_row(
                        conn,
                        &reg.id,
                        &line.id,
                        &line.path,
                        &format!("schedule:{}", auto.name),
                        &auto.body,
                        auto.stage.clone(),
                        Some(&origin),
                    )?;
                    let _ = set_schedule_last_fired(
                        conn,
                        &reg.id,
                        &line.id,
                        &auto.name,
                        &schedule_key,
                        if matches!(cron::parse(expr), Ok(cron::CronSpec::EverySeconds(_))) {
                            now
                        } else {
                            minute_start
                        },
                    );
                }
            }
        }
    }
    Ok(has_schedules)
}

fn advance_runs(db_path: &Path, factory_id: Option<&str>) -> Result<bool, ApiError> {
    let conn = polv_store::open(db_path).map_err(|e| api_err(e.to_string()))?;
    let has_schedules = process_schedules(&conn, factory_id)?;
    let cfg = discover_config();
    let max_global = get_meta_value(&conn, "pref:factoryMaxConcurrentRuns")
        .ok()
        .flatten()
        .and_then(|v| v.trim().parse::<i64>().ok())
        .unwrap_or(1)
        .max(1);

    let runs = list_step_runs(&conn, factory_id).map_err(|e| api_err(e.to_string()))?;
    let has_work = has_schedules || !runs.is_empty();
    let running: Vec<FactoryRunRow> = runs
        .iter()
        .filter(|r| r.status == "running")
        .cloned()
        .collect();
    let queued: Vec<FactoryRunRow> = runs
        .iter()
        .filter(|r| r.status == "queued")
        .cloned()
        .collect();

    for mut run in running {
        step_one(&conn, &mut run, cfg.as_ref())?;
    }

    for mut run in queued {
        let line_busy = count_busy_runs_for_line(&conn, &run.factory_id, &run.line_id)
            .map_err(|e| api_err(e.to_string()))?;
        let global_busy = count_busy_runs(&conn).map_err(|e| api_err(e.to_string()))?;
        if line_busy > 0 || global_busy >= max_global {
            continue;
        }
        let Some(cfg) = cfg.as_ref() else {
            continue;
        };
        let mut state = parse_state(&run).unwrap_or_default();
        state.phase = "init".into();
        run.status = "running".into();
        if run.started_at.is_none() {
            run.started_at = Some(now_ms());
        }
        write_state(&mut run, &state)?;
        save_factory_run(&conn, &run).map_err(|e| api_err(e.to_string()))?;
        event(
            &conn,
            &run,
            "run_started",
            json!({ "trigger": run.trigger }),
        )?;
        step_one(&conn, &mut run, Some(cfg))?;
    }
    Ok(has_work)
}

pub fn reconcile(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    ensure_engine(db_path);
    wake_engine();
    let factory_id = args
        .get("factoryId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let conn = polv_store::open(db_path).map_err(|e| api_err(e.to_string()))?;
    let runs = list_factory_runs(&conn, factory_id, 40).map_err(|e| api_err(e.to_string()))?;
    let mut details = Vec::new();
    for run in &runs {
        details.push(run_detail(&conn, run)?);
    }
    let pending = list_pending_gates(&conn, factory_id).map_err(|e| api_err(e.to_string()))?;
    Ok(json!({ "runs": details, "pendingGates": pending }))
}

pub fn engine_tick(db_path: &Path) -> bool {
    let _guard = runtime_lock();
    advance_runs(db_path, None).unwrap_or(false)
}

fn engine_wake() -> &'static (Mutex<bool>, Condvar) {
    static WAKE: OnceLock<(Mutex<bool>, Condvar)> = OnceLock::new();
    WAKE.get_or_init(|| (Mutex::new(false), Condvar::new()))
}

pub fn wake_engine() {
    let (lock, cvar) = engine_wake();
    if let Ok(mut requested) = lock.lock() {
        *requested = true;
        cvar.notify_all();
    }
}

pub fn ensure_engine(db_path: &Path) {
    static STARTED: OnceLock<()> = OnceLock::new();
    let path: PathBuf = db_path.to_path_buf();
    let _ = STARTED.get_or_init(|| {
        std::thread::spawn(move || {
            let (lock, cvar) = engine_wake();
            loop {
                if let Ok(mut requested) = lock.lock() {
                    *requested = false;
                }
                let active = engine_tick(&path);
                if active {
                    std::thread::sleep(Duration::from_millis(900));
                    continue;
                }
                let Ok(guard) = lock.lock() else {
                    std::thread::sleep(Duration::from_secs(30));
                    continue;
                };
                if *guard {
                    continue;
                }
                if let Ok((mut guard, _)) = cvar.wait_timeout(guard, Duration::from_secs(30)) {
                    *guard = false;
                }
            }
        });
    });
}

pub fn events_since(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    let since = args.get("sinceId").and_then(|v| v.as_i64()).unwrap_or(0);
    let limit = args
        .get("limit")
        .and_then(|v| v.as_i64())
        .unwrap_or(200)
        .clamp(1, 500);
    let conn = polv_store::open(db_path).map_err(|e| api_err(e.to_string()))?;
    let events =
        list_factory_events_since(&conn, since, limit).map_err(|e| api_err(e.to_string()))?;
    let last_id = events.last().map(|e| e.id).unwrap_or(since);
    Ok(json!({ "events": events, "lastId": last_id }))
}

fn step_one(
    conn: &Connection,
    run: &mut FactoryRunRow,
    cfg: Option<&OpenCodeConfig>,
) -> Result<(), ApiError> {
    if matches!(run.status.as_str(), "succeeded" | "failed" | "cancelled") {
        return Ok(());
    }
    let Some(cfg) = cfg else {
        let mut state = parse_state(run)?;
        finish_run(
            conn,
            None,
            run,
            &mut state,
            "failed",
            Some("OpenCode não encontrado neste dispositivo."),
        )?;
        return Ok(());
    };
    let line_cfg = match load_run_line(conn, run) {
        Ok(c) => c,
        Err(err) => {
            let mut state = parse_state(run)?;
            finish_run(
                conn,
                Some(cfg),
                run,
                &mut state,
                "failed",
                Some(&err.message),
            )?;
            return Ok(());
        }
    };
    if let Err(err) = ensure_root_scope(conn, run, &line_cfg) {
        let mut state = parse_state(run).unwrap_or_default();
        finish_run(
            conn,
            Some(cfg),
            run,
            &mut state,
            "failed",
            Some(&err.message),
        )?;
        return Ok(());
    }
    if let Err(err) = step_run(conn, cfg, run, &line_cfg) {
        let fresh = get_factory_run(conn, &run.id)
            .ok()
            .flatten()
            .unwrap_or_else(|| run.clone());
        if matches!(fresh.status.as_str(), "running" | "queued") {
            let mut state = parse_state(run).unwrap_or_default();
            finish_run(
                conn,
                Some(cfg),
                run,
                &mut state,
                "failed",
                Some(&err.message),
            )?;
        }
    }
    Ok(())
}

pub fn metrics(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    let conn = polv_store::open(db_path).map_err(|e| api_err(e.to_string()))?;
    let factory_id = args
        .get("factoryId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let line_id = args
        .get("lineId")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let from_ms = args.get("fromMs").and_then(|v| v.as_i64());
    let to_ms = args.get("toMs").and_then(|v| v.as_i64());
    let all_runs =
        list_factory_runs(&conn, factory_id, 10_000).map_err(|e| api_err(e.to_string()))?;
    let runs: Vec<FactoryRunRow> = all_runs
        .into_iter()
        .filter(|r| line_id.map(|l| r.line_id == l).unwrap_or(true))
        .filter(|r| from_ms.map(|f| r.created_at >= f).unwrap_or(true))
        .filter(|r| to_ms.map(|t| r.created_at <= t).unwrap_or(true))
        .collect();

    let mut succeeded = 0i64;
    let mut failed = 0i64;
    let mut cancelled = 0i64;
    let mut queued = 0i64;
    let mut running = 0i64;
    let mut waiting_gate = 0i64;
    let mut queue_ms: Vec<i64> = Vec::new();
    let mut duration_ms: Vec<i64> = Vec::new();
    let mut attempts_total = 0i64;
    let mut retries_total = 0i64;
    let mut attempts_with_usage = 0i64;
    let mut tokens_input = 0i64;
    let mut tokens_output = 0i64;
    let mut cost_usd = 0.0f64;
    let mut day_map: BTreeMap<String, (i64, i64, i64)> = BTreeMap::new();
    let mut stage_map: BTreeMap<String, Value> = BTreeMap::new();
    let mut stage_runs_total = 0i64;
    let mut stage_success = 0i64;
    let mut stage_durations: BTreeMap<String, Vec<i64>> = BTreeMap::new();
    let mut gate_wait_ms: Vec<i64> = Vec::new();
    let mut gates_answered = 0i64;

    for run in &runs {
        match run.status.as_str() {
            "succeeded" => succeeded += 1,
            "failed" => failed += 1,
            "cancelled" => cancelled += 1,
            "queued" => queued += 1,
            "running" => running += 1,
            "waiting_gate" => waiting_gate += 1,
            _ => {}
        }
        if let Some(started) = run.started_at {
            if started >= run.created_at {
                queue_ms.push(started - run.created_at);
            }
        }
        if let (Some(started), Some(finished)) = (run.started_at, run.finished_at) {
            if finished >= started {
                duration_ms.push(finished - started);
            }
        }
        if let Some(dt) = Utc.timestamp_millis_opt(run.created_at).single() {
            let day = format!("{:04}-{:02}-{:02}", dt.year(), dt.month(), dt.day());
            let entry = day_map.entry(day).or_insert((0, 0, 0));
            entry.0 += 1;
            if run.status == "succeeded" {
                entry.1 += 1;
            }
            if run.status == "failed" {
                entry.2 += 1;
            }
        }
        let attempts = list_factory_attempts(&conn, &run.id).unwrap_or_default();
        for att in &attempts {
            attempts_total += 1;
            if att.attempt > 1 {
                retries_total += 1;
            }
            if let Some(input) = att.input_tokens {
                attempts_with_usage += 1;
                tokens_input += input;
            }
            if let Some(output) = att.output_tokens {
                tokens_output += output;
            }
            if let Some(cost) = att.cost_usd {
                cost_usd += cost;
            }
        }
        let stages = list_factory_stage_runs(&conn, &run.id).unwrap_or_default();
        for stage in &stages {
            stage_runs_total += 1;
            if stage.status == "succeeded" {
                stage_success += 1;
            }
            if let (Some(started), Some(finished)) = (stage.started_at, stage.finished_at) {
                if finished >= started {
                    stage_durations
                        .entry(stage.stage.clone())
                        .or_default()
                        .push(finished - started);
                }
            }
            let attempts_for_stage = list_stage_attempts(&conn, &stage.id).unwrap_or_default();
            let entry = stage_map.entry(stage.stage.clone()).or_insert_with(|| {
                json!({
                    "stage": stage.stage,
                    "runs": 0,
                    "succeeded": 0,
                    "failed": 0,
                    "attempts": 0,
                    "retries": 0,
                })
            });
            if let Some(obj) = entry.as_object_mut() {
                let bump = |obj: &mut serde_json::Map<String, Value>, key: &str| {
                    let n = obj.get(key).and_then(|v| v.as_i64()).unwrap_or(0);
                    obj.insert(key.into(), json!(n + 1));
                };
                bump(obj, "runs");
                if stage.status == "succeeded" {
                    bump(obj, "succeeded");
                } else if stage.status == "failed" {
                    bump(obj, "failed");
                }
                bump(obj, "attempts");
                let retries_here = attempts_for_stage.iter().filter(|a| a.attempt > 1).count();
                if retries_here > 0 {
                    let n = obj.get("retries").and_then(|v| v.as_i64()).unwrap_or(0);
                    obj.insert("retries".into(), json!(n + retries_here as i64));
                }
            }
        }
        let gates = list_run_gates(&conn, &run.id).unwrap_or_default();
        for gate in gates {
            if let (Some(created), Some(answered)) = (Some(gate.created_at), gate.answered_at) {
                if answered >= created {
                    gate_wait_ms.push(answered - created);
                    gates_answered += 1;
                }
            }
        }
    }

    let avg = |values: &[i64]| -> Option<f64> {
        if values.is_empty() {
            None
        } else {
            Some(values.iter().sum::<i64>() as f64 / values.len() as f64)
        }
    };
    let avg_slice = |values: &Vec<i64>| -> Option<i64> {
        if values.is_empty() {
            None
        } else {
            Some(values.iter().sum::<i64>() / values.len() as i64)
        }
    };
    let stage_metrics: Vec<Value> = stage_map
        .into_iter()
        .map(|(stage, mut value)| {
            if let Some(obj) = value.as_object_mut() {
                let avg_dur = stage_durations.get(&stage).and_then(avg_slice);
                obj.insert("avgDurationMs".into(), json!(avg_dur));
            }
            value
        })
        .collect();
    let throughput: Vec<Value> = day_map
        .into_iter()
        .map(|(date, (total, ok, fail))| {
            json!({ "date": date, "total": total, "succeeded": ok, "failed": fail })
        })
        .collect();
    let pending_gates = list_pending_gates(&conn, factory_id)
        .map_err(|e| api_err(e.to_string()))?
        .len() as i64;
    let usage_available = attempts_with_usage > 0;
    Ok(json!({
        "runsTotal": runs.len(),
        "succeeded": succeeded,
        "failed": failed,
        "cancelled": cancelled,
        "queued": queued,
        "running": running,
        "waitingGate": waiting_gate,
        "avgQueueMs": avg(&queue_ms),
        "avgDurationMs": avg(&duration_ms),
        "avgGateWaitMs": avg(&gate_wait_ms),
        "gatesAnswered": gates_answered,
        "pendingGates": pending_gates,
        "attemptsTotal": attempts_total,
        "retriesTotal": retries_total,
        "successRate": if succeeded + failed > 0 { Some(succeeded as f64 / (succeeded + failed) as f64) } else { None },
        "stageRunsTotal": stage_runs_total,
        "stageSuccessRate": if stage_runs_total > 0 { Some(stage_success as f64 / stage_runs_total as f64) } else { None },
        "usageAvailable": usage_available,
        "tokensInput": if usage_available { Some(tokens_input) } else { None },
        "tokensOutput": if usage_available { Some(tokens_output) } else { None },
        "costUsd": if usage_available { Some(cost_usd) } else { None },
        "throughput": throughput,
        "stages": stage_metrics,
    }))
}
