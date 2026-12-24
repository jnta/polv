use crate::{CliError, CliResult, Ctx};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};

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
            .find(|(k, _)| k == name)
            .map(|(_, v)| v.as_str())
    }
}

fn find_header_end(buf: &[u8]) -> Option<usize> {
    buf.windows(4).position(|w| w == b"\r\n\r\n")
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
    let path = parts[1].split('?').next().unwrap_or(parts[1]).to_string();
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
    if content_length > 16 * 1024 * 1024 {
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

fn respond(stream: &mut TcpStream, status: &str, body: &Value) {
    let text = body.to_string();
    let resp = format!(
        "HTTP/1.1 {status}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{text}",
        text.len()
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}

fn status_for(code: &str) -> &'static str {
    match code {
        "not_found" => "404 Not Found",
        "conflict" | "version_conflict" => "409 Conflict",
        "permission_denied" | "out_of_scope" => "403 Forbidden",
        "confirmation_required" => "403 Forbidden",
        "store" | "io" | "agent" => "500 Internal Server Error",
        _ => "400 Bad Request",
    }
}

fn is_loopback(peer: &std::net::SocketAddr) -> bool {
    peer.ip().is_loopback()
}

fn token_ok(req: &Request, token: Option<&str>) -> bool {
    let Some(token) = token else { return true };
    let bearer = format!("Bearer {token}");
    req.header("authorization")
        .map(|h| h.trim() == bearer)
        .unwrap_or(false)
        || req
            .header("x-polv-token")
            .map(|h| h.trim() == token)
            .unwrap_or(false)
}

fn handle(
    ctx: &Ctx,
    peer: &std::net::SocketAddr,
    req: &Request,
    token: Option<&str>,
) -> (&'static str, Value) {
    if !token_ok(req, token) && !(token.is_none() && is_loopback(peer)) {
        return (
            "401 Unauthorized",
            json!({"ok": false, "error": {"code": "unauthorized", "message": "token obrigatório"}}),
        );
    }
    match (req.method.as_str(), req.path.as_str()) {
        ("GET", "/health") => (
            "200 OK",
            json!({"ok": true, "name": "polv", "version": env!("CARGO_PKG_VERSION")}),
        ),
        ("GET", "/capabilities") => (
            "200 OK",
            json!({"ok": true, "data": crate::mcp::schema_value()}),
        ),
        ("POST", path) if path.starts_with("/command/") => {
            let name = &path["/command/".len()..];
            if name.is_empty() {
                return (
                    "400 Bad Request",
                    json!({"ok": false, "error": {"code": "invalid", "message": "comando obrigatório"}}),
                );
            }
            if !req
                .header("content-type")
                .map(|v| {
                    v.split(';')
                        .next()
                        .unwrap_or("")
                        .trim()
                        .eq_ignore_ascii_case("application/json")
                })
                .unwrap_or(false)
            {
                return (
                    "400 Bad Request",
                    json!({"ok": false, "error": {"code": "invalid", "message": "Content-Type application/json obrigatório"}}),
                );
            }
            let args: Value = if req.body.is_empty() {
                json!({})
            } else {
                match serde_json::from_slice(&req.body) {
                    Ok(value) => value,
                    Err(err) => {
                        return (
                            "400 Bad Request",
                            json!({"ok": false, "error": {"code": "json", "message": err.to_string()}}),
                        )
                    }
                }
            };
            let result = if crate::mcp::is_mutation(name) {
                ctx.dispatch_mut(name, args, None)
            } else {
                ctx.dispatch_read(name, args)
            };
            match result {
                Ok(value) => ("200 OK", json!({"ok": true, "data": value})),
                Err(err) => (
                    status_for(&err.code),
                    json!({"ok": false, "error": {"code": err.code, "message": err.message}}),
                ),
            }
        }
        _ => (
            "404 Not Found",
            json!({"ok": false, "error": {"code": "not_found", "message": "rota desconhecida"}}),
        ),
    }
}

pub fn serve(ctx: &Ctx, bind: &str, token: Option<&str>) -> CliResult<()> {
    let loopback_bind =
        bind.starts_with("127.0.0.1") || bind.starts_with("localhost") || bind.starts_with("[::1]");
    if !loopback_bind && token.is_none() {
        return Err(CliError::permission("Bind fora do loopback exige --token."));
    }
    let listener = TcpListener::bind(bind).map_err(|e| {
        CliError::new(
            "io",
            format!("não foi possível abrir o servidor em {bind}: {e}"),
        )
    })?;
    let local = listener
        .local_addr()
        .map(|a| a.to_string())
        .unwrap_or_else(|_| bind.to_string());
    eprintln!("polv serve em http://{local}");
    let _ = std::io::stderr().flush();
    for stream in listener.incoming() {
        let Ok(mut stream) = stream else { continue };
        let peer = stream
            .peer_addr()
            .unwrap_or_else(|_| "127.0.0.1:0".parse().unwrap());
        let Some(req) = read_request(&mut stream) else {
            respond(
                &mut stream,
                "400 Bad Request",
                &json!({"ok": false, "error": {"code": "bad_request", "message": "requisição inválida"}}),
            );
            continue;
        };
        let (status, body) = handle(ctx, &peer, &req, token);
        respond(&mut stream, status, &body);
    }
    Ok(())
}
