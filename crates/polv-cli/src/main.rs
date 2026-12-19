use clap::{Parser, Subcommand};
use polv_core::{board_template, board_templates, validate_context_section};
use polv_store::{CliTask, Connection};
use serde_json::{json, Value};
use std::io::Read;
use std::path::Path;

const MAX_ATTACH_BYTES: u64 = 16 * 1024 * 1024;

#[derive(Parser)]
#[command(
    name = "polv",
    version,
    about = "Polv — CLI local para agentes e skills"
)]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Mostra o contexto da tarefa vinculada à sessão (POLV_SESSION)
    Context,
    /// Lê um lote JSON de seções da entrada padrão e grava atomicamente
    Apply,
    /// Anexa uma evidência a uma seção da tarefa ativa
    Attach { section: String, file: String },
    /// Lista evidências da tarefa ativa
    Evidence,
    /// Exporta a tarefa ativa e suas seções
    Export,
    /// Lista ou mostra templates iniciais
    Templates {
        #[command(subcommand)]
        action: TemplateAction,
    },
    /// Cria um workspace de demonstração com tarefa e sessão vinculadas
    Demo,
}

#[derive(Subcommand)]
enum TemplateAction {
    List,
    Show { id: String },
}

fn main() {
    let cli = Cli::parse();
    let code = match run(cli) {
        Ok(()) => 0,
        Err(err) => {
            eprintln!("{}", json!({"error": err}));
            1
        }
    };
    std::process::exit(code);
}

fn env_session() -> Result<String, String> {
    let session = std::env::var("POLV_SESSION").unwrap_or_default();
    if session.trim().is_empty() {
        return Err("Defina POLV_SESSION.".into());
    }
    Ok(session)
}

fn active_task(conn: &Connection, session: &str) -> Result<CliTask, String> {
    polv_store::cli_task(conn, session)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "Sessão sem tarefa vinculada.".to_string())
}

fn read_stdin() -> Result<String, String> {
    let mut input = String::new();
    std::io::stdin()
        .read_to_string(&mut input)
        .map_err(|e| e.to_string())?;
    Ok(input)
}

fn print_json(value: impl serde::Serialize) -> Result<(), String> {
    println!(
        "{}",
        serde_json::to_string(&value).map_err(|e| e.to_string())?
    );
    Ok(())
}

fn run_apply(conn: &mut Connection, session: &str, task: &CliTask) -> Result<(), String> {
    let raw = read_stdin()?;
    let payload: Value = serde_json::from_str(&raw).map_err(|e| format!("JSON inválido: {e}"))?;
    let obj = payload
        .as_object()
        .ok_or_else(|| "Seções inválidas. Consulte polv --help.".to_string())?;
    if let Some(batch_task) = obj.get("task") {
        let batch_obj = batch_task
            .as_object()
            .ok_or_else(|| "O lote pertence a outra tarefa.".to_string())?;
        let id = batch_obj.get("id").and_then(|v| v.as_str()).unwrap_or("");
        let project = batch_obj
            .get("project")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if id != task.id || project != task.project {
            return Err("O lote pertence a outra tarefa.".into());
        }
    }
    let list = obj
        .get("sections")
        .and_then(|v| v.as_array())
        .filter(|arr| !arr.is_empty() && arr.len() <= 100)
        .ok_or_else(|| "Seções inválidas. Consulte polv --help.".to_string())?;
    let mut sections = Vec::with_capacity(list.len());
    for value in list {
        sections.push(validate_context_section(value).map_err(|e| e.to_string())?);
    }
    let added = polv_store::cli_apply_sections(conn, session, task, &sections)
        .map_err(|e| e.to_string())?;
    print_json(json!({"task": task.id, "added": added}))
}

fn run_attach(
    conn: &mut Connection,
    session: &str,
    task: &CliTask,
    section: &str,
    file: &str,
) -> Result<(), String> {
    let metadata =
        std::fs::metadata(file).map_err(|_| "Arquivo de evidência não encontrado.".to_string())?;
    if !metadata.is_file() || metadata.len() > MAX_ATTACH_BYTES {
        return Err("A prova de conceito aceita arquivos regulares de até 16 MiB.".into());
    }
    let data = std::fs::read(file).map_err(|e| e.to_string())?;
    if data.len() as u64 > MAX_ATTACH_BYTES {
        return Err("A prova de conceito aceita arquivos regulares de até 16 MiB.".into());
    }
    let name = Path::new(file)
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "Arquivo inválido.".to_string())?
        .to_string();
    polv_store::cli_attach_evidence(conn, &task.id, section, &name, &data, session)
        .map_err(|e| e.to_string())?;
    print_json(json!({
        "task": task.id,
        "section": section,
        "name": name,
        "bytes": data.len(),
    }))
}

fn run(cli: Cli) -> Result<(), String> {
    match cli.command {
        Commands::Templates { action } => match action {
            TemplateAction::List => print_json(board_templates()),
            TemplateAction::Show { id } => {
                let template = board_template(&id).map_err(|e| e.to_string())?;
                print_json(template)
            }
        },
        Commands::Demo => {
            let session = env_session()?;
            let path = polv_store::default_db_path();
            if path.exists() {
                return Err("Use um caminho novo para a demonstração.".into());
            }
            let task = CliTask {
                id: "relatorios".into(),
                project: "Koreto".into(),
                title: "Exportação de relatórios".into(),
                goal: "Analisar os dados filtrados em outras ferramentas.".into(),
            };
            polv_store::cli_bind_task(&path, &session, &task).map_err(|e| e.to_string())?;
            polv_store::save_snapshot(&path, &polv_core::example_snapshot())
                .map_err(|e| e.to_string())?;
            print_json(task)
        }
        Commands::Context => {
            let session = env_session()?;
            let path = polv_store::default_db_path();
            let conn = polv_store::open(&path).map_err(|e| e.to_string())?;
            let task = active_task(&conn, &session)?;
            print_json(task)
        }
        Commands::Export => {
            let session = env_session()?;
            let path = polv_store::default_db_path();
            let conn = polv_store::open(&path).map_err(|e| e.to_string())?;
            let task = active_task(&conn, &session)?;
            let sections = polv_store::cli_sections(&conn, &task.id).map_err(|e| e.to_string())?;
            print_json(json!({"task": task, "sections": sections}))
        }
        Commands::Apply => {
            let session = env_session()?;
            let path = polv_store::default_db_path();
            let mut conn = polv_store::open(&path).map_err(|e| e.to_string())?;
            let task = active_task(&conn, &session)?;
            run_apply(&mut conn, &session, &task)
        }
        Commands::Attach { section, file } => {
            let session = env_session()?;
            let path = polv_store::default_db_path();
            let mut conn = polv_store::open(&path).map_err(|e| e.to_string())?;
            let task = active_task(&conn, &session)?;
            run_attach(&mut conn, &session, &task, &section, &file)
        }
        Commands::Evidence => {
            let session = env_session()?;
            let path = polv_store::default_db_path();
            let conn = polv_store::open(&path).map_err(|e| e.to_string())?;
            let task = active_task(&conn, &session)?;
            let rows = polv_store::cli_evidence(&conn, &task.id).map_err(|e| e.to_string())?;
            print_json(rows)
        }
    }
}
