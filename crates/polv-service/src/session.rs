use crate::ApiError;
use polv_agents::{
    assistant_messages, discover_config, interrupt, pending_asks, prompt, reply_form,
    reply_permission, sandbox_dir, wait_idle, AgentError, OpenCodeConfig, PendingAsk, RuntimeInfo,
};
use polv_core::{Node, WorkspaceSnapshot};
use polv_store::{
    current_time_ms, delete_remote_mapping, get_latest_mapping, get_remote_mapping, get_run,
    list_open_runs, load_snapshot, open, replace_pending_asks, save_remote_mapping, save_run,
    save_snapshot, upsert_remote_message, Connection, RemoteMapping, RunRecord,
};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

static MSG_SEQ: AtomicU64 = AtomicU64::new(0);
static STATE_LOCK: Mutex<()> = Mutex::new(());

fn state_lock() -> std::sync::MutexGuard<'static, ()> {
    STATE_LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

fn api_err(err: impl std::fmt::Display) -> ApiError {
    ApiError::new("agent", err.to_string())
}

fn fnv1a(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in bytes {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

fn fingerprint(local_session: &str, scope: &str, pairs: &[(String, i64)]) -> String {
    let mut sorted = pairs.to_vec();
    sorted.sort_by(|a, b| a.0.cmp(&b.0));
    let joined = sorted
        .iter()
        .map(|(id, version)| format!("{id}:{version}"))
        .collect::<Vec<_>>()
        .join(",");
    let raw = format!("{local_session}|{scope}|{joined}");
    format!("{:016x}", fnv1a(raw.as_bytes()))
}

fn new_message_id() -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seq = MSG_SEQ.fetch_add(1, Ordering::Relaxed);
    format!("msg_polv{nanos:x}{seq:x}")
}

fn string_array(node: &Node, key: &str) -> Vec<String> {
    node.array(key)
        .iter()
        .filter_map(|v| v.as_str().map(str::to_string))
        .collect()
}

fn push_unique(list: &mut Vec<String>, id: &str) {
    if !id.is_empty() && !list.iter().any(|x| x == id) {
        list.push(id.to_string());
    }
}

fn resolve_active_ids(
    snapshot: &WorkspaceSnapshot,
    session: &Node,
    task: Option<&Node>,
) -> Vec<String> {
    let mut ids: Vec<String> = Vec::new();
    let mut task_ids: Vec<String> = Vec::new();
    if let Some(task) = task {
        for doc_id in string_array(task, "docs") {
            let Some(doc) = snapshot.node(&doc_id) else {
                continue;
            };
            if doc.kind == "context" {
                for ref_id in string_array(doc, "refs") {
                    if snapshot.node(&ref_id).is_some() && !task_ids.iter().any(|x| x == &ref_id) {
                        task_ids.push(ref_id);
                    }
                }
            } else if !task_ids.iter().any(|x| x == &doc_id) {
                task_ids.push(doc_id);
            }
        }
        for id in &task_ids {
            push_unique(&mut ids, id);
        }
    }
    for id in string_array(session, "context") {
        if !task_ids.iter().any(|x| x == &id) {
            push_unique(&mut ids, &id);
        }
    }
    let excluded = string_array(session, "excludedContext");
    ids.retain(|id| !excluded.iter().any(|x| x == id) && snapshot.node(id).is_some());
    ids
}

fn node_prompt_content(node: &Node) -> String {
    let mut out = format!("### {} ({})\n", node.title, node.kind);
    if !node.tags.is_empty() {
        out.push_str(&format!("Tags: {}\n", node.tags.join(", ")));
    }
    for key in [
        "text",
        "body",
        "excerpt",
        "goal",
        "desc",
        "meta",
        "source",
        "requester",
    ] {
        if let Some(value) = node.str_field(key) {
            if !value.trim().is_empty() {
                out.push_str(&format!("{key}: {value}\n"));
            }
        }
    }
    let sections = node.array("sections");
    if !sections.is_empty() {
        for section in sections {
            let h = section.get("h").and_then(|v| v.as_str()).unwrap_or("");
            let p = section.get("p").and_then(|v| v.as_str()).unwrap_or("");
            if !h.is_empty() || !p.is_empty() {
                out.push_str(&format!("## {h}\n{p}\n"));
            }
        }
    }
    let criteria = node.array("criteria");
    if !criteria.is_empty() {
        out.push_str("Critérios:\n");
        for c in criteria {
            let text = c.get("text").and_then(|v| v.as_str()).unwrap_or("");
            let checked = c.get("checked").and_then(|v| v.as_bool()).unwrap_or(false);
            out.push_str(&format!("- [{}] {text}\n", if checked { "x" } else { " " }));
        }
    }
    out
}

fn build_prompt(
    snapshot: &WorkspaceSnapshot,
    session: &Node,
    task: Option<&Node>,
    active_ids: &[String],
    user_text: &str,
    update_context: bool,
) -> String {
    let mut out = String::new();
    if let Some(task) = task {
        out.push_str(&format!("Task ativa: {}\n", task.title));
        if let Some(goal) = task.str_field("goal") {
            if !goal.is_empty() {
                out.push_str(&format!("Resultado esperado: {goal}\n"));
            }
        }
        let criteria = task.array("criteria");
        if !criteria.is_empty() {
            out.push_str("Critérios de aceite:\n");
            for c in criteria {
                let text = c.get("text").and_then(|v| v.as_str()).unwrap_or("");
                let checked = c.get("checked").and_then(|v| v.as_bool()).unwrap_or(false);
                out.push_str(&format!("- [{}] {text}\n", if checked { "x" } else { " " }));
            }
        }
        out.push('\n');
    }
    out.push_str("Contexto ativo (somente estes itens):\n");
    for id in active_ids {
        if let Some(node) = snapshot.node(id) {
            out.push_str(&node_prompt_content(node));
            out.push('\n');
        }
    }
    if update_context {
        out.push_str(
            "O contexto desta conversa foi atualizado. Considere somente as versões atuais acima e confirme o recebimento.",
        );
    } else {
        out.push_str("Mensagem da pessoa:\n");
        out.push_str(user_text);
    }
    let _ = session;
    out
}

fn node_mut<'a>(snapshot: &'a mut WorkspaceSnapshot, id: &str) -> Result<&'a mut Node, ApiError> {
    snapshot
        .nodes
        .iter_mut()
        .find(|n| n.id == id && n.kind == "session")
        .ok_or_else(|| ApiError::new("not_found", format!("sessão não encontrada: {id}")))
}

