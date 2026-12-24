use crate::workspace::{find_node, find_task, update_node_patch};
use crate::{split_csv_pub as split_csv, CliError, CliResult, Ctx};
use clap::Subcommand;
use polv_core::{Node, WorkspaceSnapshot};
use serde_json::{json, Value};
use std::time::{Duration, Instant};

#[derive(Subcommand, Debug)]
pub enum SessionAction {
    /// Lista sessões
    List {
        #[arg(long)]
        board: Option<String>,
        #[arg(long)]
        status: Option<String>,
    },
    /// Mostra a sessão completa
    Show { id: String },
    /// Cria uma sessão de agente
    Create {
        #[arg(long)]
        board: String,
        #[arg(long)]
        title: String,
        #[arg(long)]
        phase: Option<String>,
        #[arg(long)]
        task: Option<String>,
        #[arg(long)]
        context: Option<String>,
        #[arg(long)]
        x: Option<f64>,
        #[arg(long)]
        y: Option<f64>,
        #[arg(long)]
        model: Option<String>,
        #[arg(long)]
        provider: Option<String>,
        #[arg(long)]
        variant: Option<String>,
    },
    /// Mostra o contexto ativo da sessão (e task opcional)
    Context {
        id: String,
        #[arg(long)]
        task: Option<String>,
    },
    /// Substitui o contexto da sessão
    SetContext {
        id: String,
        #[arg(long)]
        ids: String,
    },
    /// Adiciona nodes ao contexto da sessão
    AddContext {
        id: String,
        #[arg(long)]
        ids: String,
    },
    /// Remove nodes do contexto efetivo da sessão
    RemoveContext {
        id: String,
        #[arg(long)]
        ids: String,
    },
    /// Envia mensagem para a sessão
    Send {
        id: String,
        text: String,
        #[arg(long)]
        task: Option<String>,
        #[arg(long)]
        update_context: bool,
        #[arg(long)]
        wait: bool,
        #[arg(long, default_value_t = 120)]
        timeout_secs: u64,
    },
    /// Lista mensagens da sessão
    Messages { id: String },
    /// Cancela a execução em andamento
    Cancel { id: String },
    /// Repete a última mensagem falha
    Retry {
        id: String,
        #[arg(long)]
        task: Option<String>,
        #[arg(long)]
        wait: bool,
        #[arg(long, default_value_t = 120)]
        timeout_secs: u64,
    },
    /// Reconcilia execuções abertas com o OpenCode
    Reconcile {
        #[arg(long)]
        session: Option<String>,
    },
    /// Enfileira mensagem offline
    Queue {
        id: String,
        text: String,
        #[arg(long)]
        task: Option<String>,
    },
    /// Responde permissão pendente (once|reject)
    ReplyPermission {
        id: String,
        #[arg(long)]
        request_id: String,
        #[arg(long)]
        decision: String,
    },
    /// Responde formulário pendente
    ReplyForm {
        id: String,
        #[arg(long)]
        form_id: String,
        #[arg(long)]
        answer: String,
    },
}

fn session_summary(node: &Node) -> Value {
    json!({
        "id": node.id,
        "title": node.title,
        "board": node.board,
        "phase": node.phase,
        "status": node.str_field("status"),
        "agent": node.str_field("agent"),
        "model": node.str_field("model"),
        "typing": node.bool_field("typing"),
        "error": node.str_field("error"),
        "messages": node.array("messages").len(),
        "context": node.array("context").len(),
        "excludedContext": node.array("excludedContext").len(),
        "pendingAsks": node.array("pendingAsks").len(),
        "version": node.version,
    })
}

fn find_session<'a>(snapshot: &'a WorkspaceSnapshot, id: &str) -> CliResult<&'a Node> {
    let node = find_node(snapshot, id)?;
    if node.kind != "session" {
        return Err(CliError::invalid(format!(
            "Node “{id}” não é uma sessão (tipo: {}).",
            node.kind
        )));
    }
    Ok(node)
}

fn task_for_session<'a>(snapshot: &'a WorkspaceSnapshot, session_id: &str) -> Option<&'a Node> {
    snapshot.nodes.iter().find(|n| {
        n.kind == "task"
            && n.array("chats")
                .iter()
                .any(|v| v.as_str() == Some(session_id))
    })
}

