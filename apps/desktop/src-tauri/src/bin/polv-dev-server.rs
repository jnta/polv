use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::thread;

fn read_request(stream: &mut TcpStream) -> Option<(String, String, Vec<u8>)> {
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
    let mut content_length = 0usize;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("content-length") {
                content_length = v.trim().parse().unwrap_or(0);
            }
        }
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
    Some((method, path, body))
}

fn find_header_end(buf: &[u8]) -> Option<usize> {
    buf.windows(4).position(|w| w == b"\r\n\r\n")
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
            let Some((method, path, body)) = read_request(&mut stream) else {
                respond(
                    &mut stream,
                    "400 Bad Request",
                    r#"{"code":"bad_request","message":"requisição inválida"}"#,
                );
                return;
            };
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
            let command = command.split('?').next().unwrap_or(command);
            let args: Value = if body.is_empty() {
                json!({})
            } else {
                match serde_json::from_slice(&body) {
                    Ok(v) => v,
                    Err(e) => {
                        respond(
                            &mut stream,
                            "400 Bad Request",
                            &json!({"code":"json","message":e.to_string()}).to_string(),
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
                    let status = if err.code == "not_found" {
                        "404 Not Found"
                    } else {
                        "400 Bad Request"
                    };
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
