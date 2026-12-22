use super::{now_ms, StoreResult};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FactoryRegistration {
    pub id: String,
    pub name: String,
    pub path: String,
    pub created_at: i64,
    pub updated_at: i64,
}

pub fn list_factories(conn: &Connection) -> StoreResult<Vec<FactoryRegistration>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, path, created_at, updated_at FROM factories ORDER BY updated_at DESC, name",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(FactoryRegistration {
            id: r.get(0)?,
            name: r.get(1)?,
            path: r.get(2)?,
            created_at: r.get(3)?,
            updated_at: r.get(4)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn get_factory(conn: &Connection, id: &str) -> StoreResult<Option<FactoryRegistration>> {
    conn.query_row(
        "SELECT id, name, path, created_at, updated_at FROM factories WHERE id = ?1",
        params![id],
        |r| {
            Ok(FactoryRegistration {
                id: r.get(0)?,
                name: r.get(1)?,
                path: r.get(2)?,
                created_at: r.get(3)?,
                updated_at: r.get(4)?,
            })
        },
    )
    .optional()
    .map_err(Into::into)
}

pub fn find_factory_by_path(
    conn: &Connection,
    path: &str,
) -> StoreResult<Option<FactoryRegistration>> {
    conn.query_row(
        "SELECT id, name, path, created_at, updated_at FROM factories WHERE path = ?1",
        params![path],
        |r| {
            Ok(FactoryRegistration {
                id: r.get(0)?,
                name: r.get(1)?,
                path: r.get(2)?,
                created_at: r.get(3)?,
                updated_at: r.get(4)?,
            })
        },
    )
    .optional()
    .map_err(Into::into)
}

pub fn save_factory(conn: &Connection, reg: &FactoryRegistration) -> StoreResult<()> {
    conn.execute(
        "INSERT INTO factories(id, name, path, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           path = excluded.path,
           updated_at = excluded.updated_at",
        params![reg.id, reg.name, reg.path, reg.created_at, reg.updated_at],
    )?;
    Ok(())
}

pub fn touch_factory(conn: &Connection, id: &str, name: &str) -> StoreResult<()> {
    conn.execute(
        "UPDATE factories SET name = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, name, now_ms()],
    )?;
    Ok(())
}

