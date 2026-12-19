use polv_core::{Board, Edge, Node, WorkspaceSnapshot, WORKSPACE_DEFAULT_NAME};
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::Duration;

pub const SCHEMA_VERSION: i64 = 1;

#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    #[error("sqlite: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("json: {0}")]
    Json(#[from] serde_json::Error),
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
    #[error("domínio: {0}")]
    Core(#[from] polv_core::CoreError),
}

pub type StoreResult<T> = Result<T, StoreError>;

pub fn default_db_path() -> PathBuf {
    if let Ok(path) = std::env::var("POLV_DB") {
        if !path.trim().is_empty() {
            return PathBuf::from(path);
        }
    }
    let base = std::env::var("XDG_DATA_HOME")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            let home = std::env::var("HOME").unwrap_or_else(|_| ".".into());
            PathBuf::from(home).join(".local").join("share")
        });
    base.join("polv").join("polv.sqlite")
}

pub fn open(path: &Path) -> StoreResult<Connection> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)?;
        }
    }
    let conn = Connection::open(path)?;
    conn.busy_timeout(Duration::from_secs(5))?;
    conn.execute_batch(
        "PRAGMA journal_mode=WAL;
         PRAGMA foreign_keys=ON;",
    )?;
    migrate(&conn)?;
    Ok(conn)
}