fn context_ids(
    snapshot: &WorkspaceSnapshot,
    session: Option<&Node>,
    task: Option<&Node>,
) -> Vec<String> {
    let mut ids: Vec<String> = Vec::new();
    let mut task_ids: Vec<String> = Vec::new();
    if let Some(task) = task {
        for doc_id in task
            .array("docs")
            .iter()
            .filter_map(|v| v.as_str().map(str::to_string))
        {
            if let Some(doc) = snapshot.node(&doc_id) {
                if doc.kind == "context" {
                    for ref_id in doc
                        .array("refs")
                        .iter()
                        .filter_map(|v| v.as_str().map(str::to_string))
                    {
                        if snapshot.node(&ref_id).is_some() && !task_ids.contains(&ref_id) {
                            task_ids.push(ref_id);
                        }
                    }
                } else if !task_ids.contains(&doc_id) {
                    task_ids.push(doc_id);
                }
            }
        }
        ids.extend(task_ids.clone());
    }
    if let Some(session) = session {
        for id in session
            .array("context")
            .iter()
            .filter_map(|v| v.as_str().map(str::to_string))
        {
            if !task_ids.contains(&id) && !ids.contains(&id) {
                ids.push(id);
            }
        }
    }
    let excluded: Vec<String> = session
        .map(|s| {
            s.array("excludedContext")
                .iter()
                .filter_map(|v| v.as_str().map(str::to_string))
                .collect()
        })
        .unwrap_or_default();
    ids.retain(|id| !excluded.contains(id) && snapshot.node(id).is_some());
    ids
}

fn context_payload(
    snapshot: &WorkspaceSnapshot,
    session: Option<&Node>,
    task: Option<&Node>,
    full_nodes: bool,
) -> Value {
    let ids = context_ids(snapshot, session, task);
    let nodes: Vec<Value> = ids
        .iter()
        .filter_map(|id| snapshot.node(id))
        .map(|node| {
            if full_nodes {
                serde_json::to_value(node).unwrap_or(Value::Null)
            } else {
                crate::workspace::node_summary(node)
            }
        })
        .collect();
    let snapshot_map = session
        .and_then(|s| s.get("snapshot"))
        .cloned()
        .unwrap_or(Value::Null);
    json!({
        "task": task,
        "session": session,
        "activeContextIds": ids,
        "nodes": nodes,
        "snapshot": snapshot_map,
        "tokens": ids
            .iter()
            .filter_map(|id| snapshot.node(id))
            .map(|n| n.tokens)
            .sum::<i64>(),
    })
}

pub fn try_app_context(
    ctx: &Ctx,
    session_hint: Option<String>,
    task_hint: Option<String>,
) -> CliResult<Option<Value>> {
    let snapshot = ctx.load()?;
    let session_hint = session_hint
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let task_hint = task_hint
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let mut task = task_hint
        .as_deref()
        .and_then(|id| snapshot.node(id))
        .filter(|n| n.kind == "task");
    let mut session = session_hint
        .as_deref()
        .and_then(|id| snapshot.node(id))
        .filter(|n| n.kind == "session");
    if task.is_none() {
        if let Some(hint) = &session_hint {
            if let Some(node) = snapshot.node(hint) {
                if node.kind == "task" {
                    task = Some(node);
                }
            }
        }
    }
    if session.is_none() {
        if let Some(task_node) = task {
            if let Some(chat_id) = task_node
                .array("chats")
                .iter()
                .filter_map(|v| v.as_str())
                .next()
            {
                session = snapshot.node(chat_id).filter(|n| n.kind == "session");
            }
        }
    }
    if task.is_none() {
        if let Some(session_node) = session {
            task = task_for_session(&snapshot, &session_node.id);
        }
    }
    if task.is_none() && session.is_none() {
        return Ok(None);
    }
    if let Some(node) = session {
        ctx.check_scope_node(&snapshot, node)?;
    }
    if let Some(node) = task {
        ctx.check_scope_node(&snapshot, node)?;
    }
    Ok(Some(context_payload(&snapshot, session, task, true)))
}