pub fn delete_factory(conn: &Connection, id: &str) -> StoreResult<()> {
    let tx = conn.unchecked_transaction()?;
    tx.execute(
        "DELETE FROM factory_sessions WHERE run_id IN (SELECT id FROM factory_runs WHERE factory_id = ?1)",
        params![id],
    )?;
    tx.execute(
        "DELETE FROM factory_events WHERE run_id IN (SELECT id FROM factory_runs WHERE factory_id = ?1)",
        params![id],
    )?;
    tx.execute(
        "DELETE FROM factory_gates WHERE run_id IN (SELECT id FROM factory_runs WHERE factory_id = ?1)",
        params![id],
    )?;
    tx.execute(
        "DELETE FROM factory_decisions WHERE run_id IN (SELECT id FROM factory_runs WHERE factory_id = ?1)",
        params![id],
    )?;
    tx.execute(
        "DELETE FROM factory_transitions WHERE run_id IN (SELECT id FROM factory_runs WHERE factory_id = ?1)",
        params![id],
    )?;
    tx.execute(
        "DELETE FROM factory_scopes WHERE run_id IN (SELECT id FROM factory_runs WHERE factory_id = ?1)",
        params![id],
    )?;
    tx.execute(
        "DELETE FROM factory_attempts WHERE run_id IN (SELECT id FROM factory_runs WHERE factory_id = ?1)",
        params![id],
    )?;
    tx.execute(
        "DELETE FROM factory_stage_runs WHERE run_id IN (SELECT id FROM factory_runs WHERE factory_id = ?1)",
        params![id],
    )?;
    tx.execute(
        "DELETE FROM factory_runs WHERE factory_id = ?1",
        params![id],
    )?;
    tx.execute(
        "DELETE FROM factory_schedules WHERE factory_id = ?1",
        params![id],
    )?;
    tx.execute("DELETE FROM factories WHERE id = ?1", params![id])?;
    tx.commit()?;
    Ok(())
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FactoryRunRow {
    pub id: String,
    pub factory_id: String,
    pub line_id: String,
    pub line_path: String,
    pub trigger: String,
    pub prompt: String,
    pub status: String,
    pub error: Option<String>,
    pub state_json: String,
    pub config_hash: Option<String>,
    pub config_snapshot_json: Option<String>,
    pub instance_node_id: Option<String>,
    pub board_id: Option<String>,
    pub task_node_id: Option<String>,
    pub context_json: Option<String>,
    pub created_at: i64,
    pub started_at: Option<i64>,
    pub finished_at: Option<i64>,
    pub updated_at: i64,
}

const RUN_COLS: &str = "id, factory_id, line_id, line_path, trigger, prompt, status, error, state_json, config_hash, config_snapshot_json, instance_node_id, board_id, task_node_id, context_json, created_at, started_at, finished_at, updated_at";

fn map_run(r: &rusqlite::Row<'_>) -> rusqlite::Result<FactoryRunRow> {
    Ok(FactoryRunRow {
        id: r.get(0)?,
        factory_id: r.get(1)?,
        line_id: r.get(2)?,
        line_path: r.get(3)?,
        trigger: r.get(4)?,
        prompt: r.get(5)?,
        status: r.get(6)?,
        error: r.get(7)?,
        state_json: r.get(8)?,
        config_hash: r.get(9)?,
        config_snapshot_json: r.get(10)?,
        instance_node_id: r.get(11)?,
        board_id: r.get(12)?,
        task_node_id: r.get(13)?,
        context_json: r.get(14)?,
        created_at: r.get(15)?,
        started_at: r.get(16)?,
        finished_at: r.get(17)?,
        updated_at: r.get(18)?,
    })
}

pub fn save_factory_run(conn: &Connection, run: &FactoryRunRow) -> StoreResult<()> {
    conn.execute(
        "INSERT INTO factory_runs (id, factory_id, line_id, line_path, trigger, prompt, status, error, state_json, config_hash, config_snapshot_json, instance_node_id, board_id, task_node_id, context_json, created_at, started_at, finished_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)
         ON CONFLICT(id) DO UPDATE SET
           line_path = excluded.line_path,
           trigger = excluded.trigger,
           prompt = excluded.prompt,
           status = excluded.status,
           error = excluded.error,
           state_json = excluded.state_json,
           config_hash = excluded.config_hash,
           config_snapshot_json = excluded.config_snapshot_json,
           instance_node_id = excluded.instance_node_id,
           board_id = excluded.board_id,
           task_node_id = excluded.task_node_id,
           context_json = excluded.context_json,
           started_at = excluded.started_at,
           finished_at = excluded.finished_at,
           updated_at = excluded.updated_at",
        params![
            run.id,
            run.factory_id,
            run.line_id,
            run.line_path,
            run.trigger,
            run.prompt,
            run.status,
            run.error,
            run.state_json,
            run.config_hash,
            run.config_snapshot_json,
            run.instance_node_id,
            run.board_id,
            run.task_node_id,
            run.context_json,
            run.created_at,
            run.started_at,
            run.finished_at,
            run.updated_at
        ],
    )?;
    Ok(())
}

pub fn get_factory_run(conn: &Connection, id: &str) -> StoreResult<Option<FactoryRunRow>> {
    conn.query_row(
        &format!("SELECT {RUN_COLS} FROM factory_runs WHERE id = ?1"),
        params![id],
        map_run,
    )
    .optional()
    .map_err(Into::into)
}

pub fn list_factory_runs(
    conn: &Connection,
    factory_id: Option<&str>,
    limit: i64,
) -> StoreResult<Vec<FactoryRunRow>> {
    let mut out = Vec::new();
    let sql = match factory_id {
        Some(_) => format!(
            "SELECT {RUN_COLS} FROM factory_runs WHERE factory_id = ?1 ORDER BY created_at DESC, id DESC LIMIT ?2"
        ),
        None => format!(
            "SELECT {RUN_COLS} FROM factory_runs ORDER BY created_at DESC, id DESC LIMIT ?1"
        ),
    };
    if let Some(fid) = factory_id {
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map(params![fid, limit], map_run)?;
        for row in rows {
            out.push(row?);
        }
    } else {
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map(params![limit], map_run)?;
        for row in rows {
            out.push(row?);
        }
    }
    Ok(out)
}

pub fn list_step_runs(
    conn: &Connection,
    factory_id: Option<&str>,
) -> StoreResult<Vec<FactoryRunRow>> {
    let mut out = Vec::new();
    let sql = match factory_id {
        Some(_) => format!(
            "SELECT {RUN_COLS} FROM factory_runs WHERE status IN ('queued','running') AND factory_id = ?1 ORDER BY created_at ASC, id ASC"
        ),
        None => format!(
            "SELECT {RUN_COLS} FROM factory_runs WHERE status IN ('queued','running') ORDER BY created_at ASC, id ASC"
        ),
    };
    if let Some(fid) = factory_id {
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map(params![fid], map_run)?;
        for row in rows {
            out.push(row?);
        }
    } else {
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([], map_run)?;
        for row in rows {
            out.push(row?);
        }
    }
    Ok(out)
}

pub fn count_active_runs_for_line(
    conn: &Connection,
    factory_id: &str,
    line_id: &str,
) -> StoreResult<i64> {
    conn.query_row(
        "SELECT COUNT(*) FROM factory_runs WHERE factory_id = ?1 AND line_id = ?2 AND status IN ('queued','running','waiting_gate')",
        params![factory_id, line_id],
        |r| r.get(0),
    )
    .map_err(Into::into)
}

pub fn count_active_runs(conn: &Connection) -> StoreResult<i64> {
    conn.query_row(
        "SELECT COUNT(*) FROM factory_runs WHERE status IN ('queued','running','waiting_gate')",
        [],
        |r| r.get(0),
    )
    .map_err(Into::into)
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FactoryStageRunRow {
    pub id: String,
    pub run_id: String,
    pub stage: String,
    pub worker: String,
    pub ordinal: i64,
    pub scope_path: String,
    pub visit: i64,
    pub entry_kind: String,
    pub status: String,
    pub output: Option<String>,
    pub error: Option<String>,
    pub created_at: i64,
    pub started_at: Option<i64>,
    pub finished_at: Option<i64>,
}

const STAGE_COLS: &str = "id, run_id, stage, worker, ordinal, scope_path, visit, entry_kind, status, output, error, created_at, started_at, finished_at";

fn map_stage(r: &rusqlite::Row<'_>) -> rusqlite::Result<FactoryStageRunRow> {
    Ok(FactoryStageRunRow {
        id: r.get(0)?,
        run_id: r.get(1)?,
        stage: r.get(2)?,
        worker: r.get(3)?,
        ordinal: r.get(4)?,
        scope_path: r.get(5)?,
        visit: r.get(6)?,
        entry_kind: r.get(7)?,
        status: r.get(8)?,
        output: r.get(9)?,
        error: r.get(10)?,
        created_at: r.get(11)?,
        started_at: r.get(12)?,
        finished_at: r.get(13)?,
    })
}

pub fn save_factory_stage_run(conn: &Connection, stage: &FactoryStageRunRow) -> StoreResult<()> {
    conn.execute(
        "INSERT INTO factory_stage_runs (id, run_id, stage, worker, ordinal, scope_path, visit, entry_kind, status, output, error, created_at, started_at, finished_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
         ON CONFLICT(id) DO UPDATE SET
           scope_path = excluded.scope_path,
           visit = excluded.visit,
           entry_kind = excluded.entry_kind,
           status = excluded.status,
           output = excluded.output,
           error = excluded.error,
           started_at = excluded.started_at,
           finished_at = excluded.finished_at",
        params![
            stage.id,
            stage.run_id,
            stage.stage,
            stage.worker,
            stage.ordinal,
            stage.scope_path,
            stage.visit,
            stage.entry_kind,
            stage.status,
            stage.output,
            stage.error,
            stage.created_at,
            stage.started_at,
            stage.finished_at
        ],
    )?;
    Ok(())
}

pub fn get_factory_stage_run(
    conn: &Connection,
    id: &str,
) -> StoreResult<Option<FactoryStageRunRow>> {
    conn.query_row(
        &format!("SELECT {STAGE_COLS} FROM factory_stage_runs WHERE id = ?1"),
        params![id],
        map_stage,
    )
    .optional()
    .map_err(Into::into)
}

pub fn list_factory_stage_runs(
    conn: &Connection,
    run_id: &str,
) -> StoreResult<Vec<FactoryStageRunRow>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {STAGE_COLS} FROM factory_stage_runs WHERE run_id = ?1 ORDER BY ordinal ASC, created_at ASC"
    ))?;
    let rows = stmt.query_map(params![run_id], map_stage)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FactoryAttemptRow {
    pub id: String,
    pub stage_run_id: String,
    pub run_id: String,
    pub attempt: i64,
    pub status: String,
    pub session_id: String,
    pub message_id: String,
    pub prompt: String,
    pub output: Option<String>,
    pub error: Option<String>,
    pub input_tokens: Option<i64>,
    pub output_tokens: Option<i64>,
    pub cost_usd: Option<f64>,
    pub created_at: i64,
    pub started_at: Option<i64>,
    pub finished_at: Option<i64>,
}

