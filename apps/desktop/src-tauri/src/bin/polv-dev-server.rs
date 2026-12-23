use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::thread;

struct Request {
    method: String,
    path: String,
    headers: Vec<(String, String)>,
    body: Vec<u8>,
}

impl Request {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.as_str())
    }
}

fn read_request(stream: &mut TcpStream) -> Option<Request> {
    let mut buf = Vec::new();
    let mut tmp = [0u8; 4096];
    let mut header_end = None;
    loop {
        let n = stream.read(&mut tmp).ok()?;
        if n == 0 {
            break;
        }
        buf.extend_from_slice(&tmp[..n]);
        if let Some(pos) = find_header_end(&buf) {
            header_end = Some(pos);
            break;
        }
        if buf.len() > 256 * 1024 {
            return None;
        }
    }
    let end = header_end?;
    let head = String::from_utf8_lossy(&buf[..end]).to_string();
    let mut lines = head.lines();
    let first = lines.next()?;
    let parts: Vec<&str> = first.split_whitespace().collect();
    if parts.len() < 2 {
        return None;
    }
    let method = parts[0].to_string();
    let path = parts[1].to_string();
    let mut headers = Vec::new();
    let mut content_length = 0usize;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            let key = k.trim().to_ascii_lowercase();
            let value = v.trim().to_string();
            if key == "content-length" {
                content_length = value.parse().unwrap_or(0);
            }
            headers.push((key, value));
        }
    }
    if content_length > 8 * 1024 * 1024 {
        return None;
    }
    let body_start = end + 4;
    while buf.len() < body_start + content_length {
        let n = stream.read(&mut tmp).ok()?;
        if n == 0 {
            break;
        }
        buf.extend_from_slice(&tmp[..n]);
    }
    let body = buf
        .get(body_start..body_start + content_length.min(buf.len().saturating_sub(body_start)))
        .unwrap_or(&[])
        .to_vec();
    Some(Request {
        method,
        path,
        headers,
        body,
    })
}

fn find_header_end(buf: &[u8]) -> Option<usize> {
    buf.windows(4).position(|w| w == b"\r\n\r\n")
}

fn host_is_loopback(host: &str) -> bool {
    let value = host.trim().to_ascii_lowercase();
    if value.is_empty() {
        return false;
    }
    let hostname = if value.starts_with('[') {
        value
            .split(']')
            .next()
            .map(|inner| format!("{inner}]"))
            .unwrap_or_default()
    } else {
        value.split(':').next().unwrap_or("").to_string()
    };
    matches!(hostname.as_str(), "127.0.0.1" | "localhost" | "[::1]")
}

fn origin_is_allowed(origin: Option<&str>) -> bool {
    match origin {
        None => true,
        Some(raw) => matches!(
            raw.trim().to_ascii_lowercase().as_str(),
            "http://127.0.0.1:1420"
                | "http://localhost:1420"
                | "http://127.0.0.1:4174"
                | "http://localhost:4174"
        ),
    }
}

fn content_type_is_json(value: Option<&str>) -> bool {
    value
        .map(|raw| {
            raw.split(';')
                .next()
                .unwrap_or("")
                .trim()
                .eq_ignore_ascii_case("application/json")
        })
        .unwrap_or(false)
}

fn status_for_code(code: &str) -> &'static str {
    match code {
        "origin_not_allowed" => "403 Forbidden",
        "not_found" => "404 Not Found",
        "conflict" => "409 Conflict",
        "too_large" => "413 Payload Too Large",
        "opener_unavailable" | "store" | "io" => "500 Internal Server Error",
        _ => "400 Bad Request",
    }
}

fn respond(stream: &mut TcpStream, status: &str, body: &str) {
    let resp = format!(
        "HTTP/1.1 {status}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}

fn main() {
    let port = std::env::var("POLV_DEV_PORT").unwrap_or_else(|_| "4174".into());
    let db_path = std::env::var("POLV_DB")
        .map(PathBuf::from)
        .unwrap_or_else(|_| polv_store::default_db_path());
    let listener = TcpListener::bind(format!("127.0.0.1:{port}")).expect("bind dev server");
    eprintln!(
        "polv-dev-server em http://127.0.0.1:{port} (db: {})",
        db_path.display()
    );
    for stream in listener.incoming() {
        let Ok(mut stream) = stream else { continue };
        let db = db_path.clone();
        thread::spawn(move || {
            let Some(request) = read_request(&mut stream) else {
                respond(
                    &mut stream,
                    "400 Bad Request",
                    r#"{"code":"bad_request","message":"requisição inválida"}"#,
                );
                return;
            };
            let method = request.method.as_str();
            let path = request.path.as_str();
            if method == "GET" && path == "/__health" {
                respond(&mut stream, "200 OK", r#"{"ok":true}"#);
                return;
            }
            let Some(command) = path.strip_prefix("/__ipc/") else {
                respond(
                    &mut stream,
                    "404 Not Found",
                    r#"{"code":"not_found","message":"rota desconhecida"}"#,
                );
                return;
            };
            if !host_is_loopback(request.header("host").unwrap_or(""))
                || !origin_is_allowed(request.header("origin"))
                || !content_type_is_json(request.header("content-type"))
            {
                respond(
                    &mut stream,
                    "403 Forbidden",
                    r#"{"ok":false,"code":"origin_not_allowed","message":"origem ou conteúdo não permitido"}"#,
                );
                return;
            }
            let command = command.split('?').next().unwrap_or(command);
            let args: Value = if request.body.is_empty() {
                json!({})
            } else {
                match serde_json::from_slice(&request.body) {
                    Ok(v) => v,
                    Err(e) => {
                        respond(
                            &mut stream,
                            "400 Bad Request",
                            &json!({"ok": false, "code": "json", "message": e.to_string()})
                                .to_string(),
                        );
                        return;
                    }
                }
            };
            match polv_desktop::dispatch(&db, command, args) {
                Ok(data) => respond(
                    &mut stream,
                    "200 OK",
                    &json!({"ok": true, "data": data}).to_string(),
                ),
                Err(err) => {
                    let status = status_for_code(&err.code);
                    respond(
                        &mut stream,
                        status,
                        &json!({"ok": false, "code": err.code, "message": err.message}).to_string(),
                    );
                }
            }
        });
    }
}
