use crate::{read_stdin, split_csv_pub as split_csv, CliError, CliResult, Ctx};
use clap::Subcommand;
use serde_json::{json, Map, Value};
use std::path::PathBuf;
use std::time::{Duration, Instant};

#[derive(Subcommand, Debug)]
pub enum FactoryAction {
    /// Lista fábricas registradas
    List,
    /// Detalha uma fábrica
    Show { factory: String },
    /// Registra uma pasta de fábrica existente
    Register {
        #[arg(long)]
        path: String,
    },
    /// Cria uma nova fábrica OFS mínima
    Create {
        #[arg(long)]
        name: String,
    },
    /// Remove vínculo de uma fábrica (não apaga arquivos)
    Unregister { factory: String },
    /// Arquivos OFS da fábrica
    Files {
        #[command(subcommand)]
        action: FactoryFilesAction,
    },
    /// Execuções da Fábrica
    Run {
        #[command(subcommand)]
        action: FactoryRunAction,
    },
    /// Gates humanos
    Gate {
        #[command(subcommand)]
        action: FactoryGateAction,
    },
    /// Métricas reais das execuções
    Metrics {
        #[arg(long)]
        factory: Option<String>,
        #[arg(long)]
        line: Option<String>,
        #[arg(long)]
        from_ms: Option<i64>,
        #[arg(long)]
        to_ms: Option<i64>,
    },
    /// Eventos da Fábrica desde um id
    Events {
        #[arg(long, default_value_t = 0)]
        since_id: i64,
        #[arg(long, default_value_t = 200)]
        limit: i64,
    },
}

#[derive(Subcommand, Debug)]
pub enum FactoryFilesAction {
    List {
        factory: String,
    },
    Read {
        factory: String,
        path: String,
    },
    Write {
        factory: String,
        path: String,
        #[arg(long)]
        expected_version: String,
        #[arg(long)]
        content: Option<String>,
        #[arg(long)]
        file: Option<PathBuf>,
        #[arg(long)]
        stdin: bool,
    },
}

#[derive(Subcommand, Debug)]
pub enum FactoryRunAction {
    Start {
        factory: String,
        #[arg(long)]
        line: Option<String>,
        #[arg(long)]
        prompt: String,
        #[arg(long)]
        stage: Option<String>,
        #[arg(long)]
        instance_node: Option<String>,
        #[arg(long)]
        board: Option<String>,
        #[arg(long)]
        task: Option<String>,
        #[arg(long)]
        context_ids: Option<String>,
        #[arg(long)]
        wait: bool,
        #[arg(long, default_value_t = 300)]
        timeout_secs: u64,
    },
    List {
        #[arg(long)]
        factory: Option<String>,
        #[arg(long, default_value_t = 40)]
        limit: i64,
    },
    Show {
        run: String,
    },
    Wait {
        run: String,
        #[arg(long, default_value_t = 300)]
        timeout_secs: u64,
    },
    Cancel {
        run: String,
    },
    Retry {
        run: String,
    },
}

#[derive(Subcommand, Debug)]
pub enum FactoryGateAction {
    List {
        #[arg(long)]
        factory: Option<String>,
    },
    Answer {
        gate: String,
        #[arg(long)]
        answer: String,
        #[arg(long)]
        run: Option<String>,
    },
}

