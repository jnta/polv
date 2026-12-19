use clap::{Parser, Subcommand};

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
        action: Option<TemplateAction>,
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
            eprintln!("{err}");
            1
        }
    };
    std::process::exit(code);
}

fn run(_cli: Cli) -> Result<(), String> {
    Err("CLI completa implementada na fatia S10.".into())
}
