use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Command, Output, Stdio};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

fn temp_dir(tag: &str) -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!("polv-cli-{tag}-{nanos}"));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn run_cli(db: &PathBuf, session: Option<&str>, args: &[&str], input: &str) -> Output {
    run_cli_env(db, session, args, input, &[])
}

fn run_cli_env(
    db: &PathBuf,
    session: Option<&str>,
    args: &[&str],
    input: &str,
    envs: &[(&str, &str)],
) -> Output {
    let mut cmd = Command::new(env!("CARGO_BIN_EXE_polv"));
    cmd.args(args)
        .env("POLV_DB", db)
        .env("POLV_OPENCODE_URL", "http://127.0.0.1:9")
        .env("POLV_OPENCODE_PASSWORD", "test")
        .env("POLV_ACTOR", "test-suite")
        .env_remove("POLV_SESSION")
        .env_remove("POLV_TASK")
        .env_remove("POLV_SCOPE")
        .env_remove("POLV_READ_ONLY")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(session) = session {
        cmd.env("POLV_SESSION", session);
    }
    for (key, value) in envs {
        cmd.env(key, value);
    }
    let mut child = cmd.spawn().unwrap();
    child
        .stdin
        .as_mut()
        .unwrap()
        .write_all(input.as_bytes())
        .unwrap();
    child.wait_with_output().unwrap()
}

fn json_stderr(output: &Output) -> Value {
    let text = String::from_utf8_lossy(&output.stderr);
    let line = text
        .lines()
        .rev()
        .find(|line| !line.trim().is_empty())
        .unwrap_or("{}");
    serde_json::from_str(line).unwrap_or_else(|_| json!({ "raw": text.to_string() }))
}

fn demo_db(tag: &str) -> (PathBuf, PathBuf) {
    let dir = temp_dir(tag);
    let db = dir.join("polv.sqlite");
    let demo = run_cli(&db, Some("chat"), &["demo"], "");
    assert!(demo.status.success(), "{demo:?}");
    (dir, db)
}

