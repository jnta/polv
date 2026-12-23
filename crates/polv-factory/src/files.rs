use crate::{parse_yaml, FactoryView};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;
use std::fs;
use std::path::{Component, Path, PathBuf};

pub const MAX_FILE_BYTES: u64 = 1024 * 1024;
pub const OFS_ROOT_FILES: &[&str] = &["polv-factory.yaml", "factory.yaml"];
pub const EXPORTS_FILE: &str = "warp-factory-component-exports.yaml";
pub const KNOWN_DIRS: &[&str] = &[
    "workers",
    "automations",
    "scorers",
    "runners",
    "webhooks",
    "benchmarks",
    "imports",
    "settings",
];

#[derive(Debug, thiserror::Error)]
pub enum FileError {
    #[error("caminho inválido: {0}")]
    Invalid(String),
    #[error("caminho não permitido: {0}")]
    PathNotAllowed(String),
    #[error("arquivo não encontrado: {0}")]
    NotFound(String),
    #[error("o arquivo mudou no disco: {0}")]
    Conflict(String),
    #[error("arquivo maior que 1 MiB: {0}")]
    TooLarge(String),
    #[error("io: {0}")]
    Io(#[from] std::io::Error),
}

impl FileError {
    pub fn code(&self) -> &'static str {
        match self {
            FileError::Invalid(_) => "invalid",
            FileError::PathNotAllowed(_) => "path_not_allowed",
            FileError::NotFound(_) => "not_found",
            FileError::Conflict(_) => "conflict",
            FileError::TooLarge(_) => "too_large",
            FileError::Io(_) => "io",
        }
    }
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FactoryFileEntry {
    pub path: String,
    pub display_path: String,
    pub line_id: Option<String>,
    pub line_path: Option<String>,
    pub group: String,
    pub kind: String,
    pub label: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FactoryFileRead {
    pub path: String,
    pub display_path: String,
    pub content: String,
    pub version: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone)]
pub struct FactoryFileWrite {
    pub path: String,
    pub display_path: String,
    pub version: String,
    pub view: FactoryView,
}

#[derive(Debug, Clone)]
struct LineSpec {
    id: String,
    path: String,
}

#[derive(Debug, Clone)]
struct AllowedFile {
    path: String,
    display_path: String,
    line_id: Option<String>,
    line_path: Option<String>,
    group: &'static str,
    kind: &'static str,
    label: String,
}

fn sha256_version(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let digest = hasher.finalize();
    let mut out = String::from("sha256:");
    for byte in digest {
        out.push_str(&format!("{byte:02x}"));
    }
    out
}

fn safe_segments(rel: &str) -> Option<Vec<&str>> {
    if rel.trim().is_empty() || rel.len() > 4096 || rel.contains('\0') || rel.contains('\\') {
        return None;
    }
    if rel.starts_with('/') || rel.ends_with('/') || rel.contains("//") {
        return None;
    }
    let mut segments = Vec::new();
    for segment in rel.split('/') {
        if segment.is_empty()
            || segment == "."
            || segment == ".."
            || segment.starts_with('.')
            || segment.contains(':')
            || segment.chars().any(|ch| ch.is_control())
        {
            return None;
        }
        segments.push(segment);
    }
    Some(segments)
}

fn safe_component(name: &str) -> bool {
    !name.is_empty()
        && name != "."
        && name != ".."
        && !name.starts_with('.')
        && !name.contains('/')
        && !name.contains('\\')
        && !name.contains(':')
        && !name.contains('\0')
}

fn join_rel(prefix: &str, tail: &str) -> String {
    if prefix == "." || prefix.is_empty() {
        tail.to_string()
    } else {
        format!("{prefix}/{tail}")
    }
}

fn validate_root(root: &Path) -> Result<PathBuf, FileError> {
    let meta = fs::symlink_metadata(root).map_err(|_| {
        FileError::NotFound(format!(
            "pasta da fábrica não encontrada: {}",
            root.display()
        ))
    })?;
    if meta.file_type().is_symlink() {
        return Err(FileError::PathNotAllowed(
            "a raiz da fábrica não pode ser um link simbólico".into(),
        ));
    }
    if !meta.is_dir() {
        return Err(FileError::Invalid(
            "a raiz da fábrica deve ser um diretório".into(),
        ));
    }
    let canonical = fs::canonicalize(root)?;
    Ok(canonical)
}

fn check_components_no_symlink(root: &Path, rel: &str) -> Result<(), FileError> {
    match check_components_no_symlink_optional(root, rel)? {
        true => Ok(()),
        false => Err(FileError::NotFound(rel.to_string())),
    }
}

/// Returns Ok(true) when every component exists and none is a symlink,
/// Ok(false) when a component is missing, and Err(PathNotAllowed) on symlinks.
fn check_components_no_symlink_optional(root: &Path, rel: &str) -> Result<bool, FileError> {
    let segments = safe_segments(rel).ok_or_else(|| FileError::PathNotAllowed(rel.to_string()))?;
    let mut current = root.to_path_buf();
    for segment in segments {
        current.push(segment);
        let meta = match fs::symlink_metadata(&current) {
            Ok(meta) => meta,
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => return Ok(false),
            Err(err) => return Err(FileError::Io(err)),
        };
        if meta.file_type().is_symlink() {
            return Err(FileError::PathNotAllowed(format!(
                "link simbólico não é permitido em {rel}"
            )));
        }
    }
    Ok(true)
}

pub fn validate_factory_root(root: &Path) -> Result<PathBuf, FileError> {
    let canonical = validate_root(root)?;
    let specs = load_line_specs(&canonical)?;
    for rel in ["polv-factory.yaml", EXPORTS_FILE] {
        if let Ok(meta) = fs::symlink_metadata(canonical.join(rel)) {
            if meta.file_type().is_symlink() {
                return Err(FileError::PathNotAllowed(format!(
                    "link simbólico não é permitido em {rel}"
                )));
            }
        }
    }
    for spec in &specs {
        if spec.path == "." {
            let meta = fs::symlink_metadata(&canonical)?;
            if meta.file_type().is_symlink() {
                return Err(FileError::PathNotAllowed(
                    "a raiz da linha não pode ser um link simbólico".into(),
                ));
            }
        } else if !check_components_no_symlink_optional(&canonical, &spec.path)? {
            // Linha ausente é diagnóstico do manifesto: o manifesto e os arquivos-raiz
            // continuam editáveis para permitir corrigir o caminho.
            continue;
        }
        let line_root = if spec.path == "." {
            canonical.clone()
        } else {
            canonical.join(&spec.path)
        };
        let line_canonical =
            fs::canonicalize(&line_root).map_err(|_| FileError::NotFound(spec.path.clone()))?;
        if !line_canonical.starts_with(&canonical) {
            return Err(FileError::PathNotAllowed(format!(
                "linha fora da raiz da fábrica: {}",
                spec.path
            )));
        }
        for name in ["factory.yaml", EXPORTS_FILE] {
            let rel = join_rel(&spec.path, name);
            if let Ok(meta) = fs::symlink_metadata(canonical.join(&rel)) {
                if meta.file_type().is_symlink() {
                    return Err(FileError::PathNotAllowed(format!(
                        "link simbólico não é permitido em {rel}"
                    )));
                }
            }
        }
        for dir in KNOWN_DIRS {
            let rel_dir = join_rel(&spec.path, dir);
            let dir_path = canonical.join(&rel_dir);
            let meta = match fs::symlink_metadata(&dir_path) {
                Ok(meta) => meta,
                Err(err) if err.kind() == std::io::ErrorKind::NotFound => continue,
                Err(err) => return Err(FileError::Io(err)),
            };
            if meta.file_type().is_symlink() {
                return Err(FileError::PathNotAllowed(format!(
                    "link simbólico não é permitido em {rel_dir}"
                )));
            }
            if !meta.is_dir() {
                continue;
            }
            validate_tree_no_symlink(&dir_path, &rel_dir)?;
        }
    }
    Ok(canonical)
}

fn validate_tree_no_symlink(dir: &Path, rel: &str) -> Result<(), FileError> {
    let read = fs::read_dir(dir)?;
    for entry in read.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let entry_rel = format!("{rel}/{name}");
        let meta = fs::symlink_metadata(entry.path())?;
        if meta.file_type().is_symlink() {
            return Err(FileError::PathNotAllowed(format!(
                "link simbólico não é permitido em {entry_rel}"
            )));
        }
        if meta.is_dir() {
            validate_tree_no_symlink(&entry.path(), &entry_rel)?;
        }
    }
    Ok(())
}

