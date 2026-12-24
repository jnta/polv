use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicU64, Ordering};

pub const WORKSPACE_DEFAULT_NAME: &str = "Workspace local";
pub const NODE_TYPES: [&str; 10] = [
    "note", "document", "context", "session", "task", "approval", "artifact", "kanban", "list",
    "factory",
];
pub const REL_TYPES: [&str; 6] = [
    "reference",
    "context",
    "produces",
    "depends",
    "evaluates",
    "related",
];
pub const BOARD_COLORS: [&str; 7] = [
    "mauve", "lavender", "orange", "plum", "forest", "berry", "sand",
];
pub const BOARD_ICONS: [&str; 24] = [
    "layers",
    "folder",
    "book",
    "note",
    "checkSquare",
    "sparkle",
    "context",
    "flag",
    "activity",
    "kanban",
    "listCheck",
    "shield",
    "paw",
    "heart",
    "cart",
    "code",
    "rocket",
    "briefcase",
    "home",
    "utensils",
    "dumbbell",
    "graduationCap",
    "camera",
    "leaf",
];

static ID_COUNTER: AtomicU64 = AtomicU64::new(0);

pub fn gen_id(prefix: &str) -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let seq = ID_COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("{prefix}-{nanos:x}{seq:x}")
}

#[derive(Debug, thiserror::Error)]
pub enum CoreError {
    #[error("{0}")]
    Invalid(String),
    #[error("não encontrado: {0}")]
    NotFound(String),
    #[error("json inválido: {0}")]
    Json(#[from] serde_json::Error),
}

pub type CoreResult<T> = Result<T, CoreError>;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Phase {
    pub id: String,
    pub label: String,
    pub name: String,
    pub goal: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Board {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub kind: String,
    #[serde(default)]
    pub desc: String,
    #[serde(default)]
    pub x: f64,
    #[serde(default)]
    pub y: f64,
    #[serde(default = "default_board_w")]
    pub w: f64,
    #[serde(default = "default_board_h")]
    pub h: f64,
    #[serde(default = "default_color")]
    pub color: String,
    #[serde(default)]
    pub letter: String,
    #[serde(default)]
    pub icon: String,
    #[serde(default = "default_layout")]
    pub layout: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub phases: Vec<Phase>,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

fn default_board_w() -> f64 {
    1160.0
}
fn default_board_h() -> f64 {
    720.0
}
fn default_color() -> String {
    "mauve".into()
}
fn default_layout() -> String {
    "canvas".into()
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Node {
    pub id: String,
    pub board: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub phase: Option<String>,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub x: f64,
    #[serde(default)]
    pub y: f64,
    #[serde(default = "default_node_w")]
    pub w: f64,
    #[serde(default = "default_node_h")]
    pub h: f64,
    #[serde(default)]
    pub title: String,
    #[serde(default = "default_version")]
    pub version: i64,
    #[serde(default)]
    pub tokens: i64,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

fn default_node_w() -> f64 {
    240.0
}
fn default_node_h() -> f64 {
    180.0
}
fn default_version() -> i64 {
    1
}

impl Node {
    pub fn new(kind: &str, board: &str, phase: Option<&str>, title: &str, rect: [f64; 4]) -> Node {
        Node {
            id: gen_id("node"),
            board: board.to_string(),
            phase: phase.map(|s| s.to_string()),
            kind: kind.to_string(),
            x: rect[0],
            y: rect[1],
            w: rect[2],
            h: rect[3],
            title: title.to_string(),
            version: 1,
            tokens: 0,
            tags: Vec::new(),
            extra: Map::new(),
        }
    }

    pub fn str_field(&self, key: &str) -> Option<&str> {
        self.extra.get(key).and_then(|v| v.as_str())
    }

    pub fn bool_field(&self, key: &str) -> bool {
        self.extra
            .get(key)
            .and_then(|v| v.as_bool())
            .unwrap_or(false)
    }

    pub fn set(&mut self, key: &str, value: Value) {
        self.extra.insert(key.to_string(), value);
    }

    pub fn get(&self, key: &str) -> Option<&Value> {
        self.extra.get(key)
    }

    pub fn array(&self, key: &str) -> Vec<Value> {
        self.extra
            .get(key)
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
    }

    pub fn scope(&self) -> String {
        if self.board == "phase" {
            self.phase.clone().unwrap_or_default()
        } else {
            self.board.clone()
        }
    }

    pub fn state(&self) -> &str {
        self.str_field("state").unwrap_or("")
    }

    pub fn search_text(&self) -> String {
        let mut parts: Vec<String> = vec![self.title.clone(), self.tags.join(" ")];
        for key in [
            "text",
            "source",
            "meta",
            "excerpt",
            "body",
            "goal",
            "desc",
            "requester",
            "agent",
            "model",
        ] {
            if let Some(v) = self.extra.get(key).and_then(|v| v.as_str()) {
                parts.push(v.to_string());
            }
        }
        for key in ["criteria", "messages", "sections", "items", "columns"] {
            if let Some(arr) = self.extra.get(key).and_then(|v| v.as_array()) {
                for item in arr {
                    if let Some(obj) = item.as_object() {
                        for field in ["text", "title", "h", "p", "name"] {
                            if let Some(s) = obj.get(field).and_then(|v| v.as_str()) {
                                parts.push(s.to_string());
                            }
                        }
                        if let Some(checks) = obj.get("checks").and_then(|v| v.as_array()) {
                            for c in checks {
                                if let Some(s) = c.as_str() {
                                    parts.push(s.to_string());
                                }
                            }
                        }
                    } else if let Some(s) = item.as_str() {
                        parts.push(s.to_string());
                    }
                }
            }
        }
        parts.join("\n")
    }
}

pub fn estimate_tokens(node: &Node) -> i64 {
    let chars = node.search_text().chars().count() as i64;
    ((chars + 3) / 4).max(1)
}

/// Limite amplo do canvas (posições relativas ao board/fase).
pub const CANVAS_EXTENT: f64 = 100_000.0;

fn position_bounds(node: &Node) -> (f64, f64, f64, f64) {
    let min_x = -CANVAS_EXTENT;
    let min_y = -CANVAS_EXTENT;
    let max_x = (CANVAS_EXTENT - node.w).max(min_x);
    let max_y = (CANVAS_EXTENT - node.h).max(min_y);
    (min_x, min_y, max_x, max_y)
}

fn clamp_position(node: &Node, x: f64, y: f64) -> (f64, f64) {
    let (min_x, min_y, max_x, max_y) = position_bounds(node);
    (x.clamp(min_x, max_x), y.clamp(min_y, max_y))
}

fn refresh_derived_tokens(snapshot: &mut WorkspaceSnapshot) {
    let token_by_id: BTreeMap<String, i64> = snapshot
        .nodes
        .iter()
        .map(|n| (n.id.clone(), n.tokens))
        .collect();
    for node in &mut snapshot.nodes {
        if node.kind == "context" {
            let refs = node.array("refs");
            node.tokens = refs
                .iter()
                .filter_map(|r| r.as_str())
                .filter_map(|id| token_by_id.get(id))
                .sum();
        }
    }
    let updated: BTreeMap<String, i64> = snapshot
        .nodes
        .iter()
        .map(|n| (n.id.clone(), n.tokens))
        .collect();
    for node in &mut snapshot.nodes {
        if node.kind == "session" {
            let excluded = node.array("excludedContext");
            let context = node.array("context");
            node.tokens = context
                .iter()
                .filter_map(|r| r.as_str())
                .filter(|id| !excluded.iter().any(|e| e.as_str() == Some(*id)))
                .filter_map(|id| updated.get(id))
                .sum();
        }
    }
}

impl Board {
    pub fn is_roadmap(&self) -> bool {
        self.layout == "roadmap"
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Edge {
    pub id: String,
    #[serde(default)]
    pub scope: String,
    pub from: String,
    pub to: String,
    #[serde(rename = "type")]
    pub kind: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSnapshot {
    #[serde(default = "default_workspace_name")]
    pub workspace_name: String,
    #[serde(default)]
    pub onboarded: bool,
    #[serde(default)]
    pub boards: BTreeMap<String, Board>,
    #[serde(default)]
    pub nodes: Vec<Node>,
    #[serde(default)]
    pub edges: Vec<Edge>,
    #[serde(default)]
    pub preferences: BTreeMap<String, String>,
}

fn default_workspace_name() -> String {
    WORKSPACE_DEFAULT_NAME.to_string()
}

impl Default for WorkspaceSnapshot {
    fn default() -> Self {
        WorkspaceSnapshot {
            workspace_name: WORKSPACE_DEFAULT_NAME.to_string(),
            onboarded: false,
            boards: BTreeMap::new(),
            nodes: Vec::new(),
            edges: Vec::new(),
            preferences: BTreeMap::new(),
        }
    }
}

impl WorkspaceSnapshot {
    pub fn node(&self, id: &str) -> Option<&Node> {
        self.nodes.iter().find(|n| n.id == id)
    }

    pub fn node_mut(&mut self, id: &str) -> Option<&mut Node> {
        self.nodes.iter_mut().find(|n| n.id == id)
    }

    pub fn board(&self, id: &str) -> Option<&Board> {
        self.boards.get(id)
    }

    pub fn scope_of_node(&self, node: &Node) -> String {
        node.scope()
    }

    pub fn node_title(&self, id: &str) -> String {
        self.node(id).map(|n| n.title.clone()).unwrap_or_default()
    }

    pub fn board_label(&self, scope: &str) -> String {
        if let Some(b) = self.boards.get(scope) {
            return b.name.clone();
        }
        for b in self.boards.values() {
            if let Some(p) = b.phases.iter().find(|p| p.id == scope) {
                return format!("{} · {}", b.name, p.name);
            }
        }
        scope.to_string()
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct ExampleFile {
    #[serde(rename = "BOARDS")]
    boards: BTreeMap<String, Board>,
    #[serde(rename = "PHASES")]
    phases: Vec<Phase>,
    nodes: Vec<Node>,
    edges: Vec<Edge>,
}

pub fn example_snapshot() -> WorkspaceSnapshot {
    let raw = include_str!("example-workspace.json");
    let file: ExampleFile = serde_json::from_str(raw).expect("example-workspace.json válido");
    let mut boards = file.boards;
    if let Some(roadmap) = boards.get_mut("roadmap") {
        roadmap.phases = file.phases;
    }
    WorkspaceSnapshot {
        workspace_name: WORKSPACE_DEFAULT_NAME.to_string(),
        onboarded: true,
        boards,
        nodes: file.nodes,
        edges: file.edges,
        preferences: BTreeMap::new(),
    }
}

pub fn validate_board_color(color: &str) -> CoreResult<()> {
    if BOARD_COLORS.contains(&color) {
        Ok(())
    } else {
        Err(CoreError::Invalid("Cor de board inválida.".into()))
    }
}

pub fn validate_board_icon(icon: &str) -> CoreResult<()> {
    if icon.is_empty() || BOARD_ICONS.contains(&icon) {
        Ok(())
    } else {
        Err(CoreError::Invalid("Ícone de board inválido.".into()))
    }
}

pub fn create_board(
    snapshot: &mut WorkspaceSnapshot,
    name: &str,
    color: &str,
    icon: &str,
) -> CoreResult<String> {
    let clean = name.trim();
    if clean.is_empty() {
        return Err(CoreError::Invalid(
            "Dê um nome ao board para continuar.".into(),
        ));
    }
    validate_board_color(color)?;
    validate_board_icon(icon)?;
    let id = gen_id("board");
    let y = if snapshot.boards.is_empty() {
        0.0
    } else {
        snapshot
            .boards
            .values()
            .map(|b| b.y + b.h)
            .fold(0.0_f64, f64::max)
            + 140.0
    };
    let letter = clean
        .chars()
        .next()
        .unwrap_or('B')
        .to_uppercase()
        .to_string();
    let board = Board {
        id: id.clone(),
        name: clean.to_string(),
        kind: "Projeto".into(),
        desc: String::new(),
        x: 0.0,
        y,
        w: 1160.0,
        h: 720.0,
        color: color.to_string(),
        letter,
        icon: icon.to_string(),
        layout: "canvas".into(),
        phases: Vec::new(),
        extra: Map::new(),
    };
    snapshot.boards.insert(id.clone(), board);
    Ok(id)
}

pub fn update_board(snapshot: &mut WorkspaceSnapshot, id: &str, patch: &Value) -> CoreResult<()> {
    let Some(obj) = patch.as_object() else {
        return Err(CoreError::Invalid("Patch inválido.".into()));
    };
    let name = match obj.get("name").and_then(|v| v.as_str()) {
        Some(name) => {
            let clean = name.trim();
            if clean.is_empty() {
                return Err(CoreError::Invalid(
                    "Dê um nome ao board para continuar.".into(),
                ));
            }
            if clean.chars().count() > 120 {
                return Err(CoreError::Invalid(
                    "O nome do board deve ter até 120 caracteres.".into(),
                ));
            }
            Some(clean.to_string())
        }
        None => None,
    };
    let color = obj.get("color").and_then(|v| v.as_str());
    if let Some(color) = color {
        validate_board_color(color)?;
    }
    let icon = obj.get("icon").and_then(|v| v.as_str());
    if let Some(icon) = icon {
        validate_board_icon(icon)?;
    }
    let board = snapshot
        .boards
        .get_mut(id)
        .ok_or_else(|| CoreError::NotFound(format!("board {id}")))?;
    if let Some(name) = name {
        board.letter = name
            .chars()
            .next()
            .unwrap_or('B')
            .to_uppercase()
            .to_string();
        board.name = name;
    }
    if let Some(color) = color {
        board.color = color.to_string();
    }
    if let Some(icon) = icon {
        board.icon = icon.to_string();
    }
    Ok(())
}

pub fn add_first_note(snapshot: &mut WorkspaceSnapshot, board_id: &str) -> CoreResult<String> {
    let board = snapshot
        .boards
        .get(board_id)
        .ok_or_else(|| CoreError::NotFound(board_id.to_string()))?
        .clone();
    let w = 240.0;
    let h = 180.0;
    let x = ((board.w - w) / 2.0).max(24.0).round();
    let y = ((board.h - h) / 2.0 + 20.0).max(130.0).round();
    let mut node = Node::new("note", board_id, None, "Nova nota", [x, y, w, h]);
    node.set("text", json!("Escreva uma observação…"));
    node.set("source", json!("Você"));
    node.tags = vec!["nota".into()];
    node.tokens = estimate_tokens(&node);
    let id = node.id.clone();
    snapshot.nodes.push(node);
    snapshot.onboarded = true;
    Ok(id)
}

pub fn create_node_at(
    snapshot: &mut WorkspaceSnapshot,
    kind: &str,
    board: &str,
    phase: Option<&str>,
    title: &str,
    rect: [f64; 4],
) -> CoreResult<String> {
    if !NODE_TYPES.contains(&kind) {
        return Err(CoreError::Invalid(format!("Tipo de node inválido: {kind}")));
    }
    if board == "phase" {
        let pid = phase
            .ok_or_else(|| CoreError::Invalid("Fase obrigatória para node de fase.".into()))?;
        let exists = snapshot
            .boards
            .values()
            .any(|b| b.phases.iter().any(|p| p.id == pid));
        if !exists {
            return Err(CoreError::NotFound(format!("fase {pid}")));
        }
    } else if !snapshot.boards.contains_key(board) {
        return Err(CoreError::NotFound(format!("board {board}")));
    }
    let mut node = Node::new(kind, board, phase, title, rect);
    node.tokens = estimate_tokens(&node);
    let id = node.id.clone();
    snapshot.nodes.push(node);
    Ok(id)
}

pub fn create_session(
    snapshot: &mut WorkspaceSnapshot,
    board: &str,
    phase: Option<&str>,
    title: &str,
    context_ids: &[String],
    preferred_x: f64,
    preferred_y: f64,
) -> CoreResult<String> {
    validate_title(title)?;
    let scope = if board == "phase" {
        phase
            .ok_or_else(|| CoreError::Invalid("Fase obrigatória para sessão de fase.".into()))?
            .to_string()
    } else {
        board.to_string()
    };
    let mut tokens = 0_i64;
    let mut context_tags = Vec::new();
    let mut pinned: BTreeMap<String, i64> = BTreeMap::new();
    let mut unique: Vec<String> = Vec::new();
    for id in context_ids {
        if unique.iter().any(|x| x == id) {
            continue;
        }
        unique.push(id.clone());
        let source = snapshot
            .node(id)
            .ok_or_else(|| CoreError::NotFound(format!("node {id}")))?;
        if source.scope() != scope {
            return Err(CoreError::Invalid(format!(
                "O node “{}” está fora do destino escolhido.",
                source.title
            )));
        }
        tokens += source.tokens;
        pinned.insert(id.clone(), source.version);
        if let Some(tag) = source.tags.first() {
            if !context_tags.iter().any(|t| t == tag) {
                context_tags.push(tag.clone());
            }
        }
    }
    let w = 305.0;
    let h = 300.0;
    let siblings: Vec<(f64, f64, f64, f64)> = snapshot
        .nodes
        .iter()
        .filter(|n| n.scope() == scope)
        .map(|n| (n.x, n.y, n.w, n.h))
        .collect();
    let fits = |x: f64, y: f64| {
        !siblings.iter().any(|(nx, ny, nw, nh)| {
            x < nx + nw + 16.0 && x + w + 16.0 > *nx && y < ny + nh + 16.0 && y + h + 16.0 > *ny
        })
    };
    let (mut x, mut y) = (preferred_x, preferred_y);
    if !fits(x, y) {
        let mut placed = false;
        for ring in 1..=12 {
            let offset = f64::from(ring) * 32.0;
            for (dx, dy) in [
                (offset, 0.0),
                (-offset, 0.0),
                (0.0, offset),
                (0.0, -offset),
                (offset, offset),
                (-offset, offset),
                (offset, -offset),
                (-offset, -offset),
            ] {
                let cx = preferred_x + dx;
                let cy = preferred_y + dy;
                if cx >= 24.0 && cy >= 24.0 && fits(cx, cy) {
                    x = cx;
                    y = cy;
                    placed = true;
                    break;
                }
            }
            if placed {
                break;
            }
        }
        if !placed {
            x = 24.0 + (siblings.len() as f64) * 32.0;
            y = 148.0 + (siblings.len() as f64) * 16.0;
        }
    }
    let axis = if board == "phase" { "phase" } else { board };
    let node_id = create_node_at(snapshot, "session", axis, phase, title, [x, y, w, h])?;
    let node = snapshot
        .node_mut(&node_id)
        .ok_or_else(|| CoreError::NotFound(node_id.clone()))?;
    node.set("agent", json!("OpenCode"));
    node.set("status", json!("active"));
    node.set("context", json!(unique));
    node.set("excludedContext", json!([]));
    node.set("messages", json!([]));
    node.set("snapshot", json!(pinned));
    node.set("typing", json!(false));
    node.tokens = tokens;
    let mut tags = vec!["ia".to_string()];
    for tag in context_tags.into_iter().take(1) {
        if tag != "ia" {
            tags.push(tag);
        }
    }
    node.tags = tags;
    Ok(node_id)
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ExportFile {
    pub format: String,
    pub version: u32,
    pub exported_at: String,
    pub workspace_name: String,
    pub boards: BTreeMap<String, Board>,
    pub nodes: Vec<Node>,
    pub edges: Vec<Edge>,
}

pub fn export_snapshot(snapshot: &WorkspaceSnapshot) -> ExportFile {
    ExportFile {
        format: "polv-workspace".into(),
        version: 1,
        exported_at: chrono::Utc::now().to_rfc3339(),
        workspace_name: snapshot.workspace_name.clone(),
        boards: snapshot.boards.clone(),
        nodes: snapshot.nodes.clone(),
        edges: snapshot.edges.clone(),
    }
}

pub fn import_workspace(value: &Value) -> CoreResult<WorkspaceSnapshot> {
    let obj = value
        .as_object()
        .ok_or_else(|| CoreError::Invalid("Backup inválido: esperado objeto JSON.".into()))?;
    let boards_val = obj
        .get("boards")
        .ok_or_else(|| CoreError::Invalid("Backup inválido: campo boards ausente.".into()))?;
    let nodes_val = obj
        .get("nodes")
        .ok_or_else(|| CoreError::Invalid("Backup inválido: campo nodes ausente.".into()))?;
    if !boards_val.is_object() {
        return Err(CoreError::Invalid(
            "Backup inválido: boards deve ser objeto.".into(),
        ));
    }
    if !nodes_val.is_array() {
        return Err(CoreError::Invalid(
            "Backup inválido: nodes deve ser lista.".into(),
        ));
    }
    let boards: BTreeMap<String, Board> = serde_json::from_value(boards_val.clone())
        .map_err(|e| CoreError::Invalid(format!("Backup inválido: boards ({e}).")))?;
    let nodes: Vec<Node> = serde_json::from_value(nodes_val.clone())
        .map_err(|e| CoreError::Invalid(format!("Backup inválido: nodes ({e}).")))?;
    let edges: Vec<Edge> = match obj.get("edges") {
        Some(v) if v.is_array() => serde_json::from_value(v.clone())
            .map_err(|e| CoreError::Invalid(format!("Backup inválido: edges ({e}).")))?,
        _ => Vec::new(),
    };
    for node in &nodes {
        if !NODE_TYPES.contains(&node.kind.as_str()) {
            return Err(CoreError::Invalid(format!(
                "Backup inválido: tipo de node desconhecido '{}'.",
                node.kind
            )));
        }
        if node.board != "phase" && !boards.contains_key(&node.board) {
            return Err(CoreError::Invalid(format!(
                "Backup inválido: board '{}' do node '{}' não existe.",
                node.board, node.id
            )));
        }
        if node.board == "phase" {
            let phase = node.phase.as_deref().unwrap_or("");
            let exists = boards
                .values()
                .any(|b| b.phases.iter().any(|p| p.id == phase));
            if phase.is_empty() || !exists {
                return Err(CoreError::Invalid(format!(
                    "Backup inválido: fase '{}' do node '{}' não existe.",
                    phase, node.id
                )));
            }
        }
    }
    for edge in &edges {
        if !nodes.iter().any(|n| n.id == edge.from) || !nodes.iter().any(|n| n.id == edge.to) {
            return Err(CoreError::Invalid(format!(
                "Backup inválido: relação '{}' aponta para node inexistente.",
                edge.id
            )));
        }
    }
    let name = obj
        .get("workspaceName")
        .and_then(|v| v.as_str())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or(WORKSPACE_DEFAULT_NAME)
        .to_string();
    Ok(WorkspaceSnapshot {
        workspace_name: name,
        onboarded: true,
        boards,
        nodes,
        edges,
        preferences: BTreeMap::new(),
    })
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ContextSection {
    pub id: String,
    pub title: String,
    pub checks: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

pub fn validate_context_section(value: &Value) -> CoreResult<ContextSection> {
    let obj = value
        .as_object()
        .ok_or_else(|| CoreError::Invalid("Seções inválidas. Consulte polv --help.".into()))?;
    let allowed = ["id", "title", "checks", "note"];
    if obj.keys().any(|k| !allowed.contains(&k.as_str())) {
        return Err(CoreError::Invalid(
            "Seções inválidas. Consulte polv --help.".into(),
        ));
    }
    let id = obj
        .get("id")
        .and_then(|v| v.as_str())
        .ok_or_else(|| CoreError::Invalid("Seções inválidas. Consulte polv --help.".into()))?;
    let id_ok = !id.is_empty()
        && id.len() <= 64
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');
    if !id_ok {
        return Err(CoreError::Invalid(
            "Seções inválidas. Consulte polv --help.".into(),
        ));
    }
    let title = obj
        .get("title")
        .and_then(|v| v.as_str())
        .filter(|t| !t.trim().is_empty())
        .ok_or_else(|| CoreError::Invalid("Seções inválidas. Consulte polv --help.".into()))?
        .to_string();
    let checks_val = obj
        .get("checks")
        .and_then(|v| v.as_array())
        .ok_or_else(|| CoreError::Invalid("Seções inválidas. Consulte polv --help.".into()))?;
    let mut checks = Vec::with_capacity(checks_val.len());
    for check in checks_val {
        let text = check
            .as_str()
            .filter(|t| !t.trim().is_empty())
            .ok_or_else(|| CoreError::Invalid("Seções inválidas. Consulte polv --help.".into()))?;
        checks.push(text.to_string());
    }
    let note = match obj.get("note") {
        None => None,
        Some(Value::String(text)) => Some(text.clone()),
        Some(_) => {
            return Err(CoreError::Invalid(
                "Seções inválidas. Consulte polv --help.".into(),
            ))
        }
    };
    Ok(ContextSection {
        id: id.to_string(),
        title,
        checks,
        note,
    })
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BoardTemplate {
    pub id: String,
    pub name: String,
    pub description: String,
    pub layout: String,
}

pub fn board_templates() -> Vec<BoardTemplate> {
    vec![
        BoardTemplate {
            id: "blank".into(),
            name: "Canvas livre".into(),
            description: "Board vazio para organizar nodes livremente.".into(),
            layout: "canvas".into(),
        },
        BoardTemplate {
            id: "kanban".into(),
            name: "Kanban".into(),
            description: "Cria um quadro Kanban com três colunas.".into(),
            layout: "kanban".into(),
        },
        BoardTemplate {
            id: "list".into(),
            name: "Lista de itens".into(),
            description: "Cria uma lista com itens e checkbox.".into(),
            layout: "list".into(),
        },
    ]
}

pub fn board_template(id: &str) -> CoreResult<BoardTemplate> {
    board_templates()
        .into_iter()
        .find(|t| t.id == id)
        .ok_or_else(|| CoreError::NotFound(format!("template {id}")))
}

pub fn validate_title(title: &str) -> CoreResult<()> {
    if title.trim().is_empty() {
        return Err(CoreError::Invalid("O título não pode ficar vazio.".into()));
    }
    if title.chars().count() > 120 {
        return Err(CoreError::Invalid(
            "O título deve ter até 120 caracteres.".into(),
        ));
    }
    Ok(())
}

pub fn normalize_tags(tags: &[String]) -> CoreResult<Vec<String>> {
    let mut out: Vec<String> = Vec::new();
    let mut seen: Vec<String> = Vec::new();
    for raw in tags {
        let tag = raw.trim().to_string();
        if tag.is_empty() {
            continue;
        }
        if tag.chars().count() > 24 {
            return Err(CoreError::Invalid(
                "Cada tag deve ter até 24 caracteres.".into(),
            ));
        }
        let key = tag.to_lowercase();
        if seen.contains(&key) {
            continue;
        }
        seen.push(key);
        out.push(tag);
    }
    if out.len() > 12 {
        return Err(CoreError::Invalid("Um node pode ter até 12 tags.".into()));
    }
    Ok(out)
}

fn remove_id_from_array(obj: &mut Map<String, Value>, key: &str, id: &str) {
    if let Some(arr) = obj.get_mut(key).and_then(|v| v.as_array_mut()) {
        arr.retain(|v| v.as_str() != Some(id));
    }
}

pub fn delete_node(snapshot: &mut WorkspaceSnapshot, id: &str) -> CoreResult<()> {
    let Some(pos) = snapshot.nodes.iter().position(|n| n.id == id) else {
        return Err(CoreError::NotFound(format!("node {id}")));
    };
    let removed = snapshot.nodes.remove(pos);
    snapshot.edges.retain(|e| e.from != id && e.to != id);
    let title = removed.title.clone();
    for node in &mut snapshot.nodes {
        remove_id_from_array(&mut node.extra, "refs", id);
        remove_id_from_array(&mut node.extra, "context", id);
        remove_id_from_array(&mut node.extra, "excludedContext", id);
        for key in ["docs", "chats", "approvals", "artifacts"] {
            remove_id_from_array(&mut node.extra, key, id);
        }
        if node.kind == "list" {
            if let Some(items) = node.extra.get_mut("items").and_then(|v| v.as_array_mut()) {
                for item in items {
                    if let Some(obj) = item.as_object_mut() {
                        if obj.get("nodeId").and_then(|v| v.as_str()) == Some(id) {
                            obj.insert("nodeId".into(), Value::Null);
                            if obj
                                .get("text")
                                .and_then(|v| v.as_str())
                                .map(|s| s.is_empty())
                                .unwrap_or(true)
                            {
                                obj.insert("text".into(), json!(title));
                            }
                        }
                    }
                }
            }
        }
        if node.kind == "kanban" {
            if let Some(columns) = node.extra.get_mut("columns").and_then(|v| v.as_array_mut()) {
                for column in columns {
                    if let Some(col) = column.as_object_mut() {
                        if let Some(refs) = col.get_mut("refs").and_then(|v| v.as_array_mut()) {
                            refs.retain(|r| r.as_str() != Some(id));
                        }
                    }
                }
            }
        }
    }
    refresh_derived_tokens(snapshot);
    Ok(())
}

pub fn delete_board(snapshot: &mut WorkspaceSnapshot, board_id: &str) -> CoreResult<()> {
    let board = snapshot
        .boards
        .get(board_id)
        .ok_or_else(|| CoreError::NotFound(format!("board {board_id}")))?
        .clone();
    let phase_ids: Vec<String> = board.phases.iter().map(|p| p.id.clone()).collect();
    let node_ids: Vec<String> = snapshot
        .nodes
        .iter()
        .filter(|n| {
            n.board == board_id
                || (n.board == "phase"
                    && n.phase
                        .as_ref()
                        .map(|p| phase_ids.contains(p))
                        .unwrap_or(false))
        })
        .map(|n| n.id.clone())
        .collect();
    for id in node_ids {
        let _ = delete_node(snapshot, &id);
    }
    snapshot
        .edges
        .retain(|e| e.scope != board_id && !phase_ids.contains(&e.scope));
    snapshot.boards.remove(board_id);
    Ok(())
}

pub fn move_nodes(
    snapshot: &mut WorkspaceSnapshot,
    moves: &[(String, f64, f64)],
) -> CoreResult<()> {
    for (id, x, y) in moves {
        let (cx, cy) = {
            let node = snapshot
                .node(id)
                .ok_or_else(|| CoreError::NotFound(format!("node {id}")))?;
            clamp_position(node, *x, *y)
        };
        let node = snapshot
            .node_mut(id)
            .ok_or_else(|| CoreError::NotFound(format!("node {id}")))?;
        node.x = cx;
        node.y = cy;
    }
    Ok(())
}

pub fn update_node(
    snapshot: &mut WorkspaceSnapshot,
    id: &str,
    patch: &Value,
    bump_version: bool,
) -> CoreResult<()> {
    let Some(obj) = patch.as_object() else {
        return Err(CoreError::Invalid("Patch inválido.".into()));
    };
    let index = snapshot
        .nodes
        .iter()
        .position(|n| n.id == id)
        .ok_or_else(|| CoreError::NotFound(format!("node {id}")))?;
    let mut node = snapshot.nodes[index].clone();
    if let Some(title) = obj.get("title").and_then(|v| v.as_str()) {
        validate_title(title)?;
        node.title = title.trim().to_string();
    }
    if let Some(tags_val) = obj.get("tags") {
        let tags: Vec<String> = serde_json::from_value(tags_val.clone())
            .map_err(|_| CoreError::Invalid("Tags inválidas.".into()))?;
        node.tags = normalize_tags(&tags)?;
    }

    // Task acceptance invariant: done only through review, without impediment and with all criteria checked.
    if node.kind == "task"
        && obj.get("state").and_then(|v| v.as_str()) == Some("done")
        && node.state() != "done"
    {
        if node.state() != "review" {
            return Err(CoreError::Invalid(
                "Uma Task só pode ser aceita quando está em revisão.".into(),
            ));
        }
        let effective_impediment = if let Some(v) = obj.get("impediment") {
            v
        } else {
            node.get("impediment").unwrap_or(&Value::Null)
        };
        let absent = effective_impediment.is_null()
            || effective_impediment
                .as_str()
                .map(|s| s.trim().is_empty())
                .unwrap_or(false);
        if !absent {
            return Err(CoreError::Invalid(
                "Resolva o impedimento antes de aceitar a Task.".into(),
            ));
        }
        let criteria_value = if let Some(v) = obj.get("criteria") {
            v.clone()
        } else {
            node.get("criteria").cloned().unwrap_or_else(|| json!([]))
        };
        let all_checked = criteria_value
            .as_array()
            .map(|arr| {
                !arr.is_empty()
                    && arr
                        .iter()
                        .all(|c| c.get("checked").and_then(|v| v.as_bool()).unwrap_or(false))
            })
            .unwrap_or(false);
        if !all_checked {
            return Err(CoreError::Invalid(
                "Todos os critérios de aceite precisam estar conferidos.".into(),
            ));
        }
    }

    for key in ["x", "y", "w", "h"] {
        if let Some(v) = obj.get(key).and_then(|v| v.as_f64()) {
            match key {
                "x" => node.x = v,
                "y" => node.y = v,
                "w" => node.w = v.max(24.0),
                "h" => node.h = v.max(24.0),
                _ => {}
            }
        }
    }
    if obj.contains_key("x")
        || obj.contains_key("y")
        || obj.contains_key("w")
        || obj.contains_key("h")
    {
        let (cx, cy) = clamp_position(&node, node.x, node.y);
        node.x = cx;
        node.y = cy;
    }
    if let Some(tokens) = obj.get("tokens").and_then(|v| v.as_i64()) {
        node.tokens = tokens.max(0);
    }
    for (key, value) in obj {
        if matches!(
            key.as_str(),
            "title" | "tags" | "x" | "y" | "w" | "h" | "tokens" | "id" | "type" | "board" | "phase"
        ) {
            continue;
        }
        node.extra.insert(key.clone(), value.clone());
    }
    let content_changed = obj.keys().any(|key| {
        !matches!(
            key.as_str(),
            "x" | "y" | "w" | "h" | "tokens" | "state" | "needs" | "impediment"
        )
    });
    if content_changed
        && !obj.contains_key("tokens")
        && node.kind != "context"
        && node.kind != "session"
    {
        node.tokens = estimate_tokens(&node);
    }
    if bump_version {
        node.version += 1;
    }
    snapshot.nodes[index] = node;
    if content_changed {
        refresh_derived_tokens(snapshot);
    }
    Ok(())
}

pub fn move_deliverable(
    snapshot: &mut WorkspaceSnapshot,
    node_id: &str,
    phase_id: &str,
) -> CoreResult<()> {
    let phase_exists = snapshot
        .boards
        .values()
        .any(|b| b.phases.iter().any(|p| p.id == phase_id));
    if !phase_exists {
        return Err(CoreError::NotFound(format!("fase {phase_id}")));
    }
    let Some(node) = snapshot.node_mut(node_id) else {
        return Err(CoreError::NotFound(format!("node {node_id}")));
    };
    if node.kind != "task" {
        return Err(CoreError::Invalid(
            "Somente Tasks podem ser entregáveis de uma fase.".into(),
        ));
    }
    let old_scope = node.scope();
    node.board = "phase".into();
    node.phase = Some(phase_id.to_string());
    let other_scopes: Vec<(String, String)> = snapshot
        .nodes
        .iter()
        .filter(|n| n.id != node_id)
        .map(|n| (n.id.clone(), n.scope()))
        .collect();
    snapshot.edges.retain_mut(|e| {
        if e.from != node_id && e.to != node_id {
            return true;
        }
        if e.scope == old_scope || e.scope == phase_id {
            let other = if e.from == node_id { &e.to } else { &e.from };
            let other_scope = other_scopes
                .iter()
                .find(|(id, _)| id == other)
                .map(|(_, s)| s.as_str());
            if other_scope == Some(phase_id) {
                e.scope = phase_id.to_string();
                return true;
            }
            return false;
        }
        true
    });
    Ok(())
}

pub fn create_edge(
    snapshot: &mut WorkspaceSnapshot,
    from: &str,
    to: &str,
    kind: &str,
    scope: Option<&str>,
) -> CoreResult<String> {
    if !REL_TYPES.contains(&kind) {
        return Err(CoreError::Invalid(format!("Relação inválida: {kind}")));
    }
    if from == to {
        return Err(CoreError::Invalid(
            "Um node não pode se relacionar consigo mesmo.".into(),
        ));
    }
    let from_node = snapshot
        .node(from)
        .ok_or_else(|| CoreError::NotFound(format!("node {from}")))?
        .clone();
    let to_node = snapshot
        .node(to)
        .ok_or_else(|| CoreError::NotFound(format!("node {to}")))?
        .clone();
    let inferred_scope = if from_node.scope() == to_node.scope() {
        from_node.scope()
    } else {
        "global".to_string()
    };
    let edge = Edge {
        id: gen_id("e"),
        scope: scope.map(|s| s.to_string()).unwrap_or(inferred_scope),
        from: from.to_string(),
        to: to.to_string(),
        kind: kind.to_string(),
    };
    let id = edge.id.clone();
    snapshot.edges.push(edge);
    Ok(id)
}

pub fn delete_edge(snapshot: &mut WorkspaceSnapshot, id: &str) -> CoreResult<()> {
    let before = snapshot.edges.len();
    snapshot.edges.retain(|e| e.id != id);
    if snapshot.edges.len() == before {
        return Err(CoreError::NotFound(format!("edge {id}")));
    }
    Ok(())
}

pub fn create_context_from_selection(
    snapshot: &mut WorkspaceSnapshot,
    ids: &[String],
    scope: &str,
    x: f64,
    y: f64,
) -> CoreResult<String> {
    let valid: Vec<String> = ids
        .iter()
        .filter(|id| snapshot.node(id).is_some())
        .cloned()
        .collect();
    if valid.is_empty() {
        return Err(CoreError::Invalid("Selecione ao menos um node.".into()));
    }
    let tokens: i64 = valid
        .iter()
        .filter_map(|id| snapshot.node(id))
        .map(|n| n.tokens)
        .sum();
    let is_phase = snapshot
        .boards
        .values()
        .any(|b| b.phases.iter().any(|p| p.id == scope));
    let (board, phase) = if is_phase || scope == "phase" {
        ("phase", Some(scope))
    } else {
        (scope, None)
    };
    let title_base = snapshot
        .node(&valid[0])
        .map(|n| n.title.clone())
        .unwrap_or_default();
    let title: String = format!("Contexto · {}", title_base)
        .chars()
        .take(120)
        .collect();
    let mut node = Node::new("context", board, phase, &title, [x, y, 240.0, 195.0]);
    node.extra.insert("refs".into(), json!(valid));
    node.tokens = tokens;
    node.tags = vec!["contexto".into()];
    let id = node.id.clone();
    snapshot.nodes.push(node);
    Ok(id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn example_has_three_boards_24_nodes_10_edges() {
        let s = example_snapshot();
        assert_eq!(s.boards.len(), 3);
        assert_eq!(s.nodes.len(), 24);
        assert_eq!(s.edges.len(), 10);
        assert_eq!(s.boards["roadmap"].phases.len(), 3);
    }

    #[test]
    fn create_first_board_has_contract_shape() {
        let mut s = WorkspaceSnapshot::default();
        let id = create_board(&mut s, "Meu primeiro board", "mauve", "layers").unwrap();
        let b = &s.boards[&id];
        assert_eq!(b.w, 1160.0);
        assert_eq!(b.h, 720.0);
        assert_eq!((b.x, b.y), (0.0, 0.0));
        assert_eq!(b.color, "mauve");
        assert_eq!(b.icon, "layers");
        assert_eq!(b.layout, "canvas");
        assert!(s.nodes.is_empty());
    }

    #[test]
    fn board_creation_only_creates_canvas_and_validates_appearance() {
        let mut s = WorkspaceSnapshot::default();
        let id = create_board(&mut s, "Canvas", "forest", "flag").unwrap();
        assert!(s.nodes.is_empty());
        let board = &s.boards[&id];
        assert_eq!(board.layout, "canvas");
        assert_eq!(board.color, "forest");
        assert_eq!(board.icon, "flag");
        assert!(create_board(&mut s, "X", "pink", "layers").is_err());
        assert!(create_board(&mut s, "X", "mauve", "unknown").is_err());
    }

    #[test]
    fn update_board_changes_name_color_and_icon() {
        let mut s = WorkspaceSnapshot::default();
        let id = create_board(&mut s, "Antigo", "mauve", "layers").unwrap();
        update_board(
            &mut s,
            &id,
            &json!({"name":"Novo nome","color":"berry","icon":"sparkle"}),
        )
        .unwrap();
        let board = &s.boards[&id];
        assert_eq!(board.name, "Novo nome");
        assert_eq!(board.color, "berry");
        assert_eq!(board.icon, "sparkle");
        update_board(&mut s, &id, &json!({"icon": ""})).unwrap();
        assert_eq!(s.boards[&id].icon, "");
        update_board(&mut s, &id, &json!({"icon": "paw"})).unwrap();
        assert_eq!(s.boards[&id].icon, "paw");
        assert!(update_board(&mut s, &id, &json!({"color":"nope"})).is_err());
        assert!(update_board(&mut s, "missing", &json!({"name":"x"})).is_err());
    }

    #[test]
    fn first_note_placed_centered() {
        let mut s = WorkspaceSnapshot::default();
        let b = create_board(&mut s, "Board", "mauve", "layers").unwrap();
        let id = add_first_note(&mut s, &b).unwrap();
        let n = s.node(&id).unwrap();
        assert_eq!((n.x, n.y, n.w, n.h), (460.0, 290.0, 240.0, 180.0));
        assert_eq!(n.kind, "note");
    }

    #[test]
    fn import_ignores_theme_and_validates() {
        let v = json!({
            "format": "polv-workspace", "version": 1, "theme": "dark",
            "workspaceName": "Importado",
            "boards": {"b1": {"id":"b1","name":"Um","x":0,"y":0,"w":100,"h":100,"layout":"canvas"}},
            "nodes": []
        });
        let s = import_workspace(&v).unwrap();
        assert_eq!(s.workspace_name, "Importado");
        assert_eq!(s.boards.len(), 1);
        assert!(import_workspace(&json!({"boards": [], "nodes": []})).is_err());
    }

    #[test]
    fn update_node_validates_title_tags_and_version() {
        let mut s = example_snapshot();
        assert!(update_node(&mut s, "note-research", &json!({"title": "  "}), true).is_err());
        let long_title = "x".repeat(121);
        assert!(update_node(&mut s, "note-research", &json!({"title": long_title}), true).is_err());
        let before = s.node("note-research").unwrap().version;
        update_node(
            &mut s,
            "note-research",
            &json!({"title": "Novo título", "text": "novo"}),
            true,
        )
        .unwrap();
        let n = s.node("note-research").unwrap();
        assert_eq!(n.title, "Novo título");
        assert_eq!(n.version, before + 1);
        let tags: Vec<String> = (0..13).map(|i| format!("tag{i}")).collect();
        assert!(update_node(&mut s, "note-research", &json!({"tags": tags}), true).is_err());
        let dup = vec!["A".to_string(), "a".to_string()];
        update_node(&mut s, "note-research", &json!({"tags": dup}), false).unwrap();
        assert_eq!(s.node("note-research").unwrap().tags, vec!["A".to_string()]);
    }

    #[test]
    fn create_session_pins_snapshot_tags_and_scope() {
        let mut s = example_snapshot();
        let id = create_session(
            &mut s,
            "checkout",
            None,
            "Sessão nova",
            &[
                "note-research".to_string(),
                "doc-prd".to_string(),
                "note-research".to_string(),
            ],
            0.0,
            0.0,
        )
        .unwrap();
        let n = s.node(&id).unwrap();
        assert_eq!(n.kind, "session");
        assert_eq!(
            n.extra.get("agent").and_then(|v| v.as_str()),
            Some("OpenCode")
        );
        assert_eq!(
            n.extra
                .get("context")
                .and_then(|v| v.as_array())
                .map(|a| a.len()),
            Some(2)
        );
        let snap = n.extra.get("snapshot").and_then(|v| v.as_object()).unwrap();
        assert_eq!(snap.get("note-research").and_then(|v| v.as_i64()), Some(1));
        assert_eq!(snap.get("doc-prd").and_then(|v| v.as_i64()), Some(2));
        assert_eq!(n.tags[0], "ia");
        assert_eq!(n.tags.len(), 2);
        let out_of_scope = create_session(
            &mut s,
            "checkout",
            None,
            "Sessão errada",
            &["rm-contracts".to_string()],
            0.0,
            0.0,
        );
        assert!(out_of_scope.is_err());
        let bad_title = create_session(&mut s, "checkout", None, "   ", &[], 0.0, 0.0);
        assert!(bad_title.is_err());
        let other = s
            .nodes
            .iter()
            .filter(|n| n.id != id && n.kind == "session" && n.board == "checkout")
            .find(|n| {
                n.x < n.x + 1.0
                    && (n.x < 305.0 + 16.0 && n.x + n.w + 16.0 > 0.0)
                    && (n.y < 300.0 + 16.0 && n.y + n.h + 16.0 > 0.0)
            });
        let _ = other;
    }

    #[test]
    fn delete_node_cleans_edges_refs_and_list_links() {
        let mut s = example_snapshot();
        delete_node(&mut s, "doc-prd").unwrap();
        assert!(s.node("doc-prd").is_none());
        assert!(s
            .node("ctx-checkout")
            .unwrap()
            .extra
            .get("refs")
            .and_then(|v| v.as_array())
            .unwrap()
            .iter()
            .all(|v| v.as_str() != Some("doc-prd")));
        assert!(s
            .edges
            .iter()
            .all(|e| e.from != "doc-prd" && e.to != "doc-prd"));
        let list = s.node("list-revisao").unwrap();
        let items = list.extra.get("items").and_then(|v| v.as_array()).unwrap();
        let item = items
            .iter()
            .find(|i| i.get("text").and_then(|v| v.as_str()) == Some("PRD · Checkout em uma etapa"))
            .unwrap();
        assert!(item.get("nodeId").map(|v| v.is_null()).unwrap_or(false));
        assert_eq!(item.get("checked").and_then(|v| v.as_bool()), Some(true));
        assert_eq!(items.len(), 4);
    }

    #[test]
    fn delete_board_removes_nodes_phases_and_edges() {
        let mut s = example_snapshot();
        delete_board(&mut s, "roadmap").unwrap();
        assert!(!s.boards.contains_key("roadmap"));
        assert!(!s.nodes.iter().any(|n| n.board == "phase"));
        assert!(!s
            .edges
            .iter()
            .any(|e| ["foundation", "integrations", "scale"].contains(&e.scope.as_str())));
        assert_eq!(s.boards.len(), 2);
    }

    #[test]
    fn create_edge_validates_and_persists() {
        let mut s = example_snapshot();
        assert!(create_edge(&mut s, "note-research", "note-research", "related", None).is_err());
        assert!(create_edge(&mut s, "note-research", "doc-prd", "invalid", None).is_err());
        let before = s.edges.len();
        let id = create_edge(&mut s, "note-research", "doc-prd", "related", None).unwrap();
        assert_eq!(s.edges.len(), before + 1);
        assert_eq!(s.edges.last().unwrap().id, id);
        delete_edge(&mut s, &id).unwrap();
        assert_eq!(s.edges.len(), before);
    }

    #[test]
    fn delete_node_cleans_kanban_refs_and_recomputes_derived_tokens() {
        let mut s = example_snapshot();
        delete_node(&mut s, "rm-observability").unwrap();
        let kanban = s.node("kanban-fluxo").unwrap();
        let todo = kanban
            .extra
            .get("columns")
            .and_then(|v| v.as_array())
            .unwrap()
            .iter()
            .find(|c| c.get("id").and_then(|v| v.as_str()) == Some("col-todo"))
            .unwrap();
        assert!(todo
            .get("refs")
            .and_then(|v| v.as_array())
            .unwrap()
            .iter()
            .all(|r| r.as_str() != Some("rm-observability")));

        delete_node(&mut s, "doc-prd").unwrap();
        let note_tokens = s.node("note-research").unwrap().tokens;
        assert_eq!(s.node("ctx-checkout").unwrap().tokens, note_tokens);
        assert_eq!(s.node("session-checkout").unwrap().tokens, note_tokens);
    }

    #[test]
    fn task_acceptance_requires_review_no_impediment_and_checked_criteria() {
        let mut s = example_snapshot();
        assert!(update_node(
            &mut s,
            "task-checkout",
            &json!({"state": "done", "impediment": null}),
            true
        )
        .is_err());
        update_node(
            &mut s,
            "task-checkout",
            &json!({
                "state": "review",
                "impediment": null,
                "criteria": [
                    {"text": "Primeiro critério", "checked": true},
                    {"text": "Segundo critério", "checked": false}
                ]
            }),
            true,
        )
        .unwrap();
        assert!(update_node(&mut s, "task-checkout", &json!({"state": "done"}), true).is_err());
        update_node(
            &mut s,
            "task-checkout",
            &json!({"criteria": [
                {"text": "Primeiro critério", "checked": true},
                {"text": "Segundo critério", "checked": true}
            ]}),
            true,
        )
        .unwrap();
        update_node(&mut s, "task-checkout", &json!({"state": "done"}), true).unwrap();
        assert_eq!(s.node("task-checkout").unwrap().state(), "done");
    }

    #[test]
    fn nodes_move_beyond_board_bounds_with_broad_canvas_limit() {
        let mut s = example_snapshot();
        move_nodes(&mut s, &[("rm-contracts".to_string(), -500.0, -500.0)]).unwrap();
        let phase_task = s.node("rm-contracts").unwrap();
        assert_eq!((phase_task.x, phase_task.y), (-500.0, -500.0));

        update_node(
            &mut s,
            "rm-contracts",
            &json!({"x": -5000, "y": -5000}),
            false,
        )
        .unwrap();
        let phase_task = s.node("rm-contracts").unwrap();
        assert_eq!((phase_task.x, phase_task.y), (-5000.0, -5000.0));

        update_node(
            &mut s,
            "note-research",
            &json!({"x": 5000, "y": 5000}),
            false,
        )
        .unwrap();
        let note = s.node("note-research").unwrap();
        assert_eq!((note.x, note.y), (5000.0, 5000.0));

        move_nodes(
            &mut s,
            &[("note-research".to_string(), -500_000.0, 500_000.0)],
        )
        .unwrap();
        let note = s.node("note-research").unwrap();
        assert_eq!(note.x, -CANVAS_EXTENT);
        assert_eq!(note.y, CANVAS_EXTENT - note.h);
    }

    #[test]
    fn editing_content_updates_tokens_and_derived_sums() {
        let mut s = example_snapshot();
        let big = "a".repeat(16_000);
        update_node(&mut s, "note-research", &json!({"text": big}), true).unwrap();
        let note = s.node("note-research").unwrap();
        assert!(note.tokens >= 4_000);
        let ctx = s.node("ctx-checkout").unwrap().tokens;
        let session = s.node("session-checkout").unwrap().tokens;
        assert_eq!(ctx, note.tokens + s.node("doc-prd").unwrap().tokens);
        assert_eq!(session, ctx);
    }

    #[test]
    fn import_rejects_missing_phase_and_dangling_edges() {
        let s = example_snapshot();
        let exported = export_snapshot(&s);
        let mut value = serde_json::to_value(&exported).unwrap();
        let mut bad_phase = value.clone();
        bad_phase["nodes"][0]["board"] = json!("phase");
        bad_phase["nodes"][0]["phase"] = json!("fase-inexistente");
        assert!(import_workspace(&bad_phase).is_err());

        let mut bad_edge = value.clone();
        bad_edge["edges"][0]["to"] = json!("node-inexistente");
        assert!(import_workspace(&bad_edge).is_err());

        value["nodes"][0]["title"] = json!("Título importado");
        let ok = import_workspace(&value).unwrap();
        assert_eq!(ok.nodes.len(), s.nodes.len());
        assert!(ok.preferences.is_empty());
    }

    #[test]
    fn context_from_selection_references_without_copying() {
        let mut s = example_snapshot();
        let id = create_context_from_selection(
            &mut s,
            &["note-research".into(), "doc-prd".into()],
            "checkout",
            40.0,
            40.0,
        )
        .unwrap();
        let n = s.node(&id).unwrap();
        assert_eq!(n.kind, "context");
        assert_eq!(
            n.extra
                .get("refs")
                .and_then(|v| v.as_array())
                .unwrap()
                .len(),
            2
        );
        assert!(s.node("note-research").is_some());
    }
}