fn append_message(node: &mut Node, role: &str, text: &str) {
    let mut messages = node.array("messages");
    messages.push(json!({"role": role, "text": text}));
    node.set("messages", Value::Array(messages));
}

fn set_pending_asks(node: &mut Node, asks: &[PendingAsk]) {
    node.set(
        "pendingAsks",
        serde_json::to_value(asks).unwrap_or_else(|_| json!([])),
    );
}

fn scope_for(task_id: Option<&str>) -> String {
    match task_id.filter(|s| !s.is_empty()) {
        Some(id) => format!("task:{id}"),
        None => "standalone".into(),
    }
}

fn config_or_err() -> Result<OpenCodeConfig, ApiError> {
    discover_config().ok_or_else(|| {
        ApiError::new(
            "opencode_not_found",
            "OpenCode não encontrado neste dispositivo. Abra o OpenCode e tente novamente.",
        )
    })
}

fn ensure_remote_session(
    conn: &Connection,
    cfg: &OpenCodeConfig,
    session: &Node,
    scope: &str,
    fp: &str,
) -> Result<String, AgentError> {
    ensure_remote_session_inner(conn, cfg, session, scope, fp, false)
}

fn ensure_remote_session_inner(
    conn: &Connection,
    cfg: &OpenCodeConfig,
    session: &Node,
    scope: &str,
    fp: &str,
    force: bool,
) -> Result<String, AgentError> {
    if !force {
        if let Ok(Some(existing)) = get_remote_mapping(conn, &session.id, scope) {
            if existing.fingerprint == fp && !existing.remote_session.is_empty() {
                return Ok(existing.remote_session);
            }
        }
    }
    let old = get_remote_mapping(conn, &session.id, scope).ok().flatten();
    let remote_id = format!("ses_polv{}", &fp[..16.min(fp.len())]);
    // Se o mapeamento local sumiu (reset/import), o id determinístico pode apontar para
    // uma sessão antiga do OpenCode; remova-a antes de recriar para não ressuscitar histórico.
    if old.is_none() && polv_agents::remote_session_exists(cfg, &remote_id) {
        let _ = polv_agents::delete_remote_session(cfg, &remote_id);
    }
    let sandbox = sandbox_dir(fp);
    let sandbox_str = sandbox.to_string_lossy().to_string();
    let provider = session.str_field("modelProvider");
    let model_id = session.str_field("model");
    let variant = session
        .str_field("modelVariant")
        .or_else(|| session.str_field("variant"));
    let model = match (provider, model_id) {
        (Some(p), Some(m)) if !p.is_empty() && !m.is_empty() => Some((p, m, variant)),
        _ => None,
    };
    let remote =
        polv_agents::create_remote_session(cfg, &remote_id, &session.title, &sandbox_str, model)?;
    if let Some(old) = old {
        if old.remote_session != remote.id {
            let _ = polv_agents::delete_remote_session(cfg, &old.remote_session);
        }
    }
    let mapping = RemoteMapping {
        local_session: session.id.clone(),
        scope: scope.to_string(),
        fingerprint: fp.to_string(),
        remote_session: remote.id.clone(),
        sandbox_dir: remote.directory,
        created_at: current_time_ms(),
    };
    if let Err(err) = save_remote_mapping(conn, &mapping) {
        return Err(AgentError::Contract(format!(
            "não foi possível salvar mapeamento: {err}"
        )));
    }
    Ok(remote.id)
}

fn clear_node_asks_in_store(conn: &Connection, session_id: &str, asks: &[PendingAsk]) {
    let encoded: Vec<(String, String, String)> = asks
        .iter()
        .map(|a| {
            (
                a.id.clone(),
                a.kind.clone(),
                serde_json::to_string(a).unwrap_or_else(|_| "{}".into()),
            )
        })
        .collect();
    let _ = replace_pending_asks(conn, session_id, &encoded);
}

