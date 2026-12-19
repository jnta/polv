//! Adaptador OpenCode (implementado na fatia S9).

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeOption {
    pub id: String,
    pub agent: String,
    pub model: String,
    pub available: bool,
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

/// Estado provisório até a fatia S9: OpenCode ausente.
pub fn check_runtimes() -> Vec<RuntimeOption> {
    vec![
        RuntimeOption {
            id: "opencode:default".into(),
            agent: "OpenCode".into(),
            model: "Modelo padrão".into(),
            available: false,
        },
        RuntimeOption {
            id: "claude:default".into(),
            agent: "Claude Code".into(),
            model: "Modelo padrão".into(),
            available: false,
        },
        RuntimeOption {
            id: "codex:default".into(),
            agent: "Codex".into(),
            model: "Modelo padrão".into(),
            available: false,
        },
    ]
}

pub fn integration_status() -> IntegrationStatus {
    IntegrationStatus {
        harnesses: vec![],
        usage: None,
        usage_error: Some("Integração OpenCode entra na fatia S9.".into()),
    }
}
