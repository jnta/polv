//! Adaptador OpenCode local (API v2) para sessões, prompts, permissões, formulários e uso.

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::time::Duration;

#[derive(Debug, thiserror::Error)]
pub enum AgentError {
    #[error("OpenCode não encontrado neste dispositivo: {0}")]
    NotFound(String),
    #[error("OpenCode retornou HTTP {status}: {message}")]
    Http { status: u16, message: String },
    #[error("falha de rede com o OpenCode: {0}")]
    Network(String),
    #[error("contrato inválido do OpenCode: {0}")]
    Contract(String),
    #[error("pedido expirado no OpenCode: {0}")]
    Expired(String),
}

pub type AgentResult<T> = Result<T, AgentError>;

#[derive(Clone, Debug)]
pub struct OpenCodeConfig {
    pub url: String,
    pub password: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeOption {
    pub id: String,
    pub agent: String,
    pub model: String,
    pub available: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub provider_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub variant: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeInfo {
    pub options: Vec<RuntimeOption>,
    pub opencode_available: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub opencode_version: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct IntegrationStatus {
    pub harnesses: Vec<HarnessStatus>,
    pub usage: Option<Value>,
    pub usage_error: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct HarnessStatus {
    pub id: String,
    pub name: String,
    pub mark: String,
    pub connected: bool,
    pub detail: String,
    pub models: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PendingAskField {
    pub key: String,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub required: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub options: Option<Vec<AskOption>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default: Option<Value>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AskOption {
    pub value: String,
    pub label: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PendingAsk {
    pub id: String,
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub action: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resources: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fields: Option<Vec<PendingAskField>>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RemoteMessage {
    pub id: String,
    pub text: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RemoteSession {
    pub id: String,
    pub directory: String,
    pub permissions: Vec<Value>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct UsageData {
    pub limits: Option<Value>,
    pub stats: Option<Value>,
}

pub fn app_data_root() -> PathBuf {
    let base = std::env::var("XDG_DATA_HOME")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            let home = std::env::var("HOME").unwrap_or_else(|_| ".".into());
            PathBuf::from(home).join(".local").join("share")
        });
    base
}

pub fn sandbox_dir(hash: &str) -> PathBuf {
    if let Ok(root) = std::env::var("POLV_AGENT_SANDBOX_ROOT") {
        if !root.trim().is_empty() {
            return PathBuf::from(root).join(hash);
        }
    }
    app_data_root().join("agent-sandboxes").join(hash)
}

fn env_value(name: &str) -> Option<String> {
    std::env::var(name)
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
}

fn service_state_path() -> PathBuf {
    let state_base = std::env::var("XDG_STATE_HOME")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            let home = std::env::var("HOME").unwrap_or_else(|_| ".".into());
            PathBuf::from(home).join(".local").join("state")
        });
    state_base.join("opencode").join("service.json")
}

fn read_service_file(path: &std::path::Path) -> Option<OpenCodeConfig> {
    let raw = std::fs::read_to_string(path).ok()?;
    let value = serde_json::from_str::<Value>(&raw).ok()?;
    if let Some(pid) = value.get("pid").and_then(|v| v.as_u64()) {
        #[cfg(target_os = "linux")]
        if pid > 0 && !std::path::Path::new(&format!("/proc/{pid}")).exists() {
            return None;
        }
    }
    let url = value.get("url").and_then(|v| v.as_str())?.trim();
    let password = value.get("password").and_then(|v| v.as_str())?.trim();
    if url.is_empty() || password.is_empty() {
        return None;
    }
    Some(OpenCodeConfig {
        url: url.trim_end_matches('/').to_string(),
        password: password.to_string(),
    })
}

fn find_opencode_binary() -> Option<PathBuf> {
    if let Some(bin) = env_value("POLV_OPENCODE_BIN") {
        let path = PathBuf::from(bin);
        return path.is_file().then_some(path);
    }
    if let Some(raw_path) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&raw_path) {
            let candidate = dir.join("opencode");
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    let mut candidates = Vec::new();
    if let Ok(home) = std::env::var("HOME") {
        let home = PathBuf::from(home);
        candidates.push(home.join(".local/share/mise/shims/opencode"));
        candidates.push(home.join(".local/bin/opencode"));
        candidates.push(home.join(".opencode/bin/opencode"));
    }
    candidates.push(PathBuf::from("/usr/local/bin/opencode"));
    candidates.push(PathBuf::from("/usr/bin/opencode"));
    candidates.into_iter().find(|path| path.is_file())
}

fn start_opencode_service(binary: &std::path::Path, state_file: &std::path::Path) -> bool {
    use std::process::{Command, Stdio};
    let Ok(mut child) = Command::new(binary)
        .args(["service", "start"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
    else {
        return false;
    };
    let deadline = std::time::Instant::now() + Duration::from_secs(3);
    loop {
        if read_service_file(state_file).is_some() {
            return true;
        }
        match child.try_wait() {
            Ok(Some(_)) => return read_service_file(state_file).is_some(),
            Ok(None) => {
                if std::time::Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    return read_service_file(state_file).is_some();
                }
                std::thread::sleep(Duration::from_millis(40));
            }
            Err(_) => {
                let _ = child.kill();
                return read_service_file(state_file).is_some();
            }
        }
    }
}

fn systemd_unit_configured(unit: &str) -> bool {
    if env_value("POLV_OPENCODE_SYSTEMD_UNIT").is_some() {
        return true;
    }
    let config_base = std::env::var("XDG_CONFIG_HOME")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            let home = std::env::var("HOME").unwrap_or_else(|_| ".".into());
            PathBuf::from(home).join(".config")
        });
    config_base.join("systemd/user").join(unit).is_file()
}

#[cfg(target_os = "linux")]
fn start_systemd_opencode_service(unit: &str, state_file: &std::path::Path) -> bool {
    use std::process::{Command, Stdio};
    let Ok(status) = Command::new("systemctl")
        .args(["--user", "start", "--no-block", unit])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
    else {
        return false;
    };
    if !status.success() {
        return false;
    }
    let deadline = std::time::Instant::now() + Duration::from_secs(10);
    while std::time::Instant::now() < deadline {
        if let Some(cfg) = read_service_file(state_file) {
            let info_ok = request(&cfg, "GET", "/api/info", None, 1).is_ok();
            if info_ok {
                if let Ok(models) = request(&cfg, "GET", "/api/model", None, 2) {
                    let has_chat_model = models
                        .get("data")
                        .and_then(|v| v.as_array())
                        .map(|items| {
                            items.iter().any(|item| {
                                item.get("type").and_then(|v| v.as_str()) == Some("chat")
                                    && item.get("enabled").and_then(|v| v.as_bool()) != Some(false)
                            })
                        })
                        .unwrap_or(false);
                    if has_chat_model {
                        return true;
                    }
                }
            }
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    false
}

#[cfg(not(target_os = "linux"))]
fn start_systemd_opencode_service(_unit: &str, _state_file: &std::path::Path) -> bool {
    false
}

pub fn discover_config() -> Option<OpenCodeConfig> {
    let url_env = env_value("POLV_OPENCODE_URL");
    let pwd_env = env_value("POLV_OPENCODE_PASSWORD");
    if let (Some(url), Some(password)) = (url_env.clone(), pwd_env.clone()) {
        return Some(OpenCodeConfig {
            url: url.trim_end_matches('/').to_string(),
            password,
        });
    }
    let service_override = env_value("POLV_OPENCODE_SERVICE_FILE");
    let state_file = service_override
        .as_deref()
        .map(PathBuf::from)
        .unwrap_or_else(service_state_path);
    if let Some(file_cfg) = read_service_file(&state_file) {
        return Some(OpenCodeConfig {
            url: url_env.unwrap_or_else(|| file_cfg.url.trim_end_matches('/').to_string()),
            password: pwd_env.unwrap_or(file_cfg.password),
        });
    }
    let autostart_disabled = env_value("POLV_OPENCODE_AUTOSTART")
        .map(|v| {
            matches!(
                v.to_ascii_lowercase().as_str(),
                "0" | "false" | "off" | "no"
            )
        })
        .unwrap_or(false);
    if service_override.is_none() && url_env.is_none() && pwd_env.is_none() && !autostart_disabled {
        let unit =
            env_value("POLV_OPENCODE_SYSTEMD_UNIT").unwrap_or_else(|| "opencode.service".into());
        let systemd_disabled = matches!(
            unit.to_ascii_lowercase().as_str(),
            "0" | "false" | "off" | "no"
        );
        if !systemd_disabled
            && systemd_unit_configured(&unit)
            && start_systemd_opencode_service(&unit, &state_file)
        {
            if let Some(file_cfg) = read_service_file(&state_file) {
                return Some(file_cfg);
            }
        }
        if let Some(binary) = find_opencode_binary() {
            if start_opencode_service(&binary, &state_file) {
                if let Some(file_cfg) = read_service_file(&state_file) {
                    return Some(file_cfg);
                }
            }
        }
    }
    None
}

fn auth_header(password: &str) -> String {
    let raw = format!("opencode:{password}");
    format!(
        "Basic {}",
        base64::engine::general_purpose::STANDARD.encode(raw)
    )
}

fn agent_with_timeout(seconds: u64) -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(2))
        .timeout_read(Duration::from_secs(seconds))
        .timeout_write(Duration::from_secs(10))
        .build()
}

fn error_message(status: u16, body: &str) -> String {
    if let Ok(value) = serde_json::from_str::<Value>(body) {
        if let Some(msg) = value.get("message").and_then(|v| v.as_str()) {
            return msg.to_string();
        }
        if let Some(err) = value.get("error").and_then(|v| v.as_str()) {
            return err.to_string();
        }
        if let Some(name) = value.get("name").and_then(|v| v.as_str()) {
            return name.to_string();
        }
    }
    if body.trim().is_empty() {
        format!("status {status}")
    } else {
        body.chars().take(240).collect()
    }
}

fn request(
    cfg: &OpenCodeConfig,
    method: &str,
    path: &str,
    body: Option<&Value>,
    timeout_seconds: u64,
) -> AgentResult<Value> {
    let url = format!("{}{}", cfg.url.trim_end_matches('/'), path);
    let agent = agent_with_timeout(timeout_seconds);
    let auth = auth_header(&cfg.password);
    let req = match method {
        "GET" => agent.get(&url),
        "POST" => agent.post(&url),
        "DELETE" => agent.delete(&url),
        "PATCH" => agent.patch(&url),
        _ => return Err(AgentError::Contract(format!("método inválido {method}"))),
    };
    let req = req
        .set("Authorization", &auth)
        .set("Accept", "application/json");
    let result = match (method, body) {
        ("POST", Some(payload)) => req.send_json(payload.clone()),
        ("PATCH", Some(payload)) => req.send_json(payload.clone()),
        ("POST", None) => req.send_string(""),
        ("PATCH", None) => req.send_string(""),
        _ => req.call(),
    };
    match result {
        Ok(resp) => {
            let status = resp.status();
            if status == 204 {
                return Ok(Value::Null);
            }
            let text = resp.into_string().unwrap_or_default();
            if text.trim().is_empty() {
                return Ok(Value::Null);
            }
            serde_json::from_str(&text)
                .map_err(|e| AgentError::Contract(format!("resposta não-JSON ({e})")))
        }
        Err(ureq::Error::Status(status, resp)) => {
            let text = resp.into_string().unwrap_or_default();
            Err(AgentError::Http {
                status,
                message: error_message(status, &text),
            })
        }
        Err(ureq::Error::Transport(err)) => Err(AgentError::Network(err.to_string())),
    }
}

pub fn runtime_info() -> RuntimeInfo {
    let Some(cfg) = discover_config() else {
        return unavailable_runtime_info("Serviço local do OpenCode não encontrado.");
    };
    let info = match request(&cfg, "GET", "/api/info", None, 4) {
        Ok(value) => value,
        Err(err) => {
            return unavailable_runtime_info(&err.to_string());
        }
    };
    let version = info
        .get("version")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if version.is_empty() {
        return unavailable_runtime_info("OpenCode sem versão em /api/info.");
    }
    let models = match request(&cfg, "GET", "/api/model", None, 8) {
        Ok(value) => value,
        Err(err) => return unavailable_runtime_info(&err.to_string()),
    };
    if let Err(err) = request(&cfg, "GET", "/api/session", None, 8) {
        return unavailable_runtime_info(&err.to_string());
    }
    let mut options: Vec<RuntimeOption> = Vec::new();
    if let Some(items) = models.get("data").and_then(|v| v.as_array()) {
        for item in items {
            if item.get("type").and_then(|v| v.as_str()) != Some("chat") {
                continue;
            }
            if item.get("enabled").and_then(|v| v.as_bool()) == Some(false) {
                continue;
            }
            let model_id = item
                .get("modelID")
                .or_else(|| item.get("id"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let provider_id = item
                .get("providerID")
                .and_then(|v| v.as_str())
                .unwrap_or("opencode");
            if model_id.is_empty() {
                continue;
            }
            let name = item
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or(model_id)
                .to_string();
            let variant = item
                .get("experimental")
                .and_then(|v| v.get("defaultVariant"))
                .and_then(|v| v.as_str())
                .map(str::to_string);
            options.push(RuntimeOption {
                id: format!("opencode:{provider_id}/{model_id}"),
                agent: "OpenCode".into(),
                model: name,
                available: true,
                provider_id: Some(provider_id.to_string()),
                model_id: Some(model_id.to_string()),
                variant,
            });
        }
    }
    if options.is_empty() {
        return unavailable_runtime_info("OpenCode sem modelos de chat disponíveis.");
    }
    options.push(RuntimeOption {
        id: "claude:default".into(),
        agent: "Claude Code".into(),
        model: "Modelo padrão".into(),
        available: false,
        provider_id: None,
        model_id: None,
        variant: None,
    });
    options.push(RuntimeOption {
        id: "codex:default".into(),
        agent: "Codex".into(),
        model: "Modelo padrão".into(),
        available: false,
        provider_id: None,
        model_id: None,
        variant: None,
    });
    RuntimeInfo {
        options,
        opencode_available: true,
        opencode_version: Some(version),
        detail: None,
    }
}

fn unavailable_runtime_info(detail: &str) -> RuntimeInfo {
    RuntimeInfo {
        options: vec![
            RuntimeOption {
                id: "opencode:default".into(),
                agent: "OpenCode".into(),
                model: "não encontrado".into(),
                available: false,
                provider_id: None,
                model_id: None,
                variant: None,
            },
            RuntimeOption {
                id: "claude:default".into(),
                agent: "Claude Code".into(),
                model: "não encontrado".into(),
                available: false,
                provider_id: None,
                model_id: None,
                variant: None,
            },
            RuntimeOption {
                id: "codex:default".into(),
                agent: "Codex".into(),
                model: "não encontrado".into(),
                available: false,
                provider_id: None,
                model_id: None,
                variant: None,
            },
        ],
        opencode_available: false,
        opencode_version: None,
        detail: Some(detail.to_string()),
    }
}

pub fn check_runtimes() -> Vec<RuntimeOption> {
    runtime_info().options
}

pub fn integration_status() -> IntegrationStatus {
    let info = runtime_info();
    let opencode_models: Vec<String> = info
        .options
        .iter()
        .filter(|o| o.available)
        .map(|o| o.model.clone())
        .collect();
    let harnesses = vec![
        HarnessStatus {
            id: "opencode".into(),
            name: "OpenCode".into(),
            mark: "OC".into(),
            connected: info.opencode_available,
            detail: if info.opencode_available {
                format!(
                    "OpenCode {} conectado · {} modelos",
                    info.opencode_version.unwrap_or_default(),
                    opencode_models.len()
                )
            } else {
                info.detail
                    .clone()
                    .unwrap_or_else(|| "OpenCode não encontrado".into())
            },
            models: opencode_models,
        },
        HarnessStatus {
            id: "claude".into(),
            name: "Claude Code".into(),
            mark: "CC".into(),
            connected: false,
            detail: "não encontrado (sem adaptador neste MVP)".into(),
            models: vec![],
        },
        HarnessStatus {
            id: "codex".into(),
            name: "Codex".into(),
            mark: "CX".into(),
            connected: false,
            detail: "não encontrado (sem adaptador neste MVP)".into(),
            models: vec![],
        },
    ];
    IntegrationStatus {
        harnesses,
        usage: None,
        usage_error: None,
    }
}

pub fn integrations_check() -> IntegrationStatus {
    let mut status = integration_status();
    match usage_data() {
        Ok(usage) => {
            status.usage = Some(json!({"limits": usage.limits, "stats": usage.stats}));
        }
        Err(err) => {
            status.usage_error = Some(err.to_string());
        }
    }
    status
}

pub fn permission_rules() -> Value {
    json!([
        {"action": "*", "resource": "*", "effect": "deny"},
        {"action": "question", "resource": "*", "effect": "allow"}
    ])
}

pub fn validate_session_policy(session: &Value, sandbox: &str) -> AgentResult<RemoteSession> {
    let data = session
        .get("data")
        .ok_or_else(|| AgentError::Contract("sessão sem campo data.".into()))?;
    let id = data
        .get("id")
        .and_then(|v| v.as_str())
        .filter(|s| s.starts_with("ses"))
        .ok_or_else(|| AgentError::Contract("sessão remota sem id válido.".into()))?;
    let directory = data
        .get("location")
        .and_then(|v| v.get("directory"))
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if directory.is_empty() {
        return Err(AgentError::Contract(
            "sessão remota sem location.directory.".into(),
        ));
    }
    let expected = std::fs::canonicalize(sandbox).unwrap_or_else(|_| PathBuf::from(sandbox));
    let actual = std::fs::canonicalize(directory).unwrap_or_else(|_| PathBuf::from(directory));
    if actual != expected {
        return Err(AgentError::Contract(format!(
            "sessão remota criada fora do sandbox (esperado {}, recebido {}).",
            expected.display(),
            actual.display()
        )));
    }
    let permissions = data
        .get("permissions")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let has_deny_all = permissions.iter().any(|r| {
        r.get("action").and_then(|v| v.as_str()) == Some("*")
            && r.get("resource").and_then(|v| v.as_str()) == Some("*")
            && r.get("effect").and_then(|v| v.as_str()) == Some("deny")
    });
    let allows: Vec<&Value> = permissions
        .iter()
        .filter(|r| r.get("effect").and_then(|v| v.as_str()) == Some("allow"))
        .collect();
    let allow_only_question = !allows.is_empty()
        && allows
            .iter()
            .all(|r| r.get("action").and_then(|v| v.as_str()) == Some("question"));
    if !has_deny_all || !allow_only_question {
        return Err(AgentError::Contract(
            "sessão remota sem política deny-all/allow-question.".into(),
        ));
    }
    Ok(RemoteSession {
        id: id.to_string(),
        directory: directory.to_string(),
        permissions,
    })
}

pub fn create_remote_session(
    cfg: &OpenCodeConfig,
    id: &str,
    title: &str,
    sandbox: &str,
    model: Option<(&str, &str, Option<&str>)>,
) -> AgentResult<RemoteSession> {
    std::fs::create_dir_all(sandbox)
        .map_err(|e| AgentError::Contract(format!("não foi possível criar sandbox: {e}")))?;
    let mut body = json!({
        "id": id,
        "title": title,
        "location": {"directory": sandbox},
        "permissions": permission_rules(),
    });
    if let Some((provider, model_id, variant)) = model {
        let mut model_ref = json!({"id": model_id, "providerID": provider});
        if let Some(v) = variant {
            model_ref["variant"] = json!(v);
        }
        body["model"] = model_ref;
    }
    let response = request(cfg, "POST", "/api/session", Some(&body), 20)?;
    match validate_session_policy(&response, sandbox) {
        Ok(session) => Ok(session),
        Err(err) => {
            if let Some(remote_id) = response
                .get("data")
                .and_then(|v| v.get("id"))
                .and_then(|v| v.as_str())
            {
                let _ = delete_remote_session(cfg, remote_id);
            }
            Err(err)
        }
    }
}

pub fn remote_session_exists(cfg: &OpenCodeConfig, remote_id: &str) -> bool {
    let Ok(value) = request(cfg, "GET", "/api/session", None, 8) else {
        return false;
    };
    value
        .get("data")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .any(|s| s.get("id").and_then(|v| v.as_str()) == Some(remote_id))
        })
        .unwrap_or(false)
}

pub fn delete_remote_session(cfg: &OpenCodeConfig, remote_id: &str) -> AgentResult<()> {
    match request(
        cfg,
        "DELETE",
        &format!("/api/session/{}", urlencode(remote_id)),
        None,
        10,
    ) {
        Ok(_) => Ok(()),
        Err(AgentError::Http { status: 404, .. }) => Ok(()),
        Err(err) => Err(err),
    }
}

pub fn prompt(
    cfg: &OpenCodeConfig,
    remote_id: &str,
    message_id: &str,
    text: &str,
) -> AgentResult<()> {
    let body = json!({"id": message_id, "text": text});
    request(
        cfg,
        "POST",
        &format!("/api/session/{}/prompt", urlencode(remote_id)),
        Some(&body),
        20,
    )?;
    Ok(())
}

pub fn wait_idle(cfg: &OpenCodeConfig, remote_id: &str) -> AgentResult<()> {
    request(
        cfg,
        "POST",
        &format!("/api/experimental/session/{}/wait", urlencode(remote_id)),
        None,
        180,
    )?;
    Ok(())
}

pub fn interrupt(cfg: &OpenCodeConfig, remote_id: &str) -> AgentResult<()> {
    request(
        cfg,
        "POST",
        &format!("/api/session/{}/interrupt", urlencode(remote_id)),
        None,
        10,
    )?;
    Ok(())
}

pub fn assistant_messages(
    cfg: &OpenCodeConfig,
    remote_id: &str,
) -> AgentResult<Vec<RemoteMessage>> {
    let value = request(
        cfg,
        "GET",
        &format!("/api/session/{}/message", urlencode(remote_id)),
        None,
        15,
    )?;
    let mut out = Vec::new();
    if let Some(items) = value.get("data").and_then(|v| v.as_array()) {
        for item in items {
            if item.get("type").and_then(|v| v.as_str()) != Some("assistant") {
                continue;
            }
            let Some(id) = item.get("id").and_then(|v| v.as_str()) else {
                continue;
            };
            let mut parts: Vec<String> = Vec::new();
            if let Some(content) = item.get("content").and_then(|v| v.as_array()) {
                for part in content {
                    if part.get("type").and_then(|v| v.as_str()) == Some("text") {
                        if let Some(text) = part.get("text").and_then(|v| v.as_str()) {
                            if !text.trim().is_empty() {
                                parts.push(text.to_string());
                            }
                        }
                    }
                }
            }
            if let Some(text) = item.get("text").and_then(|v| v.as_str()) {
                if parts.is_empty() && !text.trim().is_empty() {
                    parts.push(text.to_string());
                }
            }
            let text = parts.join("\n");
            if !text.trim().is_empty() {
                out.push(RemoteMessage {
                    id: id.to_string(),
                    text,
                });
            }
        }
    }
    Ok(out)
}

pub fn pending_asks(cfg: &OpenCodeConfig, remote_id: &str) -> AgentResult<Vec<PendingAsk>> {
    let perms = request(
        cfg,
        "GET",
        &format!("/api/session/{}/permission", urlencode(remote_id)),
        None,
        10,
    )?;
    let forms = request(
        cfg,
        "GET",
        &format!("/api/session/{}/form", urlencode(remote_id)),
        None,
        10,
    )?;
    let mut out = Vec::new();
    if let Some(items) = perms.get("data").and_then(|v| v.as_array()) {
        for item in items {
            if let Some(id) = item.get("id").and_then(|v| v.as_str()) {
                out.push(PendingAsk {
                    id: id.to_string(),
                    kind: "permission".into(),
                    action: item
                        .get("action")
                        .and_then(|v| v.as_str())
                        .map(str::to_string),
                    resources: item.get("resources").and_then(|v| v.as_array()).map(|arr| {
                        arr.iter()
                            .filter_map(|r| r.as_str().map(str::to_string))
                            .collect()
                    }),
                    message: item
                        .get("message")
                        .and_then(|v| v.as_str())
                        .map(str::to_string),
                    title: None,
                    fields: None,
                });
            }
        }
    }
    if let Some(items) = forms.get("data").and_then(|v| v.as_array()) {
        for item in items {
            if let Some(id) = item.get("id").and_then(|v| v.as_str()) {
                let fields: Vec<PendingAskField> = item
                    .get("fields")
                    .and_then(|v| v.as_array())
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|f| {
                                serde_json::from_value::<PendingAskField>(f.clone()).ok()
                            })
                            .collect()
                    })
                    .unwrap_or_default();
                out.push(PendingAsk {
                    id: id.to_string(),
                    kind: "form".into(),
                    action: None,
                    resources: None,
                    message: None,
                    title: item
                        .get("title")
                        .and_then(|v| v.as_str())
                        .map(str::to_string),
                    fields: Some(fields),
                });
            }
        }
    }
    Ok(out)
}

pub fn reply_permission(
    cfg: &OpenCodeConfig,
    remote_id: &str,
    request_id: &str,
    decision: &str,
) -> AgentResult<()> {
    let body = json!({"decision": decision});
    match request(
        cfg,
        "POST",
        &format!(
            "/api/session/{}/permission/{}/reply",
            urlencode(remote_id),
            urlencode(request_id)
        ),
        Some(&body),
        10,
    ) {
        Ok(_) => Ok(()),
        Err(AgentError::Http { status, message }) if status == 404 || status == 409 => {
            Err(AgentError::Expired(message))
        }
        Err(err) => Err(err),
    }
}

pub fn reply_form(
    cfg: &OpenCodeConfig,
    remote_id: &str,
    form_id: &str,
    answer: Value,
) -> AgentResult<()> {
    let body = json!({"answer": answer});
    match request(
        cfg,
        "POST",
        &format!(
            "/api/session/{}/form/{}/reply",
            urlencode(remote_id),
            urlencode(form_id)
        ),
        Some(&body),
        10,
    ) {
        Ok(_) => Ok(()),
        Err(AgentError::Http { status, message }) if status == 404 || status == 409 => {
            Err(AgentError::Expired(message))
        }
        Err(err) => Err(err),
    }
}

pub fn usage_limits(cfg: &OpenCodeConfig) -> AgentResult<Value> {
    request(cfg, "GET", "/api/experimental/usage/limits", None, 12)
}

pub fn session_stats(cfg: &OpenCodeConfig) -> AgentResult<Value> {
    request(cfg, "GET", "/api/experimental/session/stats", None, 12)
}

pub fn usage_data() -> AgentResult<UsageData> {
    let cfg = discover_config()
        .ok_or_else(|| AgentError::NotFound("Serviço local do OpenCode não encontrado.".into()))?;
    let limits = usage_limits(&cfg).map_err(|e| match e {
        AgentError::Http { status, message } if status == 401 || status == 404 => {
            AgentError::NotFound(message)
        }
        other => other,
    })?;
    let stats = session_stats(&cfg).map_err(|e| match e {
        AgentError::Http { status, message } if status == 401 || status == 404 => {
            AgentError::NotFound(message)
        }
        other => other,
    })?;
    Ok(UsageData {
        limits: Some(limits),
        stats: Some(stats),
    })
}

fn urlencode(raw: &str) -> String {
    raw.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::{Arc, Mutex};
    use std::thread;

    type Captured = Arc<Mutex<Vec<(String, String, Value)>>>;

    fn mock_server(responses: Vec<(u16, Value)>) -> (String, Captured) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let captured: Captured = Arc::new(Mutex::new(Vec::new()));
        let captured_thread = captured.clone();
        thread::spawn(move || {
            for (status, body) in responses {
                let (mut stream, _) = listener.accept().unwrap();
                stream.set_read_timeout(Some(Duration::from_secs(2))).ok();
                let mut buf = vec![0_u8; 65536];
                let mut data = Vec::new();
                loop {
                    match stream.read(&mut buf) {
                        Ok(0) => break,
                        Ok(n) => {
                            data.extend_from_slice(&buf[..n]);
                            if let Some(pos) = find_headers_end(&data) {
                                let headers = String::from_utf8_lossy(&data[..pos]).to_string();
                                let content_len = headers
                                    .lines()
                                    .find_map(|line| {
                                        let lower = line.to_ascii_lowercase();
                                        lower
                                            .strip_prefix("content-length:")
                                            .and_then(|v| v.trim().parse::<usize>().ok())
                                    })
                                    .unwrap_or(0);
                                if data.len() >= pos + 4 + content_len {
                                    break;
                                }
                            }
                        }
                        Err(_) => break,
                    }
                }
                let text = String::from_utf8_lossy(&data).to_string();
                let mut lines = text.lines();
                let first = lines.next().unwrap_or("").to_string();
                let mut parts = first.split_whitespace();
                let method = parts.next().unwrap_or("").to_string();
                let path = parts.next().unwrap_or("").to_string();
                let body_text = find_headers_end(&data)
                    .map(|p| text[p + 4..].to_string())
                    .unwrap_or_default();
                let json_body = serde_json::from_str::<Value>(&body_text).unwrap_or(Value::Null);
                captured_thread
                    .lock()
                    .unwrap()
                    .push((method, path, json_body));
                let payload = if status == 204 {
                    String::new()
                } else {
                    serde_json::to_string(&body).unwrap_or_else(|_| "{}".into())
                };
                let reason = if status == 204 { "No Content" } else { "OK" };
                let response = format!(
                    "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}",
                    payload.len()
                );
                let _ = stream.write_all(response.as_bytes());
            }
        });
        (format!("http://{}", addr), captured)
    }

    fn find_headers_end(data: &[u8]) -> Option<usize> {
        data.windows(4).position(|w| w == b"\r\n\r\n")
    }

    #[test]
    fn create_session_sends_policy_and_sandbox() {
        let dir = tempfile_dir();
        let sandbox = dir.to_string_lossy().to_string();
        let response = json!({
            "data": {
                "id": "ses_polvtest",
                "location": {"directory": sandbox},
                "permissions": permission_rules()
            }
        });
        let (url, captured) = mock_server(vec![(200, response)]);
        let cfg = OpenCodeConfig {
            url,
            password: "pw".into(),
        };
        let session = create_remote_session(
            &cfg,
            "ses_polvtest",
            "Teste",
            &sandbox,
            Some(("openai", "gpt", None)),
        )
        .unwrap();
        assert_eq!(session.id, "ses_polvtest");
        let calls = captured.lock().unwrap();
        assert_eq!(calls.len(), 1);
        let (method, path, body) = &calls[0];
        assert_eq!(method, "POST");
        assert_eq!(path, "/api/session");
        assert_eq!(body["location"]["directory"], sandbox);
        assert_eq!(body["permissions"][0]["effect"], "deny");
        assert_eq!(body["permissions"][0]["action"], "*");
        assert_eq!(body["permissions"][1]["effect"], "allow");
        assert_eq!(body["permissions"][1]["action"], "question");
    }

    #[test]
    fn validate_policy_rejects_read_allow() {
        let dir = tempfile_dir();
        let sandbox = dir.to_string_lossy().to_string();
        let session = json!({
            "data": {
                "id": "ses_bad",
                "location": {"directory": sandbox},
                "permissions": [
                    {"action": "*", "resource": "*", "effect": "deny"},
                    {"action": "question", "resource": "*", "effect": "allow"},
                    {"action": "read", "resource": "*", "effect": "allow"}
                ]
            }
        });
        assert!(validate_session_policy(&session, &sandbox).is_err());
    }

    #[test]
    fn pending_asks_maps_permission_and_form() {
        let perms = json!({"data": [{"id": "perm_1", "action": "question", "resources": ["a"], "message": "confirmar?"}]});
        let forms = json!({"data": [{"id": "form_1", "title": "Dados", "fields": [{"key": "nome", "type": "string", "title": "Nome", "required": true}]}]});
        let (url, _) = mock_server(vec![(200, perms), (200, forms)]);
        let cfg = OpenCodeConfig {
            url,
            password: "pw".into(),
        };
        let asks = pending_asks(&cfg, "ses_1").unwrap();
        assert_eq!(asks.len(), 2);
        assert_eq!(asks[0].kind, "permission");
        assert_eq!(asks[1].kind, "form");
        assert_eq!(asks[1].fields.as_ref().unwrap()[0].key, "nome");
    }

    #[test]
    fn usage_data_propagates_stats_failure() {
        let (url, captured) = mock_server(vec![
            (200, json!({"data": {"go": {"monthly": {"percent": 40}}}})),
            (500, json!({"message": "stats fora do ar"})),
        ]);
        std::env::set_var("POLV_OPENCODE_URL", &url);
        std::env::set_var("POLV_OPENCODE_PASSWORD", "pw");
        let result = usage_data();
        std::env::remove_var("POLV_OPENCODE_URL");
        std::env::remove_var("POLV_OPENCODE_PASSWORD");
        assert!(result.is_err());
        let calls = captured.lock().unwrap();
        assert_eq!(calls.len(), 2);
        assert!(calls[0].1.contains("/usage/limits"));
        assert!(calls[1].1.contains("/session/stats"));
    }

    #[test]
    fn service_file_is_read_without_env() {
        let dir = tempfile_dir();
        let file = dir.join("service-unit.json");
        std::fs::write(&file, r#"{"url":"http://127.0.0.1:4555/","password":"pw"}"#).unwrap();
        let cfg = read_service_file(&file).unwrap();
        assert_eq!(cfg.url, "http://127.0.0.1:4555");
        assert_eq!(cfg.password, "pw");
    }

    #[cfg(unix)]
    #[test]
    fn start_opencode_service_reads_registry_after_starting() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile_dir();
        let state_file = dir.join("started-service.json");
        let script = dir.join("fake-opencode.sh");
        let payload = r#"{"url":"http://127.0.0.1:4666","password":"pw"}"#;
        std::fs::write(
            &script,
            format!(
                "#!/bin/sh\nprintf '%s' '{payload}' > '{}'\n",
                state_file.display()
            ),
        )
        .unwrap();
        let mut perms = std::fs::metadata(&script).unwrap().permissions();
        perms.set_mode(0o755);
        std::fs::set_permissions(&script, perms).unwrap();
        assert!(start_opencode_service(&script, &state_file));
        let cfg = read_service_file(&state_file).unwrap();
        assert_eq!(cfg.url, "http://127.0.0.1:4666");
    }

    fn tempfile_dir() -> PathBuf {
        let base = std::env::temp_dir().join(format!("polv-agent-test-{}", std::process::id()));
        std::fs::create_dir_all(&base).unwrap();
        base
    }
}
