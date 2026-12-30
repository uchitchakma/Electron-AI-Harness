use async_trait::async_trait;
use serde_json::{json, Value};
use thiserror::Error;
use uuid::Uuid;

use crate::types::{
    CompletionResponse, Message, ModelProfile, ProviderKind, Role, ToolCall, ToolDefinition,
};

#[derive(Debug, Error)]
pub enum ProviderError {
    #[error("local model not loaded at path '{0}'. Place your Electron AI GGUF weights there or configure a llama.cpp server endpoint.")]
    LocalModelMissing(String),
    #[error("provider configuration missing field: {0}")]
    MissingConfig(&'static str),
    #[error("http error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("provider returned invalid response: {0}")]
    InvalidResponse(String),
}

#[async_trait]
pub trait ModelProvider: Send + Sync {
    async fn complete(
        &self,
        messages: &[Message],
        tools: &[ToolDefinition],
    ) -> Result<CompletionResponse, ProviderError>;
}

/// Creates the right provider implementation for a given `ModelProfile`.
pub fn build_provider(profile: &ModelProfile) -> Box<dyn ModelProvider> {
    match profile.kind {
        ProviderKind::LocalGguf => Box::new(LocalGgufProvider::new(profile.clone())),
        ProviderKind::OpenAiCompat => Box::new(OpenAiCompatProvider::new(profile.clone())),
    }
}

/// Truncates oversized text (e.g. long tool outputs) while preserving head & tail context.
fn truncate_middle(text: &str, max_chars: usize) -> String {
    let char_count = text.chars().count();
    if char_count <= max_chars || max_chars < 64 {
        return text.to_string();
    }
    let head_len = (max_chars * 2) / 3;
    let tail_len = max_chars.saturating_sub(head_len).saturating_sub(36);
    let head: String = text.chars().take(head_len).collect();
    let tail: String = text
        .chars()
        .skip(char_count.saturating_sub(tail_len))
        .collect();
    let omitted = char_count.saturating_sub(head_len + tail_len);
    format!("{head}\n...[truncated {omitted} chars]...\n{tail}")
}

fn format_single_electron_msg(msg: &Message, max_tool_chars: usize) -> String {
    match msg.role {
        Role::System => {
            let text = msg.content.trim();
            if text.is_empty() {
                String::new()
            } else {
                format!("<|user|>[system] {}<|end|>", truncate_middle(text, 900))
            }
        }
        Role::User => format!("<|user|>{}<|end|>", msg.content.trim()),
        Role::Assistant => {
            let mut body = String::new();
            let text = msg.content.trim();
            if !text.is_empty() {
                body.push_str(text);
            }
            for tc in &msg.tool_calls {
                if !body.is_empty() {
                    body.push('\n');
                }
                let payload = json!({
                    "name": tc.name,
                    "args": tc.arguments,
                });
                body.push_str(&format!("<tool>{payload}</tool>"));
            }
            format!("<|assistant|>{body}<|end|>")
        }
        Role::Tool => {
            let name = msg
                .tool_result
                .as_ref()
                .map(|r| r.name.as_str())
                .unwrap_or("tool");
            let content = truncate_middle(msg.content.trim(), max_tool_chars);
            format!("<|user|>[tool_result name={name}]\n{content}<|end|>")
        }
    }
}

/// Formats chat history using Electron AI's native `<|user|>...<|end|><|assistant|>` template.
/// Preserves `<tool>{...}</tool>` calls inside assistant turns so multi-step agent loops stay coherent.
pub fn format_electron_prompt(messages: &[Message]) -> String {
    let mut out = String::new();
    for msg in messages {
        out.push_str(&format_single_electron_msg(msg, 1200));
    }
    out.push_str("<|assistant|>");
    out
}

/// Context-budgeted Electron prompt formatter for long multi-step tasks on 2048-token models.
/// Keeps any leading system/skill turn + original user goal + as many recent turns as fit
/// within `max_chars`, summarizing omitted middle turns into a compact 1-line state marker.
pub fn format_electron_prompt_budgeted(messages: &[Message], max_chars: usize) -> String {
    let raw = format_electron_prompt(messages);
    if raw.len() <= max_chars || messages.len() <= 3 {
        return raw;
    }

    // Preserve leading system messages (if any) and the first user goal message.
    let mut head_end = 0usize;
    for (i, m) in messages.iter().enumerate() {
        match m.role {
            Role::System => head_end = i + 1,
            Role::User => {
                head_end = i + 1;
                break;
            }
            _ => break,
        }
    }

    let head_parts: Vec<String> = messages[..head_end]
        .iter()
        .map(|m| format_single_electron_msg(m, 650))
        .collect();
    let head_str = head_parts.join("");

    // Greedily pack most recent messages from the tail until budget is filled.
    let tail_slice = &messages[head_end..];
    let mut kept_tail: Vec<String> = Vec::new();
    let reserved = head_str.len() + 220; // summary + <|assistant|>
    let mut used = reserved;
    let mut kept_count = 0usize;

    for m in tail_slice.iter().rev() {
        let rendered = format_single_electron_msg(m, 650);
        if kept_count > 0 && used + rendered.len() > max_chars {
            break;
        }
        used += rendered.len();
        kept_tail.push(rendered);
        kept_count += 1;
    }
    kept_tail.reverse();

    let omitted_count = tail_slice.len().saturating_sub(kept_count);
    let mut out = String::with_capacity(used + 64);
    out.push_str(&head_str);
    if omitted_count > 0 {
        let omitted_slice = &tail_slice[..omitted_count];
        let mut tool_names: Vec<&str> = Vec::new();
        for m in omitted_slice {
            for tc in &m.tool_calls {
                if !tool_names.contains(&tc.name.as_str()) {
                    tool_names.push(tc.name.as_str());
                }
            }
            if let Some(tr) = &m.tool_result {
                if !tool_names.contains(&tr.name.as_str()) {
                    tool_names.push(tr.name.as_str());
                }
            }
        }
        let tools_note = if tool_names.is_empty() {
            String::new()
        } else {
            format!("; tools used: {}", tool_names.join(", "))
        };
        out.push_str(&format!(
            "<|user|>[history_summary] {omitted_count} earlier turns compacted to fit context{tools_note}. Continue from the latest state.<|end|>"
        ));
    }
    for part in kept_tail {
        out.push_str(&part);
    }
    out.push_str("<|assistant|>");
    out
}

/// Extracts compact `<tool>{"name":"...","args":{...}}</tool>` calls tailored for small models.
/// Also accepts `"arguments"` as an alias for `"args"`. Returns `(clean_text, tool_calls)`.
pub fn parse_tool_calls(text: &str) -> (String, Vec<ToolCall>) {
    let mut calls = Vec::new();
    let mut clean = String::with_capacity(text.len());
    let mut rest = text;

    while let Some(start) = rest.find("<tool>") {
        clean.push_str(&rest[..start]);
        let after_start = &rest[start + "<tool>".len()..];
        let Some(end) = after_start.find("</tool>") else {
            clean.push_str(&rest[start..]);
            rest = "";
            break;
        };
        let inner = after_start[..end].trim();
        let parsed = serde_json::from_str::<Value>(inner).ok().and_then(|v| {
            let name = v.get("name")?.as_str()?.trim().to_string();
            if name.is_empty() {
                return None;
            }
            let arguments = v
                .get("args")
                .or_else(|| v.get("arguments"))
                .cloned()
                .unwrap_or_else(|| json!({}));
            Some(ToolCall {
                id: Uuid::new_v4().to_string(),
                name,
                arguments,
            })
        });

        if let Some(call) = parsed {
            calls.push(call);
        } else {
            clean.push_str(&rest[start..start + "<tool>".len() + end + "</tool>".len()]);
        }
        rest = &after_start[end + "</tool>".len()..];
    }
    clean.push_str(rest);
    (clean.trim().to_string(), calls)
}

/// Extracts the assistant reply from `llama-cli --single-turn` stdout, stripping banner & stats.
pub fn extract_llama_cli_reply(stdout: &str, prompt: &str) -> String {
    let after_prompt = if let Some(idx) = stdout.find(prompt) {
        &stdout[idx + prompt.len()..]
    } else if let Some(idx) = stdout.rfind("<|assistant|>") {
        &stdout[idx + "<|assistant|>".len()..]
    } else {
        stdout
    };

    let mut trimmed = after_prompt;
    for marker in ["[ Prompt:", "\nExiting...", "<|end|>", "[end of text]", "<|user|>"] {
        if let Some(idx) = trimmed.find(marker) {
            trimmed = &trimmed[..idx];
        }
    }
    trimmed.trim().to_string()
}

fn find_llama_bin() -> (String, bool) {
    for candidate in ["/opt/homebrew/bin/llama-completion", "/usr/local/bin/llama-completion"] {
        if std::path::Path::new(candidate).exists() {
            return (candidate.to_string(), true);
        }
    }
    for candidate in ["/opt/homebrew/bin/llama-cli", "/usr/local/bin/llama-cli"] {
        if std::path::Path::new(candidate).exists() {
            return (candidate.to_string(), false);
        }
    }
    ("llama-completion".to_string(), true)
}

/// Max new tokens for local GGUF generation. Raised from 512 so long-form
/// answers (800-1500-token essays/explanations, SFT v13 target) can be emitted.
/// Tool-call turns are unaffected: generation still stops on `<|end|>` /
/// `<|user|>` reverse prompts (llama-completion) or EOS (llama-cli).
const LOCAL_MAX_NEW_TOKENS: u32 = 1536;

/// Generation cap respecting the context window: prompt + reply share `ctx`
/// in llama.cpp, so always leave headroom for the prompt. At the model's
/// full 2048 context this yields 1536; smaller configured contexts scale down.
fn local_max_new_tokens(ctx: u32) -> u32 {
    LOCAL_MAX_NEW_TOKENS.min(ctx.saturating_sub(256).max(128))
}

/// Local GGUF runtime adapter for the bundled Electron AI 300M model (or any user `.gguf`).
///
/// When `base_url` is set, forwards requests to an embedded or local `llama-server` sidecar.
/// Otherwise runs the local `.gguf` directly via `llama-cli` using Electron's native chat template
/// and parses compact `<tool>{...}</tool>` calls for agentic workflows.
pub struct LocalGgufProvider {
    profile: ModelProfile,
}

impl LocalGgufProvider {
    pub fn new(profile: ModelProfile) -> Self {
        Self { profile }
    }
}

#[async_trait]
impl ModelProvider for LocalGgufProvider {
    async fn complete(
        &self,
        messages: &[Message],
        tools: &[ToolDefinition],
    ) -> Result<CompletionResponse, ProviderError> {
        if let Some(url) = &self.profile.base_url {
            if !url.trim().is_empty() {
                let compat = OpenAiCompatProvider::new(self.profile.clone());
                return compat.complete(messages, tools).await;
            }
        }

        let path = self
            .profile
            .model_path
            .clone()
            .unwrap_or_else(|| "models/electron-ai-300m.gguf".to_string());

        if !std::path::Path::new(&path).exists() {
            return Err(ProviderError::LocalModelMissing(path));
        }

        let ctx = self.profile.context_length.clamp(512, 2048);
        // Reserve ~65% of context window for prompt (~4 chars/token) so generation never starves.
        let prompt_budget_chars = ((ctx as usize) * 5 / 2).clamp(1200, 5200);
        let prompt = format_electron_prompt_budgeted(messages, prompt_budget_chars);
        let max_new = local_max_new_tokens(ctx).to_string();
        let ctx = ctx.to_string();
        let (bin, is_completion) = find_llama_bin();

        let mut cmd = tokio::process::Command::new(&bin);
        cmd.args([
            "-m",
            &path,
            "-p",
            &prompt,
            "-n",
            &max_new,
            "--temp",
            "0.25",
            "--repeat-penalty",
            "1.0",
            "--no-display-prompt",
            "-c",
            &ctx,
        ]);
        if is_completion {
            cmd.args(["--no-conversation", "-r", "<|end|>", "-r", "<|user|>"]);
        } else {
            cmd.arg("--single-turn");
        }
        let output = cmd
            .output()
            .await
            .map_err(|e| {
                ProviderError::InvalidResponse(format!(
                    "failed to launch '{bin}' for local GGUF inference: {e}"
                ))
            })?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(ProviderError::InvalidResponse(format!(
                "llama-cli exited with {}: {}",
                output.status,
                stderr.trim()
            )));
        }