fn load_line_specs(root: &Path) -> Result<Vec<LineSpec>, FileError> {
    let manifest_path = root.join("polv-factory.yaml");
    let manifest_meta = match fs::symlink_metadata(&manifest_path) {
        Ok(meta) => Some(meta),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => None,
        Err(err) => return Err(FileError::Io(err)),
    };
    if let Some(meta) = manifest_meta {
        if meta.file_type().is_symlink() {
            return Err(FileError::PathNotAllowed(
                "polv-factory.yaml não pode ser um link simbólico".into(),
            ));
        }
        if meta.len() > MAX_FILE_BYTES {
            return Err(FileError::TooLarge("polv-factory.yaml".into()));
        }
        let raw = fs::read_to_string(&manifest_path)?;
        let value = match parse_yaml(&raw) {
            Ok(value) => value,
            Err(_) => return Ok(Vec::new()),
        };
        let mut specs = Vec::new();
        let mut seen_ids = BTreeSet::new();
        let mut seen_paths = BTreeSet::new();
        if let Some(lines) = value.get("lines").and_then(|v| v.as_array()) {
            for item in lines {
                let id = item.get("id").and_then(|v| v.as_str()).unwrap_or("").trim();
                let path = item
                    .get("path")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim();
                if id.is_empty() || !safe_segments(path).is_some() {
                    continue;
                }
                if path == "."
                    || !seen_ids.insert(id.to_string())
                    || !seen_paths.insert(path.to_string())
                {
                    continue;
                }
                specs.push(LineSpec {
                    id: id.to_string(),
                    path: path.to_string(),
                });
            }
        }
        return Ok(specs);
    }
    let single = root.join("factory.yaml");
    match fs::symlink_metadata(&single) {
        Ok(meta) => {
            if meta.file_type().is_symlink() {
                return Err(FileError::PathNotAllowed(
                    "factory.yaml não pode ser um link simbólico".into(),
                ));
            }
            Ok(vec![LineSpec {
                id: "default".into(),
                path: ".".into(),
            }])
        }
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(err) => Err(FileError::Io(err)),
    }
}

