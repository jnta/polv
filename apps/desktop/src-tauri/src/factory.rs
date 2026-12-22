use crate::ApiError;
use polv_core::gen_id;
use polv_factory::{create_factory, inspect_factory, FactoryView};
use polv_store::{
    current_time_ms, find_factory_by_path, get_factory, list_factories, save_factory,
    FactoryRegistration, StoreError,
};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

fn store_err(err: StoreError) -> ApiError {
    err.into()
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
    if !path.is_dir() {
        return Err(ApiError::new(
            "invalid",
            format!("pasta não encontrada: {}", path.display()),
        ));
    }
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

pub fn unregister(db_path: &Path, args: &Value) -> Result<Value, ApiError> {
    let id = args.get("factoryId").and_then(|v| v.as_str()).unwrap_or("");
    if id.is_empty() {
        return Err(ApiError::new("invalid", "fábrica obrigatória"));
    }
    let conn = polv_store::open(db_path).map_err(store_err)?;
    polv_store::delete_factory(&conn, id).map_err(store_err)?;
    Ok(json!({ "ok": true }))
}
