use clap::{CommandFactory, Parser, Subcommand};
use polv_core::{
    board_template, board_templates, validate_context_section, Node, WorkspaceSnapshot,
};
use polv_service::ApiError;
use polv_store::{CliTask, Connection};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

pub(crate) fn split_csv_pub(raw: &str) -> Vec<String> {
    workspace::split_csv(raw)
}

mod factory_cmd;
mod http;
mod mcp;
mod session_cmd;
mod task;
mod workspace;

const MAX_ATTACH_BYTES: u64 = 16 * 1024 * 1024;

#[derive(Parser, Debug)]
#[command(
    name = "polv",
    version,
    about = "Polv — CLI local completa para workspace, tasks, sessões e Fábrica"
)]
pub struct Cli {
    /// Caminho do banco SQLite (padrão: POLV_DB ou banco do app)
    #[arg(long, global = true, value_name = "PATH")]
    db: Option<PathBuf>,
    /// Ator registrado na auditoria (padrão: POLV_ACTOR ou cli:<usuário>)
    #[arg(long, global = true, value_name = "ACTOR")]
    actor: Option<String>,
    /// Saída JSON formatada em várias linhas
    #[arg(long, global = true)]
    pretty: bool,
    /// Bloqueia qualquer operação de escrita
    #[arg(long, global = true)]
    read_only: bool,
    /// Limita leitura/escrita ao board informado (padrão: POLV_SCOPE)
    #[arg(long, global = true, value_name = "BOARD")]
    scope: Option<String>,
    /// Confirma operações sensíveis/destrutivas
    #[arg(long, global = true)]
    yes: bool,
    /// Simula operações de escrita sem persistir
    #[arg(long, global = true)]
    dry_run: bool,
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand, Debug)]
pub enum Commands {
    /// Resumo do workspace, runtime e revisão de eventos
    Status,
    /// Diagnóstico local do banco, workspace, OpenCode e Fábrica
    Doctor,
    /// Descreve comandos e argumentos da CLI em JSON
    Schema,
    /// Lista eventos de auditoria/mutações do workspace
    Events {
        #[arg(long, default_value_t = 0)]
        since: i64,
        #[arg(long, default_value_t = 100)]
        limit: i64,
        #[arg(long)]
        follow: bool,
    },
    /// Acompanha eventos em stream NDJSON
    Watch {
        #[arg(long)]
        since: Option<i64>,
        #[arg(long, default_value_t = 500)]
        interval_ms: u64,
        #[arg(long)]
        once: bool,
        #[arg(long)]
        max_events: Option<usize>,
    },
    /// Workspace: info, busca, export/import, preferências
    Workspace {
        #[command(subcommand)]
        action: workspace::WorkspaceAction,
    },
    /// Boards: listar, criar, atualizar, excluir
    Board {
        #[command(subcommand)]
        action: workspace::BoardAction,
    },
    /// Nodes: listar, criar, atualizar, mover, excluir
    Node {
        #[command(subcommand)]
        action: workspace::NodeAction,
    },
    /// Relações entre nodes
    Edge {
        #[command(subcommand)]
        action: workspace::EdgeAction,
    },
    /// Tasks: estado, critérios, impedimento, aceite e vínculos
    Task {
        #[command(subcommand)]
        action: task::TaskAction,
    },
    /// Aprovações humanas
    Approval {
        #[command(subcommand)]
        action: task::ApprovalAction,
    },
    /// Artefatos vinculados a tasks
    Artifact {
        #[command(subcommand)]
        action: task::ArtifactAction,
    },
    /// Sessões de agente: contexto, mensagens, cancelamento e reconciliação
    Session {
        #[command(subcommand)]
        action: session_cmd::SessionAction,
    },
    /// Fábrica OFS: registro, arquivos, execuções, gates e métricas
    Factory {
        #[command(subcommand)]
        action: factory_cmd::FactoryAction,
    },
    /// Contexto real da task/sessão ativa (POLV_TASK / POLV_SESSION)
    Context {
        #[arg(long)]
        session: Option<String>,
        #[arg(long)]
        task: Option<String>,
    },
    /// Lote JSON: legado de seções (sem --ops) ou operações da CLI (--ops)
    Apply {
        /// Executa uma lista JSON de operações {command,args}
        #[arg(long)]
        ops: bool,
        #[arg(long)]
        idempotency_key: Option<String>,
    },
    /// Anexa evidência à tarefa legada do POC
    #[command(hide = true)]
    Attach { section: String, file: String },
    /// Lista evidências da tarefa legada do POC
    #[command(hide = true)]
    Evidence,
    /// Exporta tarefa legada do POC
    #[command(hide = true)]
    Export,
    /// Templates legados do POC (obsoleto para criação de boards)
    #[command(hide = true)]
    Templates {
        #[command(subcommand)]
        action: TemplateAction,
    },
    /// Cria workspace de demonstração do POC
    #[command(hide = true)]
    Demo,
    /// Servidor MCP (JSON-RPC via stdio) sobre as operações da Polv
    Mcp,
    /// API HTTP local (loopback) sobre as operações da Polv
    Serve {
        #[arg(long, default_value = "127.0.0.1:7457")]
        bind: String,
        #[arg(long)]
        token: Option<String>,
    },
}

