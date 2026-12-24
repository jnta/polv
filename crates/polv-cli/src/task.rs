use crate::workspace::{
    build_update_patch, find_node, find_task, parse_object, update_node_patch, NodeUpdateArgs,
};
use crate::{CliError, CliResult, Ctx};
use clap::Subcommand;
use polv_core::Node;
use serde_json::{json, Value};

#[derive(Subcommand, Debug)]
#[allow(clippy::large_enum_variant)]
pub enum TaskAction {
    /// Mostra task, critérios e progresso
    Show { id: String },
    /// Atualiza campos da task
    Update {
        id: String,
        #[command(flatten)]
        fields: NodeUpdateArgs,
    },
    /// Gerencia critérios de aceite
    Criteria {
        #[command(subcommand)]
        action: CriteriaAction,
    },
    /// Registra impedimento na task
    Impede {
        task: String,
        #[arg(long)]
        reason: String,
        #[arg(long)]
        kind: Option<String>,
    },
    /// Remove o impedimento da task
    ResolveImpediment { task: String },
    /// Aceita a entrega (valida estado, critérios e impedimento)
    Accept { task: String },
    /// Vincula documento à task
    LinkDoc { task: String, doc: String },
    /// Desvincula documento da task
    UnlinkDoc { task: String, doc: String },
    /// Vincula chat/sessão à task
    LinkChat { task: String, chat: String },
    /// Desvincula chat/sessão da task
    UnlinkChat { task: String, chat: String },
}

#[derive(Subcommand, Debug)]
pub enum CriteriaAction {
    List {
        task: String,
    },
    Add {
        task: String,
        text: String,
    },
    Check {
        task: String,
        index: usize,
    },
    Uncheck {
        task: String,
        index: usize,
    },
    Remove {
        task: String,
        index: usize,
    },
    /// Substitui critérios por um array JSON
    Set {
        task: String,
        json: String,
    },
}

#[derive(Subcommand, Debug)]
pub enum ApprovalAction {
    List {
        #[arg(long)]
        state: Option<String>,
    },
    Show {
        id: String,
    },
    Create {
        #[arg(long)]
        task: Option<String>,
        #[arg(long)]
        board: Option<String>,
        #[arg(long)]
        title: String,
        #[arg(long)]
        desc: Option<String>,
        #[arg(long)]
        requester: Option<String>,
    },
    Decide {
        id: String,
        #[arg(long)]
        decision: String,
        #[arg(long)]
        note: Option<String>,
    },
}

#[derive(Subcommand, Debug)]
pub enum ArtifactAction {
    List {
        #[arg(long)]
        task: Option<String>,
    },
    Show {
        id: String,
    },
    Add {
        #[arg(long)]
        task: String,
        #[arg(long)]
        title: String,
        #[arg(long)]
        meta: Option<String>,
        #[arg(long)]
        body: Option<String>,
        #[arg(long)]
        excerpt: Option<String>,
        #[arg(long)]
        file: Option<String>,
        #[arg(long)]
        data: Option<String>,
    },
    Link {
        task: String,
        artifact: String,
    },
    Unlink {
        task: String,
        artifact: String,
    },
}

fn task_payload(task: &Node) -> Value {
    let criteria = task.array("criteria");
    let checked = criteria
        .iter()
        .filter(|c| c.get("checked").and_then(|v| v.as_bool()).unwrap_or(false))
        .count();
    let total = criteria.len();
    let impediment = task.str_field("impediment").unwrap_or("");
    let accept_ready =
        task.state() == "review" && impediment.trim().is_empty() && total > 0 && checked == total;
    json!({
        "task": task,
        "summary": {
            "state": task.state(),
            "criteriaChecked": checked,
            "criteriaTotal": total,
            "needs": task.bool_field("needs"),
            "impediment": task.str_field("impediment"),
            "acceptReady": accept_ready,
        }
    })
}

fn criteria_json(task: &Node) -> Value {
    let criteria = task.array("criteria");
    let checked = criteria
        .iter()
        .filter(|c| c.get("checked").and_then(|v| v.as_bool()).unwrap_or(false))
        .count();
    json!({
        "task": task.id,
        "checked": checked,
        "total": criteria.len(),
        "criteria": criteria,
    })
}

fn update_task(ctx: &Ctx, task_id: &str, patch: Value, bump: bool) -> CliResult<Value> {
    let snapshot = ctx.load()?;
    let task = find_task(&snapshot, task_id)?;
    ctx.check_scope_node(&snapshot, task)?;
    update_node_patch(ctx, task_id, patch, None, bump)
}