fn classify_allowed(rel: &str, specs: &[LineSpec]) -> Result<AllowedFile, FileError> {
    let _segments = safe_segments(rel)
        .ok_or_else(|| FileError::PathNotAllowed("caminho fora da allowlist OFS".into()))?;
    if rel == "polv-factory.yaml" {
        return Ok(AllowedFile {
            path: rel.to_string(),
            display_path: "polv-factory.yaml".into(),
            line_id: None,
            line_path: None,
            group: "manifest",
            kind: "manifest",
            label: "polv-factory.yaml".into(),
        });
    }
    if rel == EXPORTS_FILE {
        return Ok(AllowedFile {
            path: rel.to_string(),
            display_path: EXPORTS_FILE.into(),
            line_id: None,
            line_path: None,
            group: "exports",
            kind: "component-exports",
            label: EXPORTS_FILE.into(),
        });
    }
    for spec in specs {
        let prefix = if spec.path == "." {
            String::new()
        } else {
            format!("{}/", spec.path)
        };
        let Some(tail) = rel.strip_prefix(&prefix) else {
            continue;
        };
        if spec.path != "." && rel == spec.path {
            continue;
        }
        if tail == "factory.yaml" || tail == EXPORTS_FILE {
            return Ok(AllowedFile {
                path: rel.to_string(),
                display_path: tail.to_string(),
                line_id: Some(spec.id.clone()),
                line_path: Some(spec.path.clone()),
                group: if tail == "factory.yaml" {
                    "line"
                } else {
                    "exports"
                },
                kind: if tail == "factory.yaml" {
                    "factory-yaml"
                } else {
                    "component-exports"
                },
                label: tail.to_string(),
            });
        }
        let parts: Vec<&str> = tail.split('/').collect();
        let allowed = match parts.as_slice() {
            ["workers", name, "worker.md"] if safe_component(name) => {
                Some(("workers", "worker", (*name).to_string()))
            }
            ["automations", name, "automation.md"] if safe_component(name) => {
                Some(("automations", "automation", (*name).to_string()))
            }
            ["scorers", slug, "scorer.md"] if safe_component(slug) => {
                Some(("scorers", "scorer", (*slug).to_string()))
            }
            ["runners", file] if file.ends_with(".yaml") && safe_component(file) => Some((
                "runners",
                "runner",
                file.trim_end_matches(".yaml").to_string(),
            )),
            ["webhooks", file] if file.ends_with(".yaml") && safe_component(file) => Some((
                "webhooks",
                "webhook",
                file.trim_end_matches(".yaml").to_string(),
            )),
            ["benchmarks", suite, "suite.yaml"] if safe_component(suite) => {
                Some(("benchmarks", "benchmark-suite", (*suite).to_string()))
            }
            ["benchmarks", suite, "tasks", file]
                if safe_component(suite) && file.ends_with(".yaml") && safe_component(file) =>
            {
                Some((
                    "benchmarks",
                    "benchmark-task",
                    format!("{suite}/{}", file.trim_end_matches(".yaml")),
                ))
            }
            ["imports", file]
                if (file.ends_with(".yaml") || file.ends_with(".yml")) && safe_component(file) =>
            {
                Some(("imports", "import", (*file).to_string()))
            }
            ["settings", file] if file.ends_with(".yaml") && safe_component(file) => {
                Some(("settings", "setting", (*file).to_string()))
            }
            _ => None,
        };
        if let Some((group, kind, label)) = allowed {
            return Ok(AllowedFile {
                path: rel.to_string(),
                display_path: tail.to_string(),
                line_id: Some(spec.id.clone()),
                line_path: Some(spec.path.clone()),
                group,
                kind,
                label,
            });
        }
    }
    Err(FileError::PathNotAllowed(format!(
        "arquivo fora da allowlist OFS: {rel}"
    )))
}

#[cfg(unix)]
mod unix {
    use super::{FileError, MAX_FILE_BYTES};
    use std::ffi::CString;
    use std::fs::File;
    use std::io::Read;
    use std::os::fd::{AsRawFd, FromRawFd, RawFd};
    use std::time::{SystemTime, UNIX_EPOCH};

    pub struct Fd(RawFd);

    impl Drop for Fd {
        fn drop(&mut self) {
            if self.0 >= 0 {
                unsafe {
                    libc::close(self.0);
                }
            }
        }
    }

    fn map_open_error(err: std::io::Error, label: &str) -> FileError {
        match err.raw_os_error() {
            Some(libc::ELOOP) => {
                FileError::PathNotAllowed(format!("link simbólico não permitido em {label}"))
            }
            Some(libc::ENOENT) | Some(libc::ENOTDIR) => FileError::NotFound(label.to_string()),
            Some(libc::EACCES) | Some(libc::EPERM) => {
                FileError::PathNotAllowed(format!("sem permissão em {label}"))
            }
            _ => FileError::Io(err),
        }
    }

    pub fn open_root(root: &std::path::Path) -> Result<Fd, FileError> {
        let c = CString::new(root.to_string_lossy().as_bytes())
            .map_err(|_| FileError::Invalid("caminho com NUL".into()))?;
        let fd = unsafe {
            libc::open(
                c.as_ptr(),
                libc::O_RDONLY | libc::O_DIRECTORY | libc::O_CLOEXEC | libc::O_NOFOLLOW,
            )
        };
        if fd < 0 {
            return Err(map_open_error(std::io::Error::last_os_error(), "raiz"));
        }
        Ok(Fd(fd))
    }

    fn dup_fd(fd: RawFd) -> Result<Fd, FileError> {
        let dup = unsafe { libc::dup(fd) };
        if dup < 0 {
            return Err(FileError::Io(std::io::Error::last_os_error()));
        }
        Ok(Fd(dup))
    }

    fn open_parent(root_fd: RawFd, segments: &[&str]) -> Result<(Fd, CString), FileError> {
        let mut current = dup_fd(root_fd)?;
        for segment in &segments[..segments.len().saturating_sub(1)] {
            let c = CString::new(*segment)
                .map_err(|_| FileError::Invalid("segmento inválido".into()))?;
            let fd = unsafe {
                libc::openat(
                    current.0,
                    c.as_ptr(),
                    libc::O_RDONLY | libc::O_DIRECTORY | libc::O_NOFOLLOW | libc::O_CLOEXEC,
                )
            };
            if fd < 0 {
                return Err(map_open_error(std::io::Error::last_os_error(), segment));
            }
            current = Fd(fd);
        }
        let name = CString::new(*segments.last().unwrap_or(&""))
            .map_err(|_| FileError::Invalid("nome inválido".into()))?;
        Ok((current, name))
    }

    fn read_at(parent: &Fd, name: &CString, label: &str) -> Result<Vec<u8>, FileError> {
        let fd = unsafe {
            libc::openat(
                parent.0,
                name.as_ptr(),
                libc::O_RDONLY | libc::O_NOFOLLOW | libc::O_CLOEXEC,
            )
        };
        if fd < 0 {
            return Err(map_open_error(std::io::Error::last_os_error(), label));
        }
        let mut file = unsafe { File::from_raw_fd(fd) };
        let mut stat: libc::stat = unsafe { std::mem::zeroed() };
        if unsafe { libc::fstat(file.as_raw_fd(), &mut stat) } != 0 {
            return Err(FileError::Io(std::io::Error::last_os_error()));
        }
        if stat.st_mode & libc::S_IFMT != libc::S_IFREG {
            return Err(FileError::NotFound(label.to_string()));
        }
        if stat.st_size as u64 > MAX_FILE_BYTES {
            return Err(FileError::TooLarge(label.to_string()));
        }
        let mut bytes = Vec::new();
        let mut buffer = [0u8; 8192];
        loop {
            let read = file.read(&mut buffer).map_err(FileError::Io)?;
            if read == 0 {
                break;
            }
            bytes.extend_from_slice(&buffer[..read]);
            if bytes.len() as u64 > MAX_FILE_BYTES {
                return Err(FileError::TooLarge(label.to_string()));
            }
        }
        Ok(bytes)
    }