#[derive(Subcommand, Debug)]
pub enum TemplateAction {
    List,
    Show { id: String },
}

#[derive(Debug, Clone)]
pub struct CliError {
    pub code: String,
    pub message: String,
    pub details: Option<Value>,
}

impl CliError {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        CliError {
            code: code.to_string(),
            message: message.into(),
            details: None,
        }
    }
    pub fn with_details(mut self, details: Value) -> Self {
        self.details = Some(details);
        self
    }
    pub fn invalid(message: impl Into<String>) -> Self {
        Self::new("invalid", message)
    }
    pub fn not_found(message: impl Into<String>) -> Self {
        Self::new("not_found", message)
    }
    pub fn out_of_scope(message: impl Into<String>) -> Self {
        Self::new("out_of_scope", message)
    }
    pub fn permission(message: impl Into<String>) -> Self {
        Self::new("permission_denied", message)
    }
}

pub type CliResult<T> = Result<T, CliError>;

impl From<polv_core::CoreError> for CliError {
    fn from(err: polv_core::CoreError) -> Self {
        CliError::new(
            match err {
                polv_core::CoreError::Invalid(_) => "invalid",
                polv_core::CoreError::NotFound(_) => "not_found",
                polv_core::CoreError::Json(_) => "json",
            },
            err.to_string(),
        )
    }
}
impl From<ApiError> for CliError {
    fn from(err: ApiError) -> Self {
        CliError::new(&err.code, err.message)
    }
}
impl From<polv_store::StoreError> for CliError {
    fn from(err: polv_store::StoreError) -> Self {
        match err {
            polv_store::StoreError::Core(core) => CliError::new(
                match core {
                    polv_core::CoreError::Invalid(_) => "invalid",
                    polv_core::CoreError::NotFound(_) => "not_found",
                    polv_core::CoreError::Json(_) => "json",
                },
                core.to_string(),
            ),
            other => CliError::new("store", other.to_string()),
        }
    }
}
impl From<serde_json::Error> for CliError {
    fn from(err: serde_json::Error) -> Self {
        CliError::new("json", err.to_string())
    }
}
impl From<std::io::Error> for CliError {
    fn from(err: std::io::Error) -> Self {
        CliError::new("io", err.to_string())
    }
}

#[derive(Clone)]
pub struct Ctx {
    pub db: PathBuf,
    pub actor: String,
    pub pretty: bool,
    pub read_only: bool,
    pub scope: Option<String>,
    pub yes: bool,
    pub dry_run: bool,
}