fn update_run(conn: &Connection, run: &mut RunRecord, status: &str, error: Option<&str>) {
    run.status = status.to_string();
    run.error = error.map(str::to_string);
    run.updated_at = current_time_ms();
    let _ = save_run(conn, run);
}

fn reconcile_run(
    conn: &Connection,
    cfg: &OpenCodeConfig,
    db_path: &Path,
    run: &mut RunRecord,
) -> Result<Option<WorkspaceSnapshot>, AgentError> {
    if run.remote_session.is_empty() {
        let snapshot = load_snapshot(db_path).map_err(|e| AgentError::Contract(e.to_string()))?;
        let session = snapshot
            .node(&run.local_session)
            .cloned()
            .ok_or_else(|| AgentError::NotFound("sessão local removida".into()))?;
        let remote_id = ensure_remote_session(conn, cfg, &session, &run.scope, &run.fingerprint)?;
        run.remote_session = remote_id;
        save_run(conn, run).map_err(|e| AgentError::Contract(e.to_string()))?;
    }
    wait_idle(cfg, &run.remote_session)?;
    let messages = assistant_messages(cfg, &run.remote_session)?;
    let mut new_messages: Vec<String> = Vec::new();
    for message in messages {
        if upsert_remote_message(
            conn,
            &run.local_session,
            &message.id,
            "assistant",
            &message.text,
        )
        .map_err(|e| AgentError::Contract(e.to_string()))?
        {
            new_messages.push(message.text);
        }
    }
    let asks = pending_asks(cfg, &run.remote_session)?;
    let _guard = state_lock();
    let fresh_run = get_run(conn, &run.local_session).ok().flatten();
    let cancelled_while_waiting = fresh_run
        .as_ref()
        .map(|r| r.status == "cancelled")
        .unwrap_or(false);
    let snapshot = load_snapshot(db_path).map_err(|e| AgentError::Contract(e.to_string()))?;
    if cancelled_while_waiting {
        return Ok(Some(snapshot));
    }
    let mut snapshot = snapshot;
    clear_node_asks_in_store(conn, &run.local_session, &asks);
    let Some(node) = snapshot
        .nodes
        .iter_mut()
        .find(|n| n.id == run.local_session && n.kind == "session")
    else {
        return Ok(None);
    };
    let mut changed = false;
    for text in new_messages {
        append_message(node, "assistant", &text);
        changed = true;
    }
    let prev_asks = node.array("pendingAsks");
    let new_asks_value = serde_json::to_value(&asks).unwrap_or_else(|_| json!([]));
    if prev_asks != new_asks_value.as_array().cloned().unwrap_or_default() {
        changed = true;
    }
    node.set("pendingAsks", new_asks_value);
    node.set("typing", json!(false));
    node.set("streamText", json!(""));
    node.set("error", Value::Null);
    if asks.is_empty() {
        node.set("status", json!("active"));
        if node.bool_field("cancelled") && changed {
            node.set("cancelled", json!(false));
        }
        update_run(conn, run, "done", None);
    } else {
        node.set("status", json!("waiting"));
        node.set("needs", json!(true));
        update_run(conn, run, "waiting", None);
    }
    if changed {
        node.version += 1;
    }
    save_snapshot(db_path, &snapshot).map_err(|e| AgentError::Contract(e.to_string()))?;
    Ok(Some(snapshot))
}

pub fn cleanup_remote_sessions(db_path: &Path) {
    let Ok(conn) = open(db_path) else {
        return;
    };
    let Ok(mappings) = polv_store::list_remote_sessions(&conn) else {
        return;
    };
    let Some(cfg) = discover_config() else {
        return;
    };
    for mapping in mappings {
        if polv_agents::remote_session_exists(&cfg, &mapping.remote_session) {
            let _ = polv_agents::delete_remote_session(&cfg, &mapping.remote_session);
        }
    }
}

pub fn cleanup_remote_for_local_session(db_path: &Path, local_session: &str) {
    let Ok(conn) = open(db_path) else {
        return;
    };
    let Ok(mappings) = polv_store::list_remote_sessions(&conn) else {
        return;
    };
    let remote_ids: Vec<String> = mappings
        .into_iter()
        .filter(|m| m.local_session == local_session)
        .map(|m| m.remote_session)
        .collect();
    let Some(cfg) = discover_config() else {
        return;
    };
    for remote_id in remote_ids {
        if polv_agents::remote_session_exists(&cfg, &remote_id) {
            let _ = polv_agents::delete_remote_session(&cfg, &remote_id);
        }
    }
}

pub fn integrations_check() -> polv_agents::IntegrationStatus {
    polv_agents::integrations_check()
}

pub fn runtime_check() -> RuntimeInfo {
    polv_agents::runtime_info()
}