fn bump_task_array(
    ctx: &Ctx,
    task_id: &str,
    field: &str,
    add: Option<&str>,
    remove: Option<&str>,
    validate_kind: Option<&str>,
) -> CliResult<Value> {
    let snapshot = ctx.load()?;
    let task = find_task(&snapshot, task_id)?;
    ctx.check_scope_node(&snapshot, task)?;
    let mut ids: Vec<String> = task
        .array(field)
        .iter()
        .filter_map(|v| v.as_str().map(str::to_string))
        .collect();
    if let Some(id) = add {
        if let Some(kind) = validate_kind {
            let target = find_node(&snapshot, id)?;
            if target.kind != kind {
                return Err(CliError::invalid(format!(
                    "Node “{id}” é do tipo {}, esperado {kind}.",
                    target.kind
                )));
            }
            ctx.check_scope_node(&snapshot, target)?;
        } else if snapshot.node(id).is_none() {
            return Err(CliError::not_found(format!("Node “{id}” não encontrado.")));
        }
        if !ids.iter().any(|x| x == id) {
            ids.push(id.to_string());
        }
    }
    if let Some(id) = remove {
        let before = ids.len();
        ids.retain(|x| x != id);
        if ids.len() == before {
            return Err(CliError::invalid(format!(
                "Node “{id}” não está vinculado em {field}."
            )));
        }
    }
    let result = update_task(ctx, task_id, json!({ field: ids.clone() }), true)?;
    if ctx.dry_run {
        return Ok(result);
    }
    Ok(json!({"task": task_id, field: ids, "node": result}))
}

fn load_criteria(task: &Node) -> Vec<Value> {
    task.array("criteria")
}

fn criteria_index(total: usize, index: usize) -> CliResult<usize> {
    if index == 0 || index > total {
        return Err(CliError::invalid(format!(
            "Índice de critério inválido: {index}. Use de 1 a {total}."
        )));
    }
    Ok(index - 1)
}

fn set_criterion(ctx: &Ctx, task: String, index: usize, checked: bool) -> CliResult<Value> {
    let snapshot = ctx.load()?;
    let task_node = find_task(&snapshot, &task)?;
    ctx.check_scope_node(&snapshot, task_node)?;
    let mut criteria = load_criteria(task_node);
    let idx = criteria_index(criteria.len(), index)?;
    criteria[idx]["checked"] = json!(checked);
    let _ = update_task(ctx, &task, json!({"criteria": criteria}), true)?;
    if ctx.dry_run {
        return Ok(json!({"dryRun": true, "task": task, "criteria": criteria}));
    }
    let fresh = ctx.load()?;
    Ok(criteria_json(find_task(&fresh, &task)?))
}