impl Ctx {
    pub fn from_cli(cli: &Cli) -> Self {
        let db = cli.db.clone().unwrap_or_else(polv_store::default_db_path);
        let actor = cli
            .actor
            .clone()
            .or_else(|| std::env::var("POLV_ACTOR").ok())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| {
                let user = std::env::var("USER").unwrap_or_else(|_| "local".into());
                format!("cli:{user}")
            });
        let read_only = cli.read_only
            || matches!(
                std::env::var("POLV_READ_ONLY").as_deref(),
                Ok("1") | Ok("true") | Ok("TRUE")
            );
        let scope = cli
            .scope
            .clone()
            .or_else(|| std::env::var("POLV_SCOPE").ok())
            .filter(|s| !s.trim().is_empty());
        Ctx {
            db,
            actor,
            pretty: cli.pretty,
            read_only,
            scope,
            yes: cli.yes,
            dry_run: cli.dry_run,
        }
    }

    pub fn load(&self) -> CliResult<WorkspaceSnapshot> {
        Ok(polv_store::load_snapshot(&self.db)?)
    }

    pub fn conn(&self) -> CliResult<Connection> {
        Ok(polv_store::open(&self.db)?)
    }

    pub fn ensure_writable(&self) -> CliResult<()> {
        if self.read_only {
            return Err(CliError::permission(
                "Operação bloqueada: o modo --read-only/POLV_READ_ONLY está ativo.",
            ));
        }
        Ok(())
    }

    pub fn require_yes(&self, action: &str) -> CliResult<()> {
        self.ensure_writable()?;
        if !self.yes {
            return Err(CliError::new(
                "confirmation_required",
                format!("Confirme a operação “{action}” com --yes."),
            ));
        }
        Ok(())
    }

    pub fn deny_scoped(&self, action: &str) -> CliResult<()> {
        if self.scope.is_some() {
            return Err(CliError::out_of_scope(format!(
                "{action} não é permitido com --scope/POLV_SCOPE ativo."
            )));
        }
        Ok(())
    }

    pub fn check_scope_board(&self, board_id: &str) -> CliResult<()> {
        if let Some(scope) = &self.scope {
            if scope != board_id {
                return Err(CliError::out_of_scope(format!(
                    "Board “{board_id}” está fora do escopo autorizado “{scope}”."
                )));
            }
        }
        Ok(())
    }

    pub fn node_owner_board(&self, snapshot: &WorkspaceSnapshot, node: &Node) -> Option<String> {
        if node.board == "phase" {
            let phase_id = node.phase.as_deref()?;
            for board in snapshot.boards.values() {
                if board.phases.iter().any(|p| p.id == phase_id) {
                    return Some(board.id.clone());
                }
            }
            None
        } else {
            Some(node.board.clone())
        }
    }

    pub fn check_scope_node(&self, snapshot: &WorkspaceSnapshot, node: &Node) -> CliResult<()> {
        if let Some(scope) = &self.scope {
            let owner = self.node_owner_board(snapshot, node);
            if owner.as_deref() != Some(scope.as_str()) {
                return Err(CliError::out_of_scope(format!(
                    "Node “{}” está fora do escopo autorizado “{scope}”.",
                    node.id
                )));
            }
        }
        Ok(())
    }

    fn check_service_scope(&self, command: &str, args: &Value) -> CliResult<()> {
        let Some(scope) = &self.scope else {
            return Ok(());
        };
        let snapshot = self.load()?;
        let node_arg = |key: &str| -> CliResult<&Node> {
            let id = args.get(key).and_then(|v| v.as_str()).unwrap_or("");
            let node = snapshot
                .node(id)
                .ok_or_else(|| CliError::not_found(format!("Node “{id}” não encontrado.")))?;
            self.check_scope_node(&snapshot, node)?;
            Ok(node)
        };
        let board_arg = |ids: &[&str]| -> CliResult<()> {
            let id = ids
                .iter()
                .find_map(|key| args.get(*key).and_then(|v| v.as_str()))
                .unwrap_or("");
            self.check_scope_board(id)
        };
        match command {
            "workspace_create_board" => {
                return Err(CliError::out_of_scope(
                    "Criar board não é permitido com --scope ativo.",
                ))
            }
            "workspace_update_board" | "workspace_delete_board" => board_arg(&["id", "boardId"])?,
            "workspace_create_node" => {
                let board = args.get("board").and_then(|v| v.as_str()).unwrap_or("");
                if board == "phase" {
                    let phase = args.get("phase").and_then(|v| v.as_str()).unwrap_or("");
                    let owner = snapshot
                        .boards
                        .values()
                        .find(|b| b.phases.iter().any(|p| p.id == phase));
                    let Some(owner) = owner else {
                        return Err(CliError::not_found(format!(
                            "Fase “{phase}” não encontrada."
                        )));
                    };
                    self.check_scope_board(&owner.id)?;
                } else {
                    self.check_scope_board(board)?;
                }
            }
            "workspace_update_node" | "workspace_delete_node" => {
                node_arg("id")?;
            }
            "workspace_move_nodes" => {
                if let Some(moves) = args.get("moves").and_then(|v| v.as_array()) {
                    for item in moves {
                        let id = item.get("id").and_then(|v| v.as_str()).unwrap_or("");
                        let node = snapshot.node(id).ok_or_else(|| {
                            CliError::not_found(format!("Node “{id}” não encontrado."))
                        })?;
                        self.check_scope_node(&snapshot, node)?;
                    }
                }
            }
            "workspace_create_edge" => {
                node_arg("from")?;
                node_arg("to")?;
            }
            "workspace_delete_edge" => {
                let id = args.get("id").and_then(|v| v.as_str()).unwrap_or("");
                let edge = snapshot.edges.iter().find(|e| e.id == id).ok_or_else(|| {
                    CliError::not_found(format!("Relação “{id}” não encontrada."))
                })?;
                for node_id in [&edge.from, &edge.to] {
                    let node = snapshot.node(node_id).ok_or_else(|| {
                        CliError::not_found(format!("Node “{node_id}” não encontrado."))
                    })?;
                    self.check_scope_node(&snapshot, node)?;
                }
            }
            "workspace_create_context" => {
                if let Some(scope_arg) = args.get("scope").and_then(|v| v.as_str()) {
                    let owner = if let Some(board) = snapshot.boards.get(scope_arg) {
                        Some(board.id.as_str())
                    } else {
                        snapshot
                            .boards
                            .values()
                            .find(|b| b.phases.iter().any(|p| p.id == scope_arg))
                            .map(|b| b.id.as_str())
                    };
                    if let Some(owner) = owner {
                        self.check_scope_board(owner)?;
                    }
                }
                if let Some(ids) = args.get("ids").and_then(|v| v.as_array()) {
                    for value in ids {
                        let id = value.as_str().unwrap_or("");
                        let node = snapshot.node(id).ok_or_else(|| {
                            CliError::not_found(format!("Node “{id}” não encontrado."))
                        })?;
                        self.check_scope_node(&snapshot, node)?;
                    }
                }
            }
            "workspace_move_deliverable" => {
                node_arg("nodeId")?;
                let phase = args.get("phaseId").and_then(|v| v.as_str()).unwrap_or("");
                let owner = snapshot
                    .boards
                    .values()
                    .find(|b| b.phases.iter().any(|p| p.id == phase));
                let Some(owner) = owner else {
                    return Err(CliError::not_found(format!(
                        "Fase “{phase}” não encontrada."
                    )));
                };
                self.check_scope_board(&owner.id)?;
            }
            "workspace_create_session" => {
                let board = args.get("board").and_then(|v| v.as_str()).unwrap_or("");
                if board == "phase" {
                    let phase = args.get("phase").and_then(|v| v.as_str()).unwrap_or("");
                    let owner = snapshot
                        .boards
                        .values()
                        .find(|b| b.phases.iter().any(|p| p.id == phase));
                    let Some(owner) = owner else {
                        return Err(CliError::not_found(format!(
                            "Fase “{phase}” não encontrada."
                        )));
                    };
                    self.check_scope_board(&owner.id)?;
                } else {
                    self.check_scope_board(board)?;
                }
            }
            "session_send"
            | "session_queue_message"
            | "session_retry"
            | "session_cancel"
            | "session_reconcile"
            | "session_permission_reply"
            | "session_form_reply" => {
                if let Some(id) = args.get("sessionId").and_then(|v| v.as_str()) {
                    let node = snapshot.node(id).ok_or_else(|| {
                        CliError::not_found(format!("Sessão “{id}” não encontrada."))
                    })?;
                    self.check_scope_node(&snapshot, node)?;
                }
                if let Some(id) = args.get("taskId").and_then(|v| v.as_str()) {
                    let node = snapshot.node(id).ok_or_else(|| {
                        CliError::not_found(format!("Task “{id}” não encontrada."))
                    })?;
                    self.check_scope_node(&snapshot, node)?;
                }
            }
            other => {
                let _ = scope;
                return Err(CliError::out_of_scope(format!(
                    "Comando “{other}” não é permitido com --scope/POLV_SCOPE ativo."
                )));
            }
        }
        Ok(())
    }

    pub fn dispatch_read(&self, command: &str, args: Value) -> CliResult<Value> {
        self.check_service_scope(command, &args)?;
        polv_service::dispatch_raw(&self.db, command, args).map_err(Into::into)
    }

    /// Executa um comando de escrita, aplicando dry-run e auditoria.
    pub fn dispatch_mut(
        &self,
        command: &str,
        args: Value,
        target: Option<&str>,
    ) -> CliResult<Value> {
        self.ensure_writable()?;
        self.check_service_scope(command, &args)?;
        if self.dry_run {
            return Ok(json!({
                "dryRun": true,
                "command": command,
                "args": args,
            }));
        }
        let result = polv_service::dispatch_raw(&self.db, command, args.clone());
        match result {
            Ok(value) => {
                self.audit(command, target, "ok", &summarize_args(&args));
                Ok(value)
            }
            Err(err) => {
                self.audit(
                    command,
                    target,
                    "error",
                    &json!({"args": summarize_args(&args), "error": {"code": err.code, "message": err.message}}),
                );
                Err(err.into())
            }
        }
    }

    pub fn audit(&self, command: &str, target: Option<&str>, status: &str, detail: &Value) {
        let _ =
            polv_store::append_audit_event(&self.db, &self.actor, command, target, status, detail);
    }
}

