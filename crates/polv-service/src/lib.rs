use polv_core::{add_first_note, create_board, update_board, CoreError};
use polv_store::{load_snapshot, update_snapshot, StoreError};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::Path;

pub mod factory;
pub mod factory_runtime;
pub mod session;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApiError {
    pub code: String,
    pub message: String,
}

impl ApiError {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        ApiError {
            code: code.to_string(),
            message: message.into(),
        }
    }
}

impl From<CoreError> for ApiError {
    fn from(e: CoreError) -> Self {
        let code = match e {
            CoreError::Invalid(_) => "invalid",
            CoreError::NotFound(_) => "not_found",
            CoreError::Json(_) => "json",
        };
        ApiError::new(code, e.to_string())
    }
}

impl From<StoreError> for ApiError {
    fn from(e: StoreError) -> Self {
        match e {
            StoreError::Core(c) => c.into(),
            other => ApiError::new("store", other.to_string()),
        }
    }
}

pub fn dispatch_raw(db_path: &Path, command: &str, args: Value) -> Result<Value, ApiError> {
    match command {
        "workspace_load" => {
            let snap = load_snapshot(db_path)?;
            Ok(serde_json::to_value(snap).map_err(|e| ApiError::new("json", e.to_string()))?)
        }
        "workspace_update_name" => {
            let name = args
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .chars()
                .take(40)
                .collect::<String>();
            let clean = if name.is_empty() {
                polv_core::WORKSPACE_DEFAULT_NAME.to_string()
            } else {
                name
            };
            let snap = update_snapshot(db_path, |s| {
                s.workspace_name = clean;
                Ok(())
            })?;
            Ok(serde_json::to_value(snap).map_err(|e| ApiError::new("json", e.to_string()))?)
        }
        "workspace_set_onboarded" => {
            let value = args.get("value").and_then(|v| v.as_bool()).unwrap_or(true);
            let snap = update_snapshot(db_path, |s| {
                s.onboarded = value;
                Ok(())
            })?;
            Ok(serde_json::to_value(snap).map_err(|e| ApiError::new("json", e.to_string()))?)
        }
        "workspace_load_example" => {
            session::cleanup_remote_sessions(db_path);
            factory_runtime::cleanup_all_sessions(db_path);
            let snap = update_snapshot(db_path, |s| {
                *s = polv_core::example_snapshot();
                Ok(())
            })?;
            polv_store::clear_agent_state(db_path)?;
            Ok(serde_json::to_value(snap).map_err(|e| ApiError::new("json", e.to_string()))?)
        }
        "workspace_create_board" => {
            let name = args.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let color = args
                .get("color")
                .and_then(|v| v.as_str())
                .filter(|v| !v.is_empty())
                .unwrap_or("mauve");
            let icon = args
                .get("icon")
                .and_then(|v| v.as_str())
                .filter(|v| !v.is_empty())
                .unwrap_or("layers");
            let mut created = String::new();
            let snap = update_snapshot(db_path, |s| {
                created = create_board(s, name, color, icon)?;
                s.onboarded = true;
                Ok(())
            })?;
            Ok(json!({ "snapshot": snap, "boardId": created }))
        }
        "workspace_update_board" => {
            let id = args.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let patch = args.get("patch").cloned().unwrap_or(serde_json::json!({}));
            let snap = update_snapshot(db_path, |s| {
                update_board(s, id, &patch)?;
                Ok(())
            })?;
            Ok(serde_json::to_value(snap).map_err(|e| ApiError::new("json", e.to_string()))?)
        }
        "workspace_first_note" => {
            let board_id = args.get("boardId").and_then(|v| v.as_str()).unwrap_or("");
            let mut node_id = String::new();
            let snap = update_snapshot(db_path, |s| {
                node_id = add_first_note(s, board_id)?;
                Ok(())
            })?;
            Ok(json!({ "snapshot": snap, "nodeId": node_id }))
        }
        "runtime_check" => Ok(json!(session::runtime_check())),
        "integrations_check" => Ok(json!(session::integrations_check())),
        "session_reconcile" => {
            let session_id = args.get("sessionId").and_then(|v| v.as_str());
            session::reconcile_sessions(db_path, session_id)
        }
        "session_send" => session::send_message(db_path, args),
        "session_queue_message" => session::queue_offline_message(db_path, args),
        "session_retry" => session::retry_message(db_path, args),
        "session_cancel" => session::cancel_message(db_path, args),
        "session_permission_reply" => session::permission_reply(db_path, args),
        "session_form_reply" => session::form_reply(db_path, args),
        "workspace_search" => {
            let query = args.get("query").and_then(|v| v.as_str()).unwrap_or("");
            let conn = polv_store::open(db_path).map_err(ApiError::from)?;
            let ids = polv_store::search_node_ids(&conn, query).map_err(ApiError::from)?;
            Ok(json!({ "ids": ids }))
        }
        "workspace_export" => {
            let snap = load_snapshot(db_path)?;
            let export = polv_core::export_snapshot(&snap);
            Ok(serde_json::to_value(export).map_err(|e| ApiError::new("json", e.to_string()))?)
        }
        "workspace_import" => {
            let data = args.get("data").cloned().unwrap_or(serde_json::Value::Null);
            let imported = polv_core::import_workspace(&data)?;
            session::cleanup_remote_sessions(db_path);
            polv_store::save_snapshot(db_path, &imported)?;
            polv_store::clear_agent_state(db_path)?;
            Ok(serde_json::to_value(imported).map_err(|e| ApiError::new("json", e.to_string()))?)
        }
        "workspace_reset" => {
            session::cleanup_remote_sessions(db_path);
            factory_runtime::cleanup_all_sessions(db_path);
            let snap = polv_store::reset_snapshot(db_path)?;
            Ok(serde_json::to_value(snap).map_err(|e| ApiError::new("json", e.to_string()))?)
        }
        "workspace_set_preference" => {
            let key = args.get("key").and_then(|v| v.as_str()).unwrap_or("");
            let value = args.get("value").and_then(|v| v.as_str()).unwrap_or("");
            if key.is_empty() {
                return Err(ApiError::new("invalid", "Preferência inválida."));
            }
            let snap = update_snapshot(db_path, |s| {
                s.preferences.insert(key.to_string(), value.to_string());
                Ok(())
            })?;
            Ok(serde_json::to_value(snap).map_err(|e| ApiError::new("json", e.to_string()))?)
        }
        "workspace_delete_board" => {
            let board_id = args.get("boardId").and_then(|v| v.as_str()).unwrap_or("");
            let snap = update_snapshot(db_path, |s| {
                polv_core::delete_board(s, board_id)?;
                Ok(())
            })?;
            Ok(serde_json::to_value(snap).map_err(|e| ApiError::new("json", e.to_string()))?)
        }
        "workspace_delete_node" => {
            let id = args.get("id").and_then(|v| v.as_str()).unwrap_or("");
            session::cleanup_remote_for_local_session(db_path, id);
            let snap = update_snapshot(db_path, |s| {
                polv_core::delete_node(s, id)?;
                Ok(())
            })?;
            polv_store::clear_session_agent_state(db_path, id)?;
            Ok(serde_json::to_value(snap).map_err(|e| ApiError::new("json", e.to_string()))?)
        }
        "workspace_move_nodes" => {
            let moves: Vec<(String, f64, f64)> = args
                .get("moves")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|m| {
                            let id = m.get("id")?.as_str()?.to_string();
                            let x = m.get("x")?.as_f64()?;
                            let y = m.get("y")?.as_f64()?;
                            Some((id, x, y))
                        })
                        .collect()
                })
                .unwrap_or_default();
            let snap = update_snapshot(db_path, |s| {
                polv_core::move_nodes(s, &moves)?;
                Ok(())
            })?;
            Ok(serde_json::to_value(snap).map_err(|e| ApiError::new("json", e.to_string()))?)
        }
        "workspace_create_node" => {
            let kind = args.get("kind").and_then(|v| v.as_str()).unwrap_or("note");
            let board = args.get("board").and_then(|v| v.as_str()).unwrap_or("");
            let phase = args.get("phase").and_then(|v| v.as_str());
            let title = args
                .get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("Novo node");
            let rect = [
                args.get("x").and_then(|v| v.as_f64()).unwrap_or(60.0),
                args.get("y").and_then(|v| v.as_f64()).unwrap_or(160.0),
                args.get("w").and_then(|v| v.as_f64()).unwrap_or(240.0),
                args.get("h").and_then(|v| v.as_f64()).unwrap_or(180.0),
            ];
            let mut node_id = String::new();
            let snap = update_snapshot(db_path, |s| {
                node_id = polv_core::create_node_at(s, kind, board, phase, title, rect)?;
                let node = s
                    .node_mut(&node_id)
                    .ok_or_else(|| polv_core::CoreError::NotFound(node_id.clone()))?;
                match kind {
                    "note" => {
                        node.set("text", serde_json::json!("Escreva uma observação…"));
                        node.set("source", serde_json::json!("Você"));
                        node.tags = vec!["nota".into()];
                    }
                    "list" => {
                        node.set(
                            "items",
                            serde_json::json!([
                                {"id": polv_core::gen_id("li"), "nodeId": null, "text": "Primeiro item", "checked": false}
                            ]),
                        );
                        node.tags = vec!["lista".into()];
                    }
                    "kanban" => {
                        node.set(
                            "columns",
                            serde_json::json!([
                                {"id": polv_core::gen_id("col"), "title": "A fazer", "refs": []},
                                {"id": polv_core::gen_id("col"), "title": "Em andamento", "refs": []},
                                {"id": polv_core::gen_id("col"), "title": "Concluído", "refs": []}
                            ]),
                        );
                        node.tags = vec!["kanban".into()];
                    }
                    "factory" => {
                        for key in [
                            "factoryId",
                            "lineId",
                            "defaultPrompt",
                            "contextNodeIds",
                            "startStage",
                            "automations",
                        ] {
                            if let Some(value) = args.get(key) {
                                if !value.is_null() {
                                    node.set(key, value.clone());
                                }
                            }
                        }
                        node.tags = vec!["fábrica".into()];
                    }
                    _ => {}
                }
                node.tokens = polv_core::estimate_tokens(node);
                Ok(())
            })?;
            Ok(json!({ "snapshot": snap, "nodeId": node_id }))
        }
        "workspace_create_session" => {
            let board = args.get("board").and_then(|v| v.as_str()).unwrap_or("");
            let phase = args.get("phase").and_then(|v| v.as_str());
            let title = args.get("title").and_then(|v| v.as_str()).unwrap_or("");
            let context: Vec<String> = args
                .get("context")
                .cloned()
                .map(serde_json::from_value)
                .transpose()
                .map_err(|e| ApiError::new("invalid", format!("Contexto inválido: {e}")))?
                .unwrap_or_default();
            let x = args.get("x").and_then(|v| v.as_f64()).unwrap_or(24.0);
            let y = args.get("y").and_then(|v| v.as_f64()).unwrap_or(130.0);
            let model = args.get("model").and_then(|v| v.as_str());
            let model_provider = args.get("modelProvider").and_then(|v| v.as_str());
            let model_variant = args.get("modelVariant").and_then(|v| v.as_str());
            let mut node_id = String::new();
            let snap = update_snapshot(db_path, |s| {
                node_id = polv_core::create_session(s, board, phase, title, &context, x, y)?;
                if let Some(node) = s.nodes.iter_mut().find(|n| n.id == node_id) {
                    if let Some(m) = model.filter(|s| !s.is_empty()) {
                        node.set("model", json!(m));
                    }
                    if let Some(p) = model_provider.filter(|s| !s.is_empty()) {
                        node.set("modelProvider", json!(p));
                    }
                    if let Some(v) = model_variant.filter(|s| !s.is_empty()) {
                        node.set("modelVariant", json!(v));
                    }
                }
                Ok(())
            })?;
            Ok(json!({ "snapshot": snap, "nodeId": node_id }))
        }
        "workspace_update_node" => {
            let id = args.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let patch = args.get("patch").cloned().unwrap_or(serde_json::json!({}));
            let bump = args
                .get("bumpVersion")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let snap = update_snapshot(db_path, |s| {
                polv_core::update_node(s, id, &patch, bump)?;
                Ok(())
            })?;
            Ok(serde_json::to_value(snap).map_err(|e| ApiError::new("json", e.to_string()))?)
        }
        "workspace_create_edge" => {
            let from = args.get("from").and_then(|v| v.as_str()).unwrap_or("");
            let to = args.get("to").and_then(|v| v.as_str()).unwrap_or("");
            let kind = args
                .get("kind")
                .and_then(|v| v.as_str())
                .unwrap_or("related");
            let scope = args.get("scope").and_then(|v| v.as_str());
            let mut edge_id = String::new();
            let snap = update_snapshot(db_path, |s| {
                edge_id = polv_core::create_edge(s, from, to, kind, scope)?;
                Ok(())
            })?;
            Ok(json!({ "snapshot": snap, "edgeId": edge_id }))
        }
        "workspace_delete_edge" => {
            let id = args.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let snap = update_snapshot(db_path, |s| {
                polv_core::delete_edge(s, id)?;
                Ok(())
            })?;
            Ok(serde_json::to_value(snap).map_err(|e| ApiError::new("json", e.to_string()))?)
        }
        "workspace_move_deliverable" => {
            let node_id = args.get("nodeId").and_then(|v| v.as_str()).unwrap_or("");
            let phase_id = args.get("phaseId").and_then(|v| v.as_str()).unwrap_or("");
            let snap = update_snapshot(db_path, |s| {
                polv_core::move_deliverable(s, node_id, phase_id)?;
                Ok(())
            })?;
            Ok(serde_json::to_value(snap).map_err(|e| ApiError::new("json", e.to_string()))?)
        }
        "workspace_create_context" => {
            let ids: Vec<String> = args
                .get("ids")
                .and_then(|v| v.as_array())
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_str().map(str::to_string))
                        .collect()
                })
                .unwrap_or_default();
            let scope = args.get("scope").and_then(|v| v.as_str()).unwrap_or("");
            let x = args.get("x").and_then(|v| v.as_f64()).unwrap_or(80.0);
            let y = args.get("y").and_then(|v| v.as_f64()).unwrap_or(160.0);
            let mut node_id = String::new();
            let snap = update_snapshot(db_path, |s| {
                node_id = polv_core::create_context_from_selection(s, &ids, scope, x, y)?;
                Ok(())
            })?;
            Ok(json!({ "snapshot": snap, "nodeId": node_id }))
        }
        "factory_list" => factory::list(db_path),
        "factory_register" => factory::register(db_path, &args),
        "factory_create" => factory::create(db_path, &args),
        "factory_detail" => factory::detail(db_path, &args),
        "factory_unregister" => factory::unregister(db_path, &args),
        "factory_files_list" => factory::files_list(db_path, &args),
        "factory_file_read" => factory::file_read(db_path, &args),
        "factory_file_write" => factory::file_write(db_path, &args),
        "factory_open_folder" => factory::open_folder(db_path, &args),
        "factory_run_start" => factory_runtime::run_start(db_path, &args),
        "factory_runs_list" => factory_runtime::runs_list(db_path, &args),
        "factory_run_get" => factory_runtime::run_get(db_path, &args),
        "factory_run_cancel" => factory_runtime::run_cancel(db_path, &args),
        "factory_run_retry" => factory_runtime::run_retry(db_path, &args),
        "factory_gate_answer" => factory_runtime::gate_answer(db_path, &args),
        "factory_reconcile" => factory_runtime::reconcile(db_path, &args),
        "factory_metrics" => factory_runtime::metrics(db_path, &args),
        "factory_events_since" => factory_runtime::events_since(db_path, &args),
        _ => Err(ApiError::new(
            "unknown_command",
            format!("Comando desconhecido: {command}"),
        )),
    }
}