pub fn wait_for_run(ctx: &Ctx, run_id: &str, timeout_secs: u64) -> CliResult<Value> {
    polv_service::factory_runtime::ensure_engine(&ctx.db);
    let started = Instant::now();
    let timeout = Duration::from_secs(timeout_secs.max(1));
    loop {
        let mut detail = ctx.dispatch_read("factory_run_get", json!({"runId": run_id}))?;
        let status = detail
            .get("run")
            .and_then(|r| r.get("status"))
            .and_then(|s| s.as_str())
            .unwrap_or("");
        if matches!(
            status,
            "succeeded" | "failed" | "cancelled" | "waiting_gate"
        ) {
            if let Some(obj) = detail.as_object_mut() {
                obj.insert("timedOut".into(), json!(false));
            }
            return Ok(detail);
        }
        if started.elapsed() >= timeout {
            if let Some(obj) = detail.as_object_mut() {
                obj.insert("timedOut".into(), json!(true));
            }
            return Ok(detail);
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

pub fn run_factory(ctx: &Ctx, action: FactoryAction) -> CliResult<Value> {
    match action {
        FactoryAction::List => ctx.dispatch_read("factory_list", json!({})),
        FactoryAction::Show { factory } => {
            ctx.dispatch_read("factory_detail", json!({"factoryId": factory}))
        }
        FactoryAction::Register { path } => {
            ctx.ensure_writable()?;
            ctx.deny_scoped("Registrar fábrica")?;
            ctx.dispatch_mut("factory_register", json!({"path": path}), None)
        }
        FactoryAction::Create { name } => {
            ctx.ensure_writable()?;
            ctx.deny_scoped("Criar fábrica")?;
            ctx.dispatch_mut("factory_create", json!({"name": name}), None)
        }
        FactoryAction::Unregister { factory } => {
            ctx.require_yes("remover vínculo com a fábrica")?;
            ctx.deny_scoped("Remover vínculo de fábrica")?;
            ctx.dispatch_mut(
                "factory_unregister",
                json!({"factoryId": factory}),
                Some(&factory),
            )
        }
        FactoryAction::Files { action } => match action {
            FactoryFilesAction::List { factory } => {
                ctx.dispatch_read("factory_files_list", json!({"factoryId": factory}))
            }
            FactoryFilesAction::Read { factory, path } => ctx.dispatch_read(
                "factory_file_read",
                json!({"factoryId": factory, "path": path}),
            ),
            FactoryFilesAction::Write {
                factory,
                path,
                expected_version,
                content,
                file,
                stdin,
            } => {
                ctx.ensure_writable()?;
                ctx.deny_scoped("Gravar arquivo OFS")?;
                let content = if let Some(content) = content {
                    content
                } else if let Some(file) = file {
                    std::fs::read_to_string(file)?
                } else if stdin {
                    read_stdin()?
                } else {
                    return Err(CliError::invalid("Informe --content, --file ou --stdin."));
                };
                ctx.dispatch_mut(
                    "factory_file_write",
                    json!({
                        "factoryId": factory,
                        "path": path,
                        "content": content,
                        "expectedVersion": expected_version,
                    }),
                    Some(&path),
                )
            }
        },
        FactoryAction::Run { action } => match action {
            FactoryRunAction::Start {
                factory,
                line,
                prompt,
                stage,
                instance_node,
                board,
                task,
                context_ids,
                wait,
                timeout_secs,
            } => {
                ctx.ensure_writable()?;
                ctx.deny_scoped("Iniciar execução da Fábrica")?;
                let mut args = Map::new();
                args.insert("factoryId".into(), json!(factory));
                if let Some(line) = line {
                    args.insert("lineId".into(), json!(line));
                }
                args.insert("prompt".into(), json!(prompt));
                if let Some(stage) = stage {
                    args.insert("stage".into(), json!(stage));
                }
                if let Some(instance_node) = instance_node {
                    args.insert("instanceNodeId".into(), json!(instance_node));
                }
                if let Some(board) = board {
                    args.insert("boardId".into(), json!(board));
                }
                if let Some(task) = task {
                    args.insert("taskNodeId".into(), json!(task));
                }
                if let Some(context_ids) = context_ids {
                    args.insert("contextNodeIds".into(), json!(split_csv(&context_ids)));
                }
                let result = ctx.dispatch_mut("factory_run_start", Value::Object(args), None)?;
                if ctx.dry_run {
                    return Ok(result);
                }
                let run_id = result
                    .get("run")
                    .and_then(|r| r.get("id"))
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| CliError::new("service", "Resposta sem run.id."))?
                    .to_string();
                if wait {
                    wait_for_run(ctx, &run_id, timeout_secs)
                } else {
                    Ok(result)
                }
            }
            FactoryRunAction::List { factory, limit } => ctx.dispatch_read(
                "factory_runs_list",
                json!({"factoryId": factory, "limit": limit}),
            ),
            FactoryRunAction::Show { run } => {
                ctx.dispatch_read("factory_run_get", json!({"runId": run}))
            }
            FactoryRunAction::Wait { run, timeout_secs } => wait_for_run(ctx, &run, timeout_secs),
            FactoryRunAction::Cancel { run } => {
                ctx.require_yes("cancelar execução da Fábrica")?;
                ctx.deny_scoped("Cancelar execução da Fábrica")?;
                ctx.dispatch_mut("factory_run_cancel", json!({"runId": run}), Some(&run))
            }
            FactoryRunAction::Retry { run } => {
                ctx.ensure_writable()?;
                ctx.deny_scoped("Repetir execução da Fábrica")?;
                ctx.dispatch_mut("factory_run_retry", json!({"runId": run}), Some(&run))
            }
        },
        FactoryAction::Gate { action } => match action {
            FactoryGateAction::List { factory } => {
                let value = ctx.dispatch_read(
                    "factory_runs_list",
                    json!({"factoryId": factory, "limit": 1}),
                )?;
                Ok(json!({
                    "pendingGates": value.get("pendingGates").cloned().unwrap_or_else(|| json!([])),
                }))
            }
            FactoryGateAction::Answer { gate, answer, run } => {
                ctx.require_yes("responder gate da Fábrica")?;
                ctx.deny_scoped("Responder gate da Fábrica")?;
                if let Some(run_id) = &run {
                    let detail = ctx.dispatch_read("factory_run_get", json!({"runId": run_id}))?;
                    let exists = detail
                        .get("gates")
                        .and_then(|g| g.as_array())
                        .map(|gates| {
                            gates.iter().any(|item| {
                                item.get("id").and_then(|v| v.as_str()) == Some(gate.as_str())
                            })
                        })
                        .unwrap_or(false);
                    if !exists {
                        return Err(CliError::not_found(format!(
                            "Gate “{gate}” não pertence à execução “{run_id}”."
                        )));
                    }
                }
                ctx.dispatch_mut(
                    "factory_gate_answer",
                    json!({"gateId": gate, "answer": answer}),
                    Some(&gate),
                )
            }
        },
        FactoryAction::Metrics {
            factory,
            line,
            from_ms,
            to_ms,
        } => ctx.dispatch_read(
            "factory_metrics",
            json!({
                "factoryId": factory,
                "lineId": line,
                "fromMs": from_ms,
                "toMs": to_ms,
            }),
        ),
        FactoryAction::Events { since_id, limit } => ctx.dispatch_read(
            "factory_events_since",
            json!({"sinceId": since_id, "limit": limit}),
        ),
    }
}