pub fn summarize_args(args: &Value) -> Value {
    fn walk(value: &Value, key: &str) -> Value {
        if matches!(key, "content" | "data") {
            return json!(format!("<{} bytes omitido>", value.to_string().len()));
        }
        match value {
            Value::String(text) => {
                if text.chars().count() > 280 {
                    let cut: String = text.chars().take(280).collect();
                    json!(format!("{cut}…"))
                } else {
                    json!(text)
                }
            }
            Value::Array(arr) => Value::Array(arr.iter().map(|v| walk(v, "")).collect()),
            Value::Object(map) => {
                Value::Object(map.iter().map(|(k, v)| (k.clone(), walk(v, k))).collect())
            }
            other => other.clone(),
        }
    }
    walk(args, "")
}

fn env_session() -> CliResult<String> {
    let session = std::env::var("POLV_SESSION").unwrap_or_default();
    if session.trim().is_empty() {
        return Err(CliError::new(
            "config",
            "Defina POLV_SESSION ou use --session/--task.",
        ));
    }
    Ok(session)
}

fn active_task(conn: &Connection, session: &str) -> CliResult<CliTask> {
    polv_store::cli_task(conn, session)?
        .ok_or_else(|| CliError::new("not_found", "Sessão sem tarefa vinculada."))
}

pub fn read_stdin() -> CliResult<String> {
    let mut input = String::new();
    std::io::stdin().read_to_string(&mut input)?;
    Ok(input)
}

pub fn write_line(text: &str) {
    let mut out = std::io::stdout().lock();
    if writeln!(out, "{text}").is_err() {
        std::process::exit(0);
    }
}

pub fn output(ctx: &Ctx, value: &Value) -> CliResult<()> {
    let text = if ctx.pretty {
        serde_json::to_string_pretty(value)?
    } else {
        serde_json::to_string(value)?
    };
    write_line(&text);
    Ok(())
}

