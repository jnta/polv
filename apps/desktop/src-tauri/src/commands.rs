use crate::{dispatch, ApiError, AppState};
use serde_json::Value;
use tauri::State;

macro_rules! command {
    ($name:ident) => {
        #[tauri::command]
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
command!(workspace_first_note);
command!(workspace_reset);