const ATTEMPT_COLS: &str = "id, stage_run_id, run_id, attempt, status, session_id, message_id, prompt, output, error, input_tokens, output_tokens, cost_usd, created_at, started_at, finished_at";

fn map_attempt(r: &rusqlite::Row<'_>) -> rusqlite::Result<FactoryAttemptRow> {
    Ok(FactoryAttemptRow {
        id: r.get(0)?,
        stage_run_id: r.get(1)?,
        run_id: r.get(2)?,
        attempt: r.get(3)?,
        status: r.get(4)?,
        session_id: r.get(5)?,
        message_id: r.get(6)?,
        prompt: r.get(7)?,
        output: r.get(8)?,
        error: r.get(9)?,
        input_tokens: r.get(10)?,
        output_tokens: r.get(11)?,
        cost_usd: r.get(12)?,
        created_at: r.get(13)?,
        started_at: r.get(14)?,
        finished_at: r.get(15)?,
    })
}

pub fn save_factory_attempt(conn: &Connection, attempt: &FactoryAttemptRow) -> StoreResult<()> {
    conn.execute(
        "INSERT INTO factory_attempts (id, stage_run_id, run_id, attempt, status, session_id, message_id, prompt, output, error, input_tokens, output_tokens, cost_usd, created_at, started_at, finished_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)
         ON CONFLICT(id) DO UPDATE SET
           status = excluded.status,
           output = excluded.output,
           error = excluded.error,
           input_tokens = excluded.input_tokens,
           output_tokens = excluded.output_tokens,
           cost_usd = excluded.cost_usd,
           started_at = excluded.started_at,
           finished_at = excluded.finished_at",
        params![
            attempt.id,
            attempt.stage_run_id,
            attempt.run_id,
            attempt.attempt,
            attempt.status,
            attempt.session_id,
            attempt.message_id,
            attempt.prompt,
            attempt.output,
            attempt.error,
            attempt.input_tokens,
            attempt.output_tokens,
            attempt.cost_usd,
            attempt.created_at,
            attempt.started_at,
            attempt.finished_at
        ],
    )?;
    Ok(())
}

