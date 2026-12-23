#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use keyring::{Entry, Error as KeyringError};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{command, AppHandle, Manager, RunEvent, State};
use url::Url;

const SERVICE_NAME: &str = "ai-nexus-api-keys";
const REQUEST_TIMEOUT_SECS: u64 = 60;
const DEFAULT_MAX_TOKENS: u32 = 4096;
const TEST_MAX_TOKENS: u32 = 256;

#[derive(Deserialize)]
struct AIMessage {
    role: String,
    content: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SendAIRequestPayload {
    connection_id: String,
    provider: String,
    base_url: String,
    model: String,
    messages: Vec<AIMessage>,
    system_prompt: Option<String>,
}

#[derive(Serialize)]
struct AIResponsePayload {
    content: String,
    model: String,
}

fn validate_connection_id(connection_id: &str) -> Result<String, String> {
    let trimmed = connection_id.trim();
    if trimmed.is_empty() {
        return Err("Connection ID is missing.".to_string());
    }
    Ok(trimmed.to_string())
}

fn read_api_key_internal(connection_id: &str) -> Result<Option<String>, String> {
    let id = validate_connection_id(connection_id)?;
    let entry = Entry::new(SERVICE_NAME, &id).map_err(|e| e.to_string())?;
    match entry.get_password() {
        Ok(key) => {
            let trimmed = key.trim().to_string();
            if trimmed.is_empty() {
                Ok(None)
            } else {
                Ok(Some(trimmed))
            }
        }
        Err(KeyringError::NoEntry) => Ok(None),
        Err(err) => Err(err.to_string()),
    }
}

fn is_loopback_host(host: &str) -> bool {
    let lower = host.to_ascii_lowercase();
    matches!(lower.as_str(), "localhost" | "127.0.0.1" | "::1" | "[::1]")
}

fn validate_provider_url(raw_url: &str) -> Result<Url, String> {
    let trimmed = raw_url.trim();
    let parsed = Url::parse(trimmed).map_err(|_| "AI provider URL is invalid.".to_string())?;

    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("AI provider URL must not contain embedded credentials.".to_string());
    }

    match parsed.scheme() {
        "https" => Ok(parsed),
        "http" => {
            let host = parsed.host_str().unwrap_or("");
            if is_loopback_host(host) {
                Ok(parsed)
            } else {
                Err(
                    "HTTP is only allowed for local loopback providers (localhost / 127.0.0.1). Use HTTPS for remote providers."
                        .to_string(),
                )
            }
        }
        _ => Err("AI provider URL must use HTTPS (or HTTP for localhost only).".to_string()),
    }
}

fn is_provider_key_required(provider: &str) -> bool {
    !provider.trim().eq_ignore_ascii_case("Ollama")
}

fn is_reasoning_model(model: &str) -> bool {
    let lower = model.trim().to_ascii_lowercase();
    lower.starts_with("o1")
        || lower.starts_with("o3")
        || lower.starts_with("o4")
        || lower.starts_with("gpt-5")
}

fn redact_secret(text: &str, secret: Option<&str>) -> String {
    let sanitized = match secret {
        Some(key) if !key.is_empty() => text.replace(key, "[REDACTED]"),
        _ => text.to_string(),
    };
    sanitized.chars().take(500).collect()
}

fn build_http_client() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .build()
        .map_err(|e| format!("Failed to initialize HTTP client: {e}"))
}

fn extract_openai_content(data: &Value) -> String {
    let content = &data["choices"][0]["message"]["content"];
    if let Some(text) = content.as_str() {
        return text.to_string();
    }
    if let Some(parts) = content.as_array() {
        return parts
            .iter()
            .filter_map(|part| part.get("text").and_then(|v| v.as_str()))
            .collect::<Vec<_>>()
            .join("");
    }
    String::new()
}

fn extract_anthropic_content(data: &Value) -> String {
    if let Some(blocks) = data["content"].as_array() {
        return blocks
            .iter()
            .filter(|block| block["type"].as_str() == Some("text"))
            .filter_map(|block| block["text"].as_str())
            .collect::<Vec<_>>()
            .join("");
    }
    String::new()
}

fn extract_gemini_content(data: &Value) -> String {
    if let Some(parts) = data["candidates"][0]["content"]["parts"].as_array() {
        return parts
            .iter()
            .filter_map(|part| part["text"].as_str())
            .collect::<Vec<_>>()
            .join("");
    }
    String::new()
}

