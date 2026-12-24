use crate::{compact_result, CliError, CliResult, Ctx};
use clap::{Args, Subcommand};
use polv_core::{Node, WorkspaceSnapshot};
use serde_json::{json, Map, Value};
use std::path::PathBuf;

#[derive(Subcommand, Debug)]
pub enum WorkspaceAction {
    /// Resumo do workspace
    Info,
    /// Exporta backup JSON completo
    Export {
        #[arg(long)]
        output: Option<PathBuf>,
    },
    /// Importa backup JSON (arquivo ou "-" para stdin)
    Import { file: String },
    /// Reseta o workspace local
    Reset,
    /// Busca FTS por nodes
    Search {
        query: String,
        #[arg(long = "type")]
        kind: Option<String>,
        #[arg(long)]
        board: Option<String>,
        #[arg(long, default_value_t = 50)]
        limit: usize,
        #[arg(long)]
        full: bool,
    },
    /// Preferências do workspace
    Preference {
        #[command(subcommand)]
        action: PreferenceAction,
    },
    /// Revisão atual do log de eventos/auditoria
    Revision,
}

#[derive(Subcommand, Debug)]
pub enum PreferenceAction {
    List,
    Get { key: String },
    Set { key: String, value: String },
}

#[derive(Subcommand, Debug)]
pub enum BoardAction {
    List,
    Show {
        id: String,
    },
    Create {
        #[arg(long)]
        name: String,
        #[arg(long)]
        color: Option<String>,
        /// Ícone do DS, "none" ou vazio para usar a inicial do nome
        #[arg(long)]
        icon: Option<String>,
    },
    Update {
        id: String,
        #[arg(long)]
        name: Option<String>,
        #[arg(long)]
        color: Option<String>,
        /// Ícone do DS, "none" ou vazio para usar a inicial do nome
        #[arg(long)]
        icon: Option<String>,
    },
    Delete {
        id: String,
    },
}

#[derive(Subcommand, Debug)]
pub enum NodeAction {
    List {
        #[arg(long)]
        board: Option<String>,
        #[arg(long)]
        phase: Option<String>,
        #[arg(long = "type")]
        kind: Option<String>,
        #[arg(long)]
        state: Option<String>,
        #[arg(long)]
        tag: Option<String>,
        #[arg(long)]
        needs: bool,
        #[arg(long)]
        impediment: bool,
        #[arg(long, default_value_t = 200)]
        limit: usize,
        #[arg(long)]
        full: bool,
    },
    Show {
        id: String,
    },
    Create {
        #[arg(long)]
        board: String,
        #[arg(long = "type", default_value = "note")]
        kind: String,
        #[arg(long)]
        title: String,
        #[arg(long)]
        phase: Option<String>,
        #[arg(long)]
        x: Option<f64>,
        #[arg(long)]
        y: Option<f64>,
        #[arg(long)]
        w: Option<f64>,
        #[arg(long)]
        h: Option<f64>,
        #[arg(long)]
        text: Option<String>,
        #[arg(long)]
        body: Option<String>,
        #[arg(long)]
        excerpt: Option<String>,
        #[arg(long)]
        meta: Option<String>,
        #[arg(long)]
        goal: Option<String>,
        #[arg(long)]
        state: Option<String>,
        #[arg(long)]
        tags: Option<String>,
        #[arg(long)]
        refs: Option<String>,
        #[arg(long)]
        context: Option<String>,
        #[arg(long)]
        needs: bool,
        #[arg(long)]
        impediment: Option<String>,
        #[arg(long)]
        requester: Option<String>,
        #[arg(long)]
        data: Option<String>,
    },
    Update {
        id: String,
        #[command(flatten)]
        fields: NodeUpdateArgs,
    },
    Delete {
        id: String,
    },
    Move {
        id: String,
        #[arg(long)]
        x: f64,
        #[arg(long)]
        y: f64,
    },
}

