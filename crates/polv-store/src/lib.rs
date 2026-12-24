use polv_core::{
    Board, ContextSection, CoreError, Edge, Node, WorkspaceSnapshot, WORKSPACE_DEFAULT_NAME,
};
pub use rusqlite::Connection;
use rusqlite::{params, OptionalExtension};
use serde_json::Value;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::Duration;

pub mod factory;
pub use factory::*;

pub const SCHEMA_VERSION: i64 = 4;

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
    ensure_agent_tables(&conn)?;
    Ok(conn)
}

/// Runs `f` inside a `BEGIN IMMEDIATE` transaction on `conn`.
/// Serializes writers across processes before any disk read/compare/write.
pub fn immediate_transaction<T, E, F>(conn: &Connection, f: F) -> Result<T, E>
where
    E: From<StoreError>,
    F: FnOnce(&Connection) -> Result<T, E>,
{
    conn.execute_batch("BEGIN IMMEDIATE")
        .map_err(|err| E::from(StoreError::from(err)))?;
    match f(conn) {
        Ok(value) => {
            if let Err(err) = conn.execute_batch("COMMIT") {
                let _ = conn.execute_batch("ROLLBACK");
                return Err(E::from(StoreError::from(err)));
            }
            Ok(value)
        }
        Err(err) => {
            let _ = conn.execute_batch("ROLLBACK");
            Err(err)
        }
    }
}

