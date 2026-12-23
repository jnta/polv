use crate::ApiError;
use polv_core::gen_id;
use polv_factory::{
    create_factory, inspect_factory, list_factory_files, read_factory_file, validate_factory_root,
    write_factory_file, FactoryView, FileError,
};
use polv_store::{
    current_time_ms, find_factory_by_path, get_factory, list_factories, save_factory,
    FactoryRegistration, StoreError,
};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

fn store_err(err: StoreError) -> ApiError {
    err.into()
}

fn file_err(err: FileError) -> ApiError {
    ApiError::new(err.code(), err.to_string())
}

fn expand_path(raw: &str) -> PathBuf {
    let trimmed = raw.trim();
    if let Some(rest) = trimmed.strip_prefix("~/") {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home).join(rest);
        }
    }
    if trimmed == "~" {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home);
        }
    }
    PathBuf::from(trimmed)
}

fn registration_json(reg: &FactoryRegistration) -> Value {
    json!({
        "id": reg.id,
        "name": reg.name,
        "path": reg.path,
        "createdAt": reg.created_at,
        "updatedAt": reg.updated_at,
    })
}

fn overview_for(reg: &FactoryRegistration) -> Value {
    match inspect_factory(Path::new(&reg.path)) {
        Ok(view) => {
            let mut errors = view
                .diagnostics
                .iter()
                .filter(|i| i.severity == "error")
                .count();
            let mut warnings = view
                .diagnostics
                .iter()
                .filter(|i| i.severity == "warning")
                .count();
            let mut line_valid = true;
            for line in &view.lines {
                errors += line
                    .diagnostics
                    .iter()
                    .filter(|i| i.severity == "error")
                    .count();
                warnings += line
                    .diagnostics
                    .iter()
                    .filter(|i| i.severity == "warning")
                    .count();
                if !line.valid {
                    line_valid = false;
                }
            }
            json!({
                "id": reg.id,
                "name": view.name,
                "path": reg.path,
                "updatedAt": reg.updated_at,
                "exists": true,
                "kind": view.kind,
                "lineCount": view.lines.len(),
                "valid": errors == 0 && line_valid && !view.lines.is_empty(),
                "errorCount": errors,
                "warningCount": warnings,
            })
        }
        Err(err) => json!({
            "id": reg.id,
            "name": reg.name,
            "path": reg.path,
            "updatedAt": reg.updated_at,
            "exists": false,
            "kind": null,
            "lineCount": 0,
            "valid": false,
            "errorCount": 1,
            "warningCount": 0,
            "error": err.to_string(),
        }),
    }
}

fn upsert_registration(
    db_path: &Path,
    path: &Path,
    view: &FactoryView,
) -> Result<FactoryRegistration, ApiError> {
    let canonical = path
        .canonicalize()
        .map_err(|e| ApiError::new("invalid", format!("caminho inválido: {e}")))?;
    let path_str = canonical.to_string_lossy().to_string();
    let conn = polv_store::open(db_path).map_err(store_err)?;
    let existing = find_factory_by_path(&conn, &path_str).map_err(store_err)?;
    let now = current_time_ms();
    let reg = match existing {
        Some(mut reg) => {
            reg.name = view.name.clone();
            reg.updated_at = now;
            reg
        }
        None => FactoryRegistration {
            id: gen_id("factory"),
            name: view.name.clone(),
            path: path_str,
            created_at: now,
            updated_at: now,
        },
    };
    save_factory(&conn, &reg).map_err(store_err)?;
    Ok(reg)
}

pub fn list(db_path: &Path) -> Result<Value, ApiError> {
    let conn = polv_store::open(db_path).map_err(store_err)?;
    let regs = list_factories(&conn).map_err(store_err)?;
    let items: Vec<Value> = regs.iter().map(overview_for).collect();
    Ok(json!({ "factories": items }))
}