#[derive(Args, Debug, Clone)]
pub struct NodeUpdateArgs {
    #[arg(long)]
    pub title: Option<String>,
    #[arg(long)]
    pub text: Option<String>,
    #[arg(long)]
    pub body: Option<String>,
    #[arg(long)]
    pub excerpt: Option<String>,
    #[arg(long)]
    pub meta: Option<String>,
    #[arg(long)]
    pub goal: Option<String>,
    #[arg(long)]
    pub state: Option<String>,
    #[arg(long, conflicts_with = "no_needs")]
    pub needs: bool,
    #[arg(long)]
    pub no_needs: bool,
    #[arg(long)]
    pub impediment: Option<String>,
    #[arg(long)]
    pub tags: Option<String>,
    #[arg(long)]
    pub add_tags: Option<String>,
    #[arg(long)]
    pub remove_tags: Option<String>,
    #[arg(long)]
    pub x: Option<f64>,
    #[arg(long)]
    pub y: Option<f64>,
    #[arg(long)]
    pub w: Option<f64>,
    #[arg(long)]
    pub h: Option<f64>,
    #[arg(long)]
    pub patch: Option<String>,
    #[arg(long)]
    pub data: Option<String>,
    #[arg(long)]
    pub expected_version: Option<i64>,
    #[arg(long)]
    pub no_bump: bool,
}

#[derive(Subcommand, Debug)]
pub enum EdgeAction {
    List {
        #[arg(long)]
        scope: Option<String>,
        #[arg(long = "from")]
        from_id: Option<String>,
        #[arg(long = "to")]
        to_id: Option<String>,
        #[arg(long = "type")]
        kind: Option<String>,
    },
    Create {
        #[arg(long = "from")]
        from_id: String,
        #[arg(long = "to")]
        to_id: String,
        #[arg(long = "type", default_value = "related")]
        kind: String,
        #[arg(long)]
        scope: Option<String>,
    },
    Delete {
        id: String,
    },
}

pub fn split_csv(raw: &str) -> Vec<String> {
    raw.split(',')
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

pub fn normalize_cli_icon(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.eq_ignore_ascii_case("none")
        || trimmed.eq_ignore_ascii_case("sem-icone")
        || trimmed.eq_ignore_ascii_case("sem ícone")
    {
        String::new()
    } else {
        trimmed.to_string()
    }
}

pub fn parse_object(raw: &str, label: &str) -> CliResult<Map<String, Value>> {
    let value: Value = serde_json::from_str(raw)
        .map_err(|e| CliError::invalid(format!("{label} não é JSON válido: {e}")))?;
    value
        .as_object()
        .cloned()
        .ok_or_else(|| CliError::invalid(format!("{label} deve ser um objeto JSON.")))
}

pub fn node_summary(node: &Node) -> Value {
    json!({
        "id": node.id,
        "type": node.kind,
        "title": node.title,
        "board": node.board,
        "phase": node.phase,
        "state": node.state(),
        "tags": node.tags,
        "version": node.version,
        "tokens": node.tokens,
        "needs": node.bool_field("needs"),
        "impediment": node.str_field("impediment"),
        "x": node.x,
        "y": node.y,
        "w": node.w,
        "h": node.h,
    })
}

pub fn find_node<'a>(snapshot: &'a WorkspaceSnapshot, id: &str) -> CliResult<&'a Node> {
    snapshot
        .node(id)
        .ok_or_else(|| CliError::not_found(format!("Node “{id}” não encontrado.")))
}

pub fn find_task<'a>(snapshot: &'a WorkspaceSnapshot, id: &str) -> CliResult<&'a Node> {
    let node = find_node(snapshot, id)?;
    if node.kind != "task" {
        return Err(CliError::invalid(format!(
            "Node “{id}” não é uma task (tipo: {}).",
            node.kind
        )));
    }
    Ok(node)
}

pub fn update_node_patch(
    ctx: &Ctx,
    id: &str,
    patch: Value,
    expected_version: Option<i64>,
    bump: bool,
) -> CliResult<Value> {
    ctx.ensure_writable()?;
    let snapshot = ctx.load()?;
    let node = find_node(&snapshot, id)?;
    ctx.check_scope_node(&snapshot, node)?;
    if let Some(expected) = expected_version {
        if node.version != expected {
            return Err(CliError::new(
                "version_conflict",
                format!(
                    "Node “{id}” está na versão {}, não na versão esperada {expected}.",
                    node.version
                ),
            )
            .with_details(
                json!({"id": id, "currentVersion": node.version, "expectedVersion": expected}),
            ));
        }
    }
    let result = ctx.dispatch_mut(
        "workspace_update_node",
        json!({"id": id, "patch": patch, "bumpVersion": bump}),
        Some(id),
    )?;
    if ctx.dry_run {
        return Ok(result);
    }
    let fresh = ctx.load()?;
    serde_json::to_value(find_node(&fresh, id)?).map_err(Into::into)
}