    pub fn read_secure(root_fd: &Fd, segments: &[&str], label: &str) -> Result<Vec<u8>, FileError> {
        let (parent, name) = open_parent(root_fd.0, segments)?;
        read_at(&parent, &name, label)
    }

    fn write_all(fd: RawFd, bytes: &[u8]) -> Result<(), FileError> {
        let mut written = 0usize;
        while written < bytes.len() {
            let n = unsafe {
                libc::write(
                    fd,
                    bytes[written..].as_ptr() as *const libc::c_void,
                    bytes.len() - written,
                )
            };
            if n < 0 {
                let err = std::io::Error::last_os_error();
                if err.kind() == std::io::ErrorKind::Interrupted {
                    continue;
                }
                return Err(FileError::Io(err));
            }
            if n == 0 {
                return Err(FileError::Io(std::io::Error::new(
                    std::io::ErrorKind::WriteZero,
                    "escrita vazia",
                )));
            }
            written += n as usize;
        }
        Ok(())
    }

    pub fn write_atomic_secure(
        root_fd: &Fd,
        segments: &[&str],
        label: &str,
        bytes: &[u8],
    ) -> Result<(), FileError> {
        if bytes.len() as u64 > MAX_FILE_BYTES {
            return Err(FileError::TooLarge(label.to_string()));
        }
        let (parent, name) = open_parent(root_fd.0, segments)?;
        // Re-check current target exists, is a regular file, and is not a symlink.
        let _current = read_at(&parent, &name, label)?;
        let mut temp_name = CString::new("").unwrap();
        let mut temp_fd = -1i32;
        for attempt in 0..100u32 {
            let nanos = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            let candidate = format!(".polv-tmp-{}-{}-{}", std::process::id(), nanos, attempt);
            let c = CString::new(candidate.clone())
                .map_err(|_| FileError::Invalid("nome temporário inválido".into()))?;
            let fd = unsafe {
                libc::openat(
                    parent.0,
                    c.as_ptr(),
                    libc::O_WRONLY
                        | libc::O_CREAT
                        | libc::O_EXCL
                        | libc::O_NOFOLLOW
                        | libc::O_CLOEXEC,
                    0o600,
                )
            };
            if fd >= 0 {
                temp_name = c;
                temp_fd = fd;
                break;
            }
            let err = std::io::Error::last_os_error();
            if err.raw_os_error() == Some(libc::EEXIST) {
                continue;
            }
            return Err(map_open_error(err, label));
        }
        if temp_fd < 0 {
            return Err(FileError::Io(std::io::Error::new(
                std::io::ErrorKind::AlreadyExists,
                "não foi possível criar o arquivo temporário",
            )));
        }
        let write_result = (|| -> Result<(), FileError> {
            write_all(temp_fd, bytes)?;
            if unsafe { libc::fsync(temp_fd) } != 0 {
                return Err(FileError::Io(std::io::Error::last_os_error()));
            }
            Ok(())
        })();
        unsafe {
            libc::close(temp_fd);
        }
        if let Err(err) = write_result {
            unsafe {
                libc::unlinkat(parent.0, temp_name.as_ptr(), 0);
            }
            return Err(err);
        }
        let rename =
            unsafe { libc::renameat(parent.0, temp_name.as_ptr(), parent.0, name.as_ptr()) };
        if rename != 0 {
            let err = std::io::Error::last_os_error();
            unsafe {
                libc::unlinkat(parent.0, temp_name.as_ptr(), 0);
            }
            return Err(FileError::Io(err));
        }
        let _ = unsafe { libc::fsync(parent.0) };
        Ok(())
    }
}

#[cfg(not(unix))]
mod unix {
    use super::{FileError, MAX_FILE_BYTES};
    use std::path::Path;

    pub struct Fd(pub std::path::PathBuf);

    pub fn open_root(root: &Path) -> Result<Fd, FileError> {
        Ok(Fd(root.to_path_buf()))
    }

    pub fn read_secure(root_fd: &Fd, segments: &[&str], label: &str) -> Result<Vec<u8>, FileError> {
        let path = root_fd
            .0
            .join(segments.iter().collect::<std::path::PathBuf>());
        let meta = std::fs::symlink_metadata(&path)?;
        if meta.file_type().is_symlink() {
            return Err(FileError::PathNotAllowed(label.to_string()));
        }
        if meta.len() > MAX_FILE_BYTES {
            return Err(FileError::TooLarge(label.to_string()));
        }
        Ok(std::fs::read(path)?)
    }

    pub fn write_atomic_secure(
        root_fd: &Fd,
        segments: &[&str],
        label: &str,
        bytes: &[u8],
    ) -> Result<(), FileError> {
        if bytes.len() as u64 > MAX_FILE_BYTES {
            return Err(FileError::TooLarge(label.to_string()));
        }
        let path = root_fd
            .0
            .join(segments.iter().collect::<std::path::PathBuf>());
        let meta = std::fs::symlink_metadata(&path)?;
        if meta.file_type().is_symlink() {
            return Err(FileError::PathNotAllowed(label.to_string()));
        }
        let temp = path.with_extension(format!("polv-tmp-{}", std::process::id()));
        std::fs::write(&temp, bytes)?;
        std::fs::rename(&temp, &path)?;
        Ok(())
    }
}

fn open_secure_read(root: &Path, rel: &str) -> Result<Vec<u8>, FileError> {
    let segments = safe_segments(rel).ok_or_else(|| FileError::PathNotAllowed(rel.to_string()))?;
    let canonical = validate_factory_root(root)?;
    let root_fd = unix::open_root(&canonical)?;
    let bytes = unix::read_secure(&root_fd, &segments, rel)?;
    if bytes.len() as u64 > MAX_FILE_BYTES {
        return Err(FileError::TooLarge(rel.to_string()));
    }
    Ok(bytes)
}