fn run_legacy_apply(
    ctx: &Ctx,
    conn: &mut Connection,
    session: &str,
    task: &CliTask,
) -> CliResult<()> {
    ctx.ensure_writable()?;
    let raw = read_stdin()?;
    let payload: Value =
        serde_json::from_str(&raw).map_err(|e| CliError::invalid(format!("JSON inválido: {e}")))?;
    let obj = payload
        .as_object()
        .ok_or_else(|| CliError::invalid("Seções inválidas. Consulte polv --help."))?;
    if let Some(batch_task) = obj.get("task") {
        let batch_obj = batch_task
            .as_object()
            .ok_or_else(|| CliError::invalid("O lote pertence a outra tarefa."))?;
        let id = batch_obj.get("id").and_then(|v| v.as_str()).unwrap_or("");
        let project = batch_obj
            .get("project")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if id != task.id || project != task.project {
            return Err(CliError::invalid("O lote pertence a outra tarefa."));
        }
    }
    let list = obj
        .get("sections")
        .and_then(|v| v.as_array())
        .filter(|arr| !arr.is_empty() && arr.len() <= 100)
        .ok_or_else(|| CliError::invalid("Seções inválidas. Consulte polv --help."))?;
    let mut sections = Vec::with_capacity(list.len());
    for value in list {
        sections.push(validate_context_section(value)?);
    }
    if ctx.dry_run {
        let existing = polv_store::cli_sections(conn, &task.id)?;
        let already: usize = sections
            .iter()
            .filter(|section| {
                existing
                    .iter()
                    .any(|current| current.id == section.id && current == *section)
            })
            .count();
        output(
            ctx,
            &json!({"dryRun": true, "task": task.id, "added": sections.len() - already}),
        )?;
        return Ok(());
    }
    let added = polv_store::cli_apply_sections(conn, session, task, &sections)?;
    ctx.audit(
        "apply",
        Some(&task.id),
        "ok",
        &json!({"added": added, "legacy": true}),
    );
    output(ctx, &json!({"task": task.id, "added": added}))
}

fn run_legacy_attach(
    ctx: &Ctx,
    conn: &mut Connection,
    session: &str,
    task: &CliTask,
    section: &str,
    file: &str,
) -> CliResult<()> {
    ctx.ensure_writable()?;
    let metadata = std::fs::metadata(file)
        .map_err(|_| CliError::invalid("Arquivo de evidência não encontrado."))?;
    if !metadata.is_file() || metadata.len() > MAX_ATTACH_BYTES {
        return Err(CliError::invalid(
            "A prova de conceito aceita arquivos regulares de até 16 MiB.",
        ));
    }
    let data = std::fs::read(file)?;
    if data.len() as u64 > MAX_ATTACH_BYTES {
        return Err(CliError::invalid(
            "A prova de conceito aceita arquivos regulares de até 16 MiB.",
        ));
    }
    let name = Path::new(file)
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| CliError::invalid("Arquivo inválido."))?
        .to_string();
    if ctx.dry_run {
        output(
            ctx,
            &json!({"dryRun": true, "task": task.id, "section": section, "name": name, "bytes": data.len()}),
        )?;
        return Ok(());
    }
    polv_store::cli_attach_evidence(conn, &task.id, section, &name, &data, session)?;
    ctx.audit(
        "attach",
        Some(&task.id),
        "ok",
        &json!({"section": section, "name": name, "bytes": data.len(), "legacy": true}),
    );
    output(
        ctx,
        &json!({
            "task": task.id,
            "section": section,
            "name": name,
            "bytes": data.len(),
        }),
    )
}

