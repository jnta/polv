use serde_json::{json, Value};
use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Output, Stdio};
use std::time::{SystemTime, UNIX_EPOCH};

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
    let mut cmd = Command::new(env!("CARGO_BIN_EXE_polv"));
    cmd.args(args)
        .env("POLV_DB", db)
        .env_remove("POLV_SESSION")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(session) = session {
        cmd.env("POLV_SESSION", session);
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