pub fn build_update_patch(fields: &NodeUpdateArgs, current: Option<&Node>) -> CliResult<Value> {
    let mut map = Map::new();
    if let Some(raw) = &fields.patch {
        for (k, v) in parse_object(raw, "--patch")? {
            map.insert(k, v);
        }
    }
    if let Some(raw) = &fields.data {
        for (k, v) in parse_object(raw, "--data")? {
            map.insert(k, v);
        }
    }
    if let Some(v) = &fields.title {
        map.insert("title".into(), json!(v));
    }
    if let Some(v) = &fields.text {
        map.insert("text".into(), json!(v));
    }
    if let Some(v) = &fields.body {
        map.insert("body".into(), json!(v));
    }
    if let Some(v) = &fields.excerpt {
        map.insert("excerpt".into(), json!(v));
    }
    if let Some(v) = &fields.meta {
        map.insert("meta".into(), json!(v));
    }
    if let Some(v) = &fields.goal {
        map.insert("goal".into(), json!(v));
    }
    if let Some(v) = &fields.state {
        map.insert("state".into(), json!(v));
    }
    if fields.needs {
        map.insert("needs".into(), json!(true));
    } else if fields.no_needs {
        map.insert("needs".into(), json!(false));
    }
    if let Some(v) = &fields.impediment {
        let clean = v.trim();
        if clean.is_empty()
            || clean.eq_ignore_ascii_case("none")
            || clean.eq_ignore_ascii_case("null")
        {
            map.insert("impediment".into(), Value::Null);
        } else {
            map.insert("impediment".into(), json!(clean));
        }
    }
    for (key, value) in [
        ("x", fields.x),
        ("y", fields.y),
        ("w", fields.w),
        ("h", fields.h),
    ] {
        if let Some(value) = value {
            map.insert(key.into(), json!(value));
        }
    }
    if let Some(raw) = &fields.tags {
        map.insert("tags".into(), json!(split_csv(raw)));
    }
    if fields.add_tags.is_some() || fields.remove_tags.is_some() {
        let mut tags: Vec<String> = map
            .get("tags")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|v| v.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_else(|| current.map(|n| n.tags.clone()).unwrap_or_default());
        if let Some(raw) = &fields.add_tags {
            for tag in split_csv(raw) {
                if !tags.iter().any(|t| t == &tag) {
                    tags.push(tag);
                }
            }
        }
        if let Some(raw) = &fields.remove_tags {
            let remove = split_csv(raw);
            tags.retain(|tag| !remove.iter().any(|r| r == tag));
        }
        map.insert("tags".into(), json!(tags));
    }
    if map.is_empty() {
        return Err(CliError::invalid(
            "Nenhum campo para atualizar. Use flags ou --patch/--data.",
        ));
    }
    Ok(Value::Object(map))
}