pub fn register(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    let raw = args
        .get("path")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();
    if raw.is_empty() {
        return Err(ApiError::new(
            "invalid",
            "informe o caminho de uma pasta de fábrica",
        ));
    }
    let path = expand_path(raw);
    let meta = match std::fs::symlink_metadata(&path) {
        Ok(meta) => meta,
        Err(_) => {
            return Err(ApiError::new(
                "invalid",
                format!("pasta não encontrada: {}", path.display()),
            ))
        }
    };
    if meta.file_type().is_symlink() {
        return Err(ApiError::new(
            "path_not_allowed",
            "a pasta registrada não pode ser um link simbólico",
        ));
    }
    if !meta.is_dir() {
        return Err(ApiError::new(
            "invalid",
            format!("pasta não encontrada: {}", path.display()),
        ));
    }
    validate_factory_root(&path).map_err(file_err)?;
    let view = inspect_factory(&path).map_err(|e| ApiError::new("invalid", e.to_string()))?;
    let reg = upsert_registration(db_path, &path, &view)?;
    Ok(json!({
        "registration": registration_json(&reg),
        "view": view,
        "overview": overview_for(&reg),
    }))
}

pub fn create(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    let name = args
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();
    if name.is_empty() {
        return Err(ApiError::new("invalid", "dê um nome à fábrica"));
    }
    let path = create_factory(name).map_err(|e| ApiError::new("invalid", e.to_string()))?;
    let view = inspect_factory(&path).map_err(|e| ApiError::new("invalid", e.to_string()))?;
    let reg = upsert_registration(db_path, &path, &view)?;
    Ok(json!({
        "registration": registration_json(&reg),
        "view": view,
        "overview": overview_for(&reg),
    }))
}

pub fn detail(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    let id = args.get("factoryId").and_then(|v| v.as_str()).unwrap_or("");
    if id.is_empty() {
        return Err(ApiError::new("invalid", "fábrica obrigatória"));
    }
    let conn = polv_store::open(db_path).map_err(store_err)?;
    let reg = get_factory(&conn, id)
        .map_err(store_err)?
        .ok_or_else(|| ApiError::new("not_found", "fábrica não registrada"))?;
    let path = PathBuf::from(&reg.path);
    match std::fs::symlink_metadata(&path) {
        Ok(meta) if meta.file_type().is_symlink() => {
            return Err(ApiError::new(
                "path_not_allowed",
                "a raiz da fábrica não pode ser um link simbólico",
            ));
        }
        Ok(meta) if !meta.is_dir() => {
            return Err(ApiError::new(
                "invalid",
                "a raiz da fábrica deve ser um diretório",
            ));
        }
        Ok(_) => {
            validate_factory_root(&path).map_err(file_err)?;
        }
        Err(_) => {}
    }
    match inspect_factory(&path) {
        Ok(view) => {
            if view.name != reg.name {
                polv_store::touch_factory(&conn, &reg.id, &view.name).map_err(store_err)?;
            }
            let mut updated = reg.clone();
            updated.name = view.name.clone();
            Ok(json!({
                "registration": registration_json(&updated),
                "exists": true,
                "view": view,
                "overview": overview_for(&updated),
            }))
        }
        Err(err) => Ok(json!({
            "registration": registration_json(&reg),
            "exists": false,
            "view": Value::Null,
            "overview": overview_for(&reg),
            "error": err.to_string(),
        })),
    }
}

fn factory_arg(args: &Value, key: &str, message: &str) -> Result<String, ApiError> {
    let value = args
        .get(key)
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if value.is_empty() {
        return Err(ApiError::new("invalid", message));
    }
    Ok(value)
}

fn registered_factory(
    db_path: &Path,
    factory_id: &str,
) -> Result<polv_store::FactoryRegistration, ApiError> {
    let conn = polv_store::open(db_path).map_err(store_err)?;
    get_factory(&conn, factory_id)
        .map_err(store_err)?
        .ok_or_else(|| ApiError::new("not_found", "fábrica não registrada"))
}

fn detail_payload(reg: &polv_store::FactoryRegistration, view: FactoryView) -> Value {
    json!({
        "registration": registration_json(reg),
        "exists": true,
        "view": view,
        "overview": overview_for(reg),
    })
}

pub fn files_list(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    let factory_id = factory_arg(args, "factoryId", "fábrica obrigatória")?;
    let reg = registered_factory(db_path, &factory_id)?;
    let files = list_factory_files(Path::new(&reg.path)).map_err(file_err)?;
    Ok(json!({
        "factory": registration_json(&reg),
        "files": files,
    }))
}