pub fn reconcile_sessions(db_path: &Path, session_id: Option<&str>) -> Result<Value, ApiError> {
    let mut snapshot = load_snapshot(db_path)?;
    let conn = open(db_path)?;
    let mut runs = list_open_runs(&conn).map_err(api_err)?;
    if let Some(id) = session_id {
        runs.retain(|r| r.local_session == id);
    }
    if runs.is_empty() {
        return serde_json::to_value(&snapshot).map_err(api_err);
    }
    let Some(cfg) = discover_config() else {
        let message =
            "OpenCode não encontrado neste dispositivo. Abra o OpenCode e tente novamente.";
        let mut changed = false;
        for run in runs.iter_mut() {
            update_run(&conn, run, "failed", Some(message));
            if let Some(node) = snapshot
                .nodes
                .iter_mut()
                .find(|n| n.id == run.local_session && n.kind == "session")
            {
                node.set("typing", json!(false));
                node.set("streamText", json!(""));
                node.set("error", json!(message));
                node.set("status", json!("failed"));
                node.version += 1;
                changed = true;
            }
        }
        if changed {
            save_snapshot(db_path, &snapshot).map_err(api_err)?;
        }
        return serde_json::to_value(&snapshot).map_err(api_err);
    };
    for mut run in runs {
        match reconcile_run(&conn, &cfg, db_path, &mut run) {
            Ok(Some(fresh)) => {
                snapshot = fresh;
            }
            Ok(None) => {}
            Err(AgentError::Expired(msg)) => {
                update_run(&conn, &mut run, "done", Some(&msg));
            }
            Err(err) => {
                let message = format!("Não foi possível concluir a resposta: {err}");
                let mut fresh = load_snapshot(db_path).map_err(api_err)?;
                if let Some(node) = fresh
                    .nodes
                    .iter_mut()
                    .find(|n| n.id == run.local_session && n.kind == "session")
                {
                    node.set("typing", json!(false));
                    node.set("streamText", json!(""));
                    node.set("error", json!(message));
                    node.set("status", json!("failed"));
                    node.version += 1;
                    snapshot = fresh;
                }
                update_run(&conn, &mut run, "failed", Some(&message));
            }
        }
    }
    serde_json::to_value(&snapshot).map_err(api_err)
}

fn prompt_with_recovery(
    conn: &Connection,
    cfg: &OpenCodeConfig,
    session: &Node,
    scope: &str,
    fp: &str,
    run: &mut RunRecord,
) -> Result<String, AgentError> {
    let remote_id = if run.remote_session.is_empty() {
        ensure_remote_session(conn, cfg, session, scope, fp)?
    } else {
        run.remote_session.clone()
    };
    match prompt(cfg, &remote_id, &run.message_id, &run.prompt) {
        Ok(()) => Ok(remote_id),
        Err(AgentError::Http { status: 404, .. }) => {
            let _ = delete_remote_mapping(conn, &session.id, scope);
            let fresh = ensure_remote_session(conn, cfg, session, scope, fp)?;
            prompt(cfg, &fresh, &run.message_id, &run.prompt)?;
            Ok(fresh)
        }
        Err(err) => Err(err),
    }
}

pub fn send_message(db_path: &Path, args: Value) -> Result<Value, ApiError> {
    let session_id = args.get("sessionId").and_then(|v| v.as_str()).unwrap_or("");
    let task_id = args
        .get("taskId")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty());
    let update_context = args
        .get("updateContext")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let text = args
        .get("text")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if session_id.is_empty() {
        return Err(ApiError::new("invalid", "Sessão obrigatória."));
    }
    if !update_context && text.is_empty() {
        return Err(ApiError::new("invalid", "Mensagem vazia."));
    }
    let mut snapshot = load_snapshot(db_path)?;
    let conn = open(db_path)?;
    let session = snapshot
        .node(session_id)
        .cloned()
        .ok_or_else(|| ApiError::new("not_found", "Sessão não encontrada."))?;
    if session.kind != "session" {
        return Err(ApiError::new("invalid", "Node não é uma sessão."));
    }
    let task = task_id
        .and_then(|id| snapshot.node(id).cloned())
        .filter(|n| n.kind == "task");
    if task_id.is_some() && task.is_none() {
        return Err(ApiError::new("not_found", "Task não encontrada."));
    }
    let active_ids = resolve_active_ids(&snapshot, &session, task.as_ref());
    let pairs: Vec<(String, i64)> = active_ids
        .iter()
        .filter_map(|id| snapshot.node(id).map(|n| (id.clone(), n.version)))
        .collect();
    let scope = scope_for(task_id);
    let fp = fingerprint(session_id, &scope, &pairs);
    let prompt_text = build_prompt(
        &snapshot,
        &session,
        task.as_ref(),
        &active_ids,
        &text,
        update_context,
    );
    let message_id = new_message_id();
    let pinned: BTreeMap<String, i64> = pairs.iter().cloned().collect();
    let pinned_value = serde_json::to_value(&pinned).map_err(api_err)?;

    let original_snapshot = if update_context {
        Some(snapshot.clone())
    } else {
        None
    };
    let node = node_mut(&mut snapshot, session_id)?;
    if !update_context {
        append_message(node, "user", &text);
        node.set("lastPrompt", json!(text));
    }
    node.set("lastPromptId", json!(message_id));
    node.set("snapshot", pinned_value);
    node.set("typing", json!(true));
    node.set("streamText", json!(""));
    node.set("error", Value::Null);
    node.set("cancelled", json!(false));
    node.set("status", json!("active"));
    node.set("pendingAsks", json!([]));
    if update_context {
        node.set(
            "contextNotice",
            json!("Contexto atualizado; nova sessão do agente iniciada"),
        );
    } else {
        node.set("contextNotice", Value::Null);
    }
    node.version += 1;
    save_snapshot(db_path, &snapshot).map_err(api_err)?;

    let mut run = RunRecord {
        local_session: session_id.to_string(),
        remote_session: String::new(),
        scope: scope.clone(),
        fingerprint: fp.clone(),
        message_id: message_id.clone(),
        prompt: prompt_text.clone(),
        status: "pending".into(),
        error: None,
        created_at: current_time_ms(),
        updated_at: current_time_ms(),
    };
    let cfg = match config_or_err() {
        Ok(c) => c,
        Err(err) => {
            if let Some(previous) = original_snapshot.clone() {
                snapshot = previous;
            }
            let node = node_mut(&mut snapshot, session_id)?;
            node.set("typing", json!(false));
            node.set("error", json!(err.message));
            node.set("status", json!("failed"));
            node.version += 1;
            update_run(&conn, &mut run, "failed", Some(&err.message));
            clear_node_asks_in_store(&conn, session_id, &[]);
            save_snapshot(db_path, &snapshot).map_err(api_err)?;
            return serde_json::to_value(&snapshot).map_err(api_err);
        }
    };
    match prompt_with_recovery(&conn, &cfg, &session, &scope, &fp, &mut run) {
        Ok(remote_id) => {
            run.remote_session = remote_id;
            update_run(&conn, &mut run, "pending", None);
        }
        Err(err) => {
            let message = err.to_string();
            if let Some(previous) = original_snapshot {
                snapshot = previous;
            }
            let node = node_mut(&mut snapshot, session_id)?;
            node.set("typing", json!(false));
            node.set("error", json!(message));
            node.set("status", json!("failed"));
            node.version += 1;
            update_run(&conn, &mut run, "failed", Some(&message));
            save_snapshot(db_path, &snapshot).map_err(api_err)?;
        }
    }
    serde_json::to_value(&snapshot).map_err(api_err)
}