async fn execute_ai_request(
    payload: SendAIRequestPayload,
    max_tokens: Option<u32>,
) -> Result<AIResponsePayload, String> {
    let parsed_url = validate_provider_url(&payload.base_url)?;
    let base_url = parsed_url.as_str().trim_end_matches('/').to_string();
    let provider = payload.provider.trim();
    let model = payload.model.trim();

    if model.is_empty() {
        return Err("AI connection model is missing.".to_string());
    }
    if payload.messages.is_empty() {
        return Err("AI request requires a prompt or conversation messages.".to_string());
    }

    let api_key = read_api_key_internal(&payload.connection_id)?;
    if is_provider_key_required(provider) && api_key.is_none() {
        return Err("API Key is not saved for this connection.".to_string());
    }

    let client = build_http_client()?;
    let secret_ref = api_key.as_deref();

    let (response, mode) = if provider.eq_ignore_ascii_case("Anthropic") {
        let endpoint = if base_url.ends_with("/messages") {
            base_url.clone()
        } else if base_url.ends_with("/v1") {
            format!("{base_url}/messages")
        } else {
            format!("{base_url}/v1/messages")
        };

        let mut system_parts: Vec<String> = Vec::new();
        if let Some(sys) = payload.system_prompt.as_deref() {
            let trimmed = sys.trim();
            if !trimmed.is_empty() {
                system_parts.push(trimmed.to_string());
            }
        }

        let mut messages: Vec<Value> = Vec::new();
        for msg in &payload.messages {
            if msg.role == "system" {
                if !msg.content.trim().is_empty() {
                    system_parts.push(msg.content.trim().to_string());
                }
            } else {
                let role = if msg.role == "assistant" {
                    "assistant"
                } else {
                    "user"
                };
                messages.push(json!({ "role": role, "content": msg.content }));
            }
        }

        let mut body = json!({
            "model": model,
            "max_tokens": max_tokens.unwrap_or(DEFAULT_MAX_TOKENS),
            "messages": messages,
        });
        if !system_parts.is_empty() {
            body["system"] = Value::String(system_parts.join("\n\n"));
        }

        let req = client
            .post(&endpoint)
            .header("Content-Type", "application/json")
            .header("anthropic-version", "2023-06-01")
            .header("x-api-key", api_key.as_deref().unwrap_or(""));

        let res = req
            .json(&body)
            .send()
            .await
            .map_err(|e| redact_secret(&format!("AI request failed: {e}"), secret_ref))?;
        (res, "anthropic")
    } else if provider.eq_ignore_ascii_case("Google AI") {
        let clean_model = model.strip_prefix("models/").unwrap_or(model);
        if clean_model.contains('/') || clean_model.contains('?') || clean_model.contains('#') {
            return Err("Invalid Google AI model name.".to_string());
        }

        let api_base = if base_url.ends_with("/v1beta") || base_url.ends_with("/v1") {
            base_url.clone()
        } else {
            format!("{base_url}/v1beta")
        };
        let endpoint = format!("{api_base}/models/{clean_model}:generateContent");

        let mut system_parts: Vec<String> = Vec::new();
        if let Some(sys) = payload.system_prompt.as_deref() {
            let trimmed = sys.trim();
            if !trimmed.is_empty() {
                system_parts.push(trimmed.to_string());
            }
        }

        let mut contents: Vec<Value> = Vec::new();
        for msg in &payload.messages {
            if msg.role == "system" {
                if !msg.content.trim().is_empty() {
                    system_parts.push(msg.content.trim().to_string());
                }
            } else {
                let role = if msg.role == "assistant" {
                    "model"
                } else {
                    "user"
                };
                contents.push(json!({
                    "role": role,
                    "parts": [{ "text": msg.content }]
                }));
            }
        }

        let mut body = json!({ "contents": contents });
        if !system_parts.is_empty() {
            body["systemInstruction"] = json!({
                "parts": [{ "text": system_parts.join("\n\n") }]
            });
        }
        if let Some(limit) = max_tokens {
            body["generationConfig"] = json!({ "maxOutputTokens": limit });
        }

        let res = client
            .post(&endpoint)
            .header("Content-Type", "application/json")
            .header("x-goog-api-key", api_key.as_deref().unwrap_or(""))
            .json(&body)
            .send()
            .await
            .map_err(|e| redact_secret(&format!("AI request failed: {e}"), secret_ref))?;
        (res, "gemini")
    } else if provider.eq_ignore_ascii_case("Ollama") && !base_url.ends_with("/v1") && !base_url.ends_with("/chat/completions") {
        let endpoint = if base_url.ends_with("/api/chat") {
            base_url.clone()
        } else {
            format!("{base_url}/api/chat")
        };

        let mut messages: Vec<Value> = Vec::new();
        if let Some(sys) = payload.system_prompt.as_deref() {
            if !sys.trim().is_empty() {
                messages.push(json!({ "role": "system", "content": sys.trim() }));
            }
        }
        for msg in &payload.messages {
            messages.push(json!({ "role": msg.role, "content": msg.content }));
        }

        let mut body = json!({
            "model": model,
            "messages": messages,
            "stream": false,
        });
        if let Some(limit) = max_tokens {
            body["options"] = json!({ "num_predict": limit });
        }

        let mut req = client.post(&endpoint).header("Content-Type", "application/json");
        if let Some(key) = secret_ref {
            req = req.bearer_auth(key);
        }

        let res = req
            .json(&body)
            .send()
            .await
            .map_err(|e| redact_secret(&format!("AI request failed: {e}"), secret_ref))?;
        (res, "ollama")
    } else {
        let endpoint = if base_url.ends_with("/chat/completions") {
            base_url.clone()
        } else if provider.eq_ignore_ascii_case("OpenAI")
            && (parsed_url.path().is_empty() || parsed_url.path() == "/")
        {
            format!("{base_url}/v1/chat/completions")
        } else {
            format!("{base_url}/chat/completions")
        };

        let mut messages: Vec<Value> = Vec::new();
        if let Some(sys) = payload.system_prompt.as_deref() {
            if !sys.trim().is_empty() {
                messages.push(json!({ "role": "system", "content": sys.trim() }));
            }
        }
        for msg in &payload.messages {
            messages.push(json!({ "role": msg.role, "content": msg.content }));
        }

        let mut body = json!({
            "model": model,
            "messages": messages,
        });
        if !is_reasoning_model(model) {
            body["temperature"] = json!(0.7);
        }
        if let Some(limit) = max_tokens {
            body["max_completion_tokens"] = json!(limit);
        }

        let mut req = client.post(&endpoint).header("Content-Type", "application/json");
        if let Some(key) = secret_ref {
            req = req.bearer_auth(key);
        }

        let res = req
            .json(&body)
            .send()
            .await
            .map_err(|e| redact_secret(&format!("AI request failed: {e}"), secret_ref))?;
        (res, "openai")
    };

    let status = response.status();
    if !status.is_success() {
        let error_text = response.text().await.unwrap_or_default();
        return Err(format!(
            "AI API Error ({}): {}",
            status.as_u16(),
            redact_secret(&error_text, secret_ref)
        ));
    }

    let data: Value = response
        .json()
        .await
        .map_err(|e| redact_secret(&format!("Failed to parse AI response: {e}"), secret_ref))?;

    let content = match mode {
        "anthropic" => extract_anthropic_content(&data),
        "gemini" => extract_gemini_content(&data),
        "ollama" => data["message"]["content"].as_str().unwrap_or("").to_string(),
        _ => extract_openai_content(&data),
    };

    let resolved_model = data["model"]
        .as_str()
        .or_else(|| data["modelVersion"].as_str())
        .unwrap_or(model)
        .to_string();

    Ok(AIResponsePayload {
        content,
        model: resolved_model,
    })
}

