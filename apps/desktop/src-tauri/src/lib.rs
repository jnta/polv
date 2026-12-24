use polv_store::default_db_path;
use std::path::PathBuf;

pub mod commands;
pub use polv_service::{factory, factory_runtime, ApiError};

pub use polv_service::dispatch;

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

pub fn run() {
    let state = AppState::new();
    let engine_db = state.db_path.clone();
    factory_runtime::ensure_engine(&engine_db);
    tauri::Builder::default()
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            commands::workspace_load,
            commands::workspace_update_name,
            commands::workspace_set_onboarded,
            commands::workspace_load_example,
            commands::workspace_create_board,
            commands::workspace_update_board,
            commands::workspace_first_note,
            commands::workspace_reset,
            commands::workspace_export,
            commands::workspace_import,
            commands::workspace_set_preference,
            commands::workspace_delete_board,
            commands::workspace_delete_node,
            commands::workspace_move_nodes,
            commands::workspace_create_node,
            commands::workspace_update_node,
            commands::workspace_create_edge,
            commands::workspace_delete_edge,
            commands::workspace_create_context,
            commands::workspace_move_deliverable,
            commands::workspace_search,
            commands::workspace_create_session,
            commands::runtime_check,
            commands::integrations_check,
            commands::session_reconcile,
            commands::session_send,
            commands::session_queue_message,
            commands::session_retry,
            commands::session_cancel,
            commands::session_permission_reply,
            commands::session_form_reply,
            commands::factory_list,
            commands::factory_register,
            commands::factory_create,
            commands::factory_detail,
            commands::factory_unregister,
            commands::factory_files_list,
            commands::factory_file_read,
            commands::factory_file_write,
            commands::factory_open_folder,
            commands::factory_run_start,
            commands::factory_runs_list,
            commands::factory_run_get,
            commands::factory_run_cancel,
            commands::factory_run_retry,
            commands::factory_gate_answer,
            commands::factory_reconcile,
            commands::factory_metrics,
            commands::factory_events_since,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar Polv");
}
