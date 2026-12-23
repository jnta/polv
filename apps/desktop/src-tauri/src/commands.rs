use crate::{dispatch, ApiError, AppState};
use serde_json::Value;
use tauri::State;

macro_rules! command {
    ($name:ident) => {
        #[tauri::command(async)]
        pub fn $name(state: State<'_, AppState>, args: Option<Value>) -> Result<Value, ApiError> {
            dispatch(
                &state.db_path,
                stringify!($name),
                args.unwrap_or_else(|| Value::Object(Default::default())),
            )
        }
    };
}

command!(workspace_load);
command!(workspace_update_name);
command!(workspace_set_onboarded);
command!(workspace_load_example);
command!(workspace_create_board);
command!(workspace_update_board);
command!(workspace_first_note);
command!(workspace_reset);
command!(workspace_export);
command!(workspace_import);
command!(workspace_set_preference);
command!(workspace_delete_board);
command!(workspace_delete_node);
command!(workspace_move_nodes);
command!(workspace_create_node);
command!(workspace_update_node);
command!(workspace_create_edge);
command!(workspace_delete_edge);
command!(workspace_create_context);
command!(workspace_move_deliverable);
command!(workspace_search);
command!(workspace_create_session);
command!(runtime_check);
command!(integrations_check);
command!(session_reconcile);
command!(session_send);
command!(session_queue_message);
command!(session_retry);
command!(session_cancel);
command!(session_permission_reply);
command!(session_form_reply);
command!(factory_list);
command!(factory_register);
command!(factory_create);
command!(factory_detail);
command!(factory_unregister);
command!(factory_files_list);
command!(factory_file_read);
command!(factory_file_write);
command!(factory_open_folder);
command!(factory_run_start);
command!(factory_runs_list);
command!(factory_run_get);
command!(factory_run_cancel);
command!(factory_run_retry);
command!(factory_gate_answer);
command!(factory_reconcile);
command!(factory_metrics);
command!(factory_events_since);