        let stdout = String::from_utf8_lossy(&output.stdout);
        let raw_reply = extract_llama_cli_reply(&stdout, &prompt);
        let (content, tool_calls) = parse_tool_calls(&raw_reply);

        Ok(CompletionResponse {
            content,
            thought: None,
            tool_calls,
        })
    }
}

/// Adapter for any OpenAI-compatible chat completions endpoint:
/// Ollama, LM Studio, vLLM, llama-server, OpenAI, Groq, OpenRouter, or Gemini OpenAI-compat.
pub struct OpenAiCompatProvider {
    profile: ModelProfile,
    client: reqwest::Client,
}

impl OpenAiCompatProvider {
    pub fn new(profile: ModelProfile) -> Self {
        Self {
            profile,
            client: reqwest::Client::new(),
        }
    }

    fn endpoint(&self) -> Result<String, ProviderError> {
        let base = self
            .profile
            .base_url
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or(ProviderError::MissingConfig("base_url"))?;
        Ok(format!("{}/chat/completions", base.trim_end_matches('/')))
    }

    fn format_messages(messages: &[Message]) -> Vec<Value> {
        messages
            .iter()
            .map(|msg| match msg.role {
                Role::System => json!({ "role": "system", "content": msg.content }),
                Role::User => json!({ "role": "user", "content": msg.content }),
                Role::Assistant => {
                    let mut obj = json!({ "role": "assistant", "content": msg.content });
                    if !msg.tool_calls.is_empty() {
                        let calls: Vec<Value> = msg
                            .tool_calls
                            .iter()
                            .map(|tc| {
                                json!({
                                    "id": tc.id,
                                    "type": "function",
                                    "function": {
                                        "name": tc.name,
                                        "arguments": tc.arguments.to_string(),
                                    }
                                })
                            })
                            .collect();
                        obj["tool_calls"] = Value::Array(calls);
                    }
                    obj
                }
                Role::Tool => {
                    let call_id = msg
                        .tool_result
                        .as_ref()
                        .map(|r| r.tool_call_id.as_str())
                        .unwrap_or("");
                    json!({
                        "role": "tool",
                        "tool_call_id": call_id,
                        "content": msg.content,
                    })
                }
            })
            .collect()
    }
}