fn json_stdout(output: &Output) -> Value {
    serde_json::from_slice(&output.stdout).unwrap_or_else(|e| {
        panic!(
            "stdout não é JSON: {e}\nstdout={}\nstderr={}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        )
    })
}

#[test]
fn cli_context_schema_apply_atomic_attach_evidence_export_and_templates() {
    let dir = temp_dir("flow");
    let db = dir.join("test.sqlite");
    let task = json!({
        "id": "relatorios",
        "project": "Koreto",
        "title": "Exportação de relatórios",
        "goal": "Analisar os dados filtrados em outras ferramentas."
    });
    let section = json!({
        "id": "homol",
        "title": "Homologação",
        "checks": ["Verificar o acesso"]
    });

    let demo = run_cli(&db, Some("chat"), &["demo"], "");
    assert!(demo.status.success(), "{demo:?}");
    assert_eq!(json_stdout(&demo), task);
    assert!(!run_cli(&db, Some("chat"), &["demo"], "").status.success());

    let context = run_cli(&db, Some("chat"), &["context"], "");
    assert!(context.status.success());
    assert_eq!(json_stdout(&context), task);

    let apply = run_cli(
        &db,
        Some("chat"),
        &["apply"],
        &json!({"sections": [section]}).to_string(),
    );
    assert!(apply.status.success());
    assert_eq!(
        json_stdout(&apply),
        json!({"task": "relatorios", "added": 1})
    );

    let idempotent = run_cli(
        &db,
        Some("chat"),
        &["apply"],
        &json!({"sections": [section]}).to_string(),
    );
    assert!(idempotent.status.success());
    assert_eq!(
        json_stdout(&idempotent),
        json!({"task": "relatorios", "added": 0})
    );

    // Lote conflitante com uma seção nova + uma divergente: nada pode ser gravado.
    let conflict = run_cli(
        &db,
        Some("chat"),
        &["apply"],
        &json!({"sections": [
            {"id": "outra", "title": "Outra", "checks": ["ok"]},
            {"id": "homol", "title": "Conflito", "checks": ["Verificar o acesso"]}
        ]})
        .to_string(),
    );
    assert_eq!(conflict.status.code(), Some(1));
    let export = run_cli(&db, Some("chat"), &["export"], "");
    assert!(export.status.success());
    assert_eq!(
        json_stdout(&export),
        json!({"task": task, "sections": [section]})
    );

    let invalid = run_cli(
        &db,
        Some("chat"),
        &["apply"],
        &json!({"sections": [{"id": "x", "title": "x", "checks": ["ok"], "approved": true}]})
            .to_string(),
    );
    assert_eq!(invalid.status.code(), Some(1));

    let wrong_task = run_cli(
        &db,
        Some("chat"),
        &["apply"],
        &json!({"task": {"id": "outra", "project": "Koreto"}, "sections": [section]}).to_string(),
    );
    assert_eq!(wrong_task.status.code(), Some(1));

    assert_eq!(
        run_cli(&db, Some("chat"), &["attach", "prod", "x"], "")
            .status
            .code(),
        Some(1)
    );
    let file = dir.join("teste.bin");
    std::fs::write(&file, [0_u8, 255, 1]).unwrap();
    let attach = run_cli(
        &db,
        Some("chat"),
        &["attach", "homol", file.to_str().unwrap()],
        "",
    );
    assert!(attach.status.success(), "{attach:?}");
    assert_eq!(
        json_stdout(&attach),
        json!({"task": "relatorios", "section": "homol", "name": "teste.bin", "bytes": 3})
    );
    let evidence = run_cli(&db, Some("chat"), &["evidence"], "");
    assert!(evidence.status.success());
    assert_eq!(
        json_stdout(&evidence),
        json!([{"section": "homol", "name": "teste.bin", "bytes": 3, "source": "chat"}])
    );

    // Limite de 16 MiB (arquivo esparso para não alocar memória).
    let huge = dir.join("huge.bin");
    let handle = std::fs::File::create(&huge).unwrap();
    handle.set_len(16 * 1024 * 1024 + 1).unwrap();
    let too_big = run_cli(
        &db,
        Some("chat"),
        &["attach", "homol", huge.to_str().unwrap()],
        "",
    );
    assert_eq!(too_big.status.code(), Some(1));

    let templates = run_cli(&db, Some("chat"), &["templates", "list"], "");
    assert!(templates.status.success());
    let list = json_stdout(&templates);
    assert_eq!(list.as_array().unwrap().len(), 3);
    let show = run_cli(&db, Some("chat"), &["templates", "show", "kanban"], "");
    assert!(show.status.success());
    assert_eq!(json_stdout(&show)["name"], "Kanban");
    assert_eq!(
        run_cli(&db, Some("chat"), &["templates", "show", "nope"], "")
            .status
            .code(),
        Some(1)
    );

    // Uso inválido retorna exit 2.
    assert_eq!(
        run_cli(&db, Some("chat"), &["comando-invalido"], "")
            .status
            .code(),
        Some(2)
    );
    assert_eq!(
        run_cli(&db, Some("chat"), &["templates", "show"], "")
            .status
            .code(),
        Some(2)
    );
    assert_eq!(
        run_cli(&db, Some("chat"), &["attach", "homol"], "")
            .status
            .code(),
        Some(2)
    );
    // Sem POLV_SESSION é erro de domínio/configuração (exit 1).
    assert_eq!(run_cli(&db, None, &["context"], "").status.code(), Some(1));

    // O CLI e o app compartilham o mesmo banco/workspace.
    let snapshot = polv_store::load_snapshot(&db).unwrap();
    assert_eq!(snapshot.boards.len(), 3);
    assert!(snapshot.nodes.iter().any(|n| n.id == "note-research"));

    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn cli_workspace_board_node_edge_scope_and_audit_flow() {
    let (dir, db) = demo_db("workspace");
    let output = run_cli(&db, None, &["status"], "");
    assert!(output.status.success(), "{output:?}");
    let status = json_stdout(&output);
    assert_eq!(status["counts"]["boards"], 3);
    assert_eq!(status["counts"]["nodes"], 24);
    assert_eq!(status["actor"], "test-suite");

    let schema = run_cli(&db, None, &["schema"], "");
    assert!(schema.status.success());
    let schema = json_stdout(&schema);
    assert_eq!(schema["name"], "polv");
    assert!(schema["command"]["subcommands"]
        .as_array()
        .unwrap()
        .iter()
        .any(|c| c["name"] == "task"));

    let created = run_cli(
        &db,
        None,
        &[
            "board", "create", "--name", "Agente", "--color", "forest", "--icon", "shield",
        ],
        "",
    );
    assert!(created.status.success(), "{created:?}");
    let board = json_stdout(&created);
    let board_id = board["id"].as_str().unwrap().to_string();
    assert_eq!(board["color"], "forest");
    assert_eq!(board["icon"], "shield");

    let no_icon = run_cli(
        &db,
        None,
        &["board", "update", &board_id, "--icon", "none"],
        "",
    );
    assert!(no_icon.status.success(), "{no_icon:?}");
    assert_eq!(json_stdout(&no_icon)["icon"], "");
    let pet = run_cli(
        &db,
        None,
        &["board", "update", &board_id, "--icon", "paw"],
        "",
    );
    assert!(pet.status.success(), "{pet:?}");
    assert_eq!(json_stdout(&pet)["icon"], "paw");

    let updated = run_cli(
        &db,
        None,
        &[
            "board", "update", &board_id, "--name", "Agente 2", "--color", "sand", "--icon", "flag",
        ],
        "",
    );
    assert!(updated.status.success(), "{updated:?}");
    assert_eq!(json_stdout(&updated)["color"], "sand");
    assert_eq!(json_stdout(&updated)["icon"], "flag");

    let boards = json_stdout(&run_cli(&db, None, &["board", "list"], ""));
    assert_eq!(boards.as_array().unwrap().len(), 4);
    let shown = json_stdout(&run_cli(&db, None, &["board", "show", &board_id], ""));
    assert_eq!(shown["board"]["name"], "Agente 2");
    assert_eq!(shown["nodes"].as_array().unwrap().len(), 0);

    let task_out = run_cli(
        &db,
        None,
        &[
            "node",
            "create",
            "--board",
            &board_id,
            "--type",
            "task",
            "--title",
            "Entregar",
            "--goal",
            "CLI completa",
            "--tags",
            "cli,agentes",
        ],
        "",
    );
    assert!(task_out.status.success(), "{task_out:?}");
    let task = json_stdout(&task_out);
    let task_id = task["id"].as_str().unwrap().to_string();
    assert_eq!(task["type"], "task");
    assert_eq!(task["state"], "plan");
    assert_eq!(task["tags"], json!(["cli", "agentes"]));

    let note_out = run_cli(
        &db,
        None,
        &[
            "node",
            "create",
            "--board",
            &board_id,
            "--type",
            "note",
            "--title",
            "Pesquisa",
            "--text",
            "Conteúdo da nota",
            "--tags",
            "pesquisa,cli",
        ],
        "",
    );
    assert!(note_out.status.success(), "{note_out:?}");
    let note = json_stdout(&note_out);
    let note_id = note["id"].as_str().unwrap().to_string();
    assert_eq!(note["text"], "Conteúdo da nota");
    assert_eq!(note["source"], "test-suite");

    let list = json_stdout(&run_cli(
        &db,
        None,
        &[
            "node", "list", "--board", &board_id, "--type", "task", "--tag", "cli",
        ],
        "",
    ));
    assert_eq!(list["count"], 1);
    assert_eq!(list["nodes"][0]["id"], task_id);

    let moved = run_cli(
        &db,
        None,
        &["node", "move", &note_id, "--x", "500", "--y", "320"],
        "",
    );
    assert!(moved.status.success(), "{moved:?}");
    assert_eq!(json_stdout(&moved)["x"], 500.0);
    assert_eq!(json_stdout(&moved)["y"], 320.0);

    let conflict = run_cli(
        &db,
        None,
        &[
            "node",
            "update",
            &note_id,
            "--title",
            "Nova",
            "--expected-version",
            "99",
        ],
        "",
    );
    assert_eq!(conflict.status.code(), Some(1));
    assert_eq!(json_stderr(&conflict)["error"]["code"], "version_conflict");

    let edge_out = run_cli(
        &db,
        None,
        &[
            "edge", "create", "--from", &note_id, "--to", &task_id, "--type", "context",
        ],
        "",
    );
    assert!(edge_out.status.success(), "{edge_out:?}");
    let edge = json_stdout(&edge_out);
    let edge_id = edge["id"].as_str().unwrap().to_string();
    let edges = json_stdout(&run_cli(
        &db,
        None,
        &["edge", "list", "--from", &note_id],
        "",
    ));
    assert_eq!(edges["count"], 1);

    // Escopo e read-only
    let scoped = run_cli(
        &db,
        None,
        &[
            "--scope", &board_id, "board", "update", "checkout", "--name", "Hack",
        ],
        "",
    );
    assert_eq!(scoped.status.code(), Some(1));
    assert_eq!(json_stderr(&scoped)["error"]["code"], "out_of_scope");
    let scoped_node = run_cli(
        &db,
        None,
        &[
            "--scope", &board_id, "node", "create", "--board", "checkout", "--title", "Fora",
        ],
        "",
    );
    assert_eq!(scoped_node.status.code(), Some(1));
    assert_eq!(json_stderr(&scoped_node)["error"]["code"], "out_of_scope");
    let read_only = run_cli(
        &db,
        None,
        &["--read-only", "node", "update", &note_id, "--title", "X"],
        "",
    );
    assert_eq!(read_only.status.code(), Some(1));
    assert_eq!(
        json_stderr(&read_only)["error"]["code"],
        "permission_denied"
    );

    let no_yes = run_cli(&db, None, &["node", "delete", &note_id], "");
    assert_eq!(no_yes.status.code(), Some(1));
    assert_eq!(
        json_stderr(&no_yes)["error"]["code"],
        "confirmation_required"
    );
    let deleted = run_cli(&db, None, &["node", "delete", &note_id, "--yes"], "");
    assert!(deleted.status.success(), "{deleted:?}");
    assert_eq!(json_stdout(&deleted)["deleted"], note_id);
    // A relação que apontava para a nota foi removida junto (cascade do core).
    let edges_after = json_stdout(&run_cli(&db, None, &["edge", "list"], ""));
    assert!(!edges_after["edges"]
        .as_array()
        .unwrap()
        .iter()
        .any(|e| e["id"] == edge_id.as_str()));

    let scoped_export = run_cli(
        &db,
        None,
        &["--scope", &board_id, "workspace", "export"],
        "",
    );
    assert_eq!(scoped_export.status.code(), Some(1));
    assert_eq!(json_stderr(&scoped_export)["error"]["code"], "out_of_scope");
    let scoped_batch = run_cli(
        &db,
        None,
        &["--scope", &board_id, "apply", "--ops"],
        r#"[{"command":"workspace_create_board","args":{"name":"Fora do escopo"}}]"#,
    );
    assert_eq!(scoped_batch.status.code(), Some(1));
    assert_eq!(json_stderr(&scoped_batch)["error"]["code"], "out_of_scope");

    let invalid_board = run_cli(&db, None, &["board", "create", "--name", ""], "");
    assert_eq!(invalid_board.status.code(), Some(1));
    let events = json_stdout(&run_cli(
        &db,
        None,
        &["events", "--since", "0", "--limit", "50"],
        "",
    ));
    let list_events = events["events"].as_array().unwrap();
    assert!(list_events.len() >= 5);
    assert!(list_events
        .iter()
        .any(|e| e["command"] == "workspace_create_board"));
    assert!(list_events.iter().any(|e| e["status"] == "error"));
    let watch = run_cli(
        &db,
        None,
        &["watch", "--since", "0", "--once", "--max-events", "2"],
        "",
    );
    assert!(watch.status.success());
    assert_eq!(String::from_utf8_lossy(&watch.stdout).lines().count(), 2);

    let doctor = json_stdout(&run_cli(&db, None, &["doctor"], ""));
    assert_eq!(doctor["ok"], true);

    // Export/import/reset
    let export_path = dir.join("backup.json");
    let export = run_cli(
        &db,
        None,
        &[
            "workspace",
            "export",
            "--output",
            export_path.to_str().unwrap(),
        ],
        "",
    );
    assert!(export.status.success(), "{export:?}");
    let no_yes_import = run_cli(
        &db,
        None,
        &["workspace", "import", export_path.to_str().unwrap()],
        "",
    );
    assert_eq!(no_yes_import.status.code(), Some(1));
    let reset = run_cli(&db, None, &["workspace", "reset", "--yes"], "");
    assert!(reset.status.success(), "{reset:?}");
    assert_eq!(
        json_stdout(&run_cli(&db, None, &["workspace", "info"], ""))["boards"],
        0
    );
    let import = run_cli(
        &db,
        None,
        &[
            "workspace",
            "import",
            export_path.to_str().unwrap(),
            "--yes",
        ],
        "",
    );
    assert!(import.status.success(), "{import:?}");
    assert_eq!(
        json_stdout(&run_cli(&db, None, &["workspace", "info"], ""))["boards"],
        4
    );

    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn cli_task_approval_artifact_and_criteria_flow() {
    let (dir, db) = demo_db("tasks");
    let board = json_stdout(&run_cli(
        &db,
        None,
        &["board", "create", "--name", "Tarefas"],
        "",
    ));
    let board_id = board["id"].as_str().unwrap().to_string();
    let task_out = run_cli(
        &db,
        None,
        &[
            "node",
            "create",
            "--board",
            &board_id,
            "--type",
            "task",
            "--title",
            "Tarefa CLI",
            "--goal",
            "Resultado esperado",
        ],
        "",
    );
    assert!(task_out.status.success(), "{task_out:?}");
    let task_id = json_stdout(&task_out)["id"].as_str().unwrap().to_string();
    let note_out = run_cli(
        &db,
        None,
        &[
            "node",
            "create",
            "--board",
            &board_id,
            "--type",
            "note",
            "--title",
            "Documento de apoio",
            "--text",
            "Conteúdo",
        ],
        "",
    );
    let note_id = json_stdout(&note_out)["id"].as_str().unwrap().to_string();

    let added = json_stdout(&run_cli(
        &db,
        None,
        &["task", "criteria", "add", &task_id, "Critério 1"],
        "",
    ));
    assert_eq!(added["total"], 1);
    run_cli(
        &db,
        None,
        &["task", "criteria", "add", &task_id, "Critério 2"],
        "",
    );
    let checked = json_stdout(&run_cli(
        &db,
        None,
        &["task", "criteria", "check", &task_id, "1"],
        "",
    ));
    assert_eq!(checked["checked"], 1);
    let unchecked = json_stdout(&run_cli(
        &db,
        None,
        &["task", "criteria", "uncheck", &task_id, "1"],
        "",
    ));
    assert_eq!(unchecked["checked"], 0);
    let invalid_index = run_cli(&db, None, &["task", "criteria", "check", &task_id, "9"], "");
    assert_eq!(invalid_index.status.code(), Some(1));

    let set = json_stdout(&run_cli(
        &db,
        None,
        &[
            "task",
            "criteria",
            "set",
            &task_id,
            r#"[{"text":"Um","checked":false},{"text":"Dois","checked":false}]"#,
        ],
        "",
    ));
    assert_eq!(set["total"], 2);

    run_cli(
        &db,
        None,
        &["task", "impede", &task_id, "--reason", "API fora"],
        "",
    );
    let show = json_stdout(&run_cli(&db, None, &["task", "show", &task_id], ""));
    assert_eq!(show["summary"]["impediment"], "API fora");
    assert_eq!(show["summary"]["acceptReady"], false);

    // Sem critérios marcados e com impedimento, aceite falha.
    run_cli(
        &db,
        None,
        &["task", "update", &task_id, "--state", "review", "--needs"],
        "",
    );
    let accept_blocked = run_cli(&db, None, &["task", "accept", &task_id, "--yes"], "");
    assert_eq!(accept_blocked.status.code(), Some(1));
    run_cli(&db, None, &["task", "resolve-impediment", &task_id], "");
    run_cli(&db, None, &["task", "criteria", "check", &task_id, "1"], "");
    run_cli(&db, None, &["task", "criteria", "check", &task_id, "2"], "");
    let accept_no_yes = run_cli(&db, None, &["task", "accept", &task_id], "");
    assert_eq!(accept_no_yes.status.code(), Some(1));
    assert_eq!(
        json_stderr(&accept_no_yes)["error"]["code"],
        "confirmation_required"
    );
    let accepted = json_stdout(&run_cli(
        &db,
        None,
        &["task", "accept", &task_id, "--yes"],
        "",
    ));
    assert_eq!(accepted["summary"]["state"], "done");
    assert_eq!(accepted["summary"]["criteriaChecked"], 2);

    run_cli(&db, None, &["task", "link-doc", &task_id, &note_id], "");
    let with_doc = json_stdout(&run_cli(&db, None, &["task", "show", &task_id], ""));
    assert_eq!(with_doc["task"]["docs"], json!([note_id]));

    let session_out = run_cli(
        &db,
        None,
        &[
            "session",
            "create",
            "--board",
            &board_id,
            "--title",
            "Chat da task",
            "--task",
            &task_id,
        ],
        "",
    );
    assert!(session_out.status.success(), "{session_out:?}");
    let session_id = json_stdout(&session_out)["id"]
        .as_str()
        .unwrap()
        .to_string();
    let with_chat = json_stdout(&run_cli(&db, None, &["task", "show", &task_id], ""));
    assert_eq!(with_chat["task"]["chats"], json!([session_id]));

    let approval_out = run_cli(
        &db,
        None,
        &[
            "approval",
            "create",
            "--task",
            &task_id,
            "--title",
            "Aprovar entrega",
            "--desc",
            "Decisão humana",
        ],
        "",
    );
    assert!(approval_out.status.success(), "{approval_out:?}");
    let approval_id = json_stdout(&approval_out)["id"]
        .as_str()
        .unwrap()
        .to_string();
    assert_eq!(json_stdout(&approval_out)["state"], "pending");
    let pending = json_stdout(&run_cli(
        &db,
        None,
        &["approval", "list", "--state", "pending"],
        "",
    ));
    assert!(pending["approvals"]
        .as_array()
        .unwrap()
        .iter()
        .any(|a| a["id"] == approval_id.as_str()));
    let decide_no_yes = run_cli(
        &db,
        None,
        &["approval", "decide", &approval_id, "--decision", "approved"],
        "",
    );
    assert_eq!(decide_no_yes.status.code(), Some(1));
    let decided = json_stdout(&run_cli(
        &db,
        None,
        &[
            "approval",
            "decide",
            &approval_id,
            "--decision",
            "approved",
            "--note",
            "ok",
            "--yes",
        ],
        "",
    ));
    assert_eq!(decided["state"], "approved");
    assert_eq!(decided["decidedBy"], "test-suite");

    let file = dir.join("relatorio.txt");
    std::fs::write(&file, "conteúdo do artefato").unwrap();
    let artifact_out = run_cli(
        &db,
        None,
        &[
            "artifact",
            "add",
            "--task",
            &task_id,
            "--title",
            "Relatório final",
            "--body",
            "Resumo",
            "--file",
            file.to_str().unwrap(),
        ],
        "",
    );
    assert!(artifact_out.status.success(), "{artifact_out:?}");
    let artifact = json_stdout(&artifact_out);
    let artifact_id = artifact["id"].as_str().unwrap().to_string();
    assert_eq!(artifact["type"], "artifact");
    assert!(artifact["meta"].as_str().unwrap().contains("relatorio.txt"));
    let artifacts = json_stdout(&run_cli(
        &db,
        None,
        &["artifact", "list", "--task", &task_id],
        "",
    ));
    assert_eq!(artifacts["count"], 1);
    let unlinked = json_stdout(&run_cli(
        &db,
        None,
        &["artifact", "unlink", &task_id, &artifact_id],
        "",
    ));
    assert_eq!(unlinked["artifacts"], json!([]));
    let linked = json_stdout(&run_cli(
        &db,
        None,
        &["artifact", "link", &task_id, &artifact_id],
        "",
    ));
    assert_eq!(linked["artifacts"], json!([artifact_id]));

    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn cli_session_context_queue_and_send_failure_flow() {
    let (dir, db) = demo_db("sessions");
    let board = json_stdout(&run_cli(
        &db,
        None,
        &["board", "create", "--name", "Sessões"],
        "",
    ));
    let board_id = board["id"].as_str().unwrap().to_string();
    let note = json_stdout(&run_cli(
        &db,
        None,
        &[
            "node",
            "create",
            "--board",
            &board_id,
            "--type",
            "note",
            "--title",
            "Contexto A",
            "--text",
            "A",
        ],
        "",
    ));
    let note_id = note["id"].as_str().unwrap().to_string();
    let note2 = json_stdout(&run_cli(
        &db,
        None,
        &[
            "node",
            "create",
            "--board",
            &board_id,
            "--type",
            "note",
            "--title",
            "Contexto B",
            "--text",
            "B",
        ],
        "",
    ));
    let note2_id = note2["id"].as_str().unwrap().to_string();
    let task = json_stdout(&run_cli(
        &db,
        None,
        &[
            "node",
            "create",
            "--board",
            &board_id,
            "--type",
            "task",
            "--title",
            "Task com sessão",
        ],
        "",
    ));
    let task_id = task["id"].as_str().unwrap().to_string();

    let session_out = run_cli(
        &db,
        None,
        &[
            "session",
            "create",
            "--board",
            &board_id,
            "--title",
            "Sessão CLI",
            "--task",
            &task_id,
            "--context",
            &note_id,
        ],
        "",
    );
    assert!(session_out.status.success(), "{session_out:?}");
    let session = json_stdout(&session_out);
    let session_id = session["id"].as_str().unwrap().to_string();
    assert_eq!(session["type"], "session");
    assert_eq!(session["context"], json!([note_id]));

    let context = json_stdout(&run_cli(
        &db,
        None,
        &["session", "context", &session_id],
        "",
    ));
    assert_eq!(context["activeContextIds"], json!([note_id]));

    run_cli(
        &db,
        None,
        &["session", "add-context", &session_id, "--ids", &note2_id],
        "",
    );
    let ctx2 = json_stdout(&run_cli(
        &db,
        None,
        &["session", "context", &session_id],
        "",
    ));
    assert_eq!(ctx2["activeContextIds"].as_array().unwrap().len(), 2);
    run_cli(
        &db,
        None,
        &["session", "remove-context", &session_id, "--ids", &note2_id],
        "",
    );
    let ctx3 = json_stdout(&run_cli(
        &db,
        None,
        &["session", "context", &session_id],
        "",
    ));
    assert_eq!(ctx3["activeContextIds"], json!([note_id]));
    run_cli(
        &db,
        None,
        &["session", "set-context", &session_id, "--ids", &note2_id],
        "",
    );
    let listed = json_stdout(&run_cli(
        &db,
        None,
        &["session", "list", "--board", &board_id],
        "",
    ));
    assert_eq!(listed["count"], 1);

    // Contexto real via POLV_TASK/POLV_SESSION
    run_cli(&db, None, &["task", "link-doc", &task_id, &note_id], "");
    let task_ctx = run_cli_env(&db, None, &["context"], "", &[("POLV_TASK", &task_id)]);
    assert!(task_ctx.status.success(), "{task_ctx:?}");
    let payload = json_stdout(&task_ctx);
    assert_eq!(payload["task"]["id"], task_id);
    assert_eq!(payload["activeContextIds"], json!([note_id, note2_id]));
    let session_ctx = run_cli_env(
        &db,
        None,
        &["context"],
        "",
        &[("POLV_SESSION", &session_id)],
    );
    let payload = json_stdout(&session_ctx);
    assert_eq!(payload["task"]["id"], task_id);

    // Fila offline não chama OpenCode
    let queued = run_cli(
        &db,
        None,
        &[
            "session",
            "queue",
            &session_id,
            "Mensagem offline",
            "--task",
            &task_id,
        ],
        "",
    );
    assert!(queued.status.success(), "{queued:?}");
    let messages = json_stdout(&run_cli(
        &db,
        None,
        &["session", "messages", &session_id],
        "",
    ));
    assert_eq!(messages["count"], 1);
    assert_eq!(messages["messages"][0]["text"], "Mensagem offline");

    // Envio com OpenCode inacessível falha de forma controlada e persistida
    let sent = run_cli(
        &db,
        None,
        &["session", "send", &session_id, "Teste", "--task", &task_id],
        "",
    );
    assert!(sent.status.success(), "{sent:?}");
    let session_after = json_stdout(&sent);
    assert_eq!(session_after["status"], "failed");
    assert!(session_after["error"].as_str().is_some());

    // Contexto de outro board é rejeitado
    let checkout_note = "note-research";
    let wrong = run_cli(
        &db,
        None,
        &[
            "session",
            "add-context",
            &session_id,
            "--ids",
            checkout_note,
        ],
        "",
    );
    assert_eq!(wrong.status.code(), Some(1));
    assert_eq!(json_stderr(&wrong)["error"]["code"], "invalid");

    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn cli_apply_ops_idempotency_and_dry_run() {
    let (dir, db) = demo_db("batch");
    let before = json_stdout(&run_cli(&db, None, &["board", "list"], ""));
    assert_eq!(before.as_array().unwrap().len(), 3);

    let batch = json!({"operations": [
        {"command": "workspace_create_board", "args": {"name": "Lote 1", "color": "sand", "icon": "flag"}},
        {"command": "workspace_create_board", "args": {"name": "Lote 2"}}
    ]});
    let dry = run_cli(
        &db,
        None,
        &["apply", "--ops", "--dry-run"],
        &batch.to_string(),
    );
    assert!(dry.status.success(), "{dry:?}");
    assert_eq!(json_stdout(&dry)["validated"], true);
    assert_eq!(
        json_stdout(&run_cli(&db, None, &["board", "list"], ""))
            .as_array()
            .unwrap()
            .len(),
        3
    );

    let real = run_cli(
        &db,
        None,
        &["apply", "--ops", "--idempotency-key", "key-1"],
        &batch.to_string(),
    );
    assert!(real.status.success(), "{real:?}");
    let real_json = json_stdout(&real);
    assert_eq!(real_json["ok"], true);
    assert_eq!(real_json["operations"].as_array().unwrap().len(), 2);
    assert_eq!(
        json_stdout(&run_cli(&db, None, &["board", "list"], ""))
            .as_array()
            .unwrap()
            .len(),
        5
    );

    let replay = run_cli(
        &db,
        None,
        &["apply", "--ops", "--idempotency-key", "key-1"],
        &json!([{"command": "workspace_create_board", "args": {"name": "Outro"}}]).to_string(),
    );
    assert!(replay.status.success(), "{replay:?}");
    assert_eq!(json_stdout(&replay)["idempotent"], true);
    assert_eq!(
        json_stdout(&run_cli(&db, None, &["board", "list"], ""))
            .as_array()
            .unwrap()
            .len(),
        5
    );

    let invalid = run_cli(
        &db,
        None,
        &["apply", "--ops"],
        &json!([{"command": "workspace_reset", "args": {}}]).to_string(),
    );
    assert_eq!(invalid.status.code(), Some(1));
    assert_eq!(json_stderr(&invalid)["error"]["code"], "invalid");

    let failed_op = run_cli(
        &db,
        None,
        &["apply", "--ops"],
        &json!([
            {"command": "workspace_create_board", "args": {"name": "Parcial"}},
            {"command": "workspace_update_board", "args": {"id": "nao-existe", "patch": {"name": "X"}}}
        ])
        .to_string(),
    );
    assert_eq!(failed_op.status.code(), Some(1));
    assert_eq!(json_stderr(&failed_op)["error"]["details"]["index"], 1);

    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn cli_factory_commands_mcp_and_http() {
    let (dir, db) = demo_db("factory");
    let factories_root = dir.join("factories");
    let root_str = factories_root.to_str().unwrap();
    let envs = [("POLV_FACTORIES_ROOT", root_str)];

    let create = run_cli_env(
        &db,
        None,
        &["factory", "create", "--name", "CLI Factory"],
        "",
        &envs,
    );
    assert!(create.status.success(), "{create:?}");
    let factory = json_stdout(&create);
    let factory_id = factory["registration"]["id"].as_str().unwrap().to_string();
    let listed = run_cli_env(&db, None, &["factory", "list"], "", &envs);
    assert_eq!(
        json_stdout(&listed)["factories"].as_array().unwrap().len(),
        1
    );
    let files = run_cli_env(
        &db,
        None,
        &["factory", "files", "list", &factory_id],
        "",
        &envs,
    );
    assert!(files.status.success(), "{files:?}");
    let files_json = json_stdout(&files);
    assert!(files_json["files"]
        .as_array()
        .unwrap()
        .iter()
        .any(|f| f["path"] == "polv-factory.yaml"));
    let read = run_cli_env(
        &db,
        None,
        &["factory", "files", "read", &factory_id, "polv-factory.yaml"],
        "",
        &envs,
    );
    assert!(read.status.success());
    let file = json_stdout(&read);
    let version = file["version"].as_str().unwrap().to_string();
    let content = file["content"].as_str().unwrap().to_string();
    let stale = run_cli_env(
        &db,
        None,
        &[
            "factory",
            "files",
            "write",
            &factory_id,
            "polv-factory.yaml",
            "--expected-version",
            "sha256:stale",
            "--content",
            &content,
        ],
        "",
        &envs,
    );
    assert_eq!(stale.status.code(), Some(1));
    let written = run_cli_env(
        &db,
        None,
        &[
            "factory",
            "files",
            "write",
            &factory_id,
            "polv-factory.yaml",
            "--expected-version",
            &version,
            "--content",
            &content,
        ],
        "",
        &envs,
    );
    assert!(written.status.success(), "{written:?}");
    assert_eq!(json_stdout(&written)["path"], "polv-factory.yaml");

    let metrics = run_cli_env(
        &db,
        None,
        &["factory", "metrics", "--factory", &factory_id],
        "",
        &envs,
    );
    assert!(metrics.status.success());
    assert_eq!(json_stdout(&metrics)["runsTotal"], 0);
    let gate_list = run_cli_env(&db, None, &["factory", "gate", "list"], "", &envs);
    assert_eq!(json_stdout(&gate_list)["pendingGates"], json!([]));

    let run_start = run_cli_env(
        &db,
        None,
        &[
            "factory",
            "run",
            "start",
            &factory_id,
            "--prompt",
            "Executar linha de teste",
        ],
        "",
        &envs,
    );
    assert!(run_start.status.success(), "{run_start:?}");
    let run_detail = json_stdout(&run_start);
    let run_id = run_detail["run"]["id"].as_str().unwrap().to_string();
    let run_list = run_cli_env(
        &db,
        None,
        &["factory", "run", "list", "--factory", &factory_id],
        "",
        &envs,
    );
    assert_eq!(json_stdout(&run_list)["runs"].as_array().unwrap().len(), 1);
    let cancel = run_cli_env(
        &db,
        None,
        &["factory", "run", "cancel", &run_id, "--yes"],
        "",
        &envs,
    );
    assert!(cancel.status.success(), "{cancel:?}");

    // MCP stdio
    let mcp_input = [
        r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}"#,
        r#"{"jsonrpc":"2.0","id":2,"method":"tools/list"}"#,
        r#"{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"workspace_search","arguments":{"query":"idempotência"}}}"#,
        r#"{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"polv_schema","arguments":{}}}"#,
        r#"{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"workspace_load","arguments":{}}}"#,
    ]
    .join("\n")
        + "\n";
    let mcp = run_cli_env(&db, None, &["mcp"], &mcp_input, &envs);
    assert!(mcp.status.success(), "{mcp:?}");
    let lines: Vec<Value> = String::from_utf8_lossy(&mcp.stdout)
        .lines()
        .filter(|line| !line.trim().is_empty())
        .map(|line| serde_json::from_str(line).unwrap())
        .collect();
    assert_eq!(lines.len(), 5);
    assert_eq!(lines[0]["result"]["serverInfo"]["name"], "polv");
    assert!(lines[1]["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .any(|t| t["name"] == "workspace_create_board"));
    let search_result: Value =
        serde_json::from_str(lines[2]["result"]["content"][0]["text"].as_str().unwrap()).unwrap();
    assert!(search_result["ids"]
        .as_array()
        .unwrap()
        .iter()
        .any(|id| id == "rm-idempotency"));
    assert!(lines[3]["result"]["content"][0]["text"]
        .as_str()
        .unwrap()
        .contains("subcommands"));
    assert!(lines[4]["result"]["content"][0]["text"]
        .as_str()
        .unwrap()
        .contains("note-research"));

    // HTTP loopback
    let mut server = Command::new(env!("CARGO_BIN_EXE_polv"))
        .args([
            "--db",
            db.to_str().unwrap(),
            "serve",
            "--bind",
            "127.0.0.1:0",
        ])
        .env("POLV_OPENCODE_URL", "http://127.0.0.1:9")
        .env("POLV_OPENCODE_PASSWORD", "test")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let stderr = server.stderr.take().unwrap();
    let mut reader = BufReader::new(stderr);
    let mut line = String::new();
    reader.read_line(&mut line).unwrap();
    let addr = line
        .trim()
        .strip_prefix("polv serve em http://")
        .expect("linha de endereço do servidor")
        .to_string();
    let mut stream = TcpStream::connect(&addr).unwrap();
    stream
        .write_all(b"GET /health HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")
        .unwrap();
    let mut response = String::new();
    stream.read_to_string(&mut response).unwrap();
    assert!(response.contains(r#""ok":true"#), "{response}");
    drop(stream);
    let mut stream = TcpStream::connect(&addr).unwrap();
    let body = r#"{"query":"idempotência"}"#;
    write!(
        stream,
        "POST /command/workspace_search HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        body.len(),
        body
    )
    .unwrap();
    let mut response = String::new();
    stream.read_to_string(&mut response).unwrap();
    assert!(response.contains("rm-idempotency"), "{response}");
    let _ = server.kill();
    let _ = server.wait();
    let _ = reader;

    std::fs::remove_dir_all(dir).unwrap();
    let _ = Duration::from_millis(1);
}