fn extract_scope(snapshot: &WorkspaceSnapshot, id: &str) -> String {
    snapshot.node(id).map(|n| n.scope()).unwrap_or_default()
}

fn wait_for_session(ctx: &Ctx, id: &str, timeout_secs: u64) -> CliResult<Value> {
    let started = Instant::now();
    let timeout = Duration::from_secs(timeout_secs.max(1));
    loop {
        let snapshot = ctx.load()?;
        let node = snapshot.node(id).cloned();
        if let Some(node) = &node {
            let typing = node.bool_field("typing");
            let status = node.str_field("status").unwrap_or("");
            let has_asks = node
                .get("pendingAsks")
                .and_then(|v| v.as_array())
                .map(|a| !a.is_empty())
                .unwrap_or(false);
            if !typing || status != "active" || has_asks {
                return Ok(json!({"session": node, "timedOut": false}));
            }
        }
        if started.elapsed() >= timeout {
            return Ok(json!({"session": node, "timedOut": true}));
        }
        // reconcile pode bloquear até o OpenCode ficar ocioso; depois reavalia.
        let value = ctx.dispatch_mut("session_reconcile", json!({"sessionId": id}), Some(id))?;
        if ctx.dry_run {
            return Ok(value);
        }
        std::thread::sleep(Duration::from_millis(150));
    }
}

fn session_from_snapshot_file(ctx: &Ctx, id: &str) -> CliResult<Value> {
    let snapshot = ctx.load()?;
    serde_json::to_value(find_session(&snapshot, id)?).map_err(Into::into)
}

