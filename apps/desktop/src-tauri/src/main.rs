#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use keyring::{Entry, Error as KeyringError};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::Duration;
use tauri::command;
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

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            save_api_key,
            delete_api_key,
            has_api_key,
            send_ai_request,
            test_ai_connection
        ])
        .run(tauri::generate_context!())
        .expect("error while running AI Nexus");
}