pub fn queue_offline_message(db_path: &Path, args: Value) -> Result<Value, ApiError> {
    let session_id = args.get("sessionId").and_then(|v| v.as_str()).unwrap_or("");
    let task_id = args
        .get("taskId")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty());
    let text = args
        .get("text")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if session_id.is_empty() || text.is_empty() {
        return Err(ApiError::new("invalid", "Sessão e mensagem obrigatórias."));
    }
    let mut snapshot = load_snapshot(db_path)?;
    let conn = open(db_path)?;
    let session = snapshot
        .node(session_id)
        .cloned()
        .ok_or_else(|| ApiError::new("not_found", "Sessão não encontrada."))?;
    let task = task_id
        .and_then(|id| snapshot.node(id).cloned())
        .filter(|n| n.kind == "task");
    let active_ids = resolve_active_ids(&snapshot, &session, task.as_ref());
    let pairs: Vec<(String, i64)> = active_ids
        .iter()
        .filter_map(|id| snapshot.node(id).map(|n| (id.clone(), n.version)))
        .collect();
    let scope = scope_for(task_id);
    let fp = fingerprint(session_id, &scope, &pairs);
    let prompt_text = build_prompt(
        &snapshot,
        &session,
        task.as_ref(),
        &active_ids,
        &text,
        false,
    );
    let message_id = new_message_id();
    let pinned: BTreeMap<String, i64> = pairs.iter().cloned().collect();
    let node = node_mut(&mut snapshot, session_id)?;
    append_message(node, "user", &text);
    node.set("lastPrompt", json!(text));
    node.set("lastPromptId", json!(message_id));
    node.set("snapshot", serde_json::to_value(&pinned).map_err(api_err)?);
    node.set("typing", json!(false));
    node.set("streamText", json!(""));
    node.set(
        "error",
        json!("Você está offline. A mensagem foi salva; tente novamente quando voltar a conexão."),
    );
    node.set("cancelled", json!(false));
    node.set("status", json!("failed"));
    node.version += 1;
    save_snapshot(db_path, &snapshot).map_err(api_err)?;
    let mut run = RunRecord {
        local_session: session_id.to_string(),
        remote_session: String::new(),
        scope,
        fingerprint: fp,
        message_id,
        prompt: prompt_text,
        status: "failed".into(),
        error: Some("offline".into()),
        created_at: current_time_ms(),
        updated_at: current_time_ms(),
    };
    // keep queued prompt for retry; store as open run awaiting retry
    update_run(&conn, &mut run, "failed", Some("offline"));
    serde_json::to_value(&snapshot).map_err(api_err)
}