fn runtime_value_to_patch(
    args: &NodeCreateArgs,
    ctx: &Ctx,
    snapshot: &WorkspaceSnapshot,
) -> CliResult<Map<String, Value>> {
    let mut map = Map::new();
    if let Some(raw) = &args.data {
        map = parse_object(raw, "--data")?;
    }
    let mut set = |key: &str, value: Option<&String>| {
        if let Some(v) = value {
            map.insert(key.into(), json!(v));
        }
    };
    set("text", args.text.as_ref());
    set("body", args.body.as_ref());
    set("excerpt", args.excerpt.as_ref());
    set("meta", args.meta.as_ref());
    set("goal", args.goal.as_ref());
    set("state", args.state.as_ref());
    set("requester", args.requester.as_ref());
    if let Some(raw) = &args.tags {
        map.insert("tags".into(), json!(split_csv(raw)));
    }
    if let Some(raw) = &args.refs {
        map.insert("refs".into(), json!(split_csv(raw)));
    }
    if args.needs {
        map.insert("needs".into(), json!(true));
    }
    if let Some(value) = &args.impediment {
        let clean = value.trim();
        if clean.is_empty()
            || clean.eq_ignore_ascii_case("none")
            || clean.eq_ignore_ascii_case("null")
        {
            map.insert("impediment".into(), Value::Null);
        } else {
            map.insert("impediment".into(), json!(clean));
        }
    }
    match args.kind.as_str() {
        "task" => {
            map.entry("state").or_insert_with(|| json!("plan"));
            map.entry("needs").or_insert_with(|| json!(false));
            map.entry("impediment").or_insert(Value::Null);
            map.entry("goal").or_insert_with(|| json!(""));
            map.entry("criteria").or_insert_with(|| json!([]));
        }
        "approval" => {
            map.entry("state").or_insert_with(|| json!("pending"));
            if !map.contains_key("desc") {
                if let Some(body) = args.body.clone() {
                    map.insert("desc".into(), json!(body));
                }
            }
        }
        "note" => {
            map.entry("source").or_insert_with(|| json!(ctx.actor));
        }
        "document" => {
            map.entry("body").or_insert_with(|| json!(""));
        }
        "context" => {
            map.entry("refs").or_insert_with(|| json!([]));
        }
        "artifact" => {
            map.entry("meta").or_insert_with(|| json!("Artefato"));
        }
        _ => {}
    }
    // valida que referências de contexto existem e pertençam ao mesmo board
    if let Some(refs) = map.get("refs").and_then(|v| v.as_array()) {
        for id in refs {
            let id = id.as_str().unwrap_or("");
            let Some(node) = snapshot.node(id) else {
                return Err(CliError::not_found(format!(
                    "Node referenciado “{id}” não existe."
                )));
            };
            let target_scope = if args.board == "phase" {
                args.phase.clone().unwrap_or_default()
            } else {
                args.board.clone()
            };
            if node.scope() != target_scope {
                return Err(CliError::invalid(format!(
                    "Node “{id}” está fora do board/fase de destino."
                )));
            }
        }
    }
    Ok(map)
}

#[derive(Clone)]
pub struct NodeCreateArgs {
    pub board: String,
    pub kind: String,
    pub title: String,
    pub phase: Option<String>,
    pub x: Option<f64>,
    pub y: Option<f64>,
    pub w: Option<f64>,
    pub h: Option<f64>,
    pub text: Option<String>,
    pub body: Option<String>,
    pub excerpt: Option<String>,
    pub meta: Option<String>,
    pub goal: Option<String>,
    pub state: Option<String>,
    pub tags: Option<String>,
    pub refs: Option<String>,
    pub context: Option<String>,
    pub needs: bool,
    pub impediment: Option<String>,
    pub requester: Option<String>,
    pub data: Option<String>,
}