pub fn run_batch(ctx: &Ctx, idempotency_key: Option<&str>) -> CliResult<Value> {
    ctx.ensure_writable()?;
    ctx.deny_scoped("apply --ops")?;
    let raw = read_stdin()?;
    let payload: Value =
        serde_json::from_str(&raw).map_err(|e| CliError::invalid(format!("JSON inválido: {e}")))?;
    let ops = payload
        .as_array()
        .cloned()
        .or_else(|| {
            payload
                .get("operations")
                .and_then(|v| v.as_array())
                .cloned()
        })
        .ok_or_else(|| CliError::invalid("Informe uma lista de operações {command,args}."))?;
    if ops.is_empty() || ops.len() > 100 {
        return Err(CliError::invalid(
            "O lote deve conter de 1 a 100 operações.",
        ));
    }
    if let Some(key) = idempotency_key {
        if let Some(previous) = polv_store::get_idempotent_result(&ctx.db, key)? {
            return Ok(json!({"idempotent": true, "key": key, "result": previous}));
        }
    }
    if ctx.dry_run {
        // Valida o lote em uma cópia temporária via VACUUM INTO.
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let temp = std::env::temp_dir().join(format!("polv-dryrun-{stamp}.sqlite"));
        let conn = polv_store::open(&ctx.db)?;
        conn.execute("VACUUM INTO ?1", [temp.to_string_lossy().to_string()])
            .map_err(|e| CliError::new("store", e.to_string()))?;
        let mut results = Vec::new();
        let mut error: Option<CliError> = None;
        for (index, op) in ops.iter().enumerate() {
            let command = op
                .get("command")
                .and_then(|v| v.as_str())
                .ok_or_else(|| CliError::invalid("Operação sem campo command."))?;
            if !is_workspace_command(command) {
                error = Some(CliError::invalid(format!(
                    "Operação {index}: comando “{command}” não é permitido em apply --ops."
                )));
                break;
            }
            let args = op.get("args").cloned().unwrap_or_else(|| json!({}));
            match polv_service::dispatch_raw(&temp, command, args) {
                Ok(value) => results.push(
                    json!({"index": index, "command": command, "result": compact_result(value)}),
                ),
                Err(err) => {
                    error = Some(CliError::from(err).with_details(json!({"index": index})));
                    break;
                }
            }
        }
        let _ = std::fs::remove_file(&temp);
        if let Some(err) = error {
            return Err(err);
        }
        return Ok(json!({"dryRun": true, "validated": true, "operations": results}));
    }
    let mut results = Vec::new();
    for (index, op) in ops.iter().enumerate() {
        let command = op
            .get("command")
            .and_then(|v| v.as_str())
            .ok_or_else(|| CliError::invalid("Operação sem campo command."))?;
        if !is_workspace_command(command) {
            return Err(CliError::invalid(format!(
                "Operação {index}: comando “{command}” não é permitido em apply --ops."
            )));
        }
        let args = op.get("args").cloned().unwrap_or_else(|| json!({}));
        let value = polv_service::dispatch_raw(&ctx.db, command, args.clone()).map_err(|err| {
            CliError::from(err).with_details(json!({"index": index, "command": command}))
        })?;
        ctx.audit(
            command,
            extract_target(&value, &args).as_deref(),
            "ok",
            &summarize_args(&args),
        );
        results.push(json!({
            "index": index,
            "command": command,
            "result": compact_result(value),
        }));
    }
    let response = json!({"ok": true, "operations": results});
    if let Some(key) = idempotency_key {
        polv_store::save_idempotent_result(&ctx.db, key, &response)?;
    }
    Ok(response)
}

pub fn is_workspace_command(command: &str) -> bool {
    matches!(
        command,
        "workspace_update_name"
            | "workspace_create_board"
            | "workspace_update_board"
            | "workspace_delete_board"
            | "workspace_create_node"
            | "workspace_update_node"
            | "workspace_delete_node"
            | "workspace_move_nodes"
            | "workspace_create_edge"
            | "workspace_delete_edge"
            | "workspace_create_context"
            | "workspace_move_deliverable"
            | "workspace_create_session"
            | "workspace_set_preference"
            | "workspace_first_note"
    )
}

pub fn compact_result(value: Value) -> Value {
    if let Some(snapshot) = value.get("snapshot") {
        let mut out = serde_json::Map::new();
        for (k, v) in value.as_object().unwrap_or(&serde_json::Map::new()) {
            if k == "snapshot" {
                out.insert(
                    k.clone(),
                    json!({
                        "workspaceName": snapshot.get("workspaceName"),
                        "boards": snapshot.get("boards").and_then(|b| b.as_object()).map(|m| m.len()),
                        "nodes": snapshot.get("nodes").and_then(|n| n.as_array()).map(|a| a.len()),
                        "edges": snapshot.get("edges").and_then(|e| e.as_array()).map(|a| a.len()),
                    }),
                );
            } else {
                out.insert(k.clone(), v.clone());
            }
        }
        Value::Object(out)
    } else {
        value
    }
}

pub fn extract_target(value: &Value, args: &Value) -> Option<String> {
    for key in ["boardId", "nodeId", "edgeId"] {
        if let Some(v) = value.get(key).and_then(|v| v.as_str()) {
            return Some(v.to_string());
        }
    }
    for key in ["id", "boardId", "nodeId", "edgeId"] {
        if let Some(v) = args.get(key).and_then(|v| v.as_str()) {
            return Some(v.to_string());
        }
    }
    None
}

fn run_events(ctx: &Ctx, since: i64, limit: i64, follow: bool) -> CliResult<()> {
    let conn = ctx.conn()?;
    let mut cursor = since;
    loop {
        let events = polv_store::list_audit_events(&conn, cursor, limit.clamp(1, 500))?;
        if events.is_empty() && !follow {
            output(ctx, &json!({"events": [], "lastId": cursor}))?;
            return Ok(());
        }
        if let Some(last) = events.last() {
            cursor = last.id;
        }
        if follow {
            for event in &events {
                write_line(&serde_json::to_string(event)?);
            }
            std::thread::sleep(Duration::from_millis(500));
        } else {
            let last_id = events.last().map(|e| e.id).unwrap_or(cursor);
            output(ctx, &json!({"events": events, "lastId": last_id}))?;
            return Ok(());
        }
    }
}