#[async_trait]
impl ModelProvider for OpenAiCompatProvider {
    async fn complete(
        &self,
        messages: &[Message],
        tools: &[ToolDefinition],
    ) -> Result<CompletionResponse, ProviderError> {
        let model = self
            .profile
            .model_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or(ProviderError::MissingConfig("model_id"))?;

        let mut body = json!({
            "model": model,
            "messages": Self::format_messages(messages),
        });

        if !tools.is_empty() {
            let formatted_tools: Vec<Value> = tools
                .iter()
                .map(|t| {
                    json!({
                        "type": "function",
                        "function": {
                            "name": t.name,
                            "description": t.description,
                            "parameters": t.parameters,
                        }
                    })
                })
                .collect();
            body["tools"] = Value::Array(formatted_tools);
        }

        let endpoint = self.endpoint()?;
        let api_key = self
            .profile
            .api_key
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty());

        let mut req = self.client.post(&endpoint).json(&body);
        if let Some(key) = api_key {
            req = req.bearer_auth(key);
        }

        let mut resp = req.send().await?;
        // Some models (e.g. Ollama smollm2:360m, smaller local/free models) return 400
        // "does not support tools". Retry automatically as plain chat without tools.
        if resp.status() == reqwest::StatusCode::BAD_REQUEST && body.get("tools").is_some() {
            let err_text = resp.text().await.unwrap_or_default();
            let lower = err_text.to_lowercase();
            if lower.contains("tool") {
                if let Some(obj) = body.as_object_mut() {
                    obj.remove("tools");
                    obj.remove("tool_choice");
                }
                let mut retry_req = self.client.post(&endpoint).json(&body);
                if let Some(key) = api_key {
                    retry_req = retry_req.bearer_auth(key);
                }
                resp = retry_req.send().await?;
            } else {
                return Err(ProviderError::InvalidResponse(format!(
                    "HTTP 400 Bad Request: {err_text}"
                )));
            }
        }