fn migrate(conn: &Connection) -> StoreResult<()> {
    let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if version < 1 {
        conn.execute_batch(
            "BEGIN;
             CREATE TABLE IF NOT EXISTS meta (
               key TEXT PRIMARY KEY,
               value TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS boards (
               id TEXT PRIMARY KEY,
               ord INTEGER NOT NULL,
               data_json TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS nodes (
               id TEXT PRIMARY KEY,
               ord INTEGER NOT NULL,
               board TEXT NOT NULL,
               phase TEXT,
               type TEXT NOT NULL,
               title TEXT NOT NULL,
               data_json TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS edges (
               id TEXT PRIMARY KEY,
               ord INTEGER NOT NULL,
               scope TEXT NOT NULL,
               data_json TEXT NOT NULL
             );
             CREATE VIRTUAL TABLE IF NOT EXISTS nodes_fts USING fts5(
               id UNINDEXED,
               title,
               body,
               tags,
               tokenize='unicode61 remove_diacritics 2'
             );
             CREATE TABLE IF NOT EXISTS cli_tasks (
               id TEXT PRIMARY KEY,
               project TEXT NOT NULL,
               title TEXT NOT NULL,
               goal TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS cli_bindings (
               session TEXT PRIMARY KEY,
               task TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS cli_sections (
               task TEXT NOT NULL,
               id TEXT NOT NULL,
               body TEXT NOT NULL,
               source TEXT NOT NULL,
               PRIMARY KEY(task, id)
             );
             CREATE TABLE IF NOT EXISTS cli_evidence (
               task TEXT NOT NULL,
               section TEXT NOT NULL,
               name TEXT NOT NULL,
               data BLOB NOT NULL,
               source TEXT NOT NULL,
               PRIMARY KEY(task, section, name)
             );
             PRAGMA user_version=1;
             COMMIT;",
        )?;
    }
    Ok(())
}

fn encode<T: serde::Serialize>(value: &T) -> StoreResult<String> {
    Ok(serde_json::to_string(value)?)
}

fn decode<T: for<'de> serde::Deserialize<'de>>(raw: String) -> StoreResult<T> {
    Ok(serde_json::from_str(&raw)?)
}

pub fn load_snapshot(path: &Path) -> StoreResult<WorkspaceSnapshot> {
    let conn = open(path)?;
    load_from_conn(&conn)
}

pub fn load_from_conn(conn: &Connection) -> StoreResult<WorkspaceSnapshot> {
    let mut snapshot = WorkspaceSnapshot::default();
    let mut stmt = conn.prepare("SELECT key, value FROM meta")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    let mut name: Option<String> = None;
    let mut onboarded = false;
    let mut prefs = BTreeMap::new();
    for row in rows {
        let (k, v) = row?;
        if k == "workspaceName" {
            if !v.trim().is_empty() {
                name = Some(v);
            }
        } else if k == "onboarded" {
            onboarded = v == "1";
        } else if let Some(rest) = k.strip_prefix("pref:") {
            prefs.insert(rest.to_string(), v);
        }
    }
    snapshot.workspace_name = name.unwrap_or_else(|| WORKSPACE_DEFAULT_NAME.to_string());
    snapshot.onboarded = onboarded;

    let mut bstmt = conn.prepare("SELECT data_json FROM boards ORDER BY ord")?;
    for row in bstmt.query_map([], |r| r.get::<_, String>(0))? {
        let b: Board = decode(row?)?;
        snapshot.boards.insert(b.id.clone(), b);
    }
    let mut nstmt = conn.prepare("SELECT data_json FROM nodes ORDER BY ord")?;
    for row in nstmt.query_map([], |r| r.get::<_, String>(0))? {
        let n: Node = decode(row?)?;
        snapshot.nodes.push(n);
    }
    let mut estmt = conn.prepare("SELECT data_json FROM edges ORDER BY ord")?;
    for row in estmt.query_map([], |r| r.get::<_, String>(0))? {
        let e: Edge = decode(row?)?;
        snapshot.edges.push(e);
    }
    snapshot.preferences = prefs;
    Ok(snapshot)
}

fn save_on_conn(conn: &mut Connection, snapshot: &WorkspaceSnapshot) -> StoreResult<()> {
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM boards", [])?;
    tx.execute("DELETE FROM nodes", [])?;
    tx.execute("DELETE FROM edges", [])?;
    tx.execute("DELETE FROM nodes_fts", [])?;

    for (i, board) in snapshot.boards.values().enumerate() {
        tx.execute(
            "INSERT INTO boards(id, ord, data_json) VALUES (?1, ?2, ?3)",
            params![board.id, i as i64, encode(board)?],
        )?;
    }
    for (i, node) in snapshot.nodes.iter().enumerate() {
        tx.execute(
            "INSERT INTO nodes(id, ord, board, phase, type, title, data_json)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                node.id,
                i as i64,
                node.board,
                node.phase,
                node.kind,
                node.title,
                encode(node)?
            ],
        )?;
        tx.execute(
            "INSERT INTO nodes_fts(id, title, body, tags) VALUES (?1, ?2, ?3, ?4)",
            params![node.id, node.title, node.search_text(), node.tags.join(" ")],
        )?;
    }
    for (i, edge) in snapshot.edges.iter().enumerate() {
        tx.execute(
            "INSERT INTO edges(id, ord, scope, data_json) VALUES (?1, ?2, ?3, ?4)",
            params![edge.id, i as i64, edge.scope, encode(edge)?],
        )?;
    }

    let set_meta = |key: &str, value: &str| -> StoreResult<()> {
        tx.execute(
            "INSERT INTO meta(key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    };
    set_meta("workspaceName", &snapshot.workspace_name)?;
    set_meta("onboarded", if snapshot.onboarded { "1" } else { "0" })?;
    for (key, value) in &snapshot.preferences {
        set_meta(&format!("pref:{key}"), value)?;
    }
    tx.commit()?;
    Ok(())
}

pub fn reset_snapshot(path: &Path) -> StoreResult<WorkspaceSnapshot> {
    let mut conn = open(path)?;
    let tx = conn.transaction()?;
    tx.execute("DELETE FROM boards", [])?;
    tx.execute("DELETE FROM nodes", [])?;
    tx.execute("DELETE FROM edges", [])?;
    tx.execute("DELETE FROM nodes_fts", [])?;
    tx.execute("DELETE FROM meta", [])?;
    tx.commit()?;
    let snapshot = WorkspaceSnapshot::default();
    save_on_conn(&mut conn, &snapshot)?;
    Ok(snapshot)
}

pub fn save_snapshot(path: &Path, snapshot: &WorkspaceSnapshot) -> StoreResult<()> {
    let mut conn = open(path)?;
    save_on_conn(&mut conn, snapshot)
}

pub fn update_snapshot<F>(path: &Path, f: F) -> StoreResult<WorkspaceSnapshot>
where
    F: FnOnce(&mut WorkspaceSnapshot) -> Result<(), polv_core::CoreError>,
{
    let mut conn = open(path)?;
    let mut snapshot = load_from_conn(&conn)?;
    f(&mut snapshot)?;
    save_on_conn(&mut conn, &snapshot)?;
    Ok(snapshot)
}

/// Busca FTS5 por ids de nodes (query vazia retorna todos). O chamador aplica filtros de tipo/board.
pub fn search_node_ids(conn: &Connection, query: &str) -> StoreResult<Vec<String>> {
    let q = query.trim();
    if q.is_empty() {
        let mut stmt = conn.prepare("SELECT id FROM nodes ORDER BY ord")?;
        let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
        let mut ids = Vec::new();
        for r in rows {
            ids.push(r?);
        }
        return Ok(ids);
    }
    let tokens: Vec<String> = q
        .split_whitespace()
        .filter(|t| !t.is_empty())
        .map(|t| format!("\"{}\"*", t.replace('"', "")))
        .collect();
    if tokens.is_empty() {
        return Ok(Vec::new());
    }
    let match_expr = tokens.join(" AND ");
    let mut stmt = conn.prepare(
        "SELECT id FROM nodes_fts WHERE nodes_fts MATCH ?1 ORDER BY bm25(nodes_fts), id",
    )?;
    let rows = stmt.query_map(params![match_expr], |r| r.get::<_, String>(0))?;
    let mut ids = Vec::new();
    for r in rows {
        ids.push(r?);
    }
    Ok(ids)
}

/// Busca id de node por título exato (usado pela CLI).
pub fn find_node_by_title(conn: &Connection, title: &str) -> StoreResult<Option<String>> {
    let mut stmt = conn.prepare("SELECT id FROM nodes WHERE title = ?1 LIMIT 1")?;
    let id = stmt.query_row(params![title], |r| r.get(0)).optional()?;
    Ok(id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use polv_core::{add_first_note, create_board, example_snapshot};
    use tempfile::tempdir;

    #[test]
    fn roundtrip_snapshot_and_fts() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("polv.sqlite");
        let s = example_snapshot();
        save_snapshot(&path, &s).unwrap();
        let loaded = load_snapshot(&path).unwrap();
        assert_eq!(loaded.boards.len(), 3);
        assert_eq!(loaded.nodes.len(), 24);
        assert_eq!(loaded.edges.len(), 10);
        assert!(loaded.onboarded);
        let conn = open(&path).unwrap();
        let ids = search_node_ids(&conn, "idempotencia").unwrap();
        assert!(ids.contains(&"rm-idempotency".to_string()));
        let ids2 = search_node_ids(&conn, "IDEMPOTÊNCIA").unwrap();
        assert_eq!(ids2, ids);
        let ids3 = search_node_ids(&conn, "cotacao").unwrap();
        assert!(ids3.contains(&"task-cotacao".to_string()));
        assert!(search_node_ids(&conn, "zzzz-inexistente")
            .unwrap()
            .is_empty());
        let accented = search_node_ids(&conn, "cotacao").unwrap();
        assert!(accented.contains(&"task-cotacao".to_string()));
        let body_hit = search_node_ids(&conn, "frete").unwrap();
        assert!(body_hit.contains(&"note-research".to_string()));
        let missing = search_node_ids(&conn, "termo-inexistente-xyz").unwrap();
        assert!(missing.is_empty());
    }

    #[test]
    fn search_reflects_snapshot_replacement_and_reset() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("polv.sqlite");
        save_snapshot(&path, &example_snapshot()).unwrap();
        let mut replaced = polv_core::WorkspaceSnapshot {
            workspace_name: "Novo".into(),
            onboarded: true,
            boards: Default::default(),
            nodes: Vec::new(),
            edges: Vec::new(),
            preferences: Default::default(),
        };
        let board_id = create_board(&mut replaced, "Vazio", "blank").unwrap();
        let node_id = polv_core::create_node_at(
            &mut replaced,
            "note",
            &board_id,
            None,
            "Termo único Aurora",
            [0.0, 0.0, 100.0, 100.0],
        )
        .unwrap();
        replaced.nodes[0].set("text", serde_json::json!("conteúdo azul"));
        save_snapshot(&path, &replaced).unwrap();
        let conn = open(&path).unwrap();
        assert!(search_node_ids(&conn, "idempotencia").unwrap().is_empty());
        assert_eq!(search_node_ids(&conn, "aurora").unwrap(), vec![node_id]);
    }

    #[test]
    fn update_persists_and_reloads() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("polv.sqlite");
        let snap = update_snapshot(&path, |s| {
            let id = create_board(s, "Meu primeiro board", "blank")?;
            add_first_note(s, &id)?;
            Ok(())
        })
        .unwrap();
        assert_eq!(snap.boards.len(), 1);
        assert_eq!(snap.nodes.len(), 1);
        let loaded = load_snapshot(&path).unwrap();
        assert_eq!(loaded.nodes[0].title, "Nova nota");
        assert!(loaded.onboarded);
    }

    #[test]
    fn failed_update_leaves_previous_state() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("polv.sqlite");
        save_snapshot(&path, &example_snapshot()).unwrap();
        let res = update_snapshot(&path, |s| {
            s.boards.clear();
            Err(polv_core::CoreError::Invalid("falha simulada".into()))
        });
        assert!(res.is_err());
        let loaded = load_snapshot(&path).unwrap();
        assert_eq!(loaded.boards.len(), 3);
        assert_eq!(loaded.nodes.len(), 24);
    }
}