pub fn retry_message(db_path: &Path, args: Value) -> Result<Value, ApiError> {
    let session_id = args.get("sessionId").and_then(|v| v.as_str()).unwrap_or("");
    if session_id.is_empty() {
        return Err(ApiError::new("invalid", "Sessão obrigatória."));
    }
    let mut snapshot = load_snapshot(db_path)?;
    let conn = open(db_path)?;
    let session = snapshot
        .node(session_id)
        .cloned()
        .ok_or_else(|| ApiError::new("not_found", "Sessão não encontrada."))?;
    let mut run = match get_run(&conn, session_id).map_err(api_err)? {
        Some(run) if !run.message_id.is_empty() => run,
        _ => {
            let Some(last_prompt) = session.str_field("lastPrompt").map(str::to_string) else {
                return Err(ApiError::new(
                    "invalid",
                    "Nenhuma mensagem para tentar novamente.",
                ));
            };
            let message_id = session
                .str_field("lastPromptId")
                .map(str::to_string)
                .unwrap_or_else(new_message_id);
            let task_id = args
                .get("taskId")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty());
            let scope = scope_for(task_id);
            let fp = fingerprint(session_id, &scope, &[]);
            RunRecord {
                local_session: session_id.to_string(),
                remote_session: String::new(),
                scope,
                fingerprint: fp,
                message_id,
                prompt: last_prompt,
                status: "failed".into(),
                error: None,
                created_at: current_time_ms(),
                updated_at: current_time_ms(),
            }
        }
    };
    if run.remote_session.is_empty() {
        let Some(cfg) = discover_config() else {
            let msg =
                "OpenCode não encontrado neste dispositivo. Abra o OpenCode e tente novamente.";
            if let Some(node) = snapshot.nodes.iter_mut().find(|n| n.id == session_id) {
                node.set("typing", json!(false));
                node.set("error", json!(msg));
                node.set("status", json!("failed"));
                node.version += 1;
            }
            save_snapshot(db_path, &snapshot).map_err(api_err)?;
            return serde_json::to_value(&snapshot).map_err(api_err);
        };
        match ensure_remote_session(&conn, &cfg, &session, &run.scope, &run.fingerprint) {
            Ok(remote_id) => run.remote_session = remote_id,
            Err(err) => {
                let msg = err.to_string();
                if let Some(node) = snapshot.nodes.iter_mut().find(|n| n.id == session_id) {
                    node.set("typing", json!(false));
                    node.set("error", json!(msg));
                    node.set("status", json!("failed"));
                    node.version += 1;
                }
                update_run(&conn, &mut run, "failed", Some(&msg));
                save_snapshot(db_path, &snapshot).map_err(api_err)?;
                return serde_json::to_value(&snapshot).map_err(api_err);
            }
        }
    }
    if let Some(node) = snapshot.nodes.iter_mut().find(|n| n.id == session_id) {
        node.set("typing", json!(true));
        node.set("streamText", json!(""));
        node.set("error", Value::Null);
        node.set("cancelled", json!(false));
        node.set("status", json!("active"));
        node.set("pendingAsks", json!([]));
        node.version += 1;
    }
    save_snapshot(db_path, &snapshot).map_err(api_err)?;
    let Some(cfg) = discover_config() else {
        let msg = "OpenCode não encontrado neste dispositivo.";
        if let Some(node) = snapshot.nodes.iter_mut().find(|n| n.id == session_id) {
            node.set("typing", json!(false));
            node.set("error", json!(msg));
            node.set("status", json!("failed"));
        }
        return serde_json::to_value(&snapshot).map_err(api_err);
    };
    let scope = run.scope.clone();
    let fp = run.fingerprint.clone();
    match prompt_with_recovery(&conn, &cfg, &session, &scope, &fp, &mut run) {
        Ok(remote_id) => {
            run.remote_session = remote_id;
            update_run(&conn, &mut run, "pending", None)
        }
        Err(err) => {
            let msg = err.to_string();
            if let Some(node) = snapshot.nodes.iter_mut().find(|n| n.id == session_id) {
                node.set("typing", json!(false));
                node.set("error", json!(msg));
                node.set("status", json!("failed"));
                node.version += 1;
            }
            update_run(&conn, &mut run, "failed", Some(&msg));
            save_snapshot(db_path, &snapshot).map_err(api_err)?;
        }
    }
    serde_json::to_value(&snapshot).map_err(api_err)
}

pub fn cancel_message(db_path: &Path, args: Value) -> Result<Value, ApiError> {
    let session_id = args.get("sessionId").and_then(|v| v.as_str()).unwrap_or("");
    if session_id.is_empty() {
        return Err(ApiError::new("invalid", "Sessão obrigatória."));
    }
    let _guard = state_lock();
    let mut snapshot = load_snapshot(db_path)?;
    let conn = open(db_path)?;
    let run = get_run(&conn, session_id).map_err(api_err)?;
    let remote_id = run
        .as_ref()
        .map(|r| r.remote_session.clone())
        .unwrap_or_default();
    let node = node_mut(&mut snapshot, session_id)?;
    node.set("typing", json!(false));
    node.set("streamText", json!(""));
    node.set("cancelled", json!(true));
    node.set("error", Value::Null);
    node.set("status", json!("active"));
    node.version += 1;
    save_snapshot(db_path, &snapshot).map_err(api_err)?;
    if let Some(mut run) = run {
        update_run(&conn, &mut run, "cancelled", None);
    }
    if !remote_id.is_empty() {
        if let Some(cfg) = discover_config() {
            let _ = interrupt(&cfg, &remote_id);
            if let Ok(messages) = assistant_messages(&cfg, &remote_id) {
                let mut additions = Vec::new();
                for message in messages {
                    if upsert_remote_message(
                        &conn,
                        session_id,
                        &message.id,
                        "assistant",
                        &message.text,
                    )
                    .unwrap_or(false)
                    {
                        additions.push(message.text);
                    }
                }
                if !additions.is_empty() {
                    let mut latest = load_snapshot(db_path)?;
                    if let Some(node) = latest
                        .nodes
                        .iter_mut()
                        .find(|n| n.id == session_id && n.kind == "session")
                    {
                        for text in additions {
                            append_message(node, "assistant", &text);
                        }
                        node.version += 1;
                        snapshot = latest;
                        save_snapshot(db_path, &snapshot).map_err(api_err)?;
                    }
                }
            }
        }
    }
    serde_json::to_value(&snapshot).map_err(api_err)
}