fn run_watch(
    ctx: &Ctx,
    since: Option<i64>,
    interval_ms: u64,
    once: bool,
    max_events: Option<usize>,
) -> CliResult<()> {
    let conn = ctx.conn()?;
    let mut cursor = match since {
        Some(value) => value,
        None => polv_store::latest_audit_id(&conn)?,
    };
    let mut emitted = 0usize;
    loop {
        let events = polv_store::list_audit_events(&conn, cursor, 200)?;
        for event in &events {
            write_line(&serde_json::to_string(event)?);
            cursor = event.id;
            emitted += 1;
            if max_events.is_some_and(|max| emitted >= max) {
                return Ok(());
            }
        }
        if once {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(interval_ms.max(50)));
    }
}

fn run_status(ctx: &Ctx) -> CliResult<Value> {
    let snapshot = ctx.load()?;
    let conn = ctx.conn()?;
    let factories = polv_service::factory::list(&ctx.db)
        .ok()
        .and_then(|v| {
            v.get("factories")
                .and_then(|f| f.as_array())
                .map(|a| a.len())
        })
        .unwrap_or(0);
    let boards = snapshot.boards.len();
    let nodes = snapshot.nodes.len();
    let edges = snapshot.edges.len();
    let tasks = snapshot.nodes.iter().filter(|n| n.kind == "task").count();
    let needs = snapshot
        .nodes
        .iter()
        .filter(|n| {
            (n.kind == "task"
                && n.state() != "done"
                && (n.bool_field("needs")
                    || n.str_field("impediment").is_some_and(|s| !s.is_empty())))
                || (n.kind == "approval" && n.state() == "pending")
        })
        .count();
    let runtime = polv_service::session::runtime_check();
    Ok(json!({
        "version": env!("CARGO_PKG_VERSION"),
        "dbPath": ctx.db.to_string_lossy(),
        "workspaceName": snapshot.workspace_name,
        "onboarded": snapshot.onboarded,
        "revision": polv_store::latest_audit_id(&conn)?,
        "counts": {
            "boards": boards,
            "nodes": nodes,
            "edges": edges,
            "tasks": tasks,
            "needsYou": needs,
            "factories": factories,
        },
        "runtime": runtime,
        "actor": ctx.actor,
        "scope": ctx.scope,
    }))
}

fn run_doctor(ctx: &Ctx) -> CliResult<Value> {
    let mut checks = Vec::new();
    let exists = ctx.db.exists();
    checks.push(json!({"name": "database_file", "ok": exists, "detail": ctx.db.to_string_lossy()}));
    let snapshot = ctx.load()?;
    checks.push(json!({"name": "workspace_snapshot", "ok": true, "detail": {"boards": snapshot.boards.len(), "nodes": snapshot.nodes.len()}}));
    let conn = ctx.conn()?;
    let schema: i64 = conn
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .map_err(|e| CliError::new("store", e.to_string()))?;
    checks.push(json!({"name": "schema_version", "ok": schema == polv_store::SCHEMA_VERSION, "detail": {"current": schema, "expected": polv_store::SCHEMA_VERSION}}));
    checks.push(json!({"name": "audit_log", "ok": true, "detail": {"latestId": polv_store::latest_audit_id(&conn)?}}));
    let runtime = polv_service::session::runtime_check();
    checks.push(json!({"name": "opencode", "ok": runtime.opencode_available, "detail": runtime}));
    let factory_list = polv_service::factory::list(&ctx.db);
    checks.push(json!({"name": "factories", "ok": factory_list.is_ok(), "detail": factory_list.map(|v| v.get("factories").and_then(|f| f.as_array()).map(|a| a.len()).unwrap_or(0)).unwrap_or(0)}));
    let ok = checks
        .iter()
        .filter(|c| c.get("name").and_then(|n| n.as_str()) != Some("opencode"))
        .all(|c| c.get("ok").and_then(|v| v.as_bool()).unwrap_or(false));
    Ok(json!({"ok": ok, "checks": checks}))
}

pub(crate) fn clap_command_json(cmd: &clap::Command) -> Value {
    let args: Vec<Value> = cmd
        .get_arguments()
        .map(|arg| {
            json!({
                "id": arg.get_id().as_str(),
                "long": arg.get_long(),
                "short": arg.get_short().map(|c| c.to_string()),
                "help": arg.get_help().map(|h| h.to_string()),
                "required": arg.is_required_set(),
                "takesValue": arg.get_action().takes_values(),
                "positional": arg.is_positional(),
            })
        })
        .collect();
    let subcommands: Vec<Value> = cmd
        .get_subcommands()
        .filter(|sub| sub.get_name() != "help")
        .map(clap_command_json)
        .collect();
    json!({
        "name": cmd.get_name(),
        "about": cmd.get_about().map(|a| a.to_string()),
        "args": args,
        "subcommands": subcommands,
    })
}