fn read_text_file(root: &Path, rel: &str) -> Result<(String, String), FileError> {
    let bytes = open_secure_read(root, rel)?;
    let size = bytes.len() as u64;
    let content = String::from_utf8(bytes)
        .map_err(|_| FileError::Invalid(format!("{rel} não é UTF-8 válido")))?;
    let _ = size;
    let version = sha256_version(content.as_bytes());
    Ok((content, version))
}

pub fn read_factory_file(root: &Path, rel: &str) -> Result<FactoryFileRead, FileError> {
    let canonical = validate_factory_root(root)?;
    let specs = load_line_specs(&canonical)?;
    let allowed = classify_allowed(rel, &specs)?;
    let (content, version) = read_text_file(&canonical, rel)?;
    let size_bytes = content.len() as u64;
    Ok(FactoryFileRead {
        path: allowed.path,
        display_path: allowed.display_path,
        content,
        version,
        size_bytes,
    })
}

pub fn write_factory_file(
    root: &Path,
    rel: &str,
    content: &str,
    expected_version: &str,
) -> Result<FactoryFileWrite, FileError> {
    if expected_version.trim().is_empty() {
        return Err(FileError::Invalid("versão esperada obrigatória".into()));
    }
    if content.len() as u64 > MAX_FILE_BYTES {
        return Err(FileError::TooLarge(rel.to_string()));
    }
    let canonical = validate_factory_root(root)?;
    let specs = load_line_specs(&canonical)?;
    let allowed = classify_allowed(rel, &specs)?;
    let segments = safe_segments(rel).ok_or_else(|| FileError::PathNotAllowed(rel.to_string()))?;
    let root_fd = unix::open_root(&canonical)?;
    let current = unix::read_secure(&root_fd, &segments, rel)?;
    let current_version = sha256_version(&current);
    if current_version != expected_version.trim() {
        return Err(FileError::Conflict(format!(
            "{rel} mudou no disco desde a leitura"
        )));
    }
    unix::write_atomic_secure(&root_fd, &segments, rel, content.as_bytes())?;
    let version = sha256_version(content.as_bytes());
    let view = crate::inspect_factory(&canonical).map_err(|err| match err {
        crate::FactoryError::Invalid(msg) => FileError::Invalid(msg),
        crate::FactoryError::NotFound(msg) => FileError::NotFound(msg),
        crate::FactoryError::Io(err) => FileError::Io(err),
    })?;
    Ok(FactoryFileWrite {
        path: allowed.path,
        display_path: allowed.display_path,
        version,
        view,
    })
}

fn ensure_listable_dir(root: &Path, rel_dir: &str) -> Result<bool, FileError> {
    let segments = match safe_segments(rel_dir) {
        Some(segments) => segments,
        None => return Err(FileError::PathNotAllowed(rel_dir.to_string())),
    };
    let mut current = root.to_path_buf();
    for segment in segments {
        current.push(segment);
        let meta = match fs::symlink_metadata(&current) {
            Ok(meta) => meta,
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => return Ok(false),
            Err(err) => return Err(FileError::Io(err)),
        };
        if meta.file_type().is_symlink() {
            return Err(FileError::PathNotAllowed(format!(
                "link simbólico não permitido em {rel_dir}"
            )));
        }
        if !meta.is_dir() {
            return Ok(false);
        }
    }
    Ok(true)
}

fn list_safe_dir(root: &Path, rel_dir: &str) -> Result<Vec<(String, fs::FileType)>, FileError> {
    if !ensure_listable_dir(root, rel_dir)? {
        return Ok(Vec::new());
    }
    let dir = root.join(rel_dir);
    let mut out = Vec::new();
    for entry in fs::read_dir(&dir)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        let meta = fs::symlink_metadata(entry.path())?;
        if meta.file_type().is_symlink() {
            return Err(FileError::PathNotAllowed(format!(
                "link simbólico não permitido em {rel_dir}/{name}"
            )));
        }
        out.push((name, meta.file_type()));
    }
    out.sort_by(|a, b| a.0.cmp(&b.0));
    Ok(out)
}

fn frontmatter_label(path: &Path, keys: &[&str]) -> Option<String> {
    let raw = fs::read_to_string(path).ok()?;
    let normalized = raw.replace("\r\n", "\n");
    let mut lines = normalized.lines();
    if lines.next()?.trim() != "---" {
        return None;
    }
    let mut yaml = Vec::new();
    let mut closed = false;
    for line in lines {
        if line.trim() == "---" {
            closed = true;
            break;
        }
        yaml.push(line);
    }
    if !closed {
        return None;
    }
    let value = parse_yaml(&yaml.join("\n")).ok()?;
    for key in keys {
        if let Some(text) = value.get(*key).and_then(|v| v.as_str()) {
            let trimmed = text.trim();
            if !trimmed.is_empty() {
                return Some(trimmed.to_string());
            }
        }
    }
    None
}

fn file_entry(
    root: &Path,
    allowed: &AllowedFile,
    specs: &[LineSpec],
) -> Result<Option<FactoryFileEntry>, FileError> {
    let _ = specs;
    let path = root.join(&allowed.path);
    let meta = match fs::symlink_metadata(&path) {
        Ok(meta) => meta,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(err) => return Err(FileError::Io(err)),
    };
    if meta.file_type().is_symlink() {
        return Err(FileError::PathNotAllowed(format!(
            "link simbólico não permitido em {}",
            allowed.path
        )));
    }
    if !meta.is_file() {
        return Ok(None);
    }
    let label = match allowed.kind {
        "automation" => frontmatter_label(&path, &["displayName", "name"])
            .unwrap_or_else(|| allowed.label.clone()),
        "scorer" => frontmatter_label(&path, &["name"]).unwrap_or_else(|| allowed.label.clone()),
        _ => allowed.label.clone(),
    };
    Ok(Some(FactoryFileEntry {
        path: allowed.path.clone(),
        display_path: allowed.display_path.clone(),
        line_id: allowed.line_id.clone(),
        line_path: allowed.line_path.clone(),
        group: allowed.group.to_string(),
        kind: allowed.kind.to_string(),
        label,
        size_bytes: meta.len(),
    }))
}