pub fn run_task(ctx: &Ctx, action: TaskAction) -> CliResult<Value> {
    match action {
        TaskAction::Show { id } => {
            let snapshot = ctx.load()?;
            let task = find_task(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, task)?;
            Ok(task_payload(task))
        }
        TaskAction::Update { id, fields } => {
            let snapshot = ctx.load()?;
            let task = find_task(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, task)?;
            let patch = build_update_patch(&fields, Some(task))?;
            update_node_patch(ctx, &id, patch, fields.expected_version, !fields.no_bump)
        }
        TaskAction::Criteria { action } => match action {
            CriteriaAction::List { task } => {
                let snapshot = ctx.load()?;
                let task = find_task(&snapshot, &task)?;
                ctx.check_scope_node(&snapshot, task)?;
                Ok(criteria_json(task))
            }
            CriteriaAction::Add { task, text } => {
                let snapshot = ctx.load()?;
                let task_node = find_task(&snapshot, &task)?;
                ctx.check_scope_node(&snapshot, task_node)?;
                let mut criteria = load_criteria(task_node);
                criteria.push(json!({"text": text, "checked": false}));
                let _ = update_task(ctx, &task, json!({"criteria": criteria}), true)?;
                if ctx.dry_run {
                    return Ok(json!({"dryRun": true, "task": task, "criteria": criteria}));
                }
                let fresh = ctx.load()?;
                Ok(criteria_json(find_task(&fresh, &task)?))
            }
            CriteriaAction::Check { task, index } => set_criterion(ctx, task, index, true),
            CriteriaAction::Uncheck { task, index } => set_criterion(ctx, task, index, false),
            CriteriaAction::Remove { task, index } => {
                let snapshot = ctx.load()?;
                let task_node = find_task(&snapshot, &task)?;
                ctx.check_scope_node(&snapshot, task_node)?;
                let mut criteria = load_criteria(task_node);
                let idx = criteria_index(criteria.len(), index)?;
                criteria.remove(idx);
                let _ = update_task(ctx, &task, json!({"criteria": criteria}), true)?;
                if ctx.dry_run {
                    return Ok(json!({"dryRun": true, "task": task, "criteria": criteria}));
                }
                let fresh = ctx.load()?;
                Ok(criteria_json(find_task(&fresh, &task)?))
            }
            CriteriaAction::Set { task, json: raw } => {
                let parsed: Value = serde_json::from_str(&raw)
                    .map_err(|e| CliError::invalid(format!("Critérios inválidos: {e}")))?;
                let list = parsed
                    .as_array()
                    .or_else(|| parsed.get("criteria").and_then(|v| v.as_array()))
                    .ok_or_else(|| CliError::invalid("Informe um array JSON de critérios."))?;
                let mut criteria = Vec::new();
                for item in list {
                    let text = item
                        .get("text")
                        .and_then(|v| v.as_str())
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .ok_or_else(|| CliError::invalid("Cada critério precisa de text."))?;
                    let checked = item
                        .get("checked")
                        .and_then(|v| v.as_bool())
                        .unwrap_or(false);
                    criteria.push(json!({"text": text, "checked": checked}));
                }
                let result = update_task(ctx, &task, json!({"criteria": criteria}), true)?;
                if ctx.dry_run {
                    return Ok(result);
                }
                let fresh = ctx.load()?;
                Ok(criteria_json(find_task(&fresh, &task)?))
            }
        },
        TaskAction::Impede { task, reason, kind } => {
            if reason.trim().is_empty() {
                return Err(CliError::invalid("Informe o motivo do impedimento."));
            }
            let mut patch = json!({"impediment": reason.trim(), "needs": true});
            if let Some(kind) = kind {
                patch["impedimentKind"] = json!(kind);
            }
            let result = update_task(ctx, &task, patch, true)?;
            if ctx.dry_run {
                return Ok(result);
            }
            let fresh = ctx.load()?;
            Ok(task_payload(find_task(&fresh, &task)?))
        }
        TaskAction::ResolveImpediment { task } => {
            let result = update_task(
                ctx,
                &task,
                json!({"impediment": Value::Null, "impedimentKind": Value::Null}),
                true,
            )?;
            if ctx.dry_run {
                return Ok(result);
            }
            let fresh = ctx.load()?;
            Ok(task_payload(find_task(&fresh, &task)?))
        }
        TaskAction::Accept { task } => {
            ctx.require_yes("aceitar entrega da task")?;
            let result = update_task(
                ctx,
                &task,
                json!({
                    "state": "done",
                    "needs": false,
                    "impediment": Value::Null,
                    "impedimentKind": Value::Null,
                }),
                true,
            )?;
            if ctx.dry_run {
                return Ok(result);
            }
            let fresh = ctx.load()?;
            Ok(task_payload(find_task(&fresh, &task)?))
        }
        TaskAction::LinkDoc { task, doc } => {
            bump_task_array(ctx, &task, "docs", Some(&doc), None, None)
        }
        TaskAction::UnlinkDoc { task, doc } => {
            bump_task_array(ctx, &task, "docs", None, Some(&doc), None)
        }
        TaskAction::LinkChat { task, chat } => {
            bump_task_array(ctx, &task, "chats", Some(&chat), None, Some("session"))
        }
        TaskAction::UnlinkChat { task, chat } => {
            bump_task_array(ctx, &task, "chats", None, Some(&chat), None)
        }
    }
}