fn ensure_agent_tables(conn: &Connection) -> StoreResult<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS agent_remote_sessions (
           local_session TEXT NOT NULL,
           scope TEXT NOT NULL,
           fingerprint TEXT NOT NULL,
           remote_session TEXT NOT NULL,
           sandbox_dir TEXT NOT NULL,
           created_at INTEGER NOT NULL,
           PRIMARY KEY(local_session, scope)
         );
         CREATE TABLE IF NOT EXISTS agent_runs (
           local_session TEXT PRIMARY KEY,
           remote_session TEXT NOT NULL DEFAULT '',
           scope TEXT NOT NULL,
           fingerprint TEXT NOT NULL,
           message_id TEXT NOT NULL,
           prompt TEXT NOT NULL,
           status TEXT NOT NULL,
           error TEXT,
           created_at INTEGER NOT NULL,
           updated_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS agent_remote_messages (
           local_session TEXT NOT NULL,
           remote_message TEXT NOT NULL,
           role TEXT NOT NULL,
           text TEXT NOT NULL,
           created_at INTEGER NOT NULL,
           PRIMARY KEY(local_session, remote_message)
         );
         CREATE TABLE IF NOT EXISTS agent_pending_asks (
           local_session TEXT NOT NULL,
           ask_id TEXT NOT NULL,
           kind TEXT NOT NULL,
           payload_json TEXT NOT NULL,
           created_at INTEGER NOT NULL,
           PRIMARY KEY(local_session, ask_id)
         );",
    )?;
    Ok(())
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RemoteMapping {
    pub local_session: String,
    pub scope: String,
    pub fingerprint: String,
    pub remote_session: String,
    pub sandbox_dir: String,
    pub created_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RunRecord {
    pub local_session: String,
    pub remote_session: String,
    pub scope: String,
    pub fingerprint: String,
    pub message_id: String,
    pub prompt: String,
    pub status: String,
    pub error: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

use serde::{Deserialize, Serialize};

pub fn get_remote_mapping(
    conn: &Connection,
    local_session: &str,
    scope: &str,
) -> StoreResult<Option<RemoteMapping>> {
    conn.query_row(
        "SELECT local_session, scope, fingerprint, remote_session, sandbox_dir, created_at
         FROM agent_remote_sessions WHERE local_session = ?1 AND scope = ?2",
        params![local_session, scope],
        |r| {
            Ok(RemoteMapping {
                local_session: r.get(0)?,
                scope: r.get(1)?,
                fingerprint: r.get(2)?,
                remote_session: r.get(3)?,
                sandbox_dir: r.get(4)?,
                created_at: r.get(5)?,
            })
        },
    )
    .optional()
    .map_err(Into::into)
}

pub fn get_latest_mapping(
    conn: &Connection,
    local_session: &str,
) -> StoreResult<Option<RemoteMapping>> {
    conn.query_row(
        "SELECT local_session, scope, fingerprint, remote_session, sandbox_dir, created_at
         FROM agent_remote_sessions WHERE local_session = ?1 ORDER BY created_at DESC LIMIT 1",
        params![local_session],
        |r| {
            Ok(RemoteMapping {
                local_session: r.get(0)?,
                scope: r.get(1)?,
                fingerprint: r.get(2)?,
                remote_session: r.get(3)?,
                sandbox_dir: r.get(4)?,
                created_at: r.get(5)?,
            })
        },
    )
    .optional()
    .map_err(Into::into)
}

pub fn list_remote_sessions(conn: &Connection) -> StoreResult<Vec<RemoteMapping>> {
    let mut stmt = conn.prepare(
        "SELECT local_session, scope, fingerprint, remote_session, sandbox_dir, created_at
         FROM agent_remote_sessions",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(RemoteMapping {
            local_session: r.get(0)?,
            scope: r.get(1)?,
            fingerprint: r.get(2)?,
            remote_session: r.get(3)?,
            sandbox_dir: r.get(4)?,
            created_at: r.get(5)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn save_remote_mapping(conn: &Connection, mapping: &RemoteMapping) -> StoreResult<()> {
    conn.execute(
        "INSERT INTO agent_remote_sessions
           (local_session, scope, fingerprint, remote_session, sandbox_dir, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(local_session, scope) DO UPDATE SET
           fingerprint = excluded.fingerprint,
           remote_session = excluded.remote_session,
           sandbox_dir = excluded.sandbox_dir,
           created_at = excluded.created_at",
        params![
            mapping.local_session,
            mapping.scope,
            mapping.fingerprint,
            mapping.remote_session,
            mapping.sandbox_dir,
            mapping.created_at
        ],
    )?;
    Ok(())
}

pub fn delete_remote_mapping(
    conn: &Connection,
    local_session: &str,
    scope: &str,
) -> StoreResult<()> {
    conn.execute(
        "DELETE FROM agent_remote_sessions WHERE local_session = ?1 AND scope = ?2",
        params![local_session, scope],
    )?;
    Ok(())
}

pub fn save_run(conn: &Connection, run: &RunRecord) -> StoreResult<()> {
    conn.execute(
        "INSERT INTO agent_runs
           (local_session, remote_session, scope, fingerprint, message_id, prompt, status, error, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
         ON CONFLICT(local_session) DO UPDATE SET
           remote_session = excluded.remote_session,
           scope = excluded.scope,
           fingerprint = excluded.fingerprint,
           message_id = excluded.message_id,
           prompt = excluded.prompt,
           status = excluded.status,
           error = excluded.error,
           updated_at = excluded.updated_at",
        params![
            run.local_session,
            run.remote_session,
            run.scope,
            run.fingerprint,
            run.message_id,
            run.prompt,
            run.status,
            run.error,
            run.created_at,
            run.updated_at
        ],
    )?;
    Ok(())
}

pub fn get_run(conn: &Connection, local_session: &str) -> StoreResult<Option<RunRecord>> {
    conn.query_row(
        "SELECT local_session, remote_session, scope, fingerprint, message_id, prompt, status, error, created_at, updated_at
         FROM agent_runs WHERE local_session = ?1",
        params![local_session],
        |r| {
            Ok(RunRecord {
                local_session: r.get(0)?,
                remote_session: r.get(1)?,
                scope: r.get(2)?,
                fingerprint: r.get(3)?,
                message_id: r.get(4)?,
                prompt: r.get(5)?,
                status: r.get(6)?,
                error: r.get(7)?,
                created_at: r.get(8)?,
                updated_at: r.get(9)?,
            })
        },
    )
    .optional()
    .map_err(Into::into)
}

pub fn list_open_runs(conn: &Connection) -> StoreResult<Vec<RunRecord>> {
    let mut stmt = conn.prepare(
        "SELECT local_session, remote_session, scope, fingerprint, message_id, prompt, status, error, created_at, updated_at
         FROM agent_runs WHERE status IN ('pending', 'running', 'waiting') ORDER BY created_at",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(RunRecord {
            local_session: r.get(0)?,
            remote_session: r.get(1)?,
            scope: r.get(2)?,
            fingerprint: r.get(3)?,
            message_id: r.get(4)?,
            prompt: r.get(5)?,
            status: r.get(6)?,
            error: r.get(7)?,
            created_at: r.get(8)?,
            updated_at: r.get(9)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn update_run_status(
    conn: &Connection,
    local_session: &str,
    status: &str,
    error: Option<&str>,
) -> StoreResult<()> {
    conn.execute(
        "UPDATE agent_runs SET status = ?2, error = ?3, updated_at = ?4 WHERE local_session = ?1",
        params![local_session, status, error, now_ms()],
    )?;
    Ok(())
}

pub fn upsert_remote_message(
    conn: &Connection,
    local_session: &str,
    remote_message: &str,
    role: &str,
    text: &str,
) -> StoreResult<bool> {
    let inserted = conn.execute(
        "INSERT OR IGNORE INTO agent_remote_messages
           (local_session, remote_message, role, text, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![local_session, remote_message, role, text, now_ms()],
    )?;
    Ok(inserted > 0)
}

pub fn replace_pending_asks(
    conn: &Connection,
    local_session: &str,
    asks: &[(String, String, String)],
) -> StoreResult<()> {
    conn.execute(
        "DELETE FROM agent_pending_asks WHERE local_session = ?1",
        params![local_session],
    )?;
    for (id, kind, payload) in asks {
        conn.execute(
            "INSERT INTO agent_pending_asks (local_session, ask_id, kind, payload_json, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![local_session, id, kind, payload, now_ms()],
        )?;
    }
    Ok(())
}

pub fn current_time_ms() -> i64 {
    now_ms()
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
    let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if version < 2 {
        conn.execute_batch(
            "BEGIN;
             CREATE TABLE IF NOT EXISTS factories (
               id TEXT PRIMARY KEY,
               name TEXT NOT NULL,
               path TEXT NOT NULL UNIQUE,
               created_at INTEGER NOT NULL,
               updated_at INTEGER NOT NULL
             );
             CREATE TABLE IF NOT EXISTS factory_runs (
               id TEXT PRIMARY KEY,
               factory_id TEXT NOT NULL,
               line_id TEXT NOT NULL,
               line_path TEXT NOT NULL,
               trigger TEXT NOT NULL,
               prompt TEXT NOT NULL,
               status TEXT NOT NULL,
               error TEXT,
               state_json TEXT NOT NULL,
               created_at INTEGER NOT NULL,
               started_at INTEGER,
               finished_at INTEGER,
               updated_at INTEGER NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_factory_runs_factory ON factory_runs(factory_id, created_at DESC);
             CREATE INDEX IF NOT EXISTS idx_factory_runs_status ON factory_runs(status);
             CREATE TABLE IF NOT EXISTS factory_stage_runs (
               id TEXT PRIMARY KEY,
               run_id TEXT NOT NULL,
               stage TEXT NOT NULL,
               worker TEXT NOT NULL,
               ordinal INTEGER NOT NULL,
               status TEXT NOT NULL,
               output TEXT,
               error TEXT,
               created_at INTEGER NOT NULL,
               started_at INTEGER,
               finished_at INTEGER
             );
             CREATE INDEX IF NOT EXISTS idx_factory_stage_runs_run ON factory_stage_runs(run_id, ordinal);
             CREATE TABLE IF NOT EXISTS factory_attempts (
               id TEXT PRIMARY KEY,
               stage_run_id TEXT NOT NULL,
               run_id TEXT NOT NULL,
               attempt INTEGER NOT NULL,
               status TEXT NOT NULL,
               session_id TEXT NOT NULL DEFAULT '',
               message_id TEXT NOT NULL DEFAULT '',
               prompt TEXT NOT NULL,
               output TEXT,
               error TEXT,
               input_tokens INTEGER,
               output_tokens INTEGER,
               cost_usd REAL,
               created_at INTEGER NOT NULL,
               started_at INTEGER,
               finished_at INTEGER
             );
             CREATE INDEX IF NOT EXISTS idx_factory_attempts_run ON factory_attempts(run_id, created_at);
             CREATE INDEX IF NOT EXISTS idx_factory_attempts_stage ON factory_attempts(stage_run_id, attempt);
             CREATE TABLE IF NOT EXISTS factory_gates (
               id TEXT PRIMARY KEY,
               run_id TEXT NOT NULL,
               stage_run_id TEXT NOT NULL,
               stage TEXT NOT NULL,
               gate TEXT NOT NULL,
               prompt TEXT NOT NULL,
               outputs TEXT NOT NULL,
               status TEXT NOT NULL,
               answer TEXT,
               created_at INTEGER NOT NULL,
               answered_at INTEGER
             );
             CREATE INDEX IF NOT EXISTS idx_factory_gates_run ON factory_gates(run_id);
             CREATE INDEX IF NOT EXISTS idx_factory_gates_status ON factory_gates(status);
             CREATE TABLE IF NOT EXISTS factory_events (
               id INTEGER PRIMARY KEY AUTOINCREMENT,
               run_id TEXT NOT NULL,
               factory_id TEXT NOT NULL,
               line_id TEXT NOT NULL,
               kind TEXT NOT NULL,
               payload_json TEXT NOT NULL,
               created_at INTEGER NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_factory_events_run ON factory_events(run_id, id);
             CREATE TABLE IF NOT EXISTS factory_sessions (
               run_id TEXT NOT NULL,
               worker_key TEXT NOT NULL,
               remote_session_id TEXT NOT NULL,
               sandbox_dir TEXT NOT NULL,
               created_at INTEGER NOT NULL,
               PRIMARY KEY(run_id, worker_key)
             );
             CREATE TABLE IF NOT EXISTS factory_schedules (
               factory_id TEXT NOT NULL,
               line_id TEXT NOT NULL,
               automation TEXT NOT NULL,
               schedule_name TEXT NOT NULL,
               last_fired_ms INTEGER NOT NULL,
               PRIMARY KEY(factory_id, line_id, automation, schedule_name)
             );
             PRAGMA user_version=2;
             COMMIT;",
        )?;
    }
    let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if version < 3 {
        conn.execute_batch("BEGIN;")?;
        let result = (|| -> StoreResult<()> {
            for (table, column, definition) in [
                ("factory_runs", "config_hash", "TEXT"),
                ("factory_runs", "config_snapshot_json", "TEXT"),
                ("factory_runs", "instance_node_id", "TEXT"),
                ("factory_runs", "board_id", "TEXT"),
                ("factory_runs", "task_node_id", "TEXT"),
                ("factory_runs", "context_json", "TEXT"),
                (
                    "factory_stage_runs",
                    "scope_path",
                    "TEXT NOT NULL DEFAULT 'root'",
                ),
                ("factory_stage_runs", "visit", "INTEGER NOT NULL DEFAULT 1"),
                (
                    "factory_stage_runs",
                    "entry_kind",
                    "TEXT NOT NULL DEFAULT 'transition'",
                ),
            ] {
                add_column_if_missing(conn, table, column, definition)?;
            }
            conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS factory_decisions (
               id TEXT PRIMARY KEY,
               run_id TEXT NOT NULL,
               scope_path TEXT NOT NULL DEFAULT 'root',
               from_stage_run_id TEXT,
               prompt_kind TEXT NOT NULL,
               attempt INTEGER NOT NULL DEFAULT 1,
               status TEXT NOT NULL,
               allowed_json TEXT NOT NULL DEFAULT '[]',
               raw_response TEXT,
               parsed_next TEXT,
               reason TEXT,
               validation_error TEXT,
               rule_index INTEGER,
               chosen_target TEXT,
               worker_key TEXT,
               session_id TEXT,
               message_id TEXT,
               created_at INTEGER NOT NULL,
               decided_at INTEGER
             );
             CREATE INDEX IF NOT EXISTS idx_factory_decisions_run ON factory_decisions(run_id, created_at);
             CREATE TABLE IF NOT EXISTS factory_transitions (
               id TEXT PRIMARY KEY,
               run_id TEXT NOT NULL,
               scope_path TEXT NOT NULL DEFAULT 'root',
               from_stage_run_id TEXT,
               from_stage TEXT,
               to_stage TEXT NOT NULL,
               kind TEXT NOT NULL,
               rule_index INTEGER,
               when_text TEXT,
               reason TEXT,
               decision_id TEXT,
               created_at INTEGER NOT NULL
             );
             CREATE INDEX IF NOT EXISTS idx_factory_transitions_run ON factory_transitions(run_id, created_at);
             CREATE TABLE IF NOT EXISTS factory_scopes (
               id TEXT PRIMARY KEY,
               run_id TEXT NOT NULL,
               parent_scope_id TEXT,
               scope_path TEXT NOT NULL,
               worker TEXT NOT NULL,
               status TEXT NOT NULL,
               created_at INTEGER NOT NULL,
               started_at INTEGER,
               finished_at INTEGER
             );
             CREATE INDEX IF NOT EXISTS idx_factory_scopes_run ON factory_scopes(run_id, created_at);
             PRAGMA user_version=3;",
            )?;
            Ok(())
        })();
        match result {
            Ok(()) => conn.execute_batch("COMMIT")?,
            Err(err) => {
                let _ = conn.execute_batch("ROLLBACK");
                return Err(err);
            }
        }
    }
    let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if version < 4 {
        conn.execute_batch(
            "BEGIN;
             CREATE TABLE IF NOT EXISTS audit_events (
               id INTEGER PRIMARY KEY AUTOINCREMENT,
               ts INTEGER NOT NULL,
               actor TEXT NOT NULL,
               command TEXT NOT NULL,
               target TEXT,
               status TEXT NOT NULL DEFAULT 'ok',
               detail_json TEXT NOT NULL DEFAULT '{}'
             );
             CREATE INDEX IF NOT EXISTS idx_audit_events_ts ON audit_events(ts);
             CREATE TABLE IF NOT EXISTS idempotency_keys (
               key TEXT PRIMARY KEY,
               result_json TEXT NOT NULL,
               created_at INTEGER NOT NULL
             );
             PRAGMA user_version=4;
             COMMIT;",
        )?;
    }
    Ok(())
}

fn add_column_if_missing(
    conn: &Connection,
    table: &str,
    column: &str,
    definition: &str,
) -> StoreResult<()> {
    let exists: i64 = conn.query_row(
        &format!("SELECT COUNT(*) FROM pragma_table_info('{table}') WHERE name = ?1"),
        params![column],
        |row| row.get(0),
    )?;
    if exists == 0 {
        conn.execute_batch(&format!(
            "ALTER TABLE {table} ADD COLUMN {column} {definition};"
        ))?;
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
    tx.execute("DELETE FROM meta WHERE key LIKE 'pref:%'", [])?;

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
    tx.execute("DELETE FROM agent_remote_sessions", [])?;
    tx.execute("DELETE FROM agent_runs", [])?;
    tx.execute("DELETE FROM agent_remote_messages", [])?;
    tx.execute("DELETE FROM agent_pending_asks", [])?;
    tx.execute("DELETE FROM cli_tasks", [])?;
    tx.execute("DELETE FROM cli_bindings", [])?;
    tx.execute("DELETE FROM cli_sections", [])?;
    tx.execute("DELETE FROM cli_evidence", [])?;
    tx.execute("DELETE FROM factory_sessions", [])?;
    tx.execute("DELETE FROM factory_events", [])?;
    tx.execute("DELETE FROM factory_decisions", [])?;
    tx.execute("DELETE FROM factory_transitions", [])?;
    tx.execute("DELETE FROM factory_scopes", [])?;
    tx.execute("DELETE FROM factory_gates", [])?;
    tx.execute("DELETE FROM factory_attempts", [])?;
    tx.execute("DELETE FROM factory_stage_runs", [])?;
    tx.execute("DELETE FROM factory_runs", [])?;
    tx.execute("DELETE FROM factory_schedules", [])?;
    tx.execute("DELETE FROM factories", [])?;
    tx.commit()?;
    let snapshot = WorkspaceSnapshot::default();
    save_on_conn(&mut conn, &snapshot)?;
    Ok(snapshot)
}

pub fn clear_session_agent_state(path: &Path, local_session: &str) -> StoreResult<()> {
    let conn = open(path)?;
    for table in [
        "agent_remote_sessions",
        "agent_runs",
        "agent_remote_messages",
        "agent_pending_asks",
    ] {
        conn.execute(
            &format!("DELETE FROM {table} WHERE local_session = ?1"),
            params![local_session],
        )?;
    }
    Ok(())
}

pub fn clear_agent_state(path: &Path) -> StoreResult<()> {
    let conn = open(path)?;
    conn.execute_batch(
        "DELETE FROM agent_remote_sessions;
         DELETE FROM agent_runs;
         DELETE FROM agent_remote_messages;
         DELETE FROM agent_pending_asks;",
    )?;
    Ok(())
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

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AuditEvent {
    pub id: i64,
    pub ts: i64,
    pub actor: String,
    pub command: String,
    pub target: Option<String>,
    pub status: String,
    pub detail: Value,
}

pub fn append_audit_event(
    path: &Path,
    actor: &str,
    command: &str,
    target: Option<&str>,
    status: &str,
    detail: &Value,
) -> StoreResult<i64> {
    let conn = open(path)?;
    let ts = current_time_ms();
    let detail_json = serde_json::to_string(detail)?;
    conn.execute(
        "INSERT INTO audit_events (ts, actor, command, target, status, detail_json)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![ts, actor, command, target, status, detail_json],
    )?;
    Ok(conn.last_insert_rowid())
}

pub fn list_audit_events(
    conn: &Connection,
    since_id: i64,
    limit: i64,
) -> StoreResult<Vec<AuditEvent>> {
    let mut stmt = conn.prepare(
        "SELECT id, ts, actor, command, target, status, detail_json
         FROM audit_events
         WHERE id > ?1
         ORDER BY id ASC
         LIMIT ?2",
    )?;
    let rows = stmt.query_map(params![since_id, limit], |r| {
        let detail_json: String = r.get(6)?;
        Ok(AuditEvent {
            id: r.get(0)?,
            ts: r.get(1)?,
            actor: r.get(2)?,
            command: r.get(3)?,
            target: r.get(4)?,
            status: r.get(5)?,
            detail: serde_json::from_str(&detail_json).unwrap_or(Value::Null),
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn latest_audit_id(conn: &Connection) -> StoreResult<i64> {
    let id: Option<i64> = conn
        .query_row("SELECT MAX(id) FROM audit_events", [], |r| {
            r.get::<_, Option<i64>>(0)
        })
        .optional()?
        .flatten();
    Ok(id.unwrap_or(0))
}

pub fn get_idempotent_result(path: &Path, key: &str) -> StoreResult<Option<Value>> {
    if key.is_empty() {
        return Ok(None);
    }
    let conn = open(path)?;
    let raw: Option<String> = conn
        .query_row(
            "SELECT result_json FROM idempotency_keys WHERE key = ?1",
            params![key],
            |r| r.get(0),
        )
        .optional()?;
    match raw {
        Some(text) => Ok(Some(serde_json::from_str(&text)?)),
        None => Ok(None),
    }
}

pub fn save_idempotent_result(path: &Path, key: &str, result: &Value) -> StoreResult<()> {
    if key.is_empty() {
        return Ok(());
    }
    let conn = open(path)?;
    let result_json = serde_json::to_string(result)?;
    conn.execute(
        "INSERT OR REPLACE INTO idempotency_keys (key, result_json, created_at)
         VALUES (?1, ?2, ?3)",
        params![key, result_json, current_time_ms()],
    )?;
    Ok(())
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct CliTask {
    pub id: String,
    pub project: String,
    pub title: String,
    pub goal: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct CliEvidence {
    pub section: String,
    pub name: String,
    pub bytes: i64,
    pub source: String,
}

pub fn cli_bind_task(path: &Path, session: &str, task: &CliTask) -> StoreResult<()> {
    let mut conn = open(path)?;
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT OR IGNORE INTO cli_tasks(id, project, title, goal) VALUES (?1, ?2, ?3, ?4)",
        params![task.id, task.project, task.title, task.goal],
    )?;
    let saved_project: String = tx.query_row(
        "SELECT project FROM cli_tasks WHERE id = ?1",
        params![task.id],
        |r| r.get(0),
    )?;
    if saved_project != task.project {
        return Err(CoreError::Invalid("Tarefa de outro projeto.".into()).into());
    }
    tx.execute(
        "INSERT OR REPLACE INTO cli_bindings(session, task) VALUES (?1, ?2)",
        params![session, task.id],
    )?;
    tx.commit()?;
    Ok(())
}

pub fn cli_task(conn: &Connection, session: &str) -> StoreResult<Option<CliTask>> {
    conn.query_row(
        "SELECT t.id, t.project, t.title, t.goal
         FROM cli_tasks t JOIN cli_bindings b ON b.task = t.id
         WHERE b.session = ?1",
        params![session],
        |r| {
            Ok(CliTask {
                id: r.get(0)?,
                project: r.get(1)?,
                title: r.get(2)?,
                goal: r.get(3)?,
            })
        },
    )
    .optional()
    .map_err(Into::into)
}

pub fn cli_sections(conn: &Connection, task_id: &str) -> StoreResult<Vec<ContextSection>> {
    let mut stmt = conn.prepare("SELECT body FROM cli_sections WHERE task = ?1 ORDER BY rowid")?;
    let rows = stmt.query_map(params![task_id], |r| r.get::<_, String>(0))?;
    let mut out = Vec::new();
    for row in rows {
        let body = row?;
        out.push(serde_json::from_str::<ContextSection>(&body)?);
    }
    Ok(out)
}

pub fn cli_apply_sections(
    conn: &mut Connection,
    session: &str,
    task: &CliTask,
    sections: &[ContextSection],
) -> StoreResult<usize> {
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let mut added = 0usize;
    for section in sections {
        let body = serde_json::to_string(section)?;
        let changed = tx.execute(
            "INSERT OR IGNORE INTO cli_sections(task, id, body, source) VALUES (?1, ?2, ?3, ?4)",
            params![task.id, section.id, body, session],
        )?;
        if changed > 0 {
            added += 1;
        } else {
            let same: Option<i64> = tx
                .query_row(
                    "SELECT 1 FROM cli_sections WHERE task = ?1 AND id = ?2 AND body = ?3",
                    params![task.id, section.id, body],
                    |r| r.get(0),
                )
                .optional()?;
            if same.is_none() {
                return Err(CoreError::Invalid(format!(
                    "Conflito na seção {}. Nenhuma seção foi gravada.",
                    section.id
                ))
                .into());
            }
        }
    }
    tx.commit()?;
    Ok(added)
}

pub fn cli_attach_evidence(
    conn: &mut Connection,
    task_id: &str,
    section_id: &str,
    name: &str,
    data: &[u8],
    source: &str,
) -> StoreResult<()> {
    let exists: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM cli_sections WHERE task = ?1 AND id = ?2",
            params![task_id, section_id],
            |r| r.get(0),
        )
        .optional()?;
    if exists.is_none() {
        return Err(CoreError::Invalid("Seção ausente na tarefa ativa.".into()).into());
    }
    conn.execute(
        "INSERT INTO cli_evidence(task, section, name, data, source) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![task_id, section_id, name, data, source],
    )?;
    Ok(())
}

pub fn cli_evidence(conn: &Connection, task_id: &str) -> StoreResult<Vec<CliEvidence>> {
    let mut stmt = conn.prepare(
        "SELECT section, name, length(data) AS bytes, source
         FROM cli_evidence WHERE task = ?1 ORDER BY rowid",
    )?;
    let rows = stmt.query_map(params![task_id], |r| {
        Ok(CliEvidence {
            section: r.get(0)?,
            name: r.get(1)?,
            bytes: r.get(2)?,
            source: r.get(3)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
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
        let board_id = create_board(&mut replaced, "Vazio", "mauve", "layers").unwrap();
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
            let id = create_board(s, "Meu primeiro board", "mauve", "layers")?;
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
    fn save_removes_stale_preferences_and_reset_clears_agent_and_cli_state() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("polv.sqlite");
        let mut snap = example_snapshot();
        snap.preferences.insert("railCollapsed".into(), "1".into());
        save_snapshot(&path, &snap).unwrap();
        let loaded = load_snapshot(&path).unwrap();
        assert_eq!(
            loaded.preferences.get("railCollapsed").map(String::as_str),
            Some("1")
        );
        let fresh = polv_core::WorkspaceSnapshot {
            workspace_name: "Exemplo".into(),
            onboarded: true,
            ..Default::default()
        };
        save_snapshot(&path, &fresh).unwrap();
        let loaded = load_snapshot(&path).unwrap();
        assert!(loaded.preferences.is_empty());

        let conn = open(&path).unwrap();
        save_remote_mapping(
            &conn,
            &RemoteMapping {
                local_session: "session-checkout".into(),
                scope: "standalone".into(),
                fingerprint: "fp".into(),
                remote_session: "ses_old".into(),
                sandbox_dir: "/tmp".into(),
                created_at: 1,
            },
        )
        .unwrap();
        save_run(
            &conn,
            &RunRecord {
                local_session: "session-checkout".into(),
                remote_session: "ses_old".into(),
                scope: "standalone".into(),
                fingerprint: "fp".into(),
                message_id: "m1".into(),
                prompt: "oi".into(),
                status: "done".into(),
                error: None,
                created_at: 1,
                updated_at: 1,
            },
        )
        .unwrap();
        upsert_remote_message(&conn, "session-checkout", "rm1", "assistant", "resposta").unwrap();
        replace_pending_asks(&conn, "session-checkout", &[]).unwrap();
        drop(conn);

        clear_session_agent_state(&path, "session-checkout").unwrap();
        let conn = open(&path).unwrap();
        assert!(get_latest_mapping(&conn, "session-checkout")
            .unwrap()
            .is_none());
        assert!(get_run(&conn, "session-checkout").unwrap().is_none());
        assert!(list_open_runs(&conn).unwrap().is_empty());
        drop(conn);

        save_remote_mapping(
            &open(&path).unwrap(),
            &RemoteMapping {
                local_session: "session-checkout".into(),
                scope: "standalone".into(),
                fingerprint: "fp".into(),
                remote_session: "ses_old".into(),
                sandbox_dir: "/tmp".into(),
                created_at: 1,
            },
        )
        .unwrap();
        reset_snapshot(&path).unwrap();
        let conn = open(&path).unwrap();
        assert!(get_latest_mapping(&conn, "session-checkout")
            .unwrap()
            .is_none());
        let prefs: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM meta WHERE key LIKE 'pref:%'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(prefs, 0);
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
    #[test]
    fn factory_registration_and_run_rows_roundtrip() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("polv.sqlite");
        let conn = open(&path).unwrap();
        let now = current_time_ms();
        let reg = FactoryRegistration {
            id: "factory-1".into(),
            name: "Minha Fábrica".into(),
            path: "/tmp/factory".into(),
            created_at: now,
            updated_at: now,
        };
        save_factory(&conn, &reg).unwrap();
        assert_eq!(list_factories(&conn).unwrap().len(), 1);
        assert_eq!(
            find_factory_by_path(&conn, "/tmp/factory")
                .unwrap()
                .unwrap()
                .id,
            "factory-1"
        );
        let run = FactoryRunRow {
            id: "run-1".into(),
            factory_id: "factory-1".into(),
            line_id: "default".into(),
            line_path: "lines/default".into(),
            trigger: "manual".into(),
            prompt: "Faça algo".into(),
            status: "queued".into(),
            error: None,
            state_json: "{}".into(),
            config_hash: None,
            config_snapshot_json: None,
            instance_node_id: None,
            board_id: None,
            task_node_id: None,
            context_json: None,
            created_at: now,
            started_at: None,
            finished_at: None,
            updated_at: now,
        };
        save_factory_run(&conn, &run).unwrap();
        assert_eq!(list_step_runs(&conn, Some("factory-1")).unwrap().len(), 1);
        let stage = FactoryStageRunRow {
            id: "stage-1".into(),
            run_id: "run-1".into(),
            stage: "build".into(),
            worker: "foreman".into(),
            ordinal: 0,
            scope_path: "root".into(),
            visit: 1,
            entry_kind: "transition".into(),
            status: "running".into(),
            output: None,
            error: None,
            created_at: now,
            started_at: Some(now),
            finished_at: None,
        };
        save_factory_stage_run(&conn, &stage).unwrap();
        assert_eq!(list_factory_stage_runs(&conn, "run-1").unwrap().len(), 1);
        let gate = FactoryGateRow {
            id: "gate-1".into(),
            run_id: "run-1".into(),
            stage_run_id: "stage-1".into(),
            stage: "build".into(),
            gate: "review".into(),
            prompt: "Aprovar?".into(),
            outputs: "Sim ou não".into(),
            status: "pending".into(),
            answer: None,
            created_at: now,
            answered_at: None,
        };
        save_factory_gate(&conn, &gate).unwrap();
        assert_eq!(
            list_pending_gates(&conn, Some("factory-1")).unwrap().len(),
            1
        );
        delete_factory(&conn, "factory-1").unwrap();
        assert!(list_factories(&conn).unwrap().is_empty());
        assert!(list_factory_runs(&conn, None, 10).unwrap().is_empty());
    }

    #[test]
    fn migration_v3_is_idempotent_for_partially_migrated_database() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("partial.sqlite");
        {
            let conn = Connection::open(&path).unwrap();
            conn.execute_batch(
                "CREATE TABLE factory_runs (id TEXT PRIMARY KEY, factory_id TEXT NOT NULL,
                   line_id TEXT NOT NULL, line_path TEXT NOT NULL, trigger TEXT NOT NULL,
                   prompt TEXT NOT NULL, status TEXT NOT NULL, error TEXT,
                   state_json TEXT NOT NULL, created_at INTEGER NOT NULL,
                   started_at INTEGER, finished_at INTEGER, updated_at INTEGER NOT NULL);
                 CREATE TABLE factory_stage_runs (id TEXT PRIMARY KEY, run_id TEXT NOT NULL,
                   stage TEXT NOT NULL, worker TEXT NOT NULL, ordinal INTEGER NOT NULL,
                   status TEXT NOT NULL, output TEXT, error TEXT,
                   created_at INTEGER NOT NULL, started_at INTEGER, finished_at INTEGER);
                 ALTER TABLE factory_runs ADD COLUMN config_hash TEXT;
                 ALTER TABLE factory_stage_runs ADD COLUMN scope_path TEXT NOT NULL DEFAULT 'root';
                 PRAGMA user_version=2;",
            )
            .unwrap();
        }
        let conn = open(&path).unwrap();
        let version: i64 = conn
            .query_row("PRAGMA user_version", [], |r| r.get(0))
            .unwrap();
        assert_eq!(version, SCHEMA_VERSION);
        let columns: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM pragma_table_info('factory_runs') WHERE name = 'config_hash'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(columns, 1);
    }
}

#[cfg(test)]
mod immediate_tx_tests {
    use super::*;
    use std::sync::{Arc, Barrier};
    use std::thread;
    use std::time::Duration;

    #[test]
    fn immediate_transaction_serializes_concurrent_writers() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("lock.sqlite");
        let conn = open(&path).unwrap();
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS lock_counter (id INTEGER PRIMARY KEY, value INTEGER NOT NULL);
             INSERT OR IGNORE INTO lock_counter(id, value) VALUES (1, 0);",
        )
        .unwrap();
        drop(conn);
        let barrier = Arc::new(Barrier::new(2));
        let mut handles = Vec::new();
        for _ in 0..2 {
            let db = path.clone();
            let barrier = Arc::clone(&barrier);
            handles.push(thread::spawn(move || {
                let conn = open(&db).unwrap();
                barrier.wait();
                immediate_transaction(&conn, |conn| -> StoreResult<()> {
                    let current: i64 =
                        conn.query_row("SELECT value FROM lock_counter WHERE id = 1", [], |row| {
                            row.get(0)
                        })?;
                    thread::sleep(Duration::from_millis(80));
                    conn.execute(
                        "UPDATE lock_counter SET value = ?1 WHERE id = 1",
                        params![current + 1],
                    )?;
                    Ok(())
                })
                .unwrap();
            }));
        }
        for handle in handles {
            handle.join().unwrap();
        }
        let conn = open(&path).unwrap();
        let value: i64 = conn
            .query_row("SELECT value FROM lock_counter WHERE id = 1", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(value, 2);
    }

    #[test]
    fn immediate_transaction_rolls_back_on_error() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("rollback.sqlite");
        let conn = open(&path).unwrap();
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS lock_counter (id INTEGER PRIMARY KEY, value INTEGER NOT NULL);
             INSERT OR IGNORE INTO lock_counter(id, value) VALUES (1, 0);",
        )
        .unwrap();
        let result: StoreResult<()> = immediate_transaction(&conn, |conn| {
            conn.execute("UPDATE lock_counter SET value = 99 WHERE id = 1", [])?;
            Err(StoreError::Io(std::io::Error::other("falha proposital")))
        });
        assert!(result.is_err());
        let value: i64 = conn
            .query_row("SELECT value FROM lock_counter WHERE id = 1", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(value, 0);
    }
}