#[command]
fn save_api_key(connection_id: String, api_key: String) -> Result<(), String> {
    let id = validate_connection_id(&connection_id)?;
    let trimmed_key = api_key.trim();
    if trimmed_key.is_empty() {
        return Err("API Key cannot be empty.".to_string());
    }
    let entry = Entry::new(SERVICE_NAME, &id).map_err(|e| e.to_string())?;
    entry
        .set_password(trimmed_key)
        .map_err(|e| e.to_string())
}

#[command]
fn delete_api_key(connection_id: String) -> Result<(), String> {
    let id = validate_connection_id(&connection_id)?;
    let entry = Entry::new(SERVICE_NAME, &id).map_err(|e| e.to_string())?;
    match entry.delete_credential() {
        Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
        Err(err) => Err(err.to_string()),
    }
}

#[command]
fn has_api_key(connection_id: String) -> bool {
    matches!(read_api_key_internal(&connection_id), Ok(Some(_)))
}

#[command]
async fn send_ai_request(payload: SendAIRequestPayload) -> Result<AIResponsePayload, String> {
    execute_ai_request(payload, None).await
}

#[command]
async fn test_ai_connection(
    connection_id: String,
    provider: String,
    base_url: String,
    model: String,
) -> Result<AIResponsePayload, String> {
    execute_ai_request(
        SendAIRequestPayload {
            connection_id,
            provider,
            base_url,
            model,
            messages: vec![AIMessage {
                role: "user".to_string(),
                content: "Reply with OK.".to_string(),
            }],
            system_prompt: None,
        },
        Some(TEST_MAX_TOKENS),
    )
    .await
}