fn run(cli: Cli) -> CliResult<()> {
    let ctx = Ctx::from_cli(&cli);
    let value = match cli.command {
        Commands::Status => run_status(&ctx)?,
        Commands::Doctor => run_doctor(&ctx)?,
        Commands::Schema => {
            let mut command = Cli::command();
            command.build();
            json!({
                "name": "polv",
                "version": env!("CARGO_PKG_VERSION"),
                "protocol": {
                    "output": "JSON no stdout; erros estruturados no stderr",
                    "exitCodes": {"0": "sucesso", "1": "erro de domínio/validação/IO", "2": "uso inválido"},
                    "env": ["POLV_DB", "POLV_ACTOR", "POLV_SCOPE", "POLV_READ_ONLY", "POLV_SESSION", "POLV_TASK"]
                },
                "command": clap_command_json(&command),
            })
        }
        Commands::Events {
            since,
            limit,
            follow,
        } => {
            run_events(&ctx, since, limit, follow)?;
            return Ok(());
        }
        Commands::Watch {
            since,
            interval_ms,
            once,
            max_events,
        } => {
            run_watch(&ctx, since, interval_ms, once, max_events)?;
            return Ok(());
        }
        Commands::Workspace { action } => workspace::run_workspace(&ctx, action)?,
        Commands::Board { action } => workspace::run_board(&ctx, action)?,
        Commands::Node { action } => workspace::run_node(&ctx, action)?,
        Commands::Edge { action } => workspace::run_edge(&ctx, action)?,
        Commands::Task { action } => task::run_task(&ctx, action)?,
        Commands::Approval { action } => task::run_approval(&ctx, action)?,
        Commands::Artifact { action } => task::run_artifact(&ctx, action)?,
        Commands::Session { action } => session_cmd::run_session(&ctx, action)?,
        Commands::Factory { action } => factory_cmd::run_factory(&ctx, action)?,
        Commands::Context { session, task } => {
            let session_hint = session.or_else(|| std::env::var("POLV_SESSION").ok());
            let task_hint = task.or_else(|| std::env::var("POLV_TASK").ok());
            if let Some(value) = session_cmd::try_app_context(&ctx, session_hint, task_hint)? {
                value
            } else {
                let session = env_session()?;
                let conn = ctx.conn()?;
                let task = active_task(&conn, &session)?;
                serde_json::to_value(task)?
            }
        }
        Commands::Apply {
            ops,
            idempotency_key,
        } => {
            if ops {
                run_batch(&ctx, idempotency_key.as_deref())?
            } else {
                let session = env_session()?;
                let mut conn = ctx.conn()?;
                let task = active_task(&conn, &session)?;
                run_legacy_apply(&ctx, &mut conn, &session, &task)?;
                return Ok(());
            }
        }
        Commands::Attach { section, file } => {
            let session = env_session()?;
            let mut conn = ctx.conn()?;
            let task = active_task(&conn, &session)?;
            run_legacy_attach(&ctx, &mut conn, &session, &task, &section, &file)?;
            return Ok(());
        }
        Commands::Evidence => {
            let session = env_session()?;
            let conn = ctx.conn()?;
            let task = active_task(&conn, &session)?;
            serde_json::to_value(polv_store::cli_evidence(&conn, &task.id)?)?
        }
        Commands::Export => {
            let session = env_session()?;
            let conn = ctx.conn()?;
            let task = active_task(&conn, &session)?;
            let sections = polv_store::cli_sections(&conn, &task.id)?;
            json!({"task": task, "sections": sections})
        }
        Commands::Templates { action } => match action {
            TemplateAction::List => serde_json::to_value(board_templates())?,
            TemplateAction::Show { id } => serde_json::to_value(board_template(&id)?)?,
        },
        Commands::Demo => {
            let session = env_session()?;
            if ctx.db.exists() && ctx.db.metadata().map(|m| m.len() > 0).unwrap_or(false) {
                return Err(CliError::invalid(
                    "Use um caminho novo para a demonstração.",
                ));
            }
            let task = CliTask {
                id: "relatorios".into(),
                project: "Koreto".into(),
                title: "Exportação de relatórios".into(),
                goal: "Analisar os dados filtrados em outras ferramentas.".into(),
            };
            polv_store::cli_bind_task(&ctx.db, &session, &task)?;
            polv_store::save_snapshot(&ctx.db, &polv_core::example_snapshot())?;
            serde_json::to_value(task)?
        }
        Commands::Mcp => {
            mcp::serve(&ctx)?;
            return Ok(());
        }
        Commands::Serve { bind, token } => {
            http::serve(&ctx, &bind, token.as_deref())?;
            return Ok(());
        }
    };
    output(&ctx, &value)
}

fn main() {
    let cli = Cli::parse();
    let pretty = cli.pretty;
    match run(cli) {
        Ok(()) => {}
        Err(err) => {
            let mut payload = json!({
                "error": {
                    "code": err.code,
                    "message": err.message,
                }
            });
            if let Some(details) = err.details {
                payload["error"]["details"] = details;
            }
            let text = if pretty {
                serde_json::to_string_pretty(&payload).unwrap_or_else(|_| payload.to_string())
            } else {
                payload.to_string()
            };
            eprintln!("{text}");
            std::process::exit(1);
        }
    }
}
