use polv_core::{add_first_note, create_board, CoreError};
use polv_store::{default_db_path, load_snapshot, update_snapshot, StoreError};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

pub mod commands;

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

pub struct AppState {
    pub db_path: PathBuf,
}

impl AppState {
    pub fn new() -> Self {
        AppState {
            db_path: default_db_path(),
        }
    }
    pub fn with_path(path: PathBuf) -> Self {
        AppState { db_path: path }
    }
}

impl Default for AppState {
    fn default() -> Self {
        Self::new()
    }
}

pub fn dispatch(db_path: &Path, command: &str, args: Value) -> Result<Value, ApiError> {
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
            let snap = update_snapshot(db_path, |s| {
                *s = polv_core::example_snapshot();
                Ok(())
            })?;
            Ok(serde_json::to_value(snap).map_err(|e| ApiError::new("json", e.to_string()))?)
        }
        "workspace_create_board" => {
            let name = args.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let template = args
                .get("template")
                .and_then(|v| v.as_str())
                .unwrap_or("blank");
            let mut created = String::new();
            let snap = update_snapshot(db_path, |s| {
                created = create_board(s, name, template)?;
                s.onboarded = true;
                Ok(())
            })?;
            Ok(json!({ "snapshot": snap, "boardId": created }))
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
        "workspace_reset" => {
            let snap = polv_store::reset_snapshot(db_path)?;
            Ok(serde_json::to_value(snap).map_err(|e| ApiError::new("json", e.to_string()))?)
        }
        _ => Err(ApiError::new(
            "unknown_command",
            format!("Comando desconhecido: {command}"),
        )),
    }
}

pub fn run() {
    let state = AppState::new();
    tauri::Builder::default()
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            commands::workspace_load,
            commands::workspace_update_name,
            commands::workspace_set_onboarded,
            commands::workspace_load_example,
            commands::workspace_create_board,
            commands::workspace_first_note,
            commands::workspace_reset,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar Polv");
}