const MCP_ALLOWLIST_FILENAME: &str = "mcp-allowlist.json";
const MCP_AUDIT_LOG_FILENAME: &str = "mcp-audit.log.jsonl";
const MCP_HTTP_CONFIG_FILENAME: &str = "mcp-http.json";
const DB_FILENAME: &str = "ai_nexus.db";
const DEFAULT_MCP_HTTP_PORT: u16 = 39120;
const MIN_BEARER_TOKEN_LEN: usize = 32;

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct McpAllowlist {
    version: u32,
    #[serde(default)]
    allow_shared_memory: bool,
    #[serde(default)]
    allow_knowledge_library: bool,
    #[serde(default)]
    allow_handoff_write: bool,
    #[serde(default)]
    allowed_project_ids: Vec<String>,
}

impl Default for McpAllowlist {
    fn default() -> Self {
        Self {
            version: 2,
            allow_shared_memory: false,
            allow_knowledge_library: false,
            allow_handoff_write: false,
            allowed_project_ids: Vec::new(),
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct McpConfigPaths {
    config_dir: String,
    db_path: String,
    allowlist_path: String,
    audit_log_path: String,
    http_config_path: String,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct McpAuditEntry {
    timestamp: String,
    transport: String,
    client: String,
    tool: String,
    outcome: String,
    #[serde(default)]
    project_id: Option<String>,
    summary: String,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct McpHttpConfig {
    version: u32,
    #[serde(default)]
    enabled: bool,
    #[serde(default = "default_mcp_http_port")]
    port: u16,
    #[serde(default)]
    bearer_token: String,
    #[serde(default)]
    allowed_origins: Vec<String>,
}

fn default_mcp_http_port() -> u16 {
    DEFAULT_MCP_HTTP_PORT
}

impl Default for McpHttpConfig {
    fn default() -> Self {
        Self {
            version: 1,
            enabled: false,
            port: DEFAULT_MCP_HTTP_PORT,
            bearer_token: String::new(),
            allowed_origins: Vec::new(),
        }
    }
}

fn resolve_mcp_config_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("Failed to resolve app config directory: {e}"))?;
    fs::create_dir_all(&dir)
        .map_err(|e| format!("Failed to create app config directory: {e}"))?;
    Ok(dir)
}

#[command]
fn get_mcp_config_paths(app: AppHandle) -> Result<McpConfigPaths, String> {
    let dir = resolve_mcp_config_dir(&app)?;
    Ok(McpConfigPaths {
        config_dir: dir.to_string_lossy().to_string(),
        db_path: dir.join(DB_FILENAME).to_string_lossy().to_string(),
        allowlist_path: dir
            .join(MCP_ALLOWLIST_FILENAME)
            .to_string_lossy()
            .to_string(),
        audit_log_path: dir
            .join(MCP_AUDIT_LOG_FILENAME)
            .to_string_lossy()
            .to_string(),
        http_config_path: dir
            .join(MCP_HTTP_CONFIG_FILENAME)
            .to_string_lossy()
            .to_string(),
    })
}

#[command]
fn get_mcp_allowlist(app: AppHandle) -> Result<McpAllowlist, String> {
    let dir = resolve_mcp_config_dir(&app)?;
    let path = dir.join(MCP_ALLOWLIST_FILENAME);
    if !path.exists() {
        return Ok(McpAllowlist::default());
    }

    let raw = fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read MCP allowlist: {e}"))?;
    let parsed: McpAllowlist = match serde_json::from_str(&raw) {
        Ok(value) => value,
        Err(_) => return Ok(McpAllowlist::default()),
    };
    Ok(sanitize_mcp_allowlist(parsed))
}

fn sanitize_mcp_allowlist(input: McpAllowlist) -> McpAllowlist {
    let mut seen = HashSet::new();
    let mut cleaned = Vec::new();
    for id in input.allowed_project_ids {
        let trimmed = id.trim().to_string();
        if !trimmed.is_empty() && seen.insert(trimmed.clone()) {
            cleaned.push(trimmed);
        }
    }
    McpAllowlist {
        version: 2,
        allow_shared_memory: input.allow_shared_memory,
        allow_knowledge_library: input.allow_knowledge_library,
        allow_handoff_write: input.allow_handoff_write,
        allowed_project_ids: cleaned,
    }
}

#[command]
fn save_mcp_allowlist(app: AppHandle, allowlist: McpAllowlist) -> Result<McpAllowlist, String> {
    let dir = resolve_mcp_config_dir(&app)?;
    let path = dir.join(MCP_ALLOWLIST_FILENAME);
    let sanitized = sanitize_mcp_allowlist(allowlist);
    let serialized = serde_json::to_string_pretty(&sanitized)
        .map_err(|e| format!("Failed to serialize MCP allowlist: {e}"))?;
    fs::write(&path, serialized)
        .map_err(|e| format!("Failed to save MCP allowlist: {e}"))?;
    Ok(sanitized)
}

#[command]
fn get_mcp_audit_logs(app: AppHandle, limit: Option<usize>) -> Result<Vec<McpAuditEntry>, String> {
    let dir = resolve_mcp_config_dir(&app)?;
    let path = dir.join(MCP_AUDIT_LOG_FILENAME);
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read MCP audit log: {e}"))?;
    let max_items = limit.unwrap_or(100).clamp(1, 200);
    let mut entries: Vec<McpAuditEntry> = raw
        .lines()
        .filter(|line| !line.trim().is_empty())
        .filter_map(|line| serde_json::from_str::<McpAuditEntry>(line).ok())
        .collect();
    entries.reverse();
    entries.truncate(max_items);
    Ok(entries)
}

#[command]
fn clear_mcp_audit_logs(app: AppHandle) -> Result<(), String> {
    let dir = resolve_mcp_config_dir(&app)?;
    let path = dir.join(MCP_AUDIT_LOG_FILENAME);
    if path.exists() {
        fs::write(&path, "")
            .map_err(|e| format!("Failed to clear MCP audit log: {e}"))?;
    }
    Ok(())
}

fn sanitize_mcp_http_config(input: McpHttpConfig) -> Result<McpHttpConfig, String> {
    let port = if (1024..=65535).contains(&input.port) {
        input.port
    } else {
        return Err("Port must be between 1024 and 65535.".to_string());
    };
    let bearer_token = input.bearer_token.trim().to_string();
    if input.enabled && bearer_token.len() < MIN_BEARER_TOKEN_LEN {
        return Err("Bearer token must be at least 32 characters when HTTP mode is enabled.".to_string());
    }
    let mut seen = HashSet::new();
    let mut allowed_origins = Vec::new();
    for origin in input.allowed_origins {
        let trimmed = origin.trim().trim_end_matches('/').to_string();
        if trimmed.is_empty() {
            continue;
        }
        let valid_scheme = trimmed.starts_with("https://")
            || trimmed.starts_with("http://localhost")
            || trimmed.starts_with("http://127.0.0.1");
        if valid_scheme && seen.insert(trimmed.clone()) {
            allowed_origins.push(trimmed);
        }
    }
    Ok(McpHttpConfig {
        version: 1,
        enabled: input.enabled,
        port,
        bearer_token,
        allowed_origins,
    })
}

#[command]
fn get_mcp_http_config(app: AppHandle) -> Result<McpHttpConfig, String> {
    let dir = resolve_mcp_config_dir(&app)?;
    let path = dir.join(MCP_HTTP_CONFIG_FILENAME);
    if !path.exists() {
        return Ok(McpHttpConfig::default());
    }
    let raw = fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read MCP HTTP config: {e}"))?;
    let parsed: McpHttpConfig = match serde_json::from_str(&raw) {
        Ok(value) => value,
        Err(_) => return Ok(McpHttpConfig::default()),
    };
    Ok(sanitize_mcp_http_config(parsed).unwrap_or_default())
}

#[command]
fn save_mcp_http_config(app: AppHandle, config: McpHttpConfig) -> Result<McpHttpConfig, String> {
    let dir = resolve_mcp_config_dir(&app)?;
    let path = dir.join(MCP_HTTP_CONFIG_FILENAME);
    let sanitized = sanitize_mcp_http_config(config)?;
    let serialized = serde_json::to_string_pretty(&sanitized)
        .map_err(|e| format!("Failed to serialize MCP HTTP config: {e}"))?;
    fs::write(&path, serialized)
        .map_err(|e| format!("Failed to save MCP HTTP config: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
    }
    Ok(sanitized)
}


const CLOUDFLARED_EXE_NAME: &str = if cfg!(windows) {
    "cloudflared.exe"
} else {
    "cloudflared"
};

const NODE_EXE_NAME: &str = if cfg!(windows) {
    "node.exe"
} else {
    "node"
};

struct TunnelInner {
    status: String,
    mcp_url: Option<String>,
    error: Option<String>,
    cf_child: Option<Child>,
    mcp_child: Option<Child>,
    generation: u64,
}

impl Default for TunnelInner {
    fn default() -> Self {
        Self {
            status: "stopped".to_string(),
            mcp_url: None,
            error: None,
            cf_child: None,
            mcp_child: None,
            generation: 0,
        }
    }
}

#[derive(Default)]
struct TunnelState(Arc<Mutex<TunnelInner>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ChatGptTunnelStatus {
    status: String,
    mcp_url: Option<String>,
    error: Option<String>,
    cloudflared_found: bool,
    mcp_server_found: bool,
    node_found: bool,
    tools_dir: String,
}

fn hide_console_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    {
        let _ = cmd;
    }
}

fn kill_child(slot: &mut Option<Child>) {
    if let Some(mut child) = slot.take() {
        let _ = child.kill();
        let _ = child.wait();
    }
}

fn stop_tunnel_inner(shared: &Arc<Mutex<TunnelInner>>) {
    if let Ok(mut inner) = shared.lock() {
        inner.generation = inner.generation.wrapping_add(1);
        kill_child(&mut inner.mcp_child);
        kill_child(&mut inner.cf_child);
        inner.status = "stopped".to_string();
        inner.mcp_url = None;
        inner.error = None;
    }
}

fn find_in_path(exe_name: &str) -> Option<PathBuf> {
    let paths = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&paths) {
        let candidate = dir.join(exe_name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn search_ancestors(start: &Path, relative: &[&str], max_depth: usize) -> Option<PathBuf> {
    let mut current: Option<&Path> = Some(start);
    for _ in 0..max_depth {
        let dir = current?;
        let mut candidate = dir.to_path_buf();
        for part in relative {
            candidate.push(part);
        }
        if candidate.is_file() {
            return Some(candidate);
        }
        current = dir.parent();
    }
    None
}

fn resolve_tools_dir(app: &AppHandle) -> PathBuf {
    if let Ok(config_dir) = resolve_mcp_config_dir(app) {
        return config_dir.join("tools");
    }
    PathBuf::from("tools")
}

fn find_cloudflared(app: &AppHandle) -> Option<PathBuf> {
    if let Ok(env_path) = std::env::var("CLOUDFLARED_PATH") {
        let p = PathBuf::from(env_path.trim());
        if !env_path.trim().is_empty() && p.is_file() {
            return Some(p);
        }
    }
    let tools_candidate = resolve_tools_dir(app).join(CLOUDFLARED_EXE_NAME);
    if tools_candidate.is_file() {
        return Some(tools_candidate);
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            if let Some(found) = search_ancestors(dir, &["tools", CLOUDFLARED_EXE_NAME], 6) {
                return Some(found);
            }
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        if let Some(found) = search_ancestors(&cwd, &["tools", CLOUDFLARED_EXE_NAME], 6) {
            return Some(found);
        }
    }
    find_in_path(CLOUDFLARED_EXE_NAME)
}

fn find_mcp_http_js(app: &AppHandle) -> Option<PathBuf> {
    if let Ok(env_path) = std::env::var("AI_NEXUS_MCP_HTTP_PATH") {
        let p = PathBuf::from(env_path.trim());
        if !env_path.trim().is_empty() && p.is_file() {
            return Some(p);
        }
    }
    if let Ok(res_dir) = app.path().resource_dir() {
        let candidates = [
            res_dir.join("nexus-mcp").join("dist").join("http.js"),
            res_dir.join("resources").join("nexus-mcp").join("dist").join("http.js"),
        ];
        for candidate in candidates {
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            if let Some(found) = search_ancestors(dir, &["packages", "nexus-mcp", "dist", "http.js"], 6) {
                return Some(found);
            }
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        if let Some(found) = search_ancestors(&cwd, &["packages", "nexus-mcp", "dist", "http.js"], 6) {
            return Some(found);
        }
    }
    None
}

fn find_node() -> Option<PathBuf> {
    if let Ok(env_path) = std::env::var("AI_NEXUS_NODE_PATH") {
        let p = PathBuf::from(env_path.trim());
        if !env_path.trim().is_empty() && p.is_file() {
            return Some(p);
        }
    }
    if let Some(found) = find_in_path(NODE_EXE_NAME) {
        return Some(found);
    }
    #[cfg(windows)]
    {
        for raw in [
            r"C:\Program Files\nodejs\node.exe",
            r"C:\Program Files (x86)\nodejs\node.exe",
        ] {
            let p = PathBuf::from(raw);
            if p.is_file() {
                return Some(p);
            }
        }
    }
    None
}

fn extract_trycloudflare_origin(line: &str) -> Option<String> {
    const PREFIX: &str = "https://";
    const SUFFIX: &str = ".trycloudflare.com";
    let lower = line.to_ascii_lowercase();
    let mut search = lower.as_str();
    while let Some(idx) = search.find(PREFIX) {
        let after = &search[idx + PREFIX.len()..];
        if let Some(end) = after.find(SUFFIX) {
            let sub = &after[..end];
            if !sub.is_empty()
                && sub.len() <= 80
                && sub
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
            {
                return Some(format!("{PREFIX}{sub}{SUFFIX}"));
            }
        }
        search = after;
    }
    None
}

fn build_tunnel_status(app: &AppHandle, shared: &Arc<Mutex<TunnelInner>>) -> ChatGptTunnelStatus {
    let tools_dir = resolve_tools_dir(app).to_string_lossy().to_string();
    let cloudflared_found = find_cloudflared(app).is_some();
    let mcp_server_found = find_mcp_http_js(app).is_some();
    let node_found = find_node().is_some();

    let (status, mcp_url, error) = match shared.lock() {
        Ok(mut inner) => {
            if let Some(child) = inner.cf_child.as_mut() {
                if let Ok(Some(_)) = child.try_wait() {
                    inner.cf_child = None;
                    kill_child(&mut inner.mcp_child);
                    if inner.status == "running" || inner.status == "starting" {
                        inner.status = "error".to_string();
                        inner.mcp_url = None;
                        inner.error = Some("Cloudflare Tunnel stopped unexpectedly.".to_string());
                    }
                }
            }
            if let Some(child) = inner.mcp_child.as_mut() {
                if let Ok(Some(_)) = child.try_wait() {
                    inner.mcp_child = None;
                    kill_child(&mut inner.cf_child);
                    if inner.status == "running" || inner.status == "starting" {
                        inner.status = "error".to_string();
                        inner.mcp_url = None;
                        inner.error = Some("Local MCP HTTP server stopped unexpectedly.".to_string());
                    }
                }
            }
            (inner.status.clone(), inner.mcp_url.clone(), inner.error.clone())
        }
        Err(_) => (
            "error".to_string(),
            None,
            Some("Failed to lock tunnel state.".to_string()),
        ),
    };

    ChatGptTunnelStatus {
        status,
        mcp_url,
        error,
        cloudflared_found,
        mcp_server_found,
        node_found,
        tools_dir,
    }
}

#[command]
fn get_chatgpt_tunnel_status(
    app: AppHandle,
    state: State<'_, TunnelState>,
) -> Result<ChatGptTunnelStatus, String> {
    Ok(build_tunnel_status(&app, &state.0))
}

#[command]
fn start_chatgpt_tunnel(
    app: AppHandle,
    state: State<'_, TunnelState>,
) -> Result<ChatGptTunnelStatus, String> {
    let config = get_mcp_http_config(app.clone())?;
    if !config.enabled {
        return Err("Enable and save Local HTTP MCP settings first.".to_string());
    }
    if config.bearer_token.trim().len() < MIN_BEARER_TOKEN_LEN {
        return Err("Bearer token must be at least 32 characters.".to_string());
    }
    let cloudflared_bin = find_cloudflared(&app)
        .ok_or_else(|| "cloudflared not found. Download it from Cloudflare Releases first.".to_string())?;
    let mcp_http_js = find_mcp_http_js(&app)
        .ok_or_else(|| "nexus-mcp dist/http.js was not found.".to_string())?;
    let node_bin = find_node()
        .ok_or_else(|| "Node.js (v22.5+) was not found in PATH.".to_string())?;

    let port = config.port;
    let shared = state.0.clone();

    let mut cf_cmd = Command::new(&cloudflared_bin);
    cf_cmd
        .args([
            "tunnel",
            "--protocol",
            "http2",
            "--url",
            &format!("http://127.0.0.1:{port}"),
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    hide_console_window(&mut cf_cmd);

    let mut cf_child = cf_cmd
        .spawn()
        .map_err(|e| format!("Failed to start cloudflared: {e}"))?;

    let cf_stdout = cf_child.stdout.take();
    let cf_stderr = cf_child.stderr.take();

    let generation = {
        let mut inner = shared
            .lock()
            .map_err(|_| "Failed to lock tunnel state.".to_string())?;
        inner.generation = inner.generation.wrapping_add(1);
        kill_child(&mut inner.mcp_child);
        kill_child(&mut inner.cf_child);
        inner.cf_child = Some(cf_child);
        inner.status = "starting".to_string();
        inner.mcp_url = None;
        inner.error = None;
        inner.generation
    };

    let spawn_reader = |reader: Box<dyn std::io::Read + Send>| {
        let shared_ref = shared.clone();
        let node_path = node_bin.clone();
        let http_js_path = mcp_http_js.clone();
        let cfg_dir = resolve_mcp_config_dir(&app).ok();
        thread::spawn(move || {
            let buffered = BufReader::new(reader);
            for line_result in buffered.lines() {
                let line = match line_result {
                    Ok(l) => l,
                    Err(_) => break,
                };
                if let Some(origin) = extract_trycloudflare_origin(&line) {
                    let should_spawn = {
                        match shared_ref.lock() {
                            Ok(inner) => {
                                inner.generation == generation
                                    && inner.mcp_child.is_none()
                                    && inner.status == "starting"
                            }
                            Err(_) => false,
                        }
                    };
                    if !should_spawn {
                        break;
                    }

                    let mut mcp_cmd = Command::new(&node_path);
                    mcp_cmd
                        .arg(&http_js_path)
                        .arg("--port")
                        .arg(port.to_string())
                        .arg("--public-url")
                        .arg(&origin)
                        .stdin(Stdio::null())
                        .stdout(Stdio::null())
                        .stderr(Stdio::null());
                    if let Some(ref dir) = cfg_dir {
                        mcp_cmd.env("AI_NEXUS_DB_PATH", dir.join(DB_FILENAME));
                        mcp_cmd.env("AI_NEXUS_ALLOWLIST_PATH", dir.join(MCP_ALLOWLIST_FILENAME));
                        mcp_cmd.env("AI_NEXUS_AUDIT_LOG_PATH", dir.join(MCP_AUDIT_LOG_FILENAME));
                        mcp_cmd.env("AI_NEXUS_HTTP_CONFIG_PATH", dir.join(MCP_HTTP_CONFIG_FILENAME));
                    }
                    if let Some(parent) = http_js_path.parent().and_then(|p| p.parent()) {
                        mcp_cmd.current_dir(parent);
                    }
                    hide_console_window(&mut mcp_cmd);

                    match mcp_cmd.spawn() {
                        Ok(mcp_child) => {
                            if let Ok(mut inner) = shared_ref.lock() {
                                if inner.generation == generation {
                                    inner.mcp_child = Some(mcp_child);
                                    inner.mcp_url = Some(format!("{origin}/mcp"));
                                    inner.status = "running".to_string();
                                    inner.error = None;
                                } else {
                                    let mut extra = Some(mcp_child);
                                    kill_child(&mut extra);
                                }
                            }
                        }
                        Err(err) => {
                            if let Ok(mut inner) = shared_ref.lock() {
                                if inner.generation == generation {
                                    kill_child(&mut inner.cf_child);
                                    inner.status = "error".to_string();
                                    inner.mcp_url = None;
                                    inner.error = Some(format!(
                                        "Failed to start local MCP HTTP server: {err}"
                                    ));
                                }
                            }
                        }
                    }
                    break;
                }
            }
        });
    };

    if let Some(stdout) = cf_stdout {
        spawn_reader(Box::new(stdout));
    }
    if let Some(stderr) = cf_stderr {
        spawn_reader(Box::new(stderr));
    }

    Ok(build_tunnel_status(&app, &shared))
}

#[command]
fn stop_chatgpt_tunnel(
    app: AppHandle,
    state: State<'_, TunnelState>,
) -> Result<ChatGptTunnelStatus, String> {
    stop_tunnel_inner(&state.0);
    Ok(build_tunnel_status(&app, &state.0))
}

fn main() {
    tauri::Builder::default()
        .manage(TunnelState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            save_api_key,
            delete_api_key,
            has_api_key,
            send_ai_request,
            test_ai_connection,
            get_mcp_config_paths,
            get_mcp_allowlist,
            save_mcp_allowlist,
            get_mcp_audit_logs,
            clear_mcp_audit_logs,
            get_mcp_http_config,
            save_mcp_http_config,
            get_chatgpt_tunnel_status,
            start_chatgpt_tunnel,
            stop_chatgpt_tunnel
        ])
        .build(tauri::generate_context!())
        .expect("error while building AI Nexus")
        .run(|app_handle, event| {
            if matches!(event, RunEvent::Exit) {
                if let Some(state) = app_handle.try_state::<TunnelState>() {
                    stop_tunnel_inner(&state.0);
                }
            }
        });
}