pub fn run_approval(ctx: &Ctx, action: ApprovalAction) -> CliResult<Value> {
    match action {
        ApprovalAction::List { state } => {
            let snapshot = ctx.load()?;
            let items: Vec<Value> = snapshot
                .nodes
                .iter()
                .filter(|n| n.kind == "approval")
                .filter(|n| state.as_deref().is_none_or(|s| n.state() == s))
                .filter(|n| ctx.check_scope_node(&snapshot, n).is_ok())
                .map(|n| serde_json::to_value(n).unwrap_or(Value::Null))
                .collect();
            Ok(json!({"count": items.len(), "approvals": items}))
        }
        ApprovalAction::Show { id } => {
            let snapshot = ctx.load()?;
            let node = find_node(&snapshot, &id)?;
            if node.kind != "approval" {
                return Err(CliError::invalid(format!(
                    "Node “{id}” não é uma aprovação (tipo: {}).",
                    node.kind
                )));
            }
            ctx.check_scope_node(&snapshot, node)?;
            serde_json::to_value(node).map_err(Into::into)
        }
        ApprovalAction::Create {
            task,
            board,
            title,
            desc,
            requester,
        } => {
            ctx.ensure_writable()?;
            let snapshot = ctx.load()?;
            let (target_board, target_phase, parent_task) = if let Some(task_id) = &task {
                let task = find_task(&snapshot, task_id)?;
                ctx.check_scope_node(&snapshot, task)?;
                (task.board.clone(), task.phase.clone(), Some(task.clone()))
            } else if let Some(board_id) = &board {
                if board_id != "phase" {
                    ctx.check_scope_board(board_id)?;
                } else if ctx.scope.is_some() {
                    return Err(CliError::invalid("Informe --task em board de fase."));
                }
                (board_id.clone(), None, None)
            } else {
                return Err(CliError::invalid("Informe --task ou --board."));
            };
            let x = parent_task
                .as_ref()
                .map(|t| t.x + t.w + 24.0)
                .unwrap_or(80.0);
            let y = parent_task.as_ref().map(|t| t.y).unwrap_or(160.0);
            let result = ctx.dispatch_mut(
                "workspace_create_node",
                json!({
                    "kind": "approval",
                    "board": target_board,
                    "phase": target_phase,
                    "title": title,
                    "x": x,
                    "y": y,
                    "w": 260.0,
                    "h": 180.0,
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
            let mut patch = json!({
                "state": "pending",
                "desc": desc.unwrap_or_default(),
                "requester": requester.unwrap_or_else(|| ctx.actor.clone()),
            });
            if let Some(task_id) = &task {
                let fresh_snapshot = ctx.load()?;
                let task_node = find_task(&fresh_snapshot, task_id)?;
                let mut ids: Vec<String> = task_node
                    .array("approvals")
                    .iter()
                    .filter_map(|v| v.as_str().map(str::to_string))
                    .collect();
                if !ids.iter().any(|x| x == &node_id) {
                    ids.push(node_id.clone());
                }
                patch["__taskApprovals"] = json!(ids);
            }
            let task_ids = patch
                .as_object_mut()
                .and_then(|o| o.remove("__taskApprovals"));
            let _ = update_node_patch(ctx, &node_id, patch, None, false)?;
            if let (Some(task_id), Some(ids)) = (&task, task_ids) {
                let _ = update_task(ctx, task_id, json!({"approvals": ids}), true)?;
            }
            let fresh = ctx.load()?;
            serde_json::to_value(find_node(&fresh, &node_id)?).map_err(Into::into)
        }
        ApprovalAction::Decide { id, decision, note } => {
            ctx.require_yes("decidir aprovação")?;
            let decision = decision.trim().to_lowercase();
            if !matches!(decision.as_str(), "approved" | "rejected" | "pending") {
                return Err(CliError::invalid(
                    "Decisão inválida: use approved, rejected ou pending.",
                ));
            }
            let snapshot = ctx.load()?;
            let node = find_node(&snapshot, &id)?;
            if node.kind != "approval" {
                return Err(CliError::invalid(format!(
                    "Node “{id}” não é uma aprovação (tipo: {}).",
                    node.kind
                )));
            }
            ctx.check_scope_node(&snapshot, node)?;
            let ts = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis() as i64)
                .unwrap_or(0);
            let patch = json!({
                "state": decision,
                "decisionNote": note,
                "decidedBy": ctx.actor,
                "decidedAt": ts,
            });
            let result = update_node_patch(ctx, &id, patch, None, true)?;
            if ctx.dry_run {
                return Ok(result);
            }
            let fresh = ctx.load()?;
            serde_json::to_value(find_node(&fresh, &id)?).map_err(Into::into)
        }
    }
}

pub fn run_artifact(ctx: &Ctx, action: ArtifactAction) -> CliResult<Value> {
    match action {
        ArtifactAction::List { task } => {
            let snapshot = ctx.load()?;
            let ids: Option<Vec<String>> = match task {
                Some(task_id) => {
                    let task = find_task(&snapshot, &task_id)?;
                    ctx.check_scope_node(&snapshot, task)?;
                    Some(
                        task.array("artifacts")
                            .iter()
                            .filter_map(|v| v.as_str().map(str::to_string))
                            .collect(),
                    )
                }
                None => None,
            };
            let items: Vec<Value> = snapshot
                .nodes
                .iter()
                .filter(|n| n.kind == "artifact")
                .filter(|n| ids.as_ref().is_none_or(|list| list.contains(&n.id)))
                .filter(|n| ctx.check_scope_node(&snapshot, n).is_ok())
                .map(|n| serde_json::to_value(n).unwrap_or(Value::Null))
                .collect();
            Ok(json!({"count": items.len(), "artifacts": items}))
        }
        ArtifactAction::Show { id } => {
            let snapshot = ctx.load()?;
            let node = find_node(&snapshot, &id)?;
            if node.kind != "artifact" {
                return Err(CliError::invalid(format!(
                    "Node “{id}” não é um artefato (tipo: {}).",
                    node.kind
                )));
            }
            ctx.check_scope_node(&snapshot, node)?;
            serde_json::to_value(node).map_err(Into::into)
        }
        ArtifactAction::Add {
            task,
            title,
            meta,
            body,
            excerpt,
            file,
            data,
        } => {
            ctx.ensure_writable()?;
            let snapshot = ctx.load()?;
            let task_node = find_task(&snapshot, &task)?;
            ctx.check_scope_node(&snapshot, task_node)?;
            let mut extra = if let Some(raw) = data {
                parse_object(&raw, "--data")?
            } else {
                Default::default()
            };
            if let Some(meta) = meta {
                extra.insert("meta".into(), json!(meta));
            }
            if let Some(body) = body {
                extra.insert("body".into(), json!(body));
            }
            if let Some(excerpt) = excerpt {
                extra.insert("excerpt".into(), json!(excerpt));
            }
            if let Some(path) = file {
                let md = std::fs::metadata(&path)
                    .map_err(|e| CliError::invalid(format!("Arquivo inválido: {e}")))?;
                if !md.is_file() {
                    return Err(CliError::invalid("O caminho informado não é um arquivo."));
                }
                let name = std::path::Path::new(&path)
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("arquivo");
                extra
                    .entry("meta")
                    .or_insert_with(|| json!(format!("{name} · {} bytes", md.len())));
                extra.insert("sourcePath".into(), json!(path));
            }
            let result = ctx.dispatch_mut(
                "workspace_create_node",
                json!({
                    "kind": "artifact",
                    "board": task_node.board,
                    "phase": task_node.phase,
                    "title": title,
                    "x": task_node.x + task_node.w + 24.0,
                    "y": task_node.y,
                    "w": 260.0,
                    "h": 190.0,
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
            extra.entry("meta").or_insert_with(|| json!("Artefato"));
            let _ = update_node_patch(ctx, &node_id, Value::Object(extra), None, false)?;
            let fresh = ctx.load()?;
            let fresh_task = find_task(&fresh, &task)?;
            let mut ids: Vec<String> = fresh_task
                .array("artifacts")
                .iter()
                .filter_map(|v| v.as_str().map(str::to_string))
                .collect();
            if !ids.iter().any(|x| x == &node_id) {
                ids.push(node_id.clone());
            }
            let _ = update_task(ctx, &task, json!({"artifacts": ids}), true)?;
            let final_snap = ctx.load()?;
            serde_json::to_value(find_node(&final_snap, &node_id)?).map_err(Into::into)
        }
        ArtifactAction::Link { task, artifact } => {
            let snapshot = ctx.load()?;
            let task_node = find_task(&snapshot, &task)?;
            ctx.check_scope_node(&snapshot, task_node)?;
            let artifact_node = find_node(&snapshot, &artifact)?;
            if artifact_node.kind != "artifact" {
                return Err(CliError::invalid("O node informado não é um artefato."));
            }
            ctx.check_scope_node(&snapshot, artifact_node)?;
            bump_task_array(
                ctx,
                &task,
                "artifacts",
                Some(&artifact),
                None,
                Some("artifact"),
            )
        }
        ArtifactAction::Unlink { task, artifact } => {
            bump_task_array(ctx, &task, "artifacts", None, Some(&artifact), None)
        }
    }
}