fn create_node(ctx: &Ctx, args: NodeCreateArgs) -> CliResult<Value> {
    ctx.ensure_writable()?;
    let snapshot = ctx.load()?;
    if args.board == "phase" {
        let phase = args
            .phase
            .as_deref()
            .ok_or_else(|| CliError::invalid("Informe --phase quando --board=phase."))?;
        let owner = snapshot
            .boards
            .values()
            .find(|b| b.phases.iter().any(|p| p.id == phase));
        let Some(owner) = owner else {
            return Err(CliError::not_found(format!(
                "Fase “{phase}” não encontrada."
            )));
        };
        ctx.check_scope_board(&owner.id)?;
    } else {
        if !snapshot.boards.contains_key(&args.board) {
            return Err(CliError::not_found(format!(
                "Board “{}” não encontrado.",
                args.board
            )));
        }
        ctx.check_scope_board(&args.board)?;
    }
    let mut extra = runtime_value_to_patch(&args, ctx, &snapshot)?;
    if args.kind == "session" {
        let context_ids: Vec<String> = args
            .context
            .as_deref()
            .or(args.refs.as_deref())
            .map(split_csv)
            .unwrap_or_default();
        let result = ctx.dispatch_mut(
            "workspace_create_session",
            json!({
                "board": args.board,
                "phase": args.phase,
                "title": args.title,
                "context": context_ids,
                "x": args.x.unwrap_or(24.0),
                "y": args.y.unwrap_or(130.0),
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
        if !extra.is_empty() {
            let res = update_node_patch(ctx, &node_id, Value::Object(extra), None, false)?;
            return Ok(res);
        }
        let fresh = ctx.load()?;
        return serde_json::to_value(find_node(&fresh, &node_id)?).map_err(Into::into);
    }
    let result = ctx.dispatch_mut(
        "workspace_create_node",
        json!({
            "kind": args.kind,
            "board": args.board,
            "phase": args.phase,
            "title": args.title,
            "x": args.x.unwrap_or(60.0),
            "y": args.y.unwrap_or(160.0),
            "w": args.w.unwrap_or(240.0),
            "h": args.h.unwrap_or(180.0),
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
    let res = if extra.is_empty() {
        let fresh = ctx.load()?;
        serde_json::to_value(find_node(&fresh, &node_id)?)?
    } else {
        // Garante que source do ator não seja sobrescrito por padrão
        if args.kind == "note" && !extra.contains_key("text") {
            extra.remove("text");
        }
        update_node_patch(ctx, &node_id, Value::Object(extra), None, false)?
    };
    Ok(res)
}

pub fn run_workspace(ctx: &Ctx, action: WorkspaceAction) -> CliResult<Value> {
    match action {
        WorkspaceAction::Info => {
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
            Ok(json!({
                "workspaceName": snapshot.workspace_name,
                "onboarded": snapshot.onboarded,
                "revision": polv_store::latest_audit_id(&conn)?,
                "boards": snapshot.boards.len(),
                "nodes": snapshot.nodes.len(),
                "edges": snapshot.edges.len(),
                "tasks": snapshot.nodes.iter().filter(|n| n.kind == "task").count(),
                "factories": factories,
                "preferences": snapshot.preferences,
            }))
        }
        WorkspaceAction::Export { output: path } => {
            ctx.deny_scoped("Exportar workspace")?;
            let value = ctx.dispatch_read("workspace_export", json!({}))?;
            if let Some(path) = path {
                let bytes = serde_json::to_vec_pretty(&value)?;
                std::fs::write(&path, &bytes)?;
                Ok(json!({"file": path.to_string_lossy(), "bytes": bytes.len()}))
            } else {
                Ok(value)
            }
        }
        WorkspaceAction::Import { file } => {
            ctx.require_yes("importar workspace")?;
            ctx.deny_scoped("Importar workspace")?;
            let raw = if file == "-" {
                crate::read_stdin()?
            } else {
                std::fs::read_to_string(&file)?
            };
            let data: Value = serde_json::from_str(&raw)
                .map_err(|e| CliError::invalid(format!("JSON inválido: {e}")))?;
            let result = ctx.dispatch_mut("workspace_import", json!({ "data": data }), None)?;
            if ctx.dry_run {
                return Ok(result);
            }
            let mut summary = compact_result(result);
            if let Some(obj) = summary.as_object_mut() {
                obj.insert("imported".into(), json!(true));
            }
            Ok(summary)
        }
        WorkspaceAction::Reset => {
            ctx.require_yes("resetar workspace")?;
            ctx.deny_scoped("Resetar workspace")?;
            let result = ctx.dispatch_mut("workspace_reset", json!({}), None)?;
            if ctx.dry_run {
                return Ok(result);
            }
            let mut summary = compact_result(result);
            if let Some(obj) = summary.as_object_mut() {
                obj.insert("reset".into(), json!(true));
            }
            Ok(summary)
        }
        WorkspaceAction::Search {
            query,
            kind,
            board,
            limit,
            full,
        } => {
            let conn = ctx.conn()?;
            let ids = polv_store::search_node_ids(&conn, &query)?;
            let snapshot = ctx.load()?;
            let mut nodes = Vec::new();
            for id in ids {
                let Some(node) = snapshot.node(&id) else {
                    continue;
                };
                if let Some(kind) = &kind {
                    if &node.kind != kind {
                        continue;
                    }
                }
                if let Some(board) = &board {
                    if node.board != *board && node.phase.as_deref() != Some(board.as_str()) {
                        continue;
                    }
                }
                if ctx.check_scope_node(&snapshot, node).is_err() {
                    continue;
                }
                nodes.push(if full {
                    serde_json::to_value(node)?
                } else {
                    node_summary(node)
                });
                if nodes.len() >= limit {
                    break;
                }
            }
            Ok(json!({"query": query, "count": nodes.len(), "results": nodes}))
        }
        WorkspaceAction::Preference { action } => match action {
            PreferenceAction::List => {
                let snapshot = ctx.load()?;
                Ok(json!(snapshot.preferences))
            }
            PreferenceAction::Get { key } => {
                let snapshot = ctx.load()?;
                Ok(json!({"key": key, "value": snapshot.preferences.get(&key)}))
            }
            PreferenceAction::Set { key, value } => {
                ctx.ensure_writable()?;
                let result = ctx.dispatch_mut(
                    "workspace_set_preference",
                    json!({"key": key, "value": value}),
                    Some(&key),
                )?;
                if ctx.dry_run {
                    return Ok(result);
                }
                Ok(json!({"key": key, "value": value}))
            }
        },
        WorkspaceAction::Revision => {
            let conn = ctx.conn()?;
            Ok(json!({"revision": polv_store::latest_audit_id(&conn)?}))
        }
    }
}

pub fn run_board(ctx: &Ctx, action: BoardAction) -> CliResult<Value> {
    match action {
        BoardAction::List => {
            let snapshot = ctx.load()?;
            let mut boards: Vec<_> = snapshot.boards.values().cloned().collect();
            boards.sort_by(|a, b| a.y.total_cmp(&b.y).then(a.x.total_cmp(&b.x)));
            if let Some(scope) = &ctx.scope {
                boards.retain(|b| &b.id == scope);
            }
            serde_json::to_value(boards).map_err(Into::into)
        }
        BoardAction::Show { id } => {
            ctx.check_scope_board(&id)?;
            let snapshot = ctx.load()?;
            let board = snapshot
                .boards
                .get(&id)
                .ok_or_else(|| CliError::not_found(format!("Board “{id}” não encontrado.")))?;
            let phase_ids: Vec<String> = board.phases.iter().map(|p| p.id.clone()).collect();
            let nodes: Vec<Value> = snapshot
                .nodes
                .iter()
                .filter(|n| {
                    n.board == id
                        || (n.board == "phase"
                            && n.phase.as_ref().is_some_and(|p| phase_ids.contains(p)))
                })
                .map(node_summary)
                .collect();
            let edges: Vec<_> = snapshot
                .edges
                .iter()
                .filter(|e| e.scope == id || phase_ids.contains(&e.scope))
                .collect();
            Ok(json!({"board": board, "nodes": nodes, "edges": edges}))
        }
        BoardAction::Create { name, color, icon } => {
            ctx.ensure_writable()?;
            if ctx.scope.is_some() {
                return Err(CliError::out_of_scope(
                    "Criar board não é permitido com --scope/POLV_SCOPE ativo.",
                ));
            }
            let mut args = Map::new();
            args.insert("name".into(), json!(name));
            if let Some(color) = color {
                args.insert("color".into(), json!(color));
            }
            if let Some(icon) = icon {
                args.insert("icon".into(), json!(normalize_cli_icon(&icon)));
            }
            let result = ctx.dispatch_mut("workspace_create_board", Value::Object(args), None)?;
            if ctx.dry_run {
                return Ok(result);
            }
            let board_id = result
                .get("boardId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| CliError::new("service", "Resposta sem boardId."))?
                .to_string();
            let fresh = ctx.load()?;
            serde_json::to_value(
                fresh
                    .boards
                    .get(&board_id)
                    .ok_or_else(|| CliError::not_found("Board criado não encontrado."))?,
            )
            .map_err(Into::into)
        }
        BoardAction::Update {
            id,
            name,
            color,
            icon,
        } => {
            ctx.ensure_writable()?;
            ctx.check_scope_board(&id)?;
            let mut patch = Map::new();
            if let Some(name) = name {
                patch.insert("name".into(), json!(name));
            }
            if let Some(color) = color {
                patch.insert("color".into(), json!(color));
            }
            if let Some(icon) = icon {
                patch.insert("icon".into(), json!(normalize_cli_icon(&icon)));
            }
            if patch.is_empty() {
                return Err(CliError::invalid(
                    "Informe ao menos um campo: --name, --color ou --icon.",
                ));
            }
            let result = ctx.dispatch_mut(
                "workspace_update_board",
                json!({"id": id, "patch": Value::Object(patch)}),
                Some(&id),
            )?;
            if ctx.dry_run {
                return Ok(result);
            }
            let fresh = ctx.load()?;
            serde_json::to_value(
                fresh
                    .boards
                    .get(&id)
                    .ok_or_else(|| CliError::not_found(format!("Board “{id}” não encontrado.")))?,
            )
            .map_err(Into::into)
        }
        BoardAction::Delete { id } => {
            ctx.require_yes("excluir board")?;
            ctx.check_scope_board(&id)?;
            let result =
                ctx.dispatch_mut("workspace_delete_board", json!({"boardId": id}), Some(&id))?;
            if ctx.dry_run {
                return Ok(result);
            }
            Ok(json!({"deleted": id}))
        }
    }
}

pub fn run_node(ctx: &Ctx, action: NodeAction) -> CliResult<Value> {
    match action {
        NodeAction::List {
            board,
            phase,
            kind,
            state,
            tag,
            needs,
            impediment,
            limit,
            full,
        } => {
            let snapshot = ctx.load()?;
            let mut out = Vec::new();
            for node in &snapshot.nodes {
                if let Some(board_filter) = &board {
                    if node.board != *board_filter {
                        continue;
                    }
                }
                if let Some(phase_filter) = &phase {
                    if node.phase.as_deref() != Some(phase_filter.as_str()) {
                        continue;
                    }
                }
                if let Some(kind) = &kind {
                    if &node.kind != kind {
                        continue;
                    }
                }
                if let Some(state_filter) = &state {
                    if node.state() != state_filter {
                        continue;
                    }
                }
                if let Some(tag_filter) = &tag {
                    if !node.tags.iter().any(|t| t == tag_filter) {
                        continue;
                    }
                }
                if needs && !node.bool_field("needs") {
                    continue;
                }
                if impediment
                    && !node
                        .str_field("impediment")
                        .is_some_and(|s| !s.trim().is_empty())
                {
                    continue;
                }
                if ctx.check_scope_node(&snapshot, node).is_err() {
                    continue;
                }
                out.push(if full {
                    serde_json::to_value(node)?
                } else {
                    node_summary(node)
                });
                if out.len() >= limit {
                    break;
                }
            }
            Ok(json!({"count": out.len(), "nodes": out}))
        }
        NodeAction::Show { id } => {
            let snapshot = ctx.load()?;
            let node = find_node(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, node)?;
            serde_json::to_value(node).map_err(Into::into)
        }
        NodeAction::Create {
            board,
            kind,
            title,
            phase,
            x,
            y,
            w,
            h,
            text,
            body,
            excerpt,
            meta,
            goal,
            state,
            tags,
            refs,
            context,
            needs,
            impediment,
            requester,
            data,
        } => create_node(
            ctx,
            NodeCreateArgs {
                board,
                kind,
                title,
                phase,
                x,
                y,
                w,
                h,
                text,
                body,
                excerpt,
                meta,
                goal,
                state,
                tags,
                refs,
                context,
                needs,
                impediment,
                requester,
                data,
            },
        ),
        NodeAction::Update { id, fields } => {
            let snapshot = ctx.load()?;
            let node = find_node(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, node)?;
            let patch = build_update_patch(&fields, Some(node))?;
            update_node_patch(ctx, &id, patch, fields.expected_version, !fields.no_bump)
        }
        NodeAction::Delete { id } => {
            ctx.require_yes("excluir node")?;
            let snapshot = ctx.load()?;
            let node = find_node(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, node)?;
            let result = ctx.dispatch_mut("workspace_delete_node", json!({"id": id}), Some(&id))?;
            if ctx.dry_run {
                return Ok(result);
            }
            Ok(json!({"deleted": id}))
        }
        NodeAction::Move { id, x, y } => {
            let snapshot = ctx.load()?;
            let node = find_node(&snapshot, &id)?;
            ctx.check_scope_node(&snapshot, node)?;
            update_node_patch(ctx, &id, json!({"x": x, "y": y}), None, false)
        }
    }
}

pub fn run_edge(ctx: &Ctx, action: EdgeAction) -> CliResult<Value> {
    match action {
        EdgeAction::List {
            scope,
            from_id,
            to_id,
            kind,
        } => {
            let snapshot = ctx.load()?;
            let edges: Vec<Value> = snapshot
                .edges
                .iter()
                .filter(|e| scope.as_deref().is_none_or(|s| e.scope == s))
                .filter(|e| from_id.as_deref().is_none_or(|f| e.from == f))
                .filter(|e| to_id.as_deref().is_none_or(|t| e.to == t))
                .filter(|e| kind.as_deref().is_none_or(|k| e.kind == k))
                .filter(|e| {
                    if let Some(scope) = &ctx.scope {
                        if &e.scope == scope {
                            return true;
                        }
                        let from_ok = snapshot
                            .node(&e.from)
                            .map(|n| {
                                ctx.node_owner_board(&snapshot, n).as_deref()
                                    == Some(scope.as_str())
                            })
                            .unwrap_or(false);
                        let to_ok = snapshot
                            .node(&e.to)
                            .map(|n| {
                                ctx.node_owner_board(&snapshot, n).as_deref()
                                    == Some(scope.as_str())
                            })
                            .unwrap_or(false);
                        from_ok && to_ok
                    } else {
                        true
                    }
                })
                .map(|e| serde_json::to_value(e).unwrap_or(Value::Null))
                .collect();
            Ok(json!({"count": edges.len(), "edges": edges}))
        }
        EdgeAction::Create {
            from_id,
            to_id,
            kind,
            scope,
        } => {
            ctx.ensure_writable()?;
            let snapshot = ctx.load()?;
            let from = find_node(&snapshot, &from_id)?;
            let to = find_node(&snapshot, &to_id)?;
            ctx.check_scope_node(&snapshot, from)?;
            ctx.check_scope_node(&snapshot, to)?;
            let mut args = json!({"from": from_id, "to": to_id, "kind": kind});
            if let Some(scope) = scope {
                args["scope"] = json!(scope);
            }
            let result = ctx.dispatch_mut("workspace_create_edge", args, None)?;
            if ctx.dry_run {
                return Ok(result);
            }
            let edge_id = result
                .get("edgeId")
                .and_then(|v| v.as_str())
                .ok_or_else(|| CliError::new("service", "Resposta sem edgeId."))?
                .to_string();
            let fresh = ctx.load()?;
            let edge = fresh
                .edges
                .iter()
                .find(|e| e.id == edge_id)
                .ok_or_else(|| CliError::not_found("Relação criada não encontrada."))?;
            serde_json::to_value(edge).map_err(Into::into)
        }
        EdgeAction::Delete { id } => {
            ctx.require_yes("excluir relação")?;
            let snapshot = ctx.load()?;
            let edge =
                snapshot.edges.iter().find(|e| e.id == id).ok_or_else(|| {
                    CliError::not_found(format!("Relação “{id}” não encontrada."))
                })?;
            if let Some(scope) = &ctx.scope {
                let from_ok = snapshot
                    .node(&edge.from)
                    .map(|n| ctx.node_owner_board(&snapshot, n).as_deref() == Some(scope.as_str()))
                    .unwrap_or(false);
                let to_ok = snapshot
                    .node(&edge.to)
                    .map(|n| ctx.node_owner_board(&snapshot, n).as_deref() == Some(scope.as_str()))
                    .unwrap_or(false);
                if edge.scope != *scope && !(from_ok && to_ok) {
                    return Err(CliError::out_of_scope("Relação fora do escopo autorizado."));
                }
            }
            let result = ctx.dispatch_mut("workspace_delete_edge", json!({"id": id}), Some(&id))?;
            if ctx.dry_run {
                return Ok(result);
            }
            Ok(json!({"deleted": id}))
        }
    }
}