pub fn get_factory_attempt(conn: &Connection, id: &str) -> StoreResult<Option<FactoryAttemptRow>> {
    conn.query_row(
        &format!("SELECT {ATTEMPT_COLS} FROM factory_attempts WHERE id = ?1"),
        params![id],
        map_attempt,
    )
    .optional()
    .map_err(Into::into)
}

pub fn list_factory_attempts(
    conn: &Connection,
    run_id: &str,
) -> StoreResult<Vec<FactoryAttemptRow>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {ATTEMPT_COLS} FROM factory_attempts WHERE run_id = ?1 ORDER BY created_at ASC, attempt ASC"
    ))?;
    let rows = stmt.query_map(params![run_id], map_attempt)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn list_stage_attempts(
    conn: &Connection,
    stage_run_id: &str,
) -> StoreResult<Vec<FactoryAttemptRow>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {ATTEMPT_COLS} FROM factory_attempts WHERE stage_run_id = ?1 ORDER BY attempt ASC, created_at ASC"
    ))?;
    let rows = stmt.query_map(params![stage_run_id], map_attempt)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FactoryGateRow {
    pub id: String,
    pub run_id: String,
    pub stage_run_id: String,
    pub stage: String,
    pub gate: String,
    pub prompt: String,
    pub outputs: String,
    pub status: String,
    pub answer: Option<String>,
    pub created_at: i64,
    pub answered_at: Option<i64>,
}

const GATE_COLS: &str = "id, run_id, stage_run_id, stage, gate, prompt, outputs, status, answer, created_at, answered_at";

fn map_gate(r: &rusqlite::Row<'_>) -> rusqlite::Result<FactoryGateRow> {
    Ok(FactoryGateRow {
        id: r.get(0)?,
        run_id: r.get(1)?,
        stage_run_id: r.get(2)?,
        stage: r.get(3)?,
        gate: r.get(4)?,
        prompt: r.get(5)?,
        outputs: r.get(6)?,
        status: r.get(7)?,
        answer: r.get(8)?,
        created_at: r.get(9)?,
        answered_at: r.get(10)?,
    })
}