        let payload: Value = resp.error_for_status()?.json().await?;
        let message = payload
            .pointer("/choices/0/message")
            .ok_or_else(|| ProviderError::InvalidResponse("missing choices[0].message".into()))?;

        let content = message
            .get("content")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string();

        let thought = message
            .get("reasoning_content")
            .and_then(Value::as_str)
            .map(str::to_string);

        let mut tool_calls = Vec::new();
        if let Some(raw_calls) = message.get("tool_calls").and_then(Value::as_array) {
            for raw in raw_calls {
                let id = raw
                    .get("id")
                    .and_then(Value::as_str)
                    .map(str::to_string)
                    .unwrap_or_else(|| Uuid::new_v4().to_string());
                let name = raw
                    .pointer("/function/name")
                    .and_then(Value::as_str)
                    .unwrap_or_default()
                    .to_string();
                let args_str = raw
                    .pointer("/function/arguments")
                    .and_then(Value::as_str)
                    .unwrap_or("{}");
                let arguments = serde_json::from_str(args_str).unwrap_or_else(|_| json!({}));
                if !name.is_empty() {
                    tool_calls.push(ToolCall {
                        id,
                        name,
                        arguments,
                    });
                }
            }
        }

        Ok(CompletionResponse {
            content,
            thought,
            tool_calls,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::ToolResult;

    #[test]
    fn formats_electron_chat_template() {
        let msgs = vec![
            Message::new(Role::User, "hi"),
            Message::new(Role::Assistant, "Hello!"),
            Message::tool(ToolResult {
                tool_call_id: "1".into(),
                name: "read_file".into(),
                output: "print('ok')".into(),
                is_error: false,
            }),
        ];
        assert_eq!(
            format_electron_prompt(&msgs),
            "<|user|>hi<|end|><|assistant|>Hello!<|end|><|user|>[tool_result name=read_file]\nprint('ok')<|end|><|assistant|>"
        );
    }

    #[test]
    fn parses_compact_tool_calls_and_leaves_bad_tags() {
        let raw = r#"Let me check.
<tool>{"name":"read_file","args":{"path":"index.html"}}</tool>
<tool>{"name":"list_dir","arguments":{"path":"."}}</tool>
<tool>not-json</tool>"#;
        let (clean, calls) = parse_tool_calls(raw);
        assert_eq!(calls.len(), 2);
        assert_eq!(calls[0].name, "read_file");
        assert_eq!(calls[0].arguments["path"], "index.html");
        assert_eq!(calls[1].name, "list_dir");
        assert_eq!(calls[1].arguments["path"], ".");
        assert!(clean.contains("Let me check."));
        assert!(clean.contains("<tool>not-json</tool>"));
    }

    #[test]
    fn local_generation_cap_allows_long_form_within_context() {
        // Full 2048 context: 1536 new tokens, enough for 800-1500-token essays.
        assert_eq!(local_max_new_tokens(2048), 1536);
        // Smaller contexts scale down, always leaving prompt headroom.
        assert_eq!(local_max_new_tokens(1024), 768);
        assert_eq!(local_max_new_tokens(512), 256);
    }

    #[test]
    fn strips_llama_cli_banner_and_stats() {
        let prompt = "<|user|>who are you?<|end|><|assistant|>";
        let stdout = format!(
            "Loading model...\n\n> {prompt}\nI am Electron AI.\n\n[ Prompt: 76.3 t/s | Generation: 170.2 t/s ]\n\nExiting...\n"
        );
        assert_eq!(extract_llama_cli_reply(&stdout, prompt), "I am Electron AI.");
    }

    #[test]
    fn reserializes_assistant_tool_calls_in_multistep_history() {
        let mut assistant = Message::new(Role::Assistant, "");
        assistant.tool_calls = vec![ToolCall {
            id: "c1".into(),
            name: "write_file".into(),
            arguments: json!({"path": "hello.py", "content": "print(1)"}),
        }];
        let msgs = vec![
            Message::new(Role::User, "Create hello.py"),
            assistant,
            Message::tool(ToolResult {
                tool_call_id: "c1".into(),
                name: "write_file".into(),
                output: "Wrote 8 bytes to hello.py".into(),
                is_error: false,
            }),
        ];
        let rendered = format_electron_prompt(&msgs);
        assert!(rendered.contains("<tool>"));
        assert!(rendered.contains("\"write_file\""));
        assert!(rendered.contains("[tool_result name=write_file]"));
    }

    #[test]
    fn compacts_long_multistep_history_within_budget() {
        let mut msgs = vec![Message::new(Role::User, "Build a full site")];
        for i in 0..12 {
            let mut a = Message::new(Role::Assistant, format!("Step {i}"));
            a.tool_calls = vec![ToolCall {
                id: format!("c{i}"),
                name: "run_command".into(),
                arguments: json!({"command": format!("echo step-{i}")}),
            }];
            msgs.push(a);
            msgs.push(Message::tool(ToolResult {
                tool_call_id: format!("c{i}"),
                name: "run_command".into(),
                output: "x".repeat(400),
                is_error: false,
            }));
        }
        let compact = format_electron_prompt_budgeted(&msgs, 1800);
        assert!(compact.contains("Build a full site"));
        assert!(compact.contains("[history_summary]"));
        assert!(compact.contains("run_command"));
        assert!(compact.len() <= 2100);
    }
}
