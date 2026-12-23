pub mod cron;
pub mod files;
pub mod validator;

pub use files::*;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet, VecDeque};
use std::fs;
use std::path::{Component, Path, PathBuf};

pub const OFS_VERSION: &str = "0.2.0";
pub const MAX_FILE_BYTES: u64 = 1024 * 1024;
pub const MANIFEST_FILE: &str = "polv-factory.yaml";
pub const MANIFEST_SCHEMA_VERSION: u32 = 1;

#[derive(Debug, thiserror::Error)]
pub enum FactoryError {
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
    #[error("inválido: {0}")]
    Invalid(String),
    #[error("não encontrado: {0}")]
    NotFound(String),
}

pub type FactoryResult<T> = Result<T, FactoryError>;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Issue {
    pub severity: String,
    pub code: String,
    pub path: String,
    pub message: String,
    pub blocks_run: bool,
}

impl Issue {
    fn error(code: &str, path: impl Into<String>, message: impl Into<String>) -> Self {
        Issue {
            severity: "error".into(),
            code: code.into(),
            path: path.into(),
            message: message.into(),
            blocks_run: false,
        }
    }
    fn unsupported(path: impl Into<String>, message: impl Into<String>) -> Self {
        Issue {
            severity: "warning".into(),
            code: "unsupported".into(),
            path: path.into(),
            message: message.into(),
            blocks_run: true,
        }
    }
    fn non_blocking_unsupported(path: impl Into<String>, message: impl Into<String>) -> Self {
        Issue {
            severity: "warning".into(),
            code: "unsupported_non_blocking".into(),
            path: path.into(),
            message: message.into(),
            blocks_run: false,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct RunSupport {
    pub supported: bool,
    pub blockers: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FactoryInfo {
    pub name: String,
    pub description: Option<String>,
    pub schema_version: Option<String>,
    pub foreman: Option<String>,
    pub repositories: usize,
    #[serde(default)]
    pub config_hash: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct GateInfo {
    pub name: String,
    pub prompt: String,
    pub outputs: String,
    pub when: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TransitionInfo {
    pub to: String,
    pub when: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct StageInfo {
    pub name: String,
    pub display_name: Option<String>,
    pub description: Option<String>,
    pub worker: Option<String>,
    pub prompt_preview: String,
    pub prompt_file: Option<String>,
    pub inputs: Option<String>,
    pub outputs: Option<String>,
    pub gates: Vec<GateInfo>,
    pub transitions: Vec<TransitionInfo>,
    pub nested: bool,
    pub imported: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct GraphEdge {
    pub id: String,
    pub from: String,
    pub to: String,
    pub when: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct LineGraph {
    pub stages: Vec<StageInfo>,
    pub edges: Vec<GraphEdge>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WorkerInfo {
    pub name: String,
    pub role: String,
    pub description: Option<String>,
    pub model: Option<String>,
    pub harness: bool,
    pub runner: Option<String>,
    pub body_preview: String,
    pub spawnable_by: Option<Vec<String>>,
    pub extends: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct TriggerInfo {
    pub provider: String,
    pub event: String,
    pub filter: Option<Value>,
    pub cron: Option<String>,
    pub schedule_name: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AutomationInfo {
    pub name: String,
    pub display_name: Option<String>,
    pub enabled: bool,
    pub worker: Option<String>,
    pub stage: Option<String>,
    pub triggers: Vec<TriggerInfo>,
    pub body_preview: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct NamedSummary {
    pub name: String,
    pub description: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct LineView {
    pub id: String,
    pub name: String,
    pub path: String,
    pub valid: bool,
    pub diagnostics: Vec<Issue>,
    pub factory: FactoryInfo,
    pub graph: LineGraph,
    pub workers: Vec<WorkerInfo>,
    pub automations: Vec<AutomationInfo>,
    pub runners: Vec<NamedSummary>,
    pub webhooks: Vec<NamedSummary>,
    pub scorers: Vec<NamedSummary>,
    pub benchmarks: Vec<NamedSummary>,
    pub imports: Vec<String>,
    pub run_support: RunSupport,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FactoryView {
    pub name: String,
    pub path: String,
    pub kind: String,
    pub lines: Vec<LineView>,
    pub diagnostics: Vec<Issue>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct WorkerConfig {
    pub name: String,
    pub role: String,
    pub description: Option<String>,
    pub body: String,
    pub model: Option<String>,
    pub has_harness: bool,
    pub runner: Option<String>,
    pub extends: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TriggerConfig {
    pub provider: String,
    pub event: String,
    pub cron: Option<String>,
    pub schedule_name: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AutomationConfig {
    pub name: String,
    pub display_name: Option<String>,
    pub enabled: bool,
    pub worker: Option<String>,
    pub stage: Option<String>,
    pub triggers: Vec<TriggerConfig>,
    pub body: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct GateConfig {
    pub name: String,
    pub prompt: String,
    pub outputs: String,
    pub when: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TransitionRule {
    pub to: String,
    pub when: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub enum TransitionSpec {
    Unconditional(String),
    Conditional(Vec<TransitionRule>),
}

impl TransitionSpec {
    pub fn targets(&self) -> Vec<&str> {
        match self {
            TransitionSpec::Unconditional(to) => vec![to.as_str()],
            TransitionSpec::Conditional(rules) => rules.iter().map(|r| r.to.as_str()).collect(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StageConfig {
    pub name: String,
    pub worker: String,
    pub prompt: String,
    pub inputs: Option<String>,
    pub outputs: Option<String>,
    pub gates: Vec<GateConfig>,
    pub to: TransitionSpec,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BlueprintConfig {
    pub worker: String,
    pub start: TransitionSpec,
    pub stages: BTreeMap<String, StageConfig>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct LineConfig {
    pub root: PathBuf,
    pub factory_name: String,
    pub description: Option<String>,
    pub foreman: Option<String>,
    pub workers: BTreeMap<String, WorkerConfig>,
    pub automations: BTreeMap<String, AutomationConfig>,
    pub blueprint: Option<BlueprintConfig>,
}

impl LineConfig {
    pub fn blocker_messages(&self, issues: &[Issue]) -> Vec<String> {
        issues
            .iter()
            .filter(|i| i.blocks_run)
            .map(|i| format!("{}: {}", i.path, i.message))
            .collect()
    }
}

#[derive(Clone, Debug)]
pub struct LineData {
    pub view: LineView,
    pub config: LineConfig,
}

#[derive(Clone, Debug)]
struct ManifestLine {
    id: String,
    name: String,
    path: String,
}

pub fn parse_yaml(raw: &str) -> Result<Value, String> {
    let value: Value = serde_yaml::from_str(raw).map_err(|e| e.to_string())?;
    Ok(value)
}

fn rel_components_have_symlink(root: &Path, rel: &str) -> bool {
    if !clean_rel_path(rel) {
        return true;
    }
    let mut current = root.to_path_buf();
    for segment in rel.split('/') {
        if segment.is_empty() || segment == "." {
            continue;
        }
        current.push(segment);
        match fs::symlink_metadata(&current) {
            Ok(meta) if meta.file_type().is_symlink() => return true,
            Ok(_) => {}
            Err(_) => return false,
        }
    }
    false
}

fn read_text_checked(root: &Path, rel: &str, diagnostics: &mut Vec<Issue>) -> Option<String> {
    if rel_components_have_symlink(root, rel) {
        diagnostics.push(Issue::error(
            "symlink",
            rel,
            "links simbólicos não são seguidos ao ler uma Factory OFS",
        ));
        return None;
    }
    let path = root.join(rel);
    let meta = match fs::symlink_metadata(&path) {
        Ok(m) => m,
        Err(_) => return None,
    };
    if meta.file_type().is_symlink() {
        diagnostics.push(Issue::error(
            "symlink",
            rel,
            "links simbólicos não são seguidos ao ler uma Factory OFS",
        ));
        return None;
    }
    if !meta.is_file() {
        return None;
    }
    if meta.len() > MAX_FILE_BYTES {
        diagnostics.push(Issue::error(
            "too_large",
            rel,
            "arquivo OFS maior que 1 MiB",
        ));
        return None;
    }
    match fs::read_to_string(&path) {
        Ok(text) => Some(text),
        Err(err) => {
            diagnostics.push(Issue::error(
                "io",
                rel,
                format!("não foi possível ler: {err}"),
            ));
            None
        }
    }
}

fn split_frontmatter(
    raw: &str,
    rel: &str,
    diagnostics: &mut Vec<Issue>,
) -> Option<(Value, String)> {
    let normalized = raw.replace("\r\n", "\n");
    let mut lines = normalized.lines();
    if lines.next().map(str::trim) != Some("---") {
        diagnostics.push(Issue::error(
            "frontmatter",
            rel,
            "arquivo Markdown deve começar com frontmatter YAML entre cercas ---",
        ));
        return None;
    }
    let mut yaml_lines: Vec<&str> = Vec::new();
    let mut rest_lines: Vec<&str> = Vec::new();
    let mut closed = false;
    for line in lines {
        if !closed && line.trim() == "---" {
            closed = true;
            continue;
        }
        if closed {
            rest_lines.push(line);
        } else {
            yaml_lines.push(line);
        }
    }
    if !closed {
        diagnostics.push(Issue::error(
            "frontmatter",
            rel,
            "frontmatter sem cerca de fechamento ---",
        ));
        return None;
    }
    let yaml_raw = yaml_lines.join("\n");
    match parse_yaml(&yaml_raw) {
        Ok(value) => Some((value, rest_lines.join("\n").trim().to_string())),
        Err(err) => {
            diagnostics.push(Issue::error(
                "yaml",
                rel,
                format!("frontmatter YAML inválido: {err}"),
            ));
            None
        }
    }
}

fn schema_validate(schema: &'static str, value: &Value, rel: &str, diagnostics: &mut Vec<Issue>) {
    for (path, message) in validator::validate(schema, value) {
        diagnostics.push(Issue::error("schema", format!("{rel}{path}"), message));
    }
}

fn clean_rel_path(rel: &str) -> bool {
    if rel.trim().is_empty() || Path::new(rel).is_absolute() {
        return false;
    }
    Path::new(rel)
        .components()
        .all(|c| matches!(c, Component::Normal(_) | Component::CurDir))
}

fn resolve_inside_root(root: &Path, rel: &str) -> Option<PathBuf> {
    if !clean_rel_path(rel) || rel_components_have_symlink(root, rel) {
        return None;
    }
    let path = root.join(rel);
    let meta = fs::symlink_metadata(&path).ok()?;
    if meta.file_type().is_symlink() || !meta.is_file() || meta.len() > MAX_FILE_BYTES {
        return None;
    }
    let canonical_root = fs::canonicalize(root).ok()?;
    let canonical_path = fs::canonicalize(&path).ok()?;
    if !canonical_path.starts_with(&canonical_root) {
        return None;
    }
    Some(path)
}

fn list_dir_entries(
    dir: &Path,
    rel: &str,
    diagnostics: &mut Vec<Issue>,
) -> Vec<(String, PathBuf, fs::FileType)> {
    let mut out = Vec::new();
    let Ok(read) = fs::read_dir(dir) else {
        return out;
    };
    for entry in read.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let path = entry.path();
        let entry_rel = format!("{rel}/{name}");
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.file_type().is_symlink() {
            diagnostics.push(Issue::error(
                "symlink",
                entry_rel,
                "links simbólicos não são seguidos ao ler uma Factory OFS",
            ));
            continue;
        }
        out.push((name, path, meta.file_type()));
    }
    out.sort_by(|a, b| a.0.cmp(&b.0));
    out
}

fn str_field(value: &Value, key: &str) -> Option<String> {
    value
        .get(key)
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

fn non_empty_array(value: &Value, key: &str) -> bool {
    value
        .get(key)
        .and_then(|v| v.as_array())
        .map(|a| !a.is_empty())
        .unwrap_or(false)
}

fn non_empty_object(value: &Value, key: &str) -> bool {
    value
        .get(key)
        .and_then(|v| v.as_object())
        .map(|o| !o.is_empty())
        .unwrap_or(false)
}

fn preview(text: &str, limit: usize) -> String {
    let clean = text.trim();
    let mut out: String = clean.chars().take(limit).collect();
    if clean.chars().count() > limit {
        out.push('…');
    }
    out
}

fn validate_stage_name(name: &str) -> Option<String> {
    if name.trim().is_empty() || name.contains('/') {
        return Some("nome de estágio inválido".into());
    }
    if matches!(name, "start" | "end" | "foreman") {
        return Some("nome de estágio reservado (start, end, foreman)".into());
    }
    None
}

fn parse_transitions(
    value: &Value,
    path: &str,
    diagnostics: &mut Vec<Issue>,
) -> Option<TransitionSpec> {
    match value {
        Value::String(s) if !s.trim().is_empty() => Some(TransitionSpec::Unconditional(s.clone())),
        Value::Array(items) if !items.is_empty() => {
            let mut rules = Vec::new();
            for (i, item) in items.iter().enumerate() {
                let to = item.get("stage").and_then(|v| v.as_str());
                let when = item.get("when").and_then(|v| v.as_str());
                match (to, when) {
                    (Some(to), Some(when)) => rules.push(TransitionRule {
                        to: to.to_string(),
                        when: when.to_string(),
                    }),
                    _ => diagnostics.push(Issue::error(
                        "transition",
                        format!("{path}[{i}]"),
                        "transição condicional exige stage e when",
                    )),
                }
            }
            Some(TransitionSpec::Conditional(rules))
        }
        _ => {
            diagnostics.push(Issue::error(
                "transition",
                path,
                "transições devem ser um estágio ou lista não vazia de {stage, when}",
            ));
            None
        }
    }
}

fn transition_infos(spec: &TransitionSpec) -> Vec<TransitionInfo> {
    match spec {
        TransitionSpec::Unconditional(to) => vec![TransitionInfo {
            to: to.clone(),
            when: None,
        }],
        TransitionSpec::Conditional(rules) => rules
            .iter()
            .map(|r| TransitionInfo {
                to: r.to.clone(),
                when: Some(r.when.clone()),
            })
            .collect(),
    }
}

fn shared_ref_like(raw: &str) -> bool {
    raw.contains('/')
        && !raw.contains('\\')
        && (raw.starts_with("warp/") || raw.matches('/').count() == 1)
}

struct LineLoader {
    root: PathBuf,
    line_id: String,
    factory_name: String,
    description: Option<String>,
    schema_version: Option<String>,
    repositories: usize,
    stages_config: Option<BlueprintConfig>,
    diagnostics: Vec<Issue>,
    workers: BTreeMap<String, WorkerConfig>,
    automations: BTreeMap<String, AutomationConfig>,
    workers_shared: bool,
    graph: LineGraph,
    workers_info: Vec<WorkerInfo>,
    automations_info: Vec<AutomationInfo>,
    runners: BTreeMap<String, NamedSummary>,
    webhooks: Vec<NamedSummary>,
    scorers: Vec<NamedSummary>,
    benchmarks: Vec<NamedSummary>,
    imports: Vec<String>,
}

pub fn default_factories_root() -> PathBuf {
    if let Ok(path) = std::env::var("POLV_FACTORIES_ROOT") {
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
    base.join("polv").join("factories")
}

pub fn slugify(name: &str) -> String {
    let mut out = String::new();
    let mut last_dash = false;
    for ch in name.trim().to_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
            last_dash = false;
        } else if !last_dash && !out.is_empty() {
            out.push('-');
            last_dash = true;
        }
    }
    let clean = out.trim_matches('-').to_string();
    if clean.is_empty() {
        "factory".into()
    } else {
        clean.chars().take(48).collect()
    }
}

fn unique_component(base: &str, exists: impl Fn(&str) -> bool) -> String {
    let mut candidate = base.to_string();
    let mut n = 2;
    while exists(&candidate) {
        candidate = format!("{base}-{n}");
        n += 1;
    }
    candidate
}

/// Cria uma Fábrica multi-linha nova sob a pasta padrão, com uma linha OFS mínima válida.
pub fn create_factory(name: &str) -> FactoryResult<PathBuf> {
    create_factory_in(&default_factories_root(), name)
}

pub fn create_factory_in(root_base: &Path, name: &str) -> FactoryResult<PathBuf> {
    let clean = name.trim();
    if clean.is_empty() {
        return Err(FactoryError::Invalid("dê um nome à fábrica".into()));
    }
    fs::create_dir_all(root_base)?;
    let slug_base = slugify(clean);
    let slug = unique_component(&slug_base, |c| root_base.join(c).exists());
    let root = root_base.join(&slug);
    fs::create_dir_all(
        root.join("lines")
            .join(&slug)
            .join("workers")
            .join("foreman"),
    )?;
    let line_name = format!("{clean} — Linha principal");
    let manifest = format!(
        "schemaVersion: {MANIFEST_SCHEMA_VERSION}\nname: {}\nlines:\n  - id: {slug}\n    name: {}\n    path: lines/{slug}\n",
        yaml_quote(clean),
        yaml_quote(&line_name)
    );
    fs::write(root.join(MANIFEST_FILE), manifest)?;
    let factory_yaml = format!(
        "schemaVersion: \"{OFS_VERSION}\"\nname: {}\ndescription: Linha de produção criada pela Polv.\nrepositories: []\nworkerDefaults: {{}}\nblueprint:\n  worker: foreman\n  start:\n    to: build\n  stages:\n    build:\n      displayName: Construir\n      description: Execute a solicitação recebida e entregue o resultado.\n      worker: foreman\n      prompt: |\n        Execute a solicitação recebida, registre o resultado final e encerre com um resumo objetivo.\n      to: end\n",
        yaml_quote(&line_name)
    );
    let line_root = root.join("lines").join(&slug);
    fs::write(line_root.join("factory.yaml"), factory_yaml)?;
    let worker_md = "---\nworkerRole: foreman\ndescription: Coordena a linha de produção\n---\nVocê é o foreman desta linha de produção. Receba a solicitação, execute ou delegue o trabalho e produza um resultado final claro.\n";
    fs::write(
        line_root.join("workers").join("foreman").join("worker.md"),
        worker_md,
    )?;
    Ok(root)
}

fn yaml_quote(raw: &str) -> String {
    serde_json::to_string(raw).unwrap_or_else(|_| "\"\"".into())
}

/// Inspeciona uma fábrica (pasta com manifesto ou diretório OFS avulso).
pub fn inspect_factory(root: &Path) -> FactoryResult<FactoryView> {
    let meta = fs::symlink_metadata(root)?;
    if meta.file_type().is_symlink() || !meta.is_dir() {
        return Err(FactoryError::Invalid(
            "o caminho da fábrica deve ser um diretório real".into(),
        ));
    }
    let root = fs::canonicalize(root)?;
    let mut diagnostics = Vec::new();
    let manifest_path = root.join(MANIFEST_FILE);
    let mut lines: Vec<(ManifestLine, PathBuf)> = Vec::new();
    let mut name = root
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "Fábrica".into());
    let mut kind = "single".to_string();

    if manifest_path.exists() {
        kind = "manifest".into();
        match read_text_checked(&root, MANIFEST_FILE, &mut diagnostics) {
            Some(raw) => match parse_yaml(&raw) {
                Ok(value) => {
                    if let Some(n) = str_field(&value, "name") {
                        name = n;
                    }
                    let schema_ok = value
                        .get("schemaVersion")
                        .and_then(|v| v.as_u64())
                        .map(|v| v == MANIFEST_SCHEMA_VERSION as u64)
                        .unwrap_or(false);
                    if !schema_ok {
                        diagnostics.push(Issue::error(
                            "manifest",
                            MANIFEST_FILE,
                            format!("schemaVersion deve ser {MANIFEST_SCHEMA_VERSION}"),
                        ));
                    }
                    if str_field(&value, "name").is_none() {
                        diagnostics.push(Issue::error(
                            "manifest",
                            MANIFEST_FILE,
                            "campo name é obrigatório",
                        ));
                    }
                    let mut ids = BTreeSet::new();
                    let mut seen_paths = BTreeSet::new();
                    if let Some(arr) = value.get("lines").and_then(|v| v.as_array()) {
                        for (i, item) in arr.iter().enumerate() {
                            let id = str_field(item, "id");
                            let line_name = str_field(item, "name");
                            let rel = str_field(item, "path");
                            let path_label = format!("{MANIFEST_FILE}#/lines/{i}");
                            let (Some(id), Some(line_name), Some(rel)) = (id, line_name, rel)
                            else {
                                diagnostics.push(Issue::error(
                                    "manifest",
                                    &path_label,
                                    "cada linha exige id, name e path",
                                ));
                                continue;
                            };
                            if !ids.insert(id.clone()) {
                                diagnostics.push(Issue::error(
                                    "manifest",
                                    &path_label,
                                    format!("id de linha duplicado: {id}"),
                                ));
                            }
                            if !clean_rel_path(&rel)
                                || rel == "."
                                || rel_components_have_symlink(&root, &rel)
                            {
                                diagnostics.push(Issue::error(
                                    "symlink",
                                    &path_label,
                                    if rel_components_have_symlink(&root, &rel) {
                                        "path de linha contém link simbólico"
                                    } else {
                                        "path de linha deve ser relativo, seguro e único"
                                    },
                                ));
                                continue;
                            }
                            if !seen_paths.insert(rel.clone()) {
                                diagnostics.push(Issue::error(
                                    "manifest",
                                    &path_label,
                                    "path de linha deve ser relativo, seguro e único",
                                ));
                                continue;
                            }
                            let line_root_candidate = root.join(&rel);
                            if let Ok(canonical_line) = fs::canonicalize(&line_root_candidate) {
                                if !canonical_line.starts_with(&root) {
                                    diagnostics.push(Issue::error(
                                        "path_not_allowed",
                                        &path_label,
                                        "path de linha resolve fora da raiz da fábrica",
                                    ));
                                    continue;
                                }
                            }
                            lines.push((
                                ManifestLine {
                                    id,
                                    name: line_name,
                                    path: rel,
                                },
                                root.clone(),
                            ));
                        }
                    } else {
                        diagnostics.push(Issue::error(
                            "manifest",
                            MANIFEST_FILE,
                            "campo lines é obrigatório",
                        ));
                    }
                    if lines.is_empty() {
                        diagnostics.push(Issue::error(
                            "manifest",
                            MANIFEST_FILE,
                            "a fábrica precisa de ao menos uma linha",
                        ));
                    }
                }
                Err(err) => diagnostics.push(Issue::error(
                    "yaml",
                    MANIFEST_FILE,
                    format!("YAML inválido: {err}"),
                )),
            },
            None => diagnostics.push(Issue::error(
                "manifest",
                MANIFEST_FILE,
                "manifesto ilegível",
            )),
        }
    } else if !root.join("factory.yaml").exists() {
        return Err(FactoryError::Invalid(format!(
            "nenhum {MANIFEST_FILE} ou factory.yaml encontrado em {}",
            root.display()
        )));
    }

    let mut line_views = Vec::new();
    if kind == "single" {
        let mut data = inspect_line_at(&root, "default");
        if name
            == root
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default()
        {
            name = data.view.factory.name.clone();
        }
        data.view.path = ".".into();
        line_views.push(data.view);
    } else {
        for (manifest_line, _) in lines {
            let line_root = root.join(&manifest_line.path);
            let mut data = inspect_line_at(&line_root, &manifest_line.id);
            data.view.name = manifest_line.name;
            data.view.path = manifest_line.path;
            line_views.push(data.view);
        }
    }
    let name = if name.trim().is_empty() {
        "Fábrica".into()
    } else {
        name
    };
    Ok(FactoryView {
        name,
        path: root.to_string_lossy().to_string(),
        kind,
        lines: line_views,
        diagnostics,
    })
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Decision {
    pub next: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

fn json_object_candidates(text: &str) -> Vec<Value> {
    let chars: Vec<char> = text.chars().collect();
    let mut out = Vec::new();
    for start in 0..chars.len() {
        if chars[start] != '{' {
            continue;
        }
        let mut depth = 0usize;
        let mut in_string = false;
        let mut escaped = false;
        for end in start..chars.len() {
            let ch = chars[end];
            if in_string {
                if escaped {
                    escaped = false;
                } else if ch == '\\' {
                    escaped = true;
                } else if ch == '"' {
                    in_string = false;
                }
                continue;
            }
            match ch {
                '"' => in_string = true,
                '{' => depth += 1,
                '}' => {
                    depth = depth.saturating_sub(1);
                    if depth == 0 {
                        let candidate: String = chars[start..=end].iter().collect();
                        if let Ok(value) = serde_json::from_str::<Value>(&candidate) {
                            if value.is_object() {
                                out.push(value);
                            }
                        }
                        break;
                    }
                }
                _ => {}
            }
        }
    }
    out
}

/// Extrai a decisão estruturada de transição da resposta de um worker.
/// Aceita apenas JSON válido com `next` presente na allowlist.
pub fn parse_decision(text: &str, allowed: &[String]) -> Result<Decision, String> {
    let candidates = json_object_candidates(text);
    let mut last_rejected: Option<String> = None;
    for value in candidates.into_iter().rev() {
        let Some(next) = value.get("next").and_then(|v| v.as_str()) else {
            continue;
        };
        let next = next.trim();
        if next.is_empty() {
            last_rejected = Some("campo next vazio".into());
            continue;
        }
        if !allowed.iter().any(|a| a == next) {
            last_rejected = Some(format!(
                "destino '{next}' não permitido (opções: {})",
                allowed.join(", ")
            ));
            continue;
        }
        let reason = value
            .get("reason")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        return Ok(Decision {
            next: next.to_string(),
            reason,
        });
    }
    Err(last_rejected
        .unwrap_or_else(|| "resposta não contém um objeto JSON com o campo next".into()))
}

/// Monta o prompt inicial de um worker de acordo com a sessão (primeira mensagem ou continuação).
pub fn worker_prompt(worker: &WorkerConfig, first_message: bool, task_text: &str) -> String {
    if first_message {
        format!(
            "Você está atuando como o worker '{}' da fábrica. Siga estas instruções do worker:\n\n{}\n\n---\n\n{}",
            worker.name,
            worker.body.trim(),
            task_text.trim()
        )
    } else {
        task_text.trim().to_string()
    }
}

pub fn config_hash_and_snapshot(config: &LineConfig) -> Result<(String, String), String> {
    let value = serde_json::to_value(config).map_err(|e| e.to_string())?;
    let raw = serde_json::to_string(&value).map_err(|e| e.to_string())?;
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in raw.as_bytes() {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    Ok((format!("{hash:016x}"), raw))
}

pub fn line_config_from_snapshot(raw: &str) -> Result<LineConfig, String> {
    serde_json::from_str::<LineConfig>(raw).map_err(|e| e.to_string())
}

struct LoadedLine {
    view: LineView,
    config: LineConfig,
}

fn inspect_line_at(root: &Path, line_id: &str) -> LoadedLine {
    let loader = LineLoader::load(root, line_id);
    loader.finish()
}

/// Inspeciona uma linha (diretório raiz de uma Factory OFS).
pub fn load_line(root: &Path) -> LineData {
    let loaded = inspect_line_at(root, "default");
    LineData {
        view: loaded.view,
        config: loaded.config,
    }
}

impl LineLoader {
    fn load(root: &Path, line_id: &str) -> Self {
        let folder_name = root
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "Linha".into());
        let mut loader = LineLoader {
            root: root.to_path_buf(),
            line_id: line_id.to_string(),
            factory_name: folder_name,
            description: None,
            schema_version: None,
            repositories: 0,
            stages_config: None,
            diagnostics: Vec::new(),
            workers: BTreeMap::new(),
            automations: BTreeMap::new(),
            workers_shared: false,
            graph: LineGraph::default(),
            workers_info: Vec::new(),
            automations_info: Vec::new(),
            runners: BTreeMap::new(),
            webhooks: Vec::new(),
            scorers: Vec::new(),
            benchmarks: Vec::new(),
            imports: Vec::new(),
        };
        loader.load_all();
        loader
    }

    fn known_dir(&mut self, rel: &str) -> Option<PathBuf> {
        let path = self.root.join(rel);
        match fs::symlink_metadata(&path) {
            Ok(meta) if meta.file_type().is_symlink() => {
                self.diagnostics.push(Issue::error(
                    "symlink",
                    rel,
                    "links simbólicos não são permitidos em diretórios OFS",
                ));
                None
            }
            Ok(meta) if meta.is_dir() => Some(path),
            _ => None,
        }
    }

    fn load_all(&mut self) {
        match fs::symlink_metadata(&self.root) {
            Ok(meta) if meta.file_type().is_symlink() => {
                self.diagnostics.push(Issue::error(
                    "symlink",
                    "factory.yaml",
                    "a raiz da linha não pode ser um link simbólico",
                ));
                return;
            }
            Ok(meta) if meta.is_dir() => {}
            _ => {
                self.diagnostics.push(Issue::error(
                    "not_found",
                    "factory.yaml",
                    format!("diretório da linha não encontrado: {}", self.root.display()),
                ));
                return;
            }
        }
        let Some(raw) = read_text_checked(&self.root, "factory.yaml", &mut self.diagnostics) else {
            self.diagnostics.push(Issue::error(
                "missing_factory",
                "factory.yaml",
                "factory.yaml é obrigatório na raiz da Factory OFS",
            ));
            return;
        };
        let factory = match parse_yaml(&raw) {
            Ok(v) => v,
            Err(err) => {
                self.diagnostics.push(Issue::error(
                    "yaml",
                    "factory.yaml",
                    format!("YAML inválido: {err}"),
                ));
                return;
            }
        };
        if !factory.is_object() {
            self.diagnostics.push(Issue::error(
                "schema",
                "factory.yaml",
                "factory.yaml deve ser um objeto YAML",
            ));
            return;
        }
        schema_validate("factory", &factory, "factory.yaml", &mut self.diagnostics);
        if let Some(name) = str_field(&factory, "name") {
            self.factory_name = name;
        }
        self.description = str_field(&factory, "description");
        self.schema_version = factory
            .get("schemaVersion")
            .and_then(|v| v.as_str())
            .map(str::to_string);
        self.repositories = factory
            .get("repositories")
            .and_then(|v| v.as_array())
            .map(|a| a.len())
            .unwrap_or(0);
        self.validate_factory_fields(&factory);
        self.load_workers();
        self.load_runners();
        self.load_automations();
        self.load_webhooks();
        self.load_scorers();
        self.load_benchmarks();
        self.load_imports_and_settings();
        self.load_blueprint(&factory);
        self.validate_cross_references(&factory);
    }

    fn validate_factory_fields(&mut self, factory: &Value) {
        if non_empty_array(factory, "repositories") {
            self.diagnostics.push(Issue::unsupported(
                "factory.yaml.repositories",
                "checkout de repositórios não é preparado localmente; use repositories vazio para rodar localmente",
            ));
        }
        if factory.get("extends").is_some() {
            self.diagnostics.push(Issue::unsupported(
                "factory.yaml.extends",
                "extends de settings compartilhados não é resolvido localmente",
            ));
        }
        if non_empty_array(factory, "hooks") {
            self.diagnostics.push(Issue::unsupported(
                "factory.yaml.hooks",
                "hooks não são suportados localmente",
            ));
        }
        if non_empty_object(factory, "mcpServers") {
            self.diagnostics.push(Issue::unsupported(
                "factory.yaml.mcpServers",
                "servidores MCP não são suportados localmente",
            ));
        }
        if non_empty_array(factory, "secrets") {
            self.diagnostics.push(Issue::unsupported(
                "factory.yaml.secrets",
                "secrets não são fornecidos pelo runtime local",
            ));
        }
        if let Some(policy) = factory.get("networkPolicy") {
            if !policy.is_null() {
                self.diagnostics.push(Issue::unsupported(
                    "factory.yaml.networkPolicy",
                    "networkPolicy não é aplicada pelo runtime local",
                ));
            }
        }
        if non_empty_object(factory, "cloudProviders") {
            self.diagnostics.push(Issue::unsupported(
                "factory.yaml.cloudProviders",
                "cloudProviders não são suportados localmente",
            ));
        }
        if non_empty_array(factory, "integrations") {
            self.diagnostics.push(Issue::unsupported(
                "factory.yaml.integrations",
                "integrações externas não são suportadas localmente",
            ));
        }
        if let Some(defaults) = factory.get("workerDefaults").and_then(|v| v.as_object()) {
            if defaults
                .get("hooks")
                .and_then(|v| v.as_array())
                .map(|a| !a.is_empty())
                .unwrap_or(false)
            {
                self.diagnostics.push(Issue::unsupported(
                    "factory.yaml.workerDefaults.hooks",
                    "hooks não são suportados localmente",
                ));
            }
            if defaults
                .get("mcpServers")
                .and_then(|v| v.as_object())
                .map(|o| !o.is_empty())
                .unwrap_or(false)
            {
                self.diagnostics.push(Issue::unsupported(
                    "factory.yaml.workerDefaults.mcpServers",
                    "servidores MCP não são suportados localmente",
                ));
            }
            if defaults
                .get("secrets")
                .and_then(|v| v.as_array())
                .map(|a| !a.is_empty())
                .unwrap_or(false)
            {
                self.diagnostics.push(Issue::unsupported(
                    "factory.yaml.workerDefaults.secrets",
                    "secrets não são fornecidos pelo runtime local",
                ));
            }
            if defaults.get("runner").and_then(|v| v.as_str()).is_some() {
                self.diagnostics.push(Issue::unsupported(
                    "factory.yaml.workerDefaults.runner",
                    "runners declarativos não são suportados localmente",
                ));
            }
            if defaults.get("harness").is_some() {
                self.diagnostics.push(Issue::unsupported(
                    "factory.yaml.workerDefaults.harness",
                    "harness explícito não é suportado localmente; use model provider/model ou omita",
                ));
            }
        }
        if let Some(defaults) = factory.get("scorerDefaults") {
            if defaults.get("model").is_some()
                || defaults.get("runner").is_some()
                || defaults
                    .get("secrets")
                    .and_then(|v| v.as_array())
                    .map(|a| !a.is_empty())
                    .unwrap_or(false)
                || defaults
                    .get("mcpServers")
                    .and_then(|v| v.as_object())
                    .map(|o| !o.is_empty())
                    .unwrap_or(false)
            {
                self.diagnostics.push(Issue::non_blocking_unsupported(
                    "factory.yaml.scorerDefaults",
                    "avaliação automática por scorers ainda não é executada localmente",
                ));
            }
        }
    }

    fn has_prompt_dir(&mut self, rel: &str, label: &str) {
        let dir = self.root.join(rel);
        if let Ok(meta) = fs::symlink_metadata(&dir) {
            if meta.file_type().is_symlink() {
                self.diagnostics.push(Issue::error(
                    "symlink",
                    rel,
                    "links simbólicos não são permitidos em diretórios OFS",
                ));
                return;
            }
        }
        if dir.is_dir() {
            let has_any = fs::read_dir(&dir)
                .ok()
                .map(|mut it| it.next().is_some())
                .unwrap_or(false);
            if has_any {
                self.diagnostics.push(Issue::unsupported(
                    rel,
                    format!("{label} não são carregadas pelo runtime local"),
                ));
            }
        }
    }

    fn load_workers(&mut self) {
        self.has_prompt_dir("skills", "skills");
        let Some(workers_dir) = self.known_dir("workers") else {
            return;
        };
        for (name, _dir, ft) in list_dir_entries(&workers_dir, "workers", &mut self.diagnostics) {
            if !ft.is_dir() {
                continue;
            }
            let rel = format!("workers/{name}/worker.md");
            let Some(raw) = read_text_checked(&self.root, &rel, &mut self.diagnostics) else {
                self.diagnostics
                    .push(Issue::error("missing_worker", rel, "worker sem worker.md"));
                continue;
            };
            let Some((fm, body)) = split_frontmatter(&raw, &rel, &mut self.diagnostics) else {
                continue;
            };
            if !fm.is_object() {
                self.diagnostics.push(Issue::error(
                    "schema",
                    rel.clone(),
                    "frontmatter deve ser um objeto YAML",
                ));
                continue;
            }
            schema_validate("worker", &fm, &rel, &mut self.diagnostics);
            let role = fm
                .get("workerRole")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "custom".into());
            let extends = fm.get("extends").is_some();
            if extends {
                self.workers_shared = true;
                self.diagnostics.push(Issue::unsupported(
                    format!("{rel}.extends"),
                    "worker compartilhado não é resolvido localmente",
                ));
            }
            if fm.get("params").is_some() && extends {
                self.diagnostics.push(Issue::unsupported(
                    format!("{rel}.params"),
                    "params de worker compartilhado não são suportados localmente",
                ));
            }
            if role == "foreman" && !extends && body.trim().is_empty() {
                self.diagnostics.push(Issue::error(
                    "missing_prompt",
                    rel.clone(),
                    "worker sem prompt (corpo Markdown vazio)",
                ));
            }
            let model = fm
                .get("model")
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string);
            let has_harness = fm.get("harness").is_some();
            if has_harness {
                self.diagnostics.push(Issue::unsupported(
                    format!("{rel}.harness"),
                    "harness explícito não é suportado localmente; use model provider/model ou omita",
                ));
            }
            if let Some(model) = &model {
                if !model.contains('/') {
                    self.diagnostics.push(Issue::unsupported(
                        format!("{rel}.model"),
                        "model local deve estar no formato provider/model",
                    ));
                }
            }
            if non_empty_array(&fm, "secrets") {
                self.diagnostics.push(Issue::unsupported(
                    format!("{rel}.secrets"),
                    "secrets não são fornecidos pelo runtime local",
                ));
            }
            if non_empty_object(&fm, "mcpServers") {
                self.diagnostics.push(Issue::unsupported(
                    format!("{rel}.mcpServers"),
                    "servidores MCP não são suportados localmente",
                ));
            }
            if non_empty_array(&fm, "hooks") {
                self.diagnostics.push(Issue::unsupported(
                    format!("{rel}.hooks"),
                    "hooks não são suportados localmente",
                ));
            }
            if fm
                .get("networkPolicy")
                .map(|v| !v.is_null())
                .unwrap_or(false)
            {
                self.diagnostics.push(Issue::unsupported(
                    format!("{rel}.networkPolicy"),
                    "networkPolicy não é aplicada pelo runtime local",
                ));
            }
            if non_empty_array(&fm, "requiredRepos") {
                self.diagnostics.push(Issue::unsupported(
                    format!("{rel}.requiredRepos"),
                    "checkout de repositórios não é preparado localmente",
                ));
            }
            let runner = fm
                .get("runner")
                .and_then(|v| v.as_str())
                .map(str::to_string);
            if let Some(r) = &runner {
                self.diagnostics.push(Issue::unsupported(
                    format!("{rel}.runner"),
                    format!("runner '{r}' não é suportado localmente"),
                ));
            }
            self.has_prompt_dir(&format!("workers/{name}/skills"), "skills de worker");
            let spawnable_by = fm.get("spawnableBy").and_then(|v| v.as_array()).map(|arr| {
                arr.iter()
                    .filter_map(|v| v.as_str().map(str::to_string))
                    .collect::<Vec<_>>()
            });
            let description = str_field(&fm, "description");
            self.workers.insert(
                name.clone(),
                WorkerConfig {
                    name: name.clone(),
                    role: role.clone(),
                    description: description.clone(),
                    body,
                    model,
                    has_harness,
                    runner,
                    extends,
                },
            );
            self.workers_info.push(WorkerInfo {
                name: name.clone(),
                role,
                description,
                model: fm.get("model").and_then(|v| v.as_str()).map(str::to_string),
                harness: has_harness,
                runner: fm
                    .get("runner")
                    .and_then(|v| v.as_str())
                    .map(str::to_string),
                body_preview: preview(&self.workers[&name].body, 160),
                spawnable_by,
                extends,
            });
        }
    }

    fn load_runners(&mut self) {
        let Some(dir) = self.known_dir("runners") else {
            return;
        };
        for (name, _path, ft) in list_dir_entries(&dir, "runners", &mut self.diagnostics) {
            if !ft.is_file() || !name.ends_with(".yaml") {
                continue;
            }
            let runner_name = name.trim_end_matches(".yaml").to_string();
            let rel = format!("runners/{name}");
            let Some(raw) = read_text_checked(&self.root, &rel, &mut self.diagnostics) else {
                continue;
            };
            match parse_yaml(&raw) {
                Ok(value) => {
                    schema_validate("runner", &value, &rel, &mut self.diagnostics);
                    self.runners.insert(
                        runner_name.clone(),
                        NamedSummary {
                            name: runner_name,
                            description: str_field(&value, "description"),
                        },
                    );
                }
                Err(err) => self.diagnostics.push(Issue::error(
                    "yaml",
                    rel,
                    format!("YAML inválido: {err}"),
                )),
            }
        }
    }

    fn load_automations(&mut self) {
        let Some(dir) = self.known_dir("automations") else {
            return;
        };
        for (name, _path, ft) in list_dir_entries(&dir, "automations", &mut self.diagnostics) {
            if !ft.is_dir() {
                continue;
            }
            let rel = format!("automations/{name}/automation.md");
            let Some(raw) = read_text_checked(&self.root, &rel, &mut self.diagnostics) else {
                self.diagnostics.push(Issue::error(
                    "missing_automation",
                    rel,
                    "automação sem automation.md",
                ));
                continue;
            };
            let Some((fm, body)) = split_frontmatter(&raw, &rel, &mut self.diagnostics) else {
                continue;
            };
            if !fm.is_object() {
                self.diagnostics.push(Issue::error(
                    "schema",
                    rel,
                    "frontmatter deve ser um objeto YAML",
                ));
                continue;
            }
            schema_validate("automation", &fm, &rel, &mut self.diagnostics);
            if fm.get("extends").is_some() {
                self.diagnostics.push(Issue::unsupported(
                    format!("{rel}.extends"),
                    "automação compartilhada não é resolvida localmente",
                ));
            }
            if body.trim().is_empty() && fm.get("extends").is_none() {
                self.diagnostics.push(Issue::error(
                    "missing_prompt",
                    rel.clone(),
                    "automação sem prompt (corpo Markdown vazio)",
                ));
            }
            let enabled = fm.get("enabled").and_then(|v| v.as_bool()).unwrap_or(true);
            if fm.get("harness").is_some() {
                self.diagnostics.push(Issue::unsupported(
                    format!("{rel}.harness"),
                    "harness explícito não é suportado localmente",
                ));
            }
            if let Some(model) = fm.get("model").and_then(|v| v.as_str()) {
                if !model.contains('/') {
                    self.diagnostics.push(Issue::unsupported(
                        format!("{rel}.model"),
                        "model local deve estar no formato provider/model",
                    ));
                }
            }
            if fm.get("runner").and_then(|v| v.as_str()).is_some() {
                self.diagnostics.push(Issue::unsupported(
                    format!("{rel}.runner"),
                    "runners declarativos não são suportados localmente",
                ));
            }
            if non_empty_array(&fm, "secrets") {
                self.diagnostics.push(Issue::unsupported(
                    format!("{rel}.secrets"),
                    "secrets não são fornecidos pelo runtime local",
                ));
            }
            if non_empty_object(&fm, "mcpServers") {
                self.diagnostics.push(Issue::unsupported(
                    format!("{rel}.mcpServers"),
                    "servidores MCP não são suportados localmente",
                ));
            }
            if non_empty_array(&fm, "requiredRepos") {
                self.diagnostics.push(Issue::unsupported(
                    format!("{rel}.requiredRepos"),
                    "checkout de repositórios não é preparado localmente",
                ));
            }
            let triggers_value = fm
                .get("triggers")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            let mut triggers = Vec::new();
            let mut trigger_infos = Vec::new();
            for (i, item) in triggers_value.iter().enumerate() {
                let provider = item
                    .get("provider")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let event = item
                    .get("event")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let schedule = item.get("schedule");
                let cron_value = schedule
                    .and_then(|s| s.get("cron"))
                    .and_then(|v| v.as_str())
                    .map(str::to_string);
                let schedule_name = schedule
                    .and_then(|s| s.get("name"))
                    .and_then(|v| v.as_str())
                    .map(str::to_string);
                let is_schedule = provider == "schedule" && event == "cron_fired";
                if !is_schedule {
                    self.diagnostics.push(Issue::unsupported(
                        format!("{rel}.triggers[{i}]"),
                        format!("gatilho {provider}/{event} não é suportado localmente (use schedule ou início manual)"),
                    ));
                } else if let Some(cron) = &cron_value {
                    if cron::parse(cron).is_err() {
                        self.diagnostics.push(Issue::error(
                            "cron",
                            format!("{rel}.triggers[{i}].schedule.cron"),
                            format!("expressão cron inválida: {cron}"),
                        ));
                    }
                }
                triggers.push(TriggerConfig {
                    provider: provider.clone(),
                    event: event.clone(),
                    cron: cron_value.clone(),
                    schedule_name: schedule_name.clone(),
                });
                trigger_infos.push(TriggerInfo {
                    provider,
                    event,
                    filter: item.get("filter").cloned(),
                    cron: cron_value,
                    schedule_name,
                });
            }
            let automation = AutomationConfig {
                name: name.clone(),
                display_name: str_field(&fm, "displayName"),
                enabled,
                worker: str_field(&fm, "worker"),
                stage: str_field(&fm, "stage"),
                triggers,
                body,
            };
            self.automations_info.push(AutomationInfo {
                name: name.clone(),
                display_name: automation.display_name.clone(),
                enabled,
                worker: automation.worker.clone(),
                stage: automation.stage.clone(),
                triggers: trigger_infos,
                body_preview: preview(&automation.body, 160),
            });
            self.automations.insert(name, automation);
        }
    }

    fn load_webhooks(&mut self) {
        let Some(dir) = self.known_dir("webhooks") else {
            return;
        };
        for (name, _path, ft) in list_dir_entries(&dir, "webhooks", &mut self.diagnostics) {
            if !ft.is_file() || !name.ends_with(".yaml") {
                continue;
            }
            let hook_name = name.trim_end_matches(".yaml").to_string();
            let rel = format!("webhooks/{name}");
            let Some(raw) = read_text_checked(&self.root, &rel, &mut self.diagnostics) else {
                continue;
            };
            match parse_yaml(&raw) {
                Ok(value) => {
                    schema_validate("webhook", &value, &rel, &mut self.diagnostics);
                    self.diagnostics.push(Issue::unsupported(
                        rel.clone(),
                        "webhooks não são recebidos pelo runtime local",
                    ));
                    self.webhooks.push(NamedSummary {
                        name: hook_name,
                        description: None,
                    });
                }
                Err(err) => self.diagnostics.push(Issue::error(
                    "yaml",
                    rel,
                    format!("YAML inválido: {err}"),
                )),
            }
        }
    }

    fn load_scorers(&mut self) {
        let Some(dir) = self.known_dir("scorers") else {
            return;
        };
        for (slug, _path, ft) in list_dir_entries(&dir, "scorers", &mut self.diagnostics) {
            if !ft.is_dir() {
                continue;
            }
            let rel = format!("scorers/{slug}/scorer.md");
            let Some(raw) = read_text_checked(&self.root, &rel, &mut self.diagnostics) else {
                self.diagnostics
                    .push(Issue::error("missing_scorer", rel, "scorer sem scorer.md"));
                continue;
            };
            let Some((fm, body)) = split_frontmatter(&raw, &rel, &mut self.diagnostics) else {
                continue;
            };
            if !fm.is_object() {
                self.diagnostics.push(Issue::error(
                    "schema",
                    rel,
                    "frontmatter deve ser um objeto YAML",
                ));
                continue;
            }
            schema_validate("scorer", &fm, &rel, &mut self.diagnostics);
            if body.trim().is_empty() && fm.get("extends").is_none() {
                self.diagnostics.push(Issue::error(
                    "missing_prompt",
                    rel.clone(),
                    "scorer sem rubric (corpo Markdown vazio)",
                ));
            }
            let name = str_field(&fm, "name").unwrap_or_else(|| slug.clone());
            let description = str_field(&fm, "description");
            self.scorers.push(NamedSummary { name, description });
            self.diagnostics.push(Issue::non_blocking_unsupported(
                rel.clone(),
                "avaliação automática por scorers ainda não é executada localmente",
            ));
        }
    }

    fn load_benchmarks(&mut self) {
        let Some(dir) = self.known_dir("benchmarks") else {
            return;
        };
        for (suite_slug, suite_dir, ft) in
            list_dir_entries(&dir, "benchmarks", &mut self.diagnostics)
        {
            if !ft.is_dir() {
                continue;
            }
            let rel = format!("benchmarks/{suite_slug}/suite.yaml");
            let Some(raw) = read_text_checked(&self.root, &rel, &mut self.diagnostics) else {
                self.diagnostics.push(Issue::error(
                    "missing_suite",
                    rel,
                    "benchmark sem suite.yaml",
                ));
                continue;
            };
            match parse_yaml(&raw) {
                Ok(value) => {
                    schema_validate("benchmark-suite", &value, &rel, &mut self.diagnostics);
                    let suite_name =
                        str_field(&value, "name").unwrap_or_else(|| suite_slug.clone());
                    let listed: BTreeSet<String> = value
                        .get("tasks")
                        .and_then(|v| v.as_array())
                        .map(|arr| {
                            arr.iter()
                                .filter_map(|v| v.as_str().map(str::to_string))
                                .collect()
                        })
                        .unwrap_or_default();
                    let tasks_dir = suite_dir.join("tasks");
                    let mut found = BTreeSet::new();
                    let tasks_symlink = fs::symlink_metadata(&tasks_dir)
                        .map(|meta| meta.file_type().is_symlink())
                        .unwrap_or(false);
                    if tasks_symlink {
                        self.diagnostics.push(Issue::error(
                            "symlink",
                            format!("benchmarks/{suite_slug}/tasks"),
                            "links simbólicos não são permitidos em diretórios OFS",
                        ));
                    }
                    if !tasks_symlink && tasks_dir.is_dir() {
                        for entry in fs::read_dir(&tasks_dir).into_iter().flatten().flatten() {
                            let fname = entry.file_name().to_string_lossy().to_string();
                            let Some(stem) = fname.strip_suffix(".yaml") else {
                                continue;
                            };
                            if entry.file_type().map(|t| t.is_symlink()).unwrap_or(false) {
                                self.diagnostics.push(Issue::error(
                                    "symlink",
                                    format!("benchmarks/{suite_slug}/tasks/{fname}"),
                                    "links simbólicos não são permitidos",
                                ));
                                continue;
                            }
                            found.insert(stem.to_string());
                            let task_rel = format!("benchmarks/{suite_slug}/tasks/{fname}");
                            if let Some(task_raw) =
                                read_text_checked(&self.root, &task_rel, &mut self.diagnostics)
                            {
                                match parse_yaml(&task_raw) {
                                    Ok(task_value) => schema_validate(
                                        "benchmark-task",
                                        &task_value,
                                        &task_rel,
                                        &mut self.diagnostics,
                                    ),
                                    Err(err) => self.diagnostics.push(Issue::error(
                                        "yaml",
                                        task_rel,
                                        format!("YAML inválido: {err}"),
                                    )),
                                }
                            }
                            if !listed.contains(stem) {
                                self.diagnostics.push(Issue::error(
                                    "benchmark_task",
                                    format!("benchmarks/{suite_slug}/tasks/{fname}"),
                                    "tarefa não declarada na lista tasks da suíte",
                                ));
                            }
                        }
                    }
                    for task in &listed {
                        if !found.contains(task) {
                            self.diagnostics.push(Issue::error(
                                "benchmark_task",
                                rel.clone(),
                                format!("tarefa declarada sem arquivo: {task}"),
                            ));
                        }
                    }
                    self.diagnostics.push(Issue::non_blocking_unsupported(
                        rel.clone(),
                        "benchmarks ainda não são executados localmente",
                    ));
                    self.benchmarks.push(NamedSummary {
                        name: suite_name,
                        description: str_field(&value, "description"),
                    });
                }
                Err(err) => self.diagnostics.push(Issue::error(
                    "yaml",
                    rel,
                    format!("YAML inválido: {err}"),
                )),
            }
        }
    }

    fn load_imports_and_settings(&mut self) {
        if let Some(dir) = self.known_dir("imports") {
            for (name, _path, ft) in list_dir_entries(&dir, "imports", &mut self.diagnostics) {
                if !ft.is_file() || !(name.ends_with(".yaml") || name.ends_with(".yml")) {
                    continue;
                }
                let alias = name
                    .trim_end_matches(".yaml")
                    .trim_end_matches(".yml")
                    .to_string();
                let rel = format!("imports/{name}");
                if let Some(raw) = read_text_checked(&self.root, &rel, &mut self.diagnostics) {
                    match parse_yaml(&raw) {
                        Ok(value) => {
                            schema_validate("import", &value, &rel, &mut self.diagnostics);
                            self.imports.push(alias);
                            self.diagnostics.push(Issue::unsupported(
                                rel,
                                "componentes compartilhados importados não são resolvidos localmente",
                            ));
                        }
                        Err(err) => self.diagnostics.push(Issue::error(
                            "yaml",
                            rel,
                            format!("YAML inválido: {err}"),
                        )),
                    }
                }
            }
        }
        if let Some(settings) = self.known_dir("settings") {
            for (name, _path, ft) in list_dir_entries(&settings, "settings", &mut self.diagnostics)
            {
                if !ft.is_file() || !name.ends_with(".yaml") {
                    continue;
                }
                let rel = format!("settings/{name}");
                if let Some(raw) = read_text_checked(&self.root, &rel, &mut self.diagnostics) {
                    match parse_yaml(&raw) {
                        Ok(value) => {
                            schema_validate("settings", &value, &rel, &mut self.diagnostics)
                        }
                        Err(err) => self.diagnostics.push(Issue::error(
                            "yaml",
                            rel,
                            format!("YAML inválido: {err}"),
                        )),
                    }
                }
            }
        }
        let exports = self.root.join("warp-factory-component-exports.yaml");
        if exports.is_file()
            && !rel_components_have_symlink(&self.root, "warp-factory-component-exports.yaml")
        {
            if let Some(raw) = read_text_checked(
                &self.root,
                "warp-factory-component-exports.yaml",
                &mut self.diagnostics,
            ) {
                match parse_yaml(&raw) {
                    Ok(value) => schema_validate(
                        "component-exports",
                        &value,
                        "warp-factory-component-exports.yaml",
                        &mut self.diagnostics,
                    ),
                    Err(err) => self.diagnostics.push(Issue::error(
                        "yaml",
                        "warp-factory-component-exports.yaml",
                        format!("YAML inválido: {err}"),
                    )),
                }
            }
        }
    }

    fn prompt_from_value(&mut self, value: &Value, stage_path: &str) -> (String, Option<String>) {
        match value {
            Value::String(s) => (s.clone(), None),
            Value::Object(obj) => {
                if let Some(file) = obj.get("file").and_then(|v| v.as_str()) {
                    match resolve_inside_root(&self.root, file) {
                        Some(path) => match fs::read_to_string(&path) {
                            Ok(content) => (content, Some(file.to_string())),
                            Err(err) => {
                                self.diagnostics.push(Issue::error(
                                    "prompt_file",
                                    format!("{stage_path}.prompt.file"),
                                    format!("não foi possível ler {file}: {err}"),
                                ));
                                (String::new(), Some(file.to_string()))
                            }
                        },
                        None => {
                            self.diagnostics.push(Issue::error(
                                "prompt_file",
                                format!("{stage_path}.prompt.file"),
                                format!("arquivo de prompt inválido ou fora da Factory: {file}"),
                            ));
                            (String::new(), Some(file.to_string()))
                        }
                    }
                } else {
                    (String::new(), None)
                }
            }
            _ => (String::new(), None),
        }
    }

    fn load_blueprint(&mut self, factory: &Value) {
        let Some(bp) = factory.get("blueprint") else {
            return;
        };
        if bp.get("extends").is_some() {
            self.diagnostics.push(Issue::unsupported(
                "factory.yaml.blueprint.extends",
                "blueprint compartilhado não é resolvido localmente",
            ));
            return;
        }
        let root_worker = bp
            .get("worker")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let start = bp.get("start").and_then(|s| s.get("to"));
        let start_spec = start.and_then(|v| {
            parse_transitions(v, "factory.yaml.blueprint.start.to", &mut self.diagnostics)
        });
        let Some(start_spec) = start_spec else {
            return;
        };
        self.graph.edges.push(GraphEdge {
            id: "start::0".into(),
            from: "start".into(),
            to: match &start_spec {
                TransitionSpec::Unconditional(to) => to.clone(),
                TransitionSpec::Conditional(rules) => rules
                    .first()
                    .map(|r| r.to.clone())
                    .unwrap_or_else(|| "end".into()),
            },
            when: match &start_spec {
                TransitionSpec::Unconditional(_) => None,
                TransitionSpec::Conditional(rules) => rules.first().map(|r| r.when.clone()),
            },
        });
        if let TransitionSpec::Conditional(rules) = &start_spec {
            for (i, rule) in rules.iter().enumerate().skip(1) {
                self.graph.edges.push(GraphEdge {
                    id: format!("start::{i}"),
                    from: "start".into(),
                    to: rule.to.clone(),
                    when: Some(rule.when.clone()),
                });
            }
        }
        let mut stages = BTreeMap::new();
        let stages_value = bp.get("stages").and_then(|v| v.as_object());
        if let Some(stage_map) = stages_value {
            for (name, stage_value) in stage_map {
                if let Some(msg) = validate_stage_name(name) {
                    self.diagnostics.push(Issue::error(
                        "stage_name",
                        format!("factory.yaml.blueprint.stages.{name}"),
                        msg,
                    ));
                }
                let path = format!("factory.yaml.blueprint.stages.{name}");
                let imported = stage_value.get("extends").is_some();
                let nested =
                    stage_value.get("stages").is_some() || stage_value.get("start").is_some();
                if imported {
                    self.diagnostics.push(Issue::unsupported(
                        format!("{path}.extends"),
                        "estágio importado (escopo compartilhado) não é suportado localmente",
                    ));
                }
                if nested {
                    self.diagnostics.push(Issue::unsupported(
                        format!("{path}.stages"),
                        "escopo aninhado de estágios não é suportado localmente",
                    ));
                    self.check_nested_stage_names(stage_value, &path);
                }
                let worker = stage_value.get("worker").and_then(|v| v.as_str());
                let prompt_val = stage_value.get("prompt");
                let (prompt, prompt_file) = match prompt_val {
                    Some(v) => self.prompt_from_value(v, &path),
                    None => (String::new(), None),
                };
                if !imported && !nested && prompt.trim().is_empty() {
                    self.diagnostics.push(Issue::error(
                        "missing_prompt",
                        format!("{path}.prompt"),
                        "estágio sem prompt",
                    ));
                }
                let to = stage_value
                    .get("to")
                    .and_then(|v| {
                        parse_transitions(v, &format!("{path}.to"), &mut self.diagnostics)
                    })
                    .unwrap_or(TransitionSpec::Unconditional("end".into()));
                let gates = self.parse_gates(stage_value, &path);
                self.graph.stages.push(StageInfo {
                    name: name.clone(),
                    display_name: str_field(stage_value, "displayName"),
                    description: str_field(stage_value, "description"),
                    worker: worker.map(str::to_string),
                    prompt_preview: preview(&prompt, 180),
                    prompt_file,
                    inputs: str_field(stage_value, "inputs"),
                    outputs: str_field(stage_value, "outputs"),
                    gates: gates
                        .iter()
                        .map(|g| GateInfo {
                            name: g.name.clone(),
                            prompt: g.prompt.clone(),
                            outputs: g.outputs.clone(),
                            when: g.when.clone(),
                        })
                        .collect(),
                    transitions: transition_infos(&to),
                    nested,
                    imported,
                });
                for (i, t) in transition_infos(&to).iter().enumerate() {
                    self.graph.edges.push(GraphEdge {
                        id: format!("{name}::{i}"),
                        from: name.clone(),
                        to: t.to.clone(),
                        when: t.when.clone(),
                    });
                }
                if !imported && !nested {
                    let worker_name = worker.unwrap_or("").to_string();
                    stages.insert(
                        name.clone(),
                        StageConfig {
                            name: name.clone(),
                            worker: worker_name,
                            prompt,
                            inputs: str_field(stage_value, "inputs"),
                            outputs: str_field(stage_value, "outputs"),
                            gates,
                            to,
                        },
                    );
                }
            }
        }
        // invariantes de transições/alcance no escopo raiz
        let stage_names: BTreeSet<String> = stages.keys().cloned().collect();
        for target in start_spec.targets() {
            if target == "end" {
                self.diagnostics.push(Issue::error(
                    "start_target",
                    "factory.yaml.blueprint.start.to",
                    "start.to não pode apontar para end",
                ));
            } else if !stage_names.contains(target) {
                self.diagnostics.push(Issue::error(
                    "unknown_stage",
                    "factory.yaml.blueprint.start.to",
                    format!("estágio inexistente: {target}"),
                ));
            }
        }
        for stage in stages.values() {
            for target in stage.to.targets() {
                if target != "end" && !stage_names.contains(target) {
                    self.diagnostics.push(Issue::error(
                        "unknown_stage",
                        format!("factory.yaml.blueprint.stages.{}.to", stage.name),
                        format!("estágio inexistente: {target}"),
                    ));
                }
            }
        }
        if !self.blueprint_reaches_end(&start_spec, &stages) {
            self.diagnostics.push(Issue::error(
                "reachability",
                "factory.yaml.blueprint",
                "end não é alcançável a partir de start",
            ));
        }
        // worker do blueprint deve ser o foreman
        if !root_worker.is_empty() {
            if shared_ref_like(&root_worker) {
                self.diagnostics.push(Issue::unsupported(
                    "factory.yaml.blueprint.worker",
                    "worker compartilhado não é resolvido localmente",
                ));
            } else if let Some(worker) = self.workers.get(&root_worker) {
                if worker.role != "foreman" && !worker.extends {
                    self.diagnostics.push(Issue::error(
                        "blueprint_foreman",
                        "factory.yaml.blueprint.worker",
                        format!("worker raiz do blueprint '{root_worker}' não é foreman"),
                    ));
                }
            } else {
                self.diagnostics.push(Issue::error(
                    "unknown_worker",
                    "factory.yaml.blueprint.worker",
                    format!("worker inexistente: {root_worker}"),
                ));
            }
        }
        for stage in stages.values() {
            if stage.worker.is_empty() {
                continue;
            }
            if shared_ref_like(&stage.worker) {
                if !self.workers_shared {
                    self.diagnostics.push(Issue::unsupported(
                        format!("factory.yaml.blueprint.stages.{}.worker", stage.name),
                        "worker compartilhado não é resolvido localmente",
                    ));
                }
            } else if !self.workers.contains_key(&stage.worker) {
                self.diagnostics.push(Issue::error(
                    "unknown_worker",
                    format!("factory.yaml.blueprint.stages.{}.worker", stage.name),
                    format!("worker inexistente: {}", stage.worker),
                ));
            }
        }
        self.stages_config = Some(BlueprintConfig {
            worker: root_worker,
            start: start_spec,
            stages,
        });
    }

    fn check_nested_stage_names(&mut self, stage_value: &Value, path: &str) {
        if let Some(inner) = stage_value.get("stages").and_then(|v| v.as_object()) {
            for (name, value) in inner {
                if let Some(msg) = validate_stage_name(name) {
                    self.diagnostics.push(Issue::error(
                        "stage_name",
                        format!("{path}.stages.{name}"),
                        msg,
                    ));
                }
                if value.get("stages").is_some() {
                    self.check_nested_stage_names(value, &format!("{path}.stages.{name}"));
                }
            }
        }
    }

    fn parse_gates(&mut self, stage_value: &Value, path: &str) -> Vec<GateConfig> {
        let mut out = Vec::new();
        let Some(gates) = stage_value.get("gates").and_then(|v| v.as_object()) else {
            return out;
        };
        for (name, gate) in gates {
            let prompt = gate
                .get("prompt")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let outputs = gate
                .get("outputs")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let when = gate
                .get("when")
                .and_then(|v| v.as_str())
                .map(str::to_string);
            if when.is_some() {
                self.diagnostics.push(Issue::unsupported(
                    format!("{path}.gates.{name}.when"),
                    "gate com condição when não é suportado localmente (apenas gates incondicionais)",
                ));
            }
            out.push(GateConfig {
                name: name.clone(),
                prompt,
                outputs,
                when,
            });
        }
        out
    }

    fn blueprint_reaches_end(
        &self,
        start: &TransitionSpec,
        stages: &BTreeMap<String, StageConfig>,
    ) -> bool {
        let mut queue: VecDeque<String> = VecDeque::new();
        let mut seen: BTreeSet<String> = BTreeSet::new();
        for target in start.targets() {
            if target == "end" {
                return true;
            }
            if seen.insert(target.to_string()) {
                queue.push_back(target.to_string());
            }
        }
        while let Some(name) = queue.pop_front() {
            if let Some(stage) = stages.get(&name) {
                for target in stage.to.targets() {
                    if target == "end" {
                        return true;
                    }
                    if seen.insert(target.to_string()) {
                        queue.push_back(target.to_string());
                    }
                }
            }
        }
        false
    }

    fn validate_cross_references(&mut self, factory: &Value) {
        let has_blueprint = factory.get("blueprint").is_some();
        if has_blueprint {
            for worker in self.workers.values() {
                if self
                    .workers_info
                    .iter()
                    .find(|w| w.name == worker.name)
                    .and_then(|w| w.spawnable_by.as_ref())
                    .is_some()
                {
                    self.diagnostics.push(Issue::error(
                        "spawnable_by",
                        format!("workers/{}/worker.md.spawnableBy", worker.name),
                        "spawnableBy não pode ser declarado quando factory.yaml tem blueprint",
                    ));
                }
            }
        }
        if !self.workers_shared {
            let foremen: Vec<&String> = self
                .workers
                .values()
                .filter(|w| w.role == "foreman")
                .map(|w| &w.name)
                .collect();
            if foremen.is_empty() {
                self.diagnostics.push(Issue::error(
                    "foreman",
                    "workers",
                    "a Factory precisa de exatamente um worker foreman",
                ));
            } else if foremen.len() > 1 {
                self.diagnostics.push(Issue::error(
                    "foreman",
                    "workers",
                    format!(
                        "mais de um worker foreman: {}",
                        foremen
                            .iter()
                            .map(|s| s.as_str())
                            .collect::<Vec<_>>()
                            .join(", ")
                    ),
                ));
            }
        }
        if self.workers.is_empty() && !self.workers_shared {
            self.diagnostics.push(Issue::error(
                "workers",
                "workers",
                "a Factory precisa de ao menos um worker",
            ));
        }
        // automações: alvos e referências
        let automation_names: Vec<String> = self.automations.keys().cloned().collect();
        for name in automation_names {
            let Some(auto) = self.automations.get(&name).cloned() else {
                continue;
            };
            let base = format!("automations/{name}/automation.md");
            if let Some(stage) = &auto.stage {
                if !has_blueprint {
                    self.diagnostics.push(Issue::error(
                        "automation_stage",
                        format!("{base}.stage"),
                        "automação com stage exige blueprint em factory.yaml",
                    ));
                } else if !self
                    .stages_config
                    .as_ref()
                    .map(|bp| bp.stages.contains_key(stage))
                    .unwrap_or(false)
                {
                    self.diagnostics.push(Issue::error(
                        "unknown_stage",
                        format!("{base}.stage"),
                        format!("estágio inexistente: {stage}"),
                    ));
                }
            }
            if let Some(worker) = &auto.worker {
                if shared_ref_like(worker) {
                    self.diagnostics.push(Issue::unsupported(
                        format!("{base}.worker"),
                        "worker compartilhado não é resolvido localmente",
                    ));
                } else if !self.workers.contains_key(worker) {
                    self.diagnostics.push(Issue::error(
                        "unknown_worker",
                        format!("{base}.worker"),
                        format!("worker inexistente: {worker}"),
                    ));
                } else {
                    let root_worker = self
                        .stages_config
                        .as_ref()
                        .map(|bp| bp.worker.clone())
                        .unwrap_or_default();
                    if has_blueprint && !root_worker.is_empty() && worker != &root_worker {
                        self.diagnostics.push(Issue::unsupported(
                            format!("{base}.worker"),
                            "automação direcionada a worker diferente do foreman do blueprint não é suportada localmente",
                        ));
                    }
                }
            }
            for (i, trigger) in auto.triggers.iter().enumerate() {
                if trigger.provider == "schedule"
                    && trigger.event == "cron_fired"
                    && trigger.cron.is_none()
                {
                    self.diagnostics.push(Issue::error(
                        "cron",
                        format!("{base}.triggers[{i}]"),
                        "gatilho schedule exige schedule.cron",
                    ));
                }
            }
        }
        // workers referenciando runner inexistente? já bloqueado por runner; ainda valida nome local
        for (name, worker) in &self.workers {
            if let Some(runner) = &worker.runner {
                if !runner.contains('/') && !self.runners.contains_key(runner) {
                    self.diagnostics.push(Issue::error(
                        "unknown_runner",
                        format!("workers/{name}/worker.md.runner"),
                        format!("runner inexistente: {runner}"),
                    ));
                }
            }
        }
    }

    fn finish(self) -> LoadedLine {
        let mut foreman = None;
        for w in self.workers.values() {
            if w.role == "foreman" {
                foreman = Some(w.name.clone());
            }
        }
        let blockers: Vec<String> = self
            .diagnostics
            .iter()
            .filter(|i| i.blocks_run)
            .map(|i| format!("{}: {}", i.path, i.message))
            .collect();
        let valid = !self.diagnostics.iter().any(|i| i.severity == "error");
        let config = LineConfig {
            root: self.root.clone(),
            factory_name: self.factory_name.clone(),
            description: self.description.clone(),
            foreman: foreman.clone(),
            workers: self.workers.clone(),
            automations: self.automations.clone(),
            blueprint: self.stages_config.clone(),
        };
        let config_hash = config_hash_and_snapshot(&config)
            .map(|(hash, _)| hash)
            .unwrap_or_default();
        let view = LineView {
            id: self.line_id.clone(),
            name: self.factory_name.clone(),
            path: ".".into(),
            valid,
            diagnostics: self.diagnostics,
            factory: FactoryInfo {
                name: self.factory_name.clone(),
                description: self.description.clone(),
                schema_version: self.schema_version.clone(),
                foreman,
                repositories: self.repositories,
                config_hash,
            },
            graph: self.graph,
            workers: self.workers_info,
            automations: self.automations_info,
            runners: self.runners.values().cloned().collect(),
            webhooks: self.webhooks,
            scorers: self.scorers,
            benchmarks: self.benchmarks,
            imports: self.imports,
            run_support: RunSupport {
                supported: valid && blockers.is_empty(),
                blockers,
            },
        };
        LoadedLine { view, config }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static SEQ: AtomicU64 = AtomicU64::new(0);

    fn temp_root(label: &str) -> PathBuf {
        let id = SEQ.fetch_add(1, Ordering::Relaxed);
        let base = std::env::temp_dir().join(format!(
            "polv-factory-test-{label}-{}-{id}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();
        base
    }

    #[test]
    fn template_factory_is_valid_and_runnable() {
        let base = temp_root("template");
        let root = create_factory_in(&base, "Minha Fábrica").unwrap();
        let view = inspect_factory(&root).unwrap();
        assert_eq!(view.kind, "manifest");
        assert_eq!(view.lines.len(), 1);
        let line = &view.lines[0];
        assert!(line.valid, "diagnósticos: {:?}", line.diagnostics);
        assert!(
            line.run_support.supported,
            "bloqueios: {:?}",
            line.run_support.blockers
        );
        assert_eq!(line.graph.stages.len(), 1);
        assert_eq!(line.graph.stages[0].name, "build");
        assert_eq!(line.factory.foreman.as_deref(), Some("foreman"));
        assert!(line
            .graph
            .edges
            .iter()
            .any(|e| e.from == "start" && e.to == "build"));
        assert!(line
            .graph
            .edges
            .iter()
            .any(|e| e.from == "build" && e.to == "end"));
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn unknown_key_and_missing_transition_are_errors() {
        let base = temp_root("invalid");
        let line = base.join("line");
        fs::create_dir_all(line.join("workers").join("foreman")).unwrap();
        fs::write(
            line.join("factory.yaml"),
            r#"schemaVersion: "0.2.0"
name: Ruim
repositories: []
workerDefaults: {}
campoExtra: true
blueprint:
  worker: foreman
  start:
    to: build
  stages:
    build:
      worker: foreman
      prompt: ok
      to: ghost
"#,
        )
        .unwrap();
        fs::write(
            line.join("workers/foreman/worker.md"),
            "---\nworkerRole: foreman\n---\nPrompt\n",
        )
        .unwrap();
        let data = load_line(&line);
        assert!(!data.view.valid);
        let messages: Vec<String> = data
            .view
            .diagnostics
            .iter()
            .map(|i| i.message.clone())
            .collect();
        assert!(
            messages.iter().any(|m| m.contains("desconhecida")),
            "{messages:?}"
        );
        assert!(
            messages.iter().any(|m| m.contains("estágio inexistente")),
            "{messages:?}"
        );
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn end_must_be_reachable_from_start() {
        let base = temp_root("reach");
        let line = base.join("line");
        fs::create_dir_all(line.join("workers").join("foreman")).unwrap();
        fs::write(
            line.join("factory.yaml"),
            r#"schemaVersion: "0.2.0"
name: Loop
repositories: []
workerDefaults: {}
blueprint:
  worker: foreman
  start:
    to: a
  stages:
    a:
      worker: foreman
      prompt: a
      to: b
    b:
      worker: foreman
      prompt: b
      to: a
"#,
        )
        .unwrap();
        fs::write(
            line.join("workers/foreman/worker.md"),
            "---\nworkerRole: foreman\n---\nPrompt\n",
        )
        .unwrap();
        let data = load_line(&line);
        assert!(data
            .view
            .diagnostics
            .iter()
            .any(|i| i.code == "reachability"));
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn shared_component_and_trigger_mark_unsupported() {
        let base = temp_root("unsupported");
        let line = base.join("line");
        fs::create_dir_all(line.join("workers").join("foreman")).unwrap();
        fs::create_dir_all(line.join("automations").join("watch")).unwrap();
        fs::write(
            line.join("factory.yaml"),
            "schemaVersion: \"0.2.0\"\nname: Compartilhada\nrepositories: []\nworkerDefaults: {}\n",
        )
        .unwrap();
        fs::write(
            line.join("workers/foreman/worker.md"),
            "---\nworkerRole: foreman\n---\nPrompt\n",
        )
        .unwrap();
        fs::write(
            line.join("automations/watch/automation.md"),
            "---\ntriggers:\n  - provider: github\n    event: pull_request_opened\n---\nAnalise o PR.\n",
        )
        .unwrap();
        let data = load_line(&line);
        assert!(data.view.valid);
        assert!(!data.view.run_support.supported);
        assert!(data
            .view
            .run_support
            .blockers
            .iter()
            .any(|b| b.contains("github")));
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn decision_parser_accepts_last_valid_json_and_rejects_unknown_target() {
        let allowed = vec!["build".to_string(), "review".to_string(), "end".to_string()];
        let text = "Escolhi o próximo passo:\n```json\n{\"next\": \"review\", \"reason\": \"precisa revisar\"}\n```";
        let decision = parse_decision(text, &allowed).unwrap();
        assert_eq!(decision.next, "review");
        assert_eq!(decision.reason.as_deref(), Some("precisa revisar"));
        assert!(parse_decision("{\"next\": \"ghost\"}", &allowed).is_err());
        assert!(parse_decision("sem json", &allowed).is_err());
    }
}