pub fn save_factory_gate(conn: &Connection, gate: &FactoryGateRow) -> StoreResult<()> {
    conn.execute(
        "INSERT INTO factory_gates (id, run_id, stage_run_id, stage, gate, prompt, outputs, status, answer, created_at, answered_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
         ON CONFLICT(id) DO UPDATE SET
           status = excluded.status,
           answer = excluded.answer,
           answered_at = excluded.answered_at",
        params![
            gate.id,
            gate.run_id,
            gate.stage_run_id,
            gate.stage,
            gate.gate,
            gate.prompt,
            gate.outputs,
            gate.status,
            gate.answer,
            gate.created_at,
            gate.answered_at
        ],
    )?;
    Ok(())
}

pub fn get_factory_gate(conn: &Connection, id: &str) -> StoreResult<Option<FactoryGateRow>> {
    conn.query_row(
        &format!("SELECT {GATE_COLS} FROM factory_gates WHERE id = ?1"),
        params![id],
        map_gate,
    )
    .optional()
    .map_err(Into::into)
}

pub fn list_run_gates(conn: &Connection, run_id: &str) -> StoreResult<Vec<FactoryGateRow>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {GATE_COLS} FROM factory_gates WHERE run_id = ?1 ORDER BY created_at ASC, id ASC"
    ))?;
    let rows = stmt.query_map(params![run_id], map_gate)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn list_pending_gates(
    conn: &Connection,
    factory_id: Option<&str>,
) -> StoreResult<Vec<FactoryGateRow>> {
    let mut out = Vec::new();
    let sql = match factory_id {
        Some(_) => "SELECT g.id, g.run_id, g.stage_run_id, g.stage, g.gate, g.prompt, g.outputs, g.status, g.answer, g.created_at, g.answered_at
             FROM factory_gates g JOIN factory_runs r ON r.id = g.run_id
             WHERE g.status = 'pending' AND r.factory_id = ?1 ORDER BY g.created_at ASC"
            .to_string(),
        None => format!(
            "SELECT {GATE_COLS} FROM factory_gates WHERE status = 'pending' ORDER BY created_at ASC"
        ),
    };
    if let Some(fid) = factory_id {
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map(params![fid], map_gate)?;
        for row in rows {
            out.push(row?);
        }
    } else {
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([], map_gate)?;
        for row in rows {
            out.push(row?);
        }
    }
    Ok(out)
}

pub fn count_pending_gates_for_stage(conn: &Connection, stage_run_id: &str) -> StoreResult<i64> {
    conn.query_row(
        "SELECT COUNT(*) FROM factory_gates WHERE stage_run_id = ?1 AND status = 'pending'",
        params![stage_run_id],
        |r| r.get(0),
    )
    .map_err(Into::into)
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FactoryEventRow {
    pub id: i64,
    pub run_id: String,
    pub factory_id: String,
    pub line_id: String,
    pub kind: String,
    pub payload_json: String,
    pub created_at: i64,
}

pub fn insert_factory_event(
    conn: &Connection,
    run_id: &str,
    factory_id: &str,
    line_id: &str,
    kind: &str,
    payload: &serde_json::Value,
) -> StoreResult<i64> {
    conn.execute(
        "INSERT INTO factory_events (run_id, factory_id, line_id, kind, payload_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            run_id,
            factory_id,
            line_id,
            kind,
            serde_json::to_string(payload)?,
            now_ms()
        ],
    )?;
    Ok(conn.last_insert_rowid())
}