fn current_remote_id(conn: &Connection, session_id: &str) -> Result<Option<String>, ApiError> {
    if let Ok(Some(run)) = get_run(conn, session_id) {
        if !run.remote_session.is_empty() {
            return Ok(Some(run.remote_session));
        }
    }
    Ok(get_latest_mapping(conn, session_id)
        .map_err(api_err)?
        .map(|m| m.remote_session))
}

pub fn permission_reply(db_path: &Path, args: Value) -> Result<Value, ApiError> {
    let session_id = args.get("sessionId").and_then(|v| v.as_str()).unwrap_or("");
    let request_id = args.get("requestId").and_then(|v| v.as_str()).unwrap_or("");
    let decision = args
        .get("decision")
        .and_then(|v| v.as_str())
        .unwrap_or("reject");
    if session_id.is_empty() || request_id.is_empty() {
        return Err(ApiError::new("invalid", "Sessão e pedido obrigatórios."));
    }
    if decision != "once" && decision != "reject" {
        return Err(ApiError::new(
            "invalid",
            "Decisão de permissão inválida: use once ou reject.",
        ));
    }
    let conn = open(db_path)?;
    let Some(cfg) = discover_config() else {
        return Err(ApiError::new(
            "opencode_not_found",
            "OpenCode não encontrado neste dispositivo.",
        ));
    };
    let remote_id = current_remote_id(&conn, session_id)?
        .ok_or_else(|| ApiError::new("not_found", "Sessão remota não encontrada."))?;
    let answer = reply_permission(&cfg, &remote_id, request_id, decision);
    let mut expired = false;
    match answer {
        Ok(()) => {}
        Err(AgentError::Expired(_)) => expired = true,
        Err(err) => return Err(api_err(err)),
    }
    let mut snapshot;
    {
        let _guard = state_lock();
        snapshot = load_snapshot(db_path)?;
        let node = node_mut(&mut snapshot, session_id)?;
        let mut asks: Vec<PendingAsk> = node
            .get("pendingAsks")
            .cloned()
            .and_then(|v| serde_json::from_value(v).ok())
            .unwrap_or_default();
        asks.retain(|a| !(a.kind == "permission" && a.id == request_id));
        set_pending_asks(node, &asks);
        if expired {
            node.set("expiredAsk", json!(request_id));
            node.set(
                "status",
                json!(if asks.is_empty() { "active" } else { "waiting" }),
            );
            node.set("typing", json!(false));
        } else {
            node.set("expiredAsk", Value::Null);
            node.set("typing", json!(true));
            node.set("error", Value::Null);
            node.set("status", json!("active"));
        }
        node.version += 1;
        save_snapshot(db_path, &snapshot).map_err(api_err)?;
        if let Some(mut run) = get_run(&conn, session_id).map_err(api_err)? {
            update_run(
                &conn,
                &mut run,
                if expired { "done" } else { "pending" },
                None,
            );
        }
    }
    if expired {
        if let Some(mut run) = get_run(&conn, session_id).map_err(api_err)? {
            if let Ok(Some(fresh)) = reconcile_run(&conn, &cfg, db_path, &mut run) {
                snapshot = fresh;
            }
        }
    }
    serde_json::to_value(&snapshot).map_err(api_err)
}

