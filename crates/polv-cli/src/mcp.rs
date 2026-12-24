use crate::{clap_command_json, CliError, CliResult, Ctx};
use clap::CommandFactory;
use serde_json::{json, Value};
use std::io::{BufRead, Write};

const TOOLS: &[(&str, &str)] = &[
    (
        "polv_schema",
        "Descreve comandos e argumentos da CLI Polv em JSON",
    ),
    ("workspace_load", "Carrega o snapshot completo do workspace"),
    (
        "workspace_export",
        "Exporta o workspace em JSON polv-workspace v1",
    ),
    ("workspace_import", "Importa um backup JSON no workspace"),
    ("workspace_reset", "Reseta o workspace local"),
    ("workspace_search", "Busca nodes por FTS5"),
    ("workspace_update_name", "Renomeia o workspace"),
    (
        "workspace_set_preference",
        "Define uma preferência do workspace",
    ),
    ("workspace_create_board", "Cria um board (nome, cor, ícone)"),
    (
        "workspace_update_board",
        "Atualiza nome, cor e ícone de um board",
    ),
    ("workspace_delete_board", "Exclui um board e seu conteúdo"),
    ("workspace_create_node", "Cria um node no board/fase"),
    ("workspace_update_node", "Atualiza campos de um node"),
    ("workspace_delete_node", "Exclui um node"),
    ("workspace_move_nodes", "Move um ou mais nodes"),
    ("workspace_create_edge", "Cria uma relação entre nodes"),
    ("workspace_delete_edge", "Exclui uma relação"),
    (
        "workspace_create_context",
        "Cria um contexto a partir de nodes",
    ),
    ("workspace_create_session", "Cria uma sessão de agente"),
    (
        "workspace_move_deliverable",
        "Move entregável entre fases do roadmap",
    ),
    (
        "runtime_check",
        "Verifica disponibilidade do runtime OpenCode",
    ),
    (
        "integrations_check",
        "Verifica integrações e uso real do OpenCode",
    ),
    (
        "session_reconcile",
        "Reconcilia execuções abertas com o OpenCode",
    ),
    ("session_send", "Envia mensagem para uma sessão"),
    ("session_queue_message", "Enfileira mensagem offline"),
    ("session_retry", "Repete a última mensagem falha"),
    ("session_cancel", "Cancela a execução da sessão"),
    ("session_permission_reply", "Responde pedido de permissão"),
    ("session_form_reply", "Responde formulário pendente"),
    ("factory_list", "Lista fábricas registradas"),
    ("factory_register", "Registra uma pasta de fábrica"),
    ("factory_create", "Cria uma fábrica OFS mínima"),
    ("factory_detail", "Detalha uma fábrica"),
    ("factory_unregister", "Remove vínculo de uma fábrica"),
    ("factory_files_list", "Lista arquivos OFS da fábrica"),
    ("factory_file_read", "Lê um arquivo OFS"),
    (
        "factory_file_write",
        "Grava um arquivo OFS com versão esperada",
    ),
    ("factory_run_start", "Inicia uma execução da Fábrica"),
    ("factory_runs_list", "Lista execuções da Fábrica"),
    ("factory_run_get", "Detalha uma execução"),
    ("factory_run_cancel", "Cancela uma execução"),
    ("factory_run_retry", "Repete uma execução falha"),
    ("factory_gate_answer", "Responde um gate humano"),
    ("factory_reconcile", "Reconcilia execuções da Fábrica"),
    ("factory_metrics", "Métricas reais das execuções"),
    ("factory_events_since", "Eventos da Fábrica desde um id"),
];

pub(crate) fn is_mutation(name: &str) -> bool {
    !matches!(
        name,
        "polv_schema"
            | "workspace_load"
            | "workspace_export"
            | "workspace_search"
            | "runtime_check"
            | "integrations_check"
            | "factory_list"
            | "factory_detail"
            | "factory_files_list"
            | "factory_file_read"
            | "factory_runs_list"
            | "factory_run_get"
            | "factory_metrics"
            | "factory_events_since"
            | "factory_reconcile"
    )
}