pub fn list_factory_events(conn: &Connection, run_id: &str) -> StoreResult<Vec<FactoryEventRow>> {
    let mut stmt = conn.prepare(
        "SELECT id, run_id, factory_id, line_id, kind, payload_json, created_at
         FROM factory_events WHERE run_id = ?1 ORDER BY id ASC",
    )?;
    let rows = stmt.query_map(params![run_id], |r| {
        Ok(FactoryEventRow {
            id: r.get(0)?,
            run_id: r.get(1)?,
            factory_id: r.get(2)?,
            line_id: r.get(3)?,
            kind: r.get(4)?,
            payload_json: r.get(5)?,
            created_at: r.get(6)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FactorySessionRow {
    pub run_id: String,
    pub worker_key: String,
    pub remote_session_id: String,
    pub sandbox_dir: String,
    pub created_at: i64,
}

pub fn get_factory_session(
    conn: &Connection,
    run_id: &str,
    worker_key: &str,
) -> StoreResult<Option<FactorySessionRow>> {
    conn.query_row(
        "SELECT run_id, worker_key, remote_session_id, sandbox_dir, created_at
         FROM factory_sessions WHERE run_id = ?1 AND worker_key = ?2",
        params![run_id, worker_key],
        |r| {
            Ok(FactorySessionRow {
                run_id: r.get(0)?,
                worker_key: r.get(1)?,
                remote_session_id: r.get(2)?,
                sandbox_dir: r.get(3)?,
                created_at: r.get(4)?,
            })
        },
    )
    .optional()
    .map_err(Into::into)
}

pub fn save_factory_session(conn: &Connection, session: &FactorySessionRow) -> StoreResult<()> {
    conn.execute(
        "INSERT INTO factory_sessions (run_id, worker_key, remote_session_id, sandbox_dir, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(run_id, worker_key) DO UPDATE SET
           remote_session_id = excluded.remote_session_id,
           sandbox_dir = excluded.sandbox_dir",
        params![
            session.run_id,
            session.worker_key,
            session.remote_session_id,
            session.sandbox_dir,
            session.created_at
        ],
    )?;
    Ok(())
}

pub fn list_factory_sessions(
    conn: &Connection,
    run_id: &str,
) -> StoreResult<Vec<FactorySessionRow>> {
    let mut stmt = conn.prepare(
        "SELECT run_id, worker_key, remote_session_id, sandbox_dir, created_at
         FROM factory_sessions WHERE run_id = ?1",
    )?;
    let rows = stmt.query_map(params![run_id], |r| {
        Ok(FactorySessionRow {
            run_id: r.get(0)?,
            worker_key: r.get(1)?,
            remote_session_id: r.get(2)?,
            sandbox_dir: r.get(3)?,
            created_at: r.get(4)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn delete_factory_sessions(conn: &Connection, run_id: &str) -> StoreResult<()> {
    conn.execute(
        "DELETE FROM factory_sessions WHERE run_id = ?1",
        params![run_id],
    )?;
    Ok(())
}

pub fn get_schedule_last_fired(
    conn: &Connection,
    factory_id: &str,
    line_id: &str,
    automation: &str,
    schedule_name: &str,
) -> StoreResult<Option<i64>> {
    conn.query_row(
        "SELECT last_fired_ms FROM factory_schedules
         WHERE factory_id = ?1 AND line_id = ?2 AND automation = ?3 AND schedule_name = ?4",
        params![factory_id, line_id, automation, schedule_name],
        |r| r.get(0),
    )
    .optional()
    .map_err(Into::into)
}

pub fn set_schedule_last_fired(
    conn: &Connection,
    factory_id: &str,
    line_id: &str,
    automation: &str,
    schedule_name: &str,
    last_fired_ms: i64,
) -> StoreResult<()> {
    conn.execute(
        "INSERT INTO factory_schedules (factory_id, line_id, automation, schedule_name, last_fired_ms)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(factory_id, line_id, automation, schedule_name) DO UPDATE SET
           last_fired_ms = excluded.last_fired_ms",
        params![factory_id, line_id, automation, schedule_name, last_fired_ms],
    )?;
    Ok(())
}

pub fn count_busy_runs(conn: &Connection) -> StoreResult<i64> {
    conn.query_row(
        "SELECT COUNT(*) FROM factory_runs WHERE status IN ('running','waiting_gate')",
        [],
        |r| r.get(0),
    )
    .map_err(Into::into)
}

pub fn count_busy_runs_for_line(
    conn: &Connection,
    factory_id: &str,
    line_id: &str,
) -> StoreResult<i64> {
    conn.query_row(
        "SELECT COUNT(*) FROM factory_runs WHERE factory_id = ?1 AND line_id = ?2 AND status IN ('running','waiting_gate')",
        params![factory_id, line_id],
        |r| r.get(0),
    )
    .map_err(Into::into)
}

pub fn get_meta_value(conn: &Connection, key: &str) -> StoreResult<Option<String>> {
    conn.query_row("SELECT value FROM meta WHERE key = ?1", params![key], |r| {
        r.get(0)
    })
    .optional()
    .map_err(Into::into)
}

pub fn list_all_factory_sessions(conn: &Connection) -> StoreResult<Vec<FactorySessionRow>> {
    let mut stmt = conn.prepare(
        "SELECT run_id, worker_key, remote_session_id, sandbox_dir, created_at FROM factory_sessions",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(FactorySessionRow {
            run_id: r.get(0)?,
            worker_key: r.get(1)?,
            remote_session_id: r.get(2)?,
            sandbox_dir: r.get(3)?,
            created_at: r.get(4)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FactoryDecisionRow {
    pub id: String,
    pub run_id: String,
    pub scope_path: String,
    pub from_stage_run_id: Option<String>,
    pub prompt_kind: String,
    pub attempt: i64,
    pub status: String,
    pub allowed_json: String,
    pub raw_response: Option<String>,
    pub parsed_next: Option<String>,
    pub reason: Option<String>,
    pub validation_error: Option<String>,
    pub rule_index: Option<i64>,
    pub chosen_target: Option<String>,
    pub worker_key: Option<String>,
    pub session_id: Option<String>,
    pub message_id: Option<String>,
    pub created_at: i64,
    pub decided_at: Option<i64>,
}

const DECISION_COLS: &str = "id, run_id, scope_path, from_stage_run_id, prompt_kind, attempt, status, allowed_json, raw_response, parsed_next, reason, validation_error, rule_index, chosen_target, worker_key, session_id, message_id, created_at, decided_at";

fn map_decision(r: &rusqlite::Row<'_>) -> rusqlite::Result<FactoryDecisionRow> {
    Ok(FactoryDecisionRow {
        id: r.get(0)?,
        run_id: r.get(1)?,
        scope_path: r.get(2)?,
        from_stage_run_id: r.get(3)?,
        prompt_kind: r.get(4)?,
        attempt: r.get(5)?,
        status: r.get(6)?,
        allowed_json: r.get(7)?,
        raw_response: r.get(8)?,
        parsed_next: r.get(9)?,
        reason: r.get(10)?,
        validation_error: r.get(11)?,
        rule_index: r.get(12)?,
        chosen_target: r.get(13)?,
        worker_key: r.get(14)?,
        session_id: r.get(15)?,
        message_id: r.get(16)?,
        created_at: r.get(17)?,
        decided_at: r.get(18)?,
    })
}

pub fn save_factory_decision(conn: &Connection, d: &FactoryDecisionRow) -> StoreResult<()> {
    conn.execute(
        "INSERT INTO factory_decisions (id, run_id, scope_path, from_stage_run_id, prompt_kind, attempt, status, allowed_json, raw_response, parsed_next, reason, validation_error, rule_index, chosen_target, worker_key, session_id, message_id, created_at, decided_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)
         ON CONFLICT(id) DO UPDATE SET
           status = excluded.status,
           raw_response = excluded.raw_response,
           parsed_next = excluded.parsed_next,
           reason = excluded.reason,
           validation_error = excluded.validation_error,
           rule_index = excluded.rule_index,
           chosen_target = excluded.chosen_target,
           message_id = excluded.message_id,
           decided_at = excluded.decided_at",
        params![
            d.id, d.run_id, d.scope_path, d.from_stage_run_id, d.prompt_kind, d.attempt,
            d.status, d.allowed_json, d.raw_response, d.parsed_next, d.reason,
            d.validation_error, d.rule_index, d.chosen_target, d.worker_key, d.session_id,
            d.message_id, d.created_at, d.decided_at
        ],
    )?;
    Ok(())
}

pub fn get_factory_decision(
    conn: &Connection,
    id: &str,
) -> StoreResult<Option<FactoryDecisionRow>> {
    conn.query_row(
        &format!("SELECT {DECISION_COLS} FROM factory_decisions WHERE id = ?1"),
        params![id],
        map_decision,
    )
    .optional()
    .map_err(Into::into)
}

pub fn list_run_decisions(conn: &Connection, run_id: &str) -> StoreResult<Vec<FactoryDecisionRow>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {DECISION_COLS} FROM factory_decisions WHERE run_id = ?1 ORDER BY created_at ASC, attempt ASC"
    ))?;
    let rows = stmt.query_map(params![run_id], map_decision)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn get_pending_decision(
    conn: &Connection,
    run_id: &str,
) -> StoreResult<Option<FactoryDecisionRow>> {
    conn.query_row(
        &format!("SELECT {DECISION_COLS} FROM factory_decisions WHERE run_id = ?1 AND status = 'pending' ORDER BY created_at DESC LIMIT 1"),
        params![run_id],
        map_decision,
    )
    .optional()
    .map_err(Into::into)
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FactoryTransitionRow {
    pub id: String,
    pub run_id: String,
    pub scope_path: String,
    pub from_stage_run_id: Option<String>,
    pub from_stage: Option<String>,
    pub to_stage: String,
    pub kind: String,
    pub rule_index: Option<i64>,
    pub when_text: Option<String>,
    pub reason: Option<String>,
    pub decision_id: Option<String>,
    pub created_at: i64,
}

const TRANSITION_COLS: &str = "id, run_id, scope_path, from_stage_run_id, from_stage, to_stage, kind, rule_index, when_text, reason, decision_id, created_at";

fn map_transition(r: &rusqlite::Row<'_>) -> rusqlite::Result<FactoryTransitionRow> {
    Ok(FactoryTransitionRow {
        id: r.get(0)?,
        run_id: r.get(1)?,
        scope_path: r.get(2)?,
        from_stage_run_id: r.get(3)?,
        from_stage: r.get(4)?,
        to_stage: r.get(5)?,
        kind: r.get(6)?,
        rule_index: r.get(7)?,
        when_text: r.get(8)?,
        reason: r.get(9)?,
        decision_id: r.get(10)?,
        created_at: r.get(11)?,
    })
}

pub fn save_factory_transition(conn: &Connection, t: &FactoryTransitionRow) -> StoreResult<()> {
    conn.execute(
        "INSERT INTO factory_transitions (id, run_id, scope_path, from_stage_run_id, from_stage, to_stage, kind, rule_index, when_text, reason, decision_id, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        params![
            t.id, t.run_id, t.scope_path, t.from_stage_run_id, t.from_stage, t.to_stage,
            t.kind, t.rule_index, t.when_text, t.reason, t.decision_id, t.created_at
        ],
    )?;
    Ok(())
}

pub fn list_run_transitions(
    conn: &Connection,
    run_id: &str,
) -> StoreResult<Vec<FactoryTransitionRow>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {TRANSITION_COLS} FROM factory_transitions WHERE run_id = ?1 ORDER BY created_at ASC, rowid ASC"
    ))?;
    let rows = stmt.query_map(params![run_id], map_transition)?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FactoryScopeRow {
    pub id: String,
    pub run_id: String,
    pub parent_scope_id: Option<String>,
    pub scope_path: String,
    pub worker: String,
    pub status: String,
    pub created_at: i64,
    pub started_at: Option<i64>,
    pub finished_at: Option<i64>,
}

pub fn save_factory_scope(conn: &Connection, sc: &FactoryScopeRow) -> StoreResult<()> {
    conn.execute(
        "INSERT INTO factory_scopes (id, run_id, parent_scope_id, scope_path, worker, status, created_at, started_at, finished_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         ON CONFLICT(id) DO UPDATE SET status = excluded.status, finished_at = excluded.finished_at",
        params![sc.id, sc.run_id, sc.parent_scope_id, sc.scope_path, sc.worker, sc.status, sc.created_at, sc.started_at, sc.finished_at],
    )?;
    Ok(())
}

pub fn list_run_scopes(conn: &Connection, run_id: &str) -> StoreResult<Vec<FactoryScopeRow>> {
    let mut stmt = conn.prepare(
        "SELECT id, run_id, parent_scope_id, scope_path, worker, status, created_at, started_at, finished_at FROM factory_scopes WHERE run_id = ?1 ORDER BY created_at ASC",
    )?;
    let rows = stmt.query_map(params![run_id], |r| {
        Ok(FactoryScopeRow {
            id: r.get(0)?,
            run_id: r.get(1)?,
            parent_scope_id: r.get(2)?,
            scope_path: r.get(3)?,
            worker: r.get(4)?,
            status: r.get(5)?,
            created_at: r.get(6)?,
            started_at: r.get(7)?,
            finished_at: r.get(8)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}

pub fn list_factory_events_since(
    conn: &Connection,
    since_id: i64,
    limit: i64,
) -> StoreResult<Vec<FactoryEventRow>> {
    let mut stmt = conn.prepare(
        "SELECT id, run_id, factory_id, line_id, kind, payload_json, created_at
         FROM factory_events WHERE id > ?1 ORDER BY id ASC LIMIT ?2",
    )?;
    let rows = stmt.query_map(params![since_id, limit], |r| {
        Ok(FactoryEventRow {
            id: r.get(0)?,
            run_id: r.get(1)?,
            factory_id: r.get(2)?,
            line_id: r.get(3)?,
            kind: r.get(4)?,
            payload_json: r.get(5)?,
            created_at: r.get(6)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row?);
    }
    Ok(out)
}
