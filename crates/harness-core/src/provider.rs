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

/// Local GGUF runtime adapter for the bundled Electron AI 300M model (or any user `.gguf`).
///
/// When `base_url` is set, forwards requests to an embedded or local `llama-server` sidecar.
/// When no sidecar is running yet, checks whether the `.gguf` file exists and surfaces a clear
/// message so the UI can guide the user to attach weights or start the runtime.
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

        // Hook point for linking `llama-cpp-2` directly or spawning the bundled `llama-server`
        // sidecar once the Electron AI 300M GGUF weights are packaged.
        Ok(CompletionResponse {
            content: format!(
                "Found local weights at `{path}` ({}). Ready to connect the embedded llama.cpp runtime.",
                self.profile.name
            ),
            thought: Some("Verified local GGUF file path.".to_string()),
            tool_calls: Vec::new(),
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

        let mut req = self.client.post(self.endpoint()?).json(&body);
        if let Some(key) = self
            .profile
            .api_key
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            req = req.bearer_auth(key);
        }

        let payload: Value = req.send().await?.error_for_status()?.json().await?;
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