pub fn list_factory_files(root: &Path) -> Result<Vec<FactoryFileEntry>, FileError> {
    let canonical = validate_factory_root(root)?;
    let specs = load_line_specs(&canonical)?;
    let mut entries = Vec::new();
    let mut seen = BTreeSet::new();
    let push_path = |rel: String,
                     entries: &mut Vec<FactoryFileEntry>,
                     seen: &mut BTreeSet<String>|
     -> Result<(), FileError> {
        if !seen.insert(rel.clone()) {
            return Ok(());
        }
        let allowed = classify_allowed(&rel, &specs)?;
        if let Some(entry) = file_entry(&canonical, &allowed, &specs)? {
            entries.push(entry);
        }
        Ok(())
    };
    for rel in ["polv-factory.yaml", EXPORTS_FILE] {
        push_path(rel.to_string(), &mut entries, &mut seen)?;
    }
    for spec in &specs {
        let prefix = if spec.path == "." {
            String::new()
        } else {
            format!("{}/", spec.path)
        };
        for rel_file in ["factory.yaml", EXPORTS_FILE] {
            push_path(format!("{prefix}{rel_file}"), &mut entries, &mut seen)?;
        }
        let workers_dir = format!("{prefix}workers");
        for (name, ft) in list_safe_dir(&canonical, &workers_dir)? {
            if ft.is_dir() && safe_component(&name) {
                push_path(
                    format!("{workers_dir}/{name}/worker.md"),
                    &mut entries,
                    &mut seen,
                )?;
            }
        }
        for group in ["automations", "scorers"] {
            let dir_rel = format!("{prefix}{group}");
            let leaf = if group == "automations" {
                "automation.md"
            } else {
                "scorer.md"
            };
            for (name, ft) in list_safe_dir(&canonical, &dir_rel)? {
                if ft.is_dir() && safe_component(&name) {
                    push_path(format!("{dir_rel}/{name}/{leaf}"), &mut entries, &mut seen)?;
                }
            }
        }
        for group in ["runners", "webhooks"] {
            let dir_rel = format!("{prefix}{group}");
            for (name, ft) in list_safe_dir(&canonical, &dir_rel)? {
                if ft.is_file() && name.ends_with(".yaml") && safe_component(&name) {
                    push_path(format!("{dir_rel}/{name}"), &mut entries, &mut seen)?;
                }
            }
        }
        let bench_dir = format!("{prefix}benchmarks");
        for (suite, ft) in list_safe_dir(&canonical, &bench_dir)? {
            if !ft.is_dir() || !safe_component(&suite) {
                continue;
            }
            let suite_rel = format!("{bench_dir}/{suite}");
            push_path(format!("{suite_rel}/suite.yaml"), &mut entries, &mut seen)?;
            let tasks_rel = format!("{suite_rel}/tasks");
            for (task, task_ft) in list_safe_dir(&canonical, &tasks_rel)? {
                if task_ft.is_file() && task.ends_with(".yaml") && safe_component(&task) {
                    push_path(format!("{tasks_rel}/{task}"), &mut entries, &mut seen)?;
                }
            }
        }
        let imports_dir = format!("{prefix}imports");
        for (name, ft) in list_safe_dir(&canonical, &imports_dir)? {
            if ft.is_file()
                && (name.ends_with(".yaml") || name.ends_with(".yml"))
                && safe_component(&name)
            {
                push_path(format!("{imports_dir}/{name}"), &mut entries, &mut seen)?;
            }
        }
        let settings_dir = format!("{prefix}settings");
        for (name, ft) in list_safe_dir(&canonical, &settings_dir)? {
            if ft.is_file() && name.ends_with(".yaml") && safe_component(&name) {
                push_path(format!("{settings_dir}/{name}"), &mut entries, &mut seen)?;
            }
        }
    }
    let group_order = [
        "manifest",
        "exports",
        "line",
        "workers",
        "automations",
        "scorers",
        "runners",
        "webhooks",
        "benchmarks",
        "imports",
        "settings",
    ];
    entries.sort_by(|a, b| {
        let ga = group_order.iter().position(|g| *g == a.group).unwrap_or(99);
        let gb = group_order.iter().position(|g| *g == b.group).unwrap_or(99);
        ga.cmp(&gb).then_with(|| a.path.cmp(&b.path))
    });
    Ok(entries)
}

pub fn resolve_factory_line_root(root: &Path, line_path: &str) -> Result<PathBuf, FileError> {
    let canonical = validate_root(root)?;
    if line_path == "." {
        return Ok(canonical);
    }
    check_components_no_symlink(&canonical, line_path)?;
    let joined = canonical.join(line_path);
    let canonical_line =
        fs::canonicalize(&joined).map_err(|_| FileError::NotFound(line_path.to_string()))?;
    if !canonical_line.starts_with(&canonical) {
        return Err(FileError::PathNotAllowed(line_path.to_string()));
    }
    Ok(canonical_line)
}

pub fn validate_rel_inside(root: &Path, rel: &str) -> bool {
    if !matches!(
        Path::new(rel).components().next(),
        Some(Component::Normal(_))
    ) {
        return false;
    }
    check_components_no_symlink(root, rel).is_ok()
}