fn is_mutating_command(command: &str) -> bool {
    matches!(
        command,
        "workspace_update_name"
            | "workspace_set_onboarded"
            | "workspace_load_example"
            | "workspace_create_board"
            | "workspace_update_board"
            | "workspace_first_note"
            | "workspace_reset"
            | "workspace_import"
            | "workspace_set_preference"
            | "workspace_delete_board"
            | "workspace_delete_node"
            | "workspace_move_nodes"
            | "workspace_create_node"
            | "workspace_update_node"
            | "workspace_create_edge"
            | "workspace_delete_edge"
            | "workspace_create_context"
            | "workspace_move_deliverable"
            | "workspace_create_session"
            | "session_send"
            | "session_queue_message"
            | "session_retry"
            | "session_cancel"
            | "session_permission_reply"
            | "session_form_reply"
            | "factory_register"
            | "factory_create"
            | "factory_unregister"
            | "factory_file_write"
            | "factory_run_start"
            | "factory_run_cancel"
            | "factory_run_retry"
            | "factory_gate_answer"
    )
}

/// Executa um comando de aplicação e registra auditoria para mutações.
/// Adaptadores de linha de comando/HTTP/MCP que já registram o próprio ator
/// devem chamar `dispatch_raw` para evitar eventos duplicados.
pub fn dispatch(db_path: &Path, command: &str, args: Value) -> Result<Value, ApiError> {
    let mutating = is_mutating_command(command);
    let result = dispatch_raw(db_path, command, args.clone());
    if mutating {
        let actor = std::env::var("POLV_ACTOR")
            .ok()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "app".into());
        let target = result
            .as_ref()
            .ok()
            .and_then(|value| {
                ["boardId", "nodeId", "edgeId", "runId"]
                    .iter()
                    .find_map(|key| value.get(*key).and_then(|v| v.as_str()).map(str::to_string))
            })
            .or_else(|| {
                [
                    "id",
                    "boardId",
                    "nodeId",
                    "edgeId",
                    "runId",
                    "factoryId",
                    "key",
                ]
                .iter()
                .find_map(|key| args.get(*key).and_then(|v| v.as_str()).map(str::to_string))
            });
        match &result {
            Ok(_) => {
                let _ = polv_store::append_audit_event(
                    db_path,
                    &actor,
                    command,
                    target.as_deref(),
                    "ok",
                    &json!({"source": "service"}),
                );
            }
            Err(err) => {
                let _ = polv_store::append_audit_event(
                    db_path,
                    &actor,
                    command,
                    target.as_deref(),
                    "error",
                    &json!({"source": "service", "error": {"code": err.code, "message": err.message}}),
                );
            }
        }
    }
    result
}