pub(crate) fn schema_value() -> Value {
    let mut command = crate::Cli::command();
    command.build();
    json!({
        "name": "polv",
        "version": env!("CARGO_PKG_VERSION"),
        "command": clap_command_json(&command),
    })
}

fn tools_json() -> Value {
    let tools: Vec<Value> = TOOLS
        .iter()
        .map(|(name, description)| {
            json!({
                "name": name,
                "description": description,
                "inputSchema": {
                    "type": "object",
                    "additionalProperties": true
                }
            })
        })
        .collect();
    json!({ "tools": tools })
}

fn tool_error(message: impl Into<String>) -> Value {
    json!({
        "content": [{"type": "text", "text": serde_json::to_string(&json!({"error": {"code": "tool_error", "message": message.into()}})).unwrap_or_default()}],
        "isError": true
    })
}

fn execute_tool(ctx: &Ctx, name: &str, args: Value) -> Value {
    if name == "polv_schema" {
        return json!({
            "content": [{"type": "text", "text": serde_json::to_string(&schema_value()).unwrap_or_default()}],
            "isError": false
        });
    }
    if !TOOLS.iter().any(|(tool, _)| *tool == name) {
        return tool_error(format!("Ferramenta desconhecida: {name}"));
    }
    let result = if is_mutation(name) {
        ctx.dispatch_mut(name, args, None)
    } else {
        ctx.dispatch_read(name, args)
    };
    match result {
        Ok(value) => {
            let text = if ctx.pretty {
                serde_json::to_string_pretty(&value)
            } else {
                serde_json::to_string(&value)
            }
            .unwrap_or_else(|_| "null".into());
            json!({
                "content": [{"type": "text", "text": text}],
                "isError": false
            })
        }
        Err(err) => tool_error(err.message),
    }
}

fn handle(ctx: &Ctx, request: &Value) -> Option<Value> {
    let id = request.get("id")?.clone();
    let method = request.get("method").and_then(|v| v.as_str()).unwrap_or("");
    let params = request.get("params").cloned().unwrap_or_else(|| json!({}));
    let result = match method {
        "initialize" => {
            let protocol = params
                .get("protocolVersion")
                .and_then(|v| v.as_str())
                .unwrap_or("2024-11-05");
            Ok(json!({
                "protocolVersion": protocol,
                "capabilities": {"tools": {"listChanged": false}},
                "serverInfo": {"name": "polv", "version": env!("CARGO_PKG_VERSION")}
            }))
        }
        "notifications/initialized" => Ok(json!({})),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(tools_json()),
        "tools/call" => {
            let name = params.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let args = params
                .get("arguments")
                .cloned()
                .unwrap_or_else(|| json!({}));
            Ok(execute_tool(ctx, name, args))
        }
        other => Err(CliError::new(
            "method_not_found",
            format!("Método MCP não suportado: {other}"),
        )),
    };
    Some(match result {
        Ok(value) => json!({"jsonrpc": "2.0", "id": id, "result": value}),
        Err(err) => json!({
            "jsonrpc": "2.0",
            "id": id,
            "error": {"code": -32601, "message": err.message}
        }),
    })
}

pub fn serve(ctx: &Ctx) -> CliResult<()> {
    let stdin = std::io::stdin();
    let stdout = std::io::stdout();
    let mut out = stdout.lock();
    for line in stdin.lock().lines() {
        let line = line?;
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let request: Value = match serde_json::from_str(trimmed) {
            Ok(value) => value,
            Err(err) => {
                let response = json!({
                    "jsonrpc": "2.0",
                    "id": null,
                    "error": {"code": -32700, "message": format!("JSON inválido: {err}")}
                });
                writeln!(out, "{response}")?;
                out.flush()?;
                continue;
            }
        };
        if let Some(response) = handle(ctx, &request) {
            writeln!(out, "{response}")?;
            out.flush()?;
        }
    }
    Ok(())
}