pub fn safe_read_text_bounded(root: &Path, rel: &str) -> Result<String, FileError> {
    let bytes = open_secure_read(root, rel)?;
    String::from_utf8(bytes).map_err(|_| FileError::Invalid(format!("{rel} não é UTF-8 válido")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{create_factory_in, inspect_factory};
    use std::sync::atomic::{AtomicU64, Ordering};

    static SEQ: AtomicU64 = AtomicU64::new(0);

    fn temp_root(label: &str) -> PathBuf {
        let id = SEQ.fetch_add(1, Ordering::Relaxed);
        let base = std::env::temp_dir().join(format!(
            "polv-files-test-{label}-{}-{id}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();
        base
    }

    #[test]
    fn allowlist_read_write_version_conflict_and_deleted_file() {
        let base = temp_root("roundtrip");
        let root = create_factory_in(&base, "Oficial").unwrap();
        let entries = list_factory_files(&root).unwrap();
        let paths: Vec<&str> = entries.iter().map(|entry| entry.path.as_str()).collect();
        assert!(paths.contains(&"polv-factory.yaml"));
        assert!(paths.iter().any(|path| path.ends_with("/factory.yaml")));
        assert!(paths.iter().any(|path| path.ends_with("/worker.md")));
        let factory_yaml = entries
            .iter()
            .find(|entry| entry.kind == "factory-yaml")
            .unwrap();
        assert_eq!(factory_yaml.display_path, "factory.yaml");
        assert_eq!(factory_yaml.line_id.as_deref(), Some("oficial"));
        let read = read_factory_file(&root, &factory_yaml.path).unwrap();
        assert!(read.version.starts_with("sha256:"));
        assert_eq!(read.version.len(), 7 + 64);
        assert!(read.content.contains("blueprint:"));

        let updated = format!("{}\n# editado\n", read.content);
        let written =
            write_factory_file(&root, &factory_yaml.path, &updated, &read.version).unwrap();
        assert!(written.version.starts_with("sha256:"));
        assert_ne!(written.version, read.version);
        assert_eq!(
            fs::read_to_string(root.join(&factory_yaml.path)).unwrap(),
            updated
        );
        let after = read_factory_file(&root, &factory_yaml.path).unwrap();
        assert_eq!(after.content, updated);
        assert_eq!(after.version, written.version);

        // Alteração externa: o token antigo conflita e não sobrescreve.
        let external = format!("{updated}\n# externo\n");
        fs::write(root.join(&factory_yaml.path), &external).unwrap();
        let err =
            write_factory_file(&root, &factory_yaml.path, "manual", &written.version).unwrap_err();
        assert!(matches!(err, FileError::Conflict(_)));
        assert_eq!(
            fs::read_to_string(root.join(&factory_yaml.path)).unwrap(),
            external
        );

        // Caminhos fora da allowlist, traversal, ocultos e absolutos são rejeitados.
        for bad in [
            "/etc/passwd",
            "../fora.yaml",
            "workers/.oculto/worker.md",
            "polv-factory.yaml/../x",
            "workers/foreman/outro.md",
            "README.md",
            r"workers\foreman\worker.md",
            "lines/foo/../../x.yaml",
        ] {
            assert!(
                matches!(
                    read_factory_file(&root, bad),
                    Err(FileError::PathNotAllowed(_))
                ),
                "caminho deveria ser rejeitado: {bad}"
            );
        }

        // Alvo removido retorna 404.
        fs::remove_file(root.join(&factory_yaml.path)).unwrap();
        assert!(matches!(
            read_factory_file(&root, &factory_yaml.path),
            Err(FileError::NotFound(_))
        ));
        assert!(matches!(
            write_factory_file(&root, &factory_yaml.path, "x", &after.version),
            Err(FileError::NotFound(_))
        ));

        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn yaml_invalido_e_gravado_e_diagnosticado_sem_rollback() {
        let base = temp_root("invalid-yaml");
        let root = create_factory_in(&base, "Invalida").unwrap();
        let entries = list_factory_files(&root).unwrap();
        let factory_yaml = entries
            .iter()
            .find(|entry| entry.kind == "factory-yaml")
            .unwrap();
        let read = read_factory_file(&root, &factory_yaml.path).unwrap();
        let broken = "schemaVersion: \"0.2.0\"\nblueprint: [\nquebrado\n";
        let written = write_factory_file(&root, &factory_yaml.path, broken, &read.version).unwrap();
        assert_eq!(
            fs::read_to_string(root.join(&factory_yaml.path)).unwrap(),
            broken
        );
        assert!(written.view.lines[0]
            .diagnostics
            .iter()
            .any(|issue| issue.severity == "error"));
        assert!(!written.view.lines[0].valid);
        let reloaded = read_factory_file(&root, &factory_yaml.path).unwrap();
        assert_eq!(reloaded.content, broken);
        assert_eq!(reloaded.version, written.version);
        let inspect = inspect_factory(&root).unwrap();
        assert!(!inspect.lines[0].valid);
        let _ = fs::remove_dir_all(base);
    }

    #[cfg(unix)]
    #[test]
    fn symlinks_em_raiz_linha_e_diretorios_conhecidos_sao_rejeitados() {
        use std::os::unix::fs::symlink;
        let base = temp_root("symlink");
        let outside = base.join("fora");
        fs::create_dir_all(outside.join("workers/foreman")).unwrap();
        fs::write(
            outside.join("factory.yaml"),
            "schemaVersion: \"0.2.0\"\nname: Fora\n",
        )
        .unwrap();
        fs::write(
            outside.join("workers/foreman/worker.md"),
            "---\nworkerRole: foreman\n---\nFora\n",
        )
        .unwrap();

        // Raiz symlink.
        let link_root = base.join("root-link");
        symlink(&outside, &link_root).unwrap();
        assert!(matches!(
            read_factory_file(&link_root, "factory.yaml"),
            Err(FileError::PathNotAllowed(_))
        ));
        assert!(matches!(
            inspect_factory(&link_root),
            Err(crate::FactoryError::Invalid(_))
        ));

        // Linha do manifesto symlink para fora da raiz.
        let manifest_root = base.join("manifest-root");
        fs::create_dir_all(manifest_root.join("lines")).unwrap();
        fs::write(
            manifest_root.join("polv-factory.yaml"),
            "schemaVersion: 1\nname: Raiz\nlines:\n  - id: fora\n    name: Fora\n    path: lines/fora\n",
        )
        .unwrap();
        symlink(&outside, manifest_root.join("lines/fora")).unwrap();
        let view = inspect_factory(&manifest_root).unwrap();
        assert!(view
            .diagnostics
            .iter()
            .any(|issue| issue.severity == "error"));
        assert!(view.lines.is_empty());
        assert!(matches!(
            list_factory_files(&manifest_root),
            Err(FileError::PathNotAllowed(_))
        ));
        assert!(matches!(
            read_factory_file(&manifest_root, "lines/fora/factory.yaml"),
            Err(FileError::PathNotAllowed(_))
        ));

        // Diretório conhecido (workers) symlink para fora: inspeção acusa e não carrega worker externo.
        let dir_root = base.join("dir-root");
        fs::create_dir_all(&dir_root).unwrap();
        fs::write(
            dir_root.join("factory.yaml"),
            "schemaVersion: \"0.2.0\"\nname: Dir\nrepositories: []\nworkerDefaults: {}\nblueprint:\n  worker: foreman\n  start:\n    to: build\n  stages:\n    build:\n      worker: foreman\n      prompt: ok\n      to: end\n",
        )
        .unwrap();
        symlink(outside.join("workers"), dir_root.join("workers")).unwrap();
        let view = inspect_factory(&dir_root).unwrap();
        assert!(view.lines[0]
            .diagnostics
            .iter()
            .any(|issue| issue.code == "symlink"));
        assert!(view.lines[0].workers.is_empty());
        assert!(!view.lines[0].valid);
        assert!(matches!(
            list_factory_files(&dir_root),
            Err(FileError::PathNotAllowed(_))
        ));
        assert!(matches!(
            read_factory_file(&dir_root, "workers/foreman/worker.md"),
            Err(FileError::PathNotAllowed(_))
        ));

        // Arquivo conhecido symlink (factory.yaml).
        let file_root = base.join("file-root");
        fs::create_dir_all(&file_root).unwrap();
        symlink(outside.join("factory.yaml"), file_root.join("factory.yaml")).unwrap();
        let view = inspect_factory(&file_root).unwrap();
        assert!(view
            .diagnostics
            .iter()
            .chain(view.lines[0].diagnostics.iter())
            .any(|issue| issue.code == "symlink"));
        assert!(matches!(
            read_factory_file(&file_root, "factory.yaml"),
            Err(FileError::PathNotAllowed(_))
        ));
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn trocar_path_da_linha_no_manifesto_nao_redireciona_escrita() {
        let base = temp_root("manifest-alias");
        let root = base.join("fabrica");
        fs::create_dir_all(root.join("linhas/a")).unwrap();
        fs::create_dir_all(root.join("linhas/b")).unwrap();
        fs::write(
            root.join("polv-factory.yaml"),
            "schemaVersion: 1\nname: Fab\nlines:\n  - id: a\n    name: A\n    path: linhas/a\n",
        )
        .unwrap();
        let a_content = "schemaVersion: \"0.2.0\"\nname: A\n";
        let b_content = "schemaVersion: \"0.2.0\"\nname: B\n";
        fs::write(root.join("linhas/a/factory.yaml"), a_content).unwrap();
        fs::write(root.join("linhas/b/factory.yaml"), b_content).unwrap();
        let read = read_factory_file(&root, "linhas/a/factory.yaml").unwrap();
        fs::write(
            root.join("polv-factory.yaml"),
            "schemaVersion: 1\nname: Fab\nlines:\n  - id: a\n    name: A\n    path: linhas/b\n",
        )
        .unwrap();
        let err = write_factory_file(
            &root,
            "linhas/a/factory.yaml",
            &format!("{a_content}# alterado\n"),
            &read.version,
        )
        .unwrap_err();
        assert!(matches!(err, FileError::PathNotAllowed(_)));
        assert_eq!(
            fs::read_to_string(root.join("linhas/a/factory.yaml")).unwrap(),
            a_content
        );
        assert_eq!(
            fs::read_to_string(root.join("linhas/b/factory.yaml")).unwrap(),
            b_content
        );
        assert!(list_factory_files(&root)
            .unwrap()
            .iter()
            .all(|entry| entry.path != "linhas/a/factory.yaml"));
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn arquivo_acima_de_um_mib_retorna_too_large() {
        let base = temp_root("too-large");
        let root = create_factory_in(&base, "Grande").unwrap();
        let entries = list_factory_files(&root).unwrap();
        let worker = entries.iter().find(|entry| entry.kind == "worker").unwrap();
        let read = read_factory_file(&root, &worker.path).unwrap();
        let huge = "x".repeat((MAX_FILE_BYTES as usize) + 1);
        assert!(matches!(
            write_factory_file(&root, &worker.path, &huge, &read.version),
            Err(FileError::TooLarge(_))
        ));
        assert_eq!(
            read_factory_file(&root, &worker.path).unwrap().content,
            read.content
        );
        fs::write(root.join(&worker.path), &huge).unwrap();
        assert!(matches!(
            read_factory_file(&root, &worker.path),
            Err(FileError::TooLarge(_))
        ));
        let _ = fs::remove_dir_all(base);
    }

    #[test]
    fn diretorio_de_linha_ausente_nao_bloqueia_manifesto_nem_arquivos_raiz() {
        let base = temp_root("missing-line");
        let root = base.join("fabrica");
        fs::create_dir_all(root.join("linhas").join("a")).unwrap();
        fs::write(
            root.join("polv-factory.yaml"),
            "schemaVersion: 1\nname: Fab\nlines:\n  - id: a\n    name: A\n    path: linhas/a\n",
        )
        .unwrap();
        fs::write(
            root.join("linhas/a/factory.yaml"),
            "schemaVersion: \"0.2.0\"\nname: A\n",
        )
        .unwrap();
        let read = read_factory_file(&root, "polv-factory.yaml").unwrap();
        let changed = read
            .content
            .replace("path: linhas/a", "path: linhas/ausente");
        let written =
            write_factory_file(&root, "polv-factory.yaml", &changed, &read.version).unwrap();
        assert!(written.view.lines.iter().any(|line| line
            .diagnostics
            .iter()
            .any(|issue| issue.severity == "error")));
        let listed = list_factory_files(&root).unwrap();
        assert!(listed.iter().any(|entry| entry.path == "polv-factory.yaml"));
        let manifest = read_factory_file(&root, "polv-factory.yaml").unwrap();
        assert_eq!(manifest.content, changed);
        let fixed = read_factory_file(&root, "polv-factory.yaml").unwrap();
        let repaired = write_factory_file(
            &root,
            "polv-factory.yaml",
            &fixed
                .content
                .replace("path: linhas/ausente", "path: linhas/a"),
            &fixed.version,
        )
        .unwrap();
        assert_eq!(repaired.view.lines.len(), 1);
        assert!(!repaired.view.lines[0]
            .diagnostics
            .iter()
            .any(|issue| issue.message.contains("diretório da linha não encontrado")));
        let _ = fs::remove_dir_all(base);
    }
}