pub fn file_read(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    let factory_id = factory_arg(args, "factoryId", "fábrica obrigatória")?;
    let path = factory_arg(args, "path", "caminho do arquivo obrigatório")?;
    let reg = registered_factory(db_path, &factory_id)?;
    let file = read_factory_file(Path::new(&reg.path), &path).map_err(file_err)?;
    serde_json::to_value(file).map_err(|e| ApiError::new("json", e.to_string()))
}

pub fn file_write(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    let factory_id = factory_arg(args, "factoryId", "fábrica obrigatória")?;
    let path = factory_arg(args, "path", "caminho do arquivo obrigatório")?;
    let content = args
        .get("content")
        .and_then(|v| v.as_str())
        .ok_or_else(|| ApiError::new("invalid", "conteúdo obrigatório"))?
        .to_string();
    let expected_version = factory_arg(args, "expectedVersion", "versão esperada obrigatória")?;
    let conn = polv_store::open(db_path).map_err(store_err)?;
    let outcome = polv_store::immediate_transaction(&conn, |conn| -> Result<Value, ApiError> {
        let reg = get_factory(conn, &factory_id)
            .map_err(store_err)?
            .ok_or_else(|| ApiError::new("not_found", "fábrica não registrada"))?;
        let written = write_factory_file(Path::new(&reg.path), &path, &content, &expected_version)
            .map_err(file_err)?;
        let mut updated = reg.clone();
        if written.view.name != updated.name {
            polv_store::touch_factory(conn, &updated.id, &written.view.name).map_err(store_err)?;
            updated.name = written.view.name.clone();
            updated.updated_at = polv_store::current_time_ms();
        }
        let detail = detail_payload(&updated, written.view);
        Ok(json!({
            "path": written.path,
            "displayPath": written.display_path,
            "version": written.version,
            "detail": detail,
        }))
    })?;
    Ok(outcome)
}

pub fn open_folder(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    let factory_id = factory_arg(args, "factoryId", "fábrica obrigatória")?;
    let reg = registered_factory(db_path, &factory_id)?;
    let raw = PathBuf::from(&reg.path);
    let meta = match std::fs::symlink_metadata(&raw) {
        Ok(meta) => meta,
        Err(_) => {
            return Err(ApiError::new(
                "not_found",
                "pasta da fábrica não encontrada",
            ))
        }
    };
    if meta.file_type().is_symlink() {
        return Err(ApiError::new(
            "path_not_allowed",
            "a raiz da fábrica não pode ser um link simbólico",
        ));
    }
    if !meta.is_dir() {
        return Err(ApiError::new(
            "invalid",
            "o caminho registrado não é um diretório",
        ));
    }
    let canonical = raw
        .canonicalize()
        .map_err(|_| ApiError::new("not_found", "pasta da fábrica não encontrada"))?;
    validate_factory_root(&canonical).map_err(file_err)?;
    launch_folder_opener(&canonical)?;
    Ok(json!({ "path": canonical.to_string_lossy().to_string() }))
}

fn launch_folder_opener(path: &Path) -> Result<(), ApiError> {
    #[cfg(target_os = "macos")]
    let program = "open";
    #[cfg(target_os = "windows")]
    let program = "explorer";
    #[cfg(all(unix, not(target_os = "macos")))]
    let program = "xdg-open";
    let mut command = std::process::Command::new(program);
    command
        .arg(path)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null());
    command.spawn().map(|_| ()).map_err(|err| {
        ApiError::new(
            "opener_unavailable",
            format!("não foi possível abrir o gerenciador de arquivos: {err}"),
        )
    })
}

pub fn unregister(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    let id = args.get("factoryId").and_then(|v| v.as_str()).unwrap_or("");
    if id.is_empty() {
        return Err(ApiError::new("invalid", "fábrica obrigatória"));
    }
    let conn = polv_store::open(db_path).map_err(store_err)?;
    polv_store::delete_factory(&conn, id).map_err(store_err)?;
    Ok(json!({ "ok": true }))
}