pub fn form_reply(db_path: &Path, args: Value) -> Result<Value, ApiError> {
    let session_id = args.get("sessionId").and_then(|v| v.as_str()).unwrap_or("");
    let form_id = args.get("formId").and_then(|v| v.as_str()).unwrap_or("");
    let answer = args.get("answer").cloned().unwrap_or_else(|| json!({}));
    if session_id.is_empty() || form_id.is_empty() {
        return Err(ApiError::new(
            "invalid",
            "Sessão e formulário obrigatórios.",
        ));
    }
    let conn = open(db_path)?;
    let Some(cfg) = discover_config() else {
        return Err(ApiError::new(
            "opencode_not_found",
            "OpenCode não encontrado neste dispositivo.",
        ));
    };
    let remote_id = current_remote_id(&conn, session_id)?
        .ok_or_else(|| ApiError::new("not_found", "Sessão remota não encontrada."))?;
    let result = reply_form(&cfg, &remote_id, form_id, answer);
    let mut expired = false;
    match result {
        Ok(()) => {}
        Err(AgentError::Expired(_)) => expired = true,
        Err(err) => return Err(api_err(err)),
    }
    let mut snapshot;
    {
        let _guard = state_lock();
        snapshot = load_snapshot(db_path)?;
        let node = node_mut(&mut snapshot, session_id)?;
        let mut asks: Vec<PendingAsk> = node
            .get("pendingAsks")
            .cloned()
            .and_then(|v| serde_json::from_value(v).ok())
            .unwrap_or_default();
        asks.retain(|a| !(a.kind == "form" && a.id == form_id));
        set_pending_asks(node, &asks);
        if expired {
            node.set("expiredAsk", json!(form_id));
            node.set(
                "status",
                json!(if asks.is_empty() { "active" } else { "waiting" }),
            );
            node.set("typing", json!(false));
        } else {
            node.set("expiredAsk", Value::Null);
            node.set("typing", json!(true));
            node.set("error", Value::Null);
            node.set("status", json!("active"));
        }
        node.version += 1;
        save_snapshot(db_path, &snapshot).map_err(api_err)?;
        if let Some(mut run) = get_run(&conn, session_id).map_err(api_err)? {
            update_run(
                &conn,
                &mut run,
                if expired { "done" } else { "pending" },
                None,
            );
        }
    }
    if expired {
        if let Some(mut run) = get_run(&conn, session_id).map_err(api_err)? {
            if let Ok(Some(fresh)) = reconcile_run(&conn, &cfg, db_path, &mut run) {
                snapshot = fresh;
            }
        }
    }
    serde_json::to_value(&snapshot).map_err(api_err)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn active_context_for_task_excludes_other_tasks_and_respects_excluded() {
        let snapshot = polv_core::example_snapshot();
        let session = snapshot.node("session-checkout").unwrap().clone();
        let task_checkout = snapshot.node("task-checkout").unwrap().clone();
        let task_resumo = snapshot.node("task-resumo").unwrap().clone();
        let active = resolve_active_ids(&snapshot, &session, Some(&task_checkout));
        assert!(active.contains(&"doc-prd".to_string()));
        assert!(active.contains(&"note-research".to_string()));
        let pairs: Vec<(String, i64)> = active
            .iter()
            .map(|id| (id.clone(), snapshot.node(id).unwrap().version))
            .collect();
        let prompt = build_prompt(
            &snapshot,
            &session,
            Some(&task_checkout),
            &active,
            "Pergunta de teste",
            false,
        );
        assert!(prompt.contains("Checkout em uma etapa"));
        assert!(prompt.contains("PRD · Checkout em uma etapa"));
        assert!(prompt.contains("Pergunta de teste"));
        assert!(!prompt.contains("Resumo do pedido com frete"));
        assert!(!prompt.contains("Mostrar o total com frete"));
        assert!(!prompt.contains("Contratos de webhook"));

        let fp_checkout = fingerprint("session-checkout", "task:task-checkout", &pairs);
        let active_resumo = resolve_active_ids(&snapshot, &session, Some(&task_resumo));
        let pairs_resumo: Vec<(String, i64)> = active_resumo
            .iter()
            .map(|id| (id.clone(), snapshot.node(id).unwrap().version))
            .collect();
        let fp_resumo = fingerprint("session-checkout", "task:task-resumo", &pairs_resumo);
        let fp_standalone = fingerprint("session-checkout", "standalone", &pairs);
        assert_ne!(fp_checkout, fp_resumo);
        assert_ne!(fp_checkout, fp_standalone);

        let mut excluded_session = session.clone();
        excluded_session.set("excludedContext", json!(["note-research"]));
        let active_excluded =
            resolve_active_ids(&snapshot, &excluded_session, Some(&task_checkout));
        assert!(!active_excluded.contains(&"note-research".to_string()));
        let prompt_excluded = build_prompt(
            &snapshot,
            &excluded_session,
            Some(&task_checkout),
            &active_excluded,
            "Sem a nota",
            false,
        );
        assert!(!prompt_excluded.contains("Só descobri o valor do frete"));
        assert!(prompt_excluded.contains("PRD · Checkout em uma etapa"));
    }

    #[test]
    fn permission_reply_accepts_only_once_or_reject() {
        let path =
            std::env::temp_dir().join(format!("polv-session-test-{}.sqlite", std::process::id()));
        for decision in ["always", "allow", ""] {
            let err = permission_reply(
                &path,
                json!({
                    "sessionId": "session-checkout",
                    "requestId": "perm_1",
                    "decision": decision
                }),
            )
            .unwrap_err();
            assert_eq!(err.code, "invalid");
        }
    }

    #[test]
    fn fingerprint_changes_when_active_version_changes() {
        let pairs = vec![("note-research".to_string(), 1_i64)];
        let first = fingerprint("session-1", "standalone", &pairs);
        let second = fingerprint(
            "session-1",
            "standalone",
            &[("note-research".to_string(), 2)],
        );
        assert_ne!(first, second);
        assert_eq!(first.len(), 16);
    }
}