pub fn run_session(ctx: &Ctx, action: SessionAction) -> CliResult<Value> {
    match action {
        SessionAction::List { board, status } => {
            let snapshot = ctx.load()?;
            let items: Vec<Value> = snapshot
                .nodes
                .iter()
                .filter(|n| n.kind == "session")
                .filter(|n| board.as_deref().is_none_or(|b| n.board == b))
                .filter(|n| {
                    status
                        .as_deref()
                        .is_none_or(|s| n.str_field("status") == Some(s))
                })
                .filter(|n| ctx.check_scope_node(&snapshot, n).is_ok())
                .map(session_summary)
                .collect();
            Ok(json!({"count": items.len(), "sessions": items}))
        }
        SessionAction::Show { id } => {
            let snapshot = ctx.load()?;
            let node = find_session(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, node)?;
            serde_json::to_value(node).map_err(Into::into)
        }
        SessionAction::Create {
            board,
            title,
            phase,
            task,
            context,
            x,
            y,
            model,
            provider,
            variant,
        } => {
            ctx.ensure_writable()?;
            let snapshot = ctx.load()?;
            if let Some(task_id) = &task {
                let task_node = find_task(&snapshot, task_id)?;
                ctx.check_scope_node(&snapshot, task_node)?;
            }
            let owner_id = if board == "phase" {
                let phase_id = phase
                    .as_deref()
                    .ok_or_else(|| CliError::invalid("Informe --phase quando --board=phase."))?;
                snapshot
                    .boards
                    .values()
                    .find(|b| b.phases.iter().any(|p| p.id == phase_id))
                    .map(|b| b.id.clone())
                    .ok_or_else(|| {
                        CliError::not_found(format!("Fase “{phase_id}” não encontrada."))
                    })?
            } else {
                if !snapshot.boards.contains_key(&board) {
                    return Err(CliError::not_found(format!(
                        "Board “{board}” não encontrado."
                    )));
                }
                board.clone()
            };
            ctx.check_scope_board(&owner_id)?;
            let context_ids: Vec<String> = context.as_deref().map(split_csv).unwrap_or_default();
            let result = ctx.dispatch_mut(
                "workspace_create_session",
                json!({
                    "board": board,
                    "phase": phase,
                    "title": title,
                    "context": context_ids,
                    "x": x.unwrap_or(24.0),
                    "y": y.unwrap_or(130.0),
                    "model": model,
                    "modelProvider": provider,
                    "modelVariant": variant,
                }),
                None,
            )?;
            if ctx.dry_run {
                return Ok(result);
            }
            let node_id = result
                .get("nodeId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| CliError::new("service", "Resposta sem nodeId."))?
                .to_string();
            if let Some(task_id) = &task {
                let fresh = ctx.load()?;
                let task_node = find_task(&fresh, task_id)?;
                let mut chats: Vec<String> = task_node
                    .array("chats")
                    .iter()
                    .filter_map(|v| v.as_str().map(str::to_string))
                    .collect();
                if !chats.iter().any(|c| c == &node_id) {
                    chats.push(node_id.clone());
                }
                let _ = update_node_patch(ctx, task_id, json!({"chats": chats}), None, true)?;
            }
            session_from_snapshot_file(ctx, &node_id)
        }
        SessionAction::Context { id, task } => {
            let snapshot = ctx.load()?;
            let session = find_session(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, session)?;
            let task_node = match task {
                Some(task_id) => Some(find_task(&snapshot, &task_id)?),
                None => task_for_session(&snapshot, &id),
            };
            if let Some(task_node) = task_node {
                ctx.check_scope_node(&snapshot, task_node)?;
            }
            Ok(context_payload(&snapshot, Some(session), task_node, false))
        }
        SessionAction::SetContext { id, ids } => {
            let snapshot = ctx.load()?;
            let session = find_session(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, session)?;
            let list = split_csv(&ids);
            let scope = extract_scope(&snapshot, &id);
            for node_id in &list {
                let node = find_node(&snapshot, node_id)?;
                if node.scope() != scope {
                    return Err(CliError::invalid(format!(
                        "Node “{node_id}” está fora do board/fase da sessão."
                    )));
                }
            }
            let result = update_node_patch(
                ctx,
                &id,
                json!({"context": list, "excludedContext": []}),
                None,
                false,
            )?;
            if ctx.dry_run {
                return Ok(result);
            }
            Ok(json!({"session": id, "context": list}))
        }
        SessionAction::AddContext { id, ids } => {
            let snapshot = ctx.load()?;
            let session = find_session(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, session)?;
            let scope = extract_scope(&snapshot, &id);
            let mut context: Vec<String> = session
                .array("context")
                .iter()
                .filter_map(|v| v.as_str().map(str::to_string))
                .collect();
            let mut excluded: Vec<String> = session
                .array("excludedContext")
                .iter()
                .filter_map(|v| v.as_str().map(str::to_string))
                .collect();
            for node_id in split_csv(&ids) {
                let node = find_node(&snapshot, &node_id)?;
                if node.scope() != scope {
                    return Err(CliError::invalid(format!(
                        "Node “{node_id}” está fora do board/fase da sessão."
                    )));
                }
                if !context.contains(&node_id) {
                    context.push(node_id.clone());
                }
                excluded.retain(|x| x != &node_id);
            }
            let result = update_node_patch(
                ctx,
                &id,
                json!({"context": context, "excludedContext": excluded}),
                None,
                false,
            )?;
            if ctx.dry_run {
                return Ok(result);
            }
            Ok(json!({"session": id, "context": context, "excludedContext": excluded}))
        }
        SessionAction::RemoveContext { id, ids } => {
            let snapshot = ctx.load()?;
            let session = find_session(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, session)?;
            let mut excluded: Vec<String> = session
                .array("excludedContext")
                .iter()
                .filter_map(|v| v.as_str().map(str::to_string))
                .collect();
            for node_id in split_csv(&ids) {
                if snapshot.node(&node_id).is_none() {
                    return Err(CliError::not_found(format!(
                        "Node “{node_id}” não encontrado."
                    )));
                }
                if !excluded.contains(&node_id) {
                    excluded.push(node_id);
                }
            }
            let result =
                update_node_patch(ctx, &id, json!({"excludedContext": excluded}), None, false)?;
            if ctx.dry_run {
                return Ok(result);
            }
            Ok(json!({"session": id, "excludedContext": excluded}))
        }
        SessionAction::Send {
            id,
            text,
            task,
            update_context,
            wait,
            timeout_secs,
        } => {
            ctx.ensure_writable()?;
            let snapshot = ctx.load()?;
            let session = find_session(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, session)?;
            if let Some(task_id) = &task {
                let task_node = find_task(&snapshot, task_id)?;
                ctx.check_scope_node(&snapshot, task_node)?;
            }
            let result = ctx.dispatch_mut(
                "session_send",
                json!({
                    "sessionId": id,
                    "taskId": task,
                    "text": text,
                    "updateContext": update_context,
                }),
                Some(&id),
            )?;
            if ctx.dry_run {
                return Ok(result);
            }
            if wait {
                wait_for_session(ctx, &id, timeout_secs)
            } else {
                session_from_snapshot_file(ctx, &id)
            }
        }
        SessionAction::Messages { id } => {
            let snapshot = ctx.load()?;
            let session = find_session(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, session)?;
            Ok(json!({
                "session": id,
                "count": session.array("messages").len(),
                "messages": session.array("messages"),
            }))
        }
        SessionAction::Cancel { id } => {
            ctx.ensure_writable()?;
            let snapshot = ctx.load()?;
            let session = find_session(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, session)?;
            let result = ctx.dispatch_mut("session_cancel", json!({"sessionId": id}), Some(&id))?;
            if ctx.dry_run {
                return Ok(result);
            }
            session_from_snapshot_file(ctx, &id)
        }
        SessionAction::Retry {
            id,
            task,
            wait,
            timeout_secs,
        } => {
            ctx.ensure_writable()?;
            let snapshot = ctx.load()?;
            let session = find_session(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, session)?;
            let result = ctx.dispatch_mut(
                "session_retry",
                json!({"sessionId": id, "taskId": task}),
                Some(&id),
            )?;
            if ctx.dry_run {
                return Ok(result);
            }
            if wait {
                wait_for_session(ctx, &id, timeout_secs)
            } else {
                session_from_snapshot_file(ctx, &id)
            }
        }
        SessionAction::Reconcile { session } => {
            ctx.ensure_writable()?;
            if let Some(id) = &session {
                let snapshot = ctx.load()?;
                let node = find_session(&snapshot, id)?;
                ctx.check_scope_node(&snapshot, node)?;
            }
            let result = ctx.dispatch_mut(
                "session_reconcile",
                json!({"sessionId": session}),
                session.as_deref(),
            )?;
            if ctx.dry_run {
                return Ok(result);
            }
            if let Some(id) = session {
                session_from_snapshot_file(ctx, &id)
            } else {
                let snapshot = ctx.load()?;
                let sessions: Vec<Value> = snapshot
                    .nodes
                    .iter()
                    .filter(|n| n.kind == "session")
                    .filter(|n| ctx.check_scope_node(&snapshot, n).is_ok())
                    .map(session_summary)
                    .collect();
                Ok(json!({"sessions": sessions}))
            }
        }
        SessionAction::Queue { id, text, task } => {
            ctx.ensure_writable()?;
            let snapshot = ctx.load()?;
            let session = find_session(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, session)?;
            let result = ctx.dispatch_mut(
                "session_queue_message",
                json!({"sessionId": id, "taskId": task, "text": text}),
                Some(&id),
            )?;
            if ctx.dry_run {
                return Ok(result);
            }
            session_from_snapshot_file(ctx, &id)
        }
        SessionAction::ReplyPermission {
            id,
            request_id,
            decision,
        } => {
            ctx.require_yes("responder permissão")?;
            if decision != "once" && decision != "reject" {
                return Err(CliError::invalid("Use --decision once ou reject."));
            }
            let snapshot = ctx.load()?;
            let session = find_session(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, session)?;
            let result = ctx.dispatch_mut(
                "session_permission_reply",
                json!({"sessionId": id, "requestId": request_id, "decision": decision}),
                Some(&id),
            )?;
            if ctx.dry_run {
                return Ok(result);
            }
            session_from_snapshot_file(ctx, &id)
        }
        SessionAction::ReplyForm {
            id,
            form_id,
            answer,
        } => {
            ctx.ensure_writable()?;
            let parsed: Value = serde_json::from_str(&answer)
                .map_err(|e| CliError::invalid(format!("--answer deve ser JSON: {e}")))?;
            let snapshot = ctx.load()?;
            let session = find_session(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, session)?;
            let result = ctx.dispatch_mut(
                "session_form_reply",
                json!({"sessionId": id, "formId": form_id, "answer": parsed}),
                Some(&id),
            )?;
            if ctx.dry_run {
                return Ok(result);
            }
            session_from_snapshot_file(ctx, &id)
        }
    }
}
