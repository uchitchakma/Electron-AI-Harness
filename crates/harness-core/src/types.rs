use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ProviderKind {
    /// Bundled Electron AI 300M (or any user-supplied local GGUF model via llama.cpp)
    LocalGguf,
    /// Any OpenAI-compatible HTTP endpoint (Ollama, LM Studio, vLLM, OpenAI, Groq, Gemini compat, etc.)
    OpenAiCompat,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelProfile {
    pub id: String,
    pub name: String,
    pub subtitle: String,
    pub kind: ProviderKind,
    /// Path to a local `.gguf` file when `kind == LocalGguf`
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model_path: Option<String>,
    /// Base URL when `kind == OpenAiCompat` (e.g. `http://localhost:11434/v1`)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_url: Option<String>,
    /// Remote model identifier (e.g. `qwen2.5-coder:7b`, `gpt-4o-mini`)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model_id: Option<String>,
    /// Optional API key (never hardcoded; stored locally by user config)
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub api_key: Option<String>,
    /// Marks the built-in Electron AI model bundled with the harness
    #[serde(default)]
    pub bundled: bool,
    pub context_length: u32,
}

impl ModelProfile {
    pub fn bundled_electron_ai() -> Self {
        Self {
            id: "electron-ai-300m".to_string(),
            name: "Electron AI".to_string(),
            subtitle: "300M · Local · Built-in".to_string(),
            kind: ProviderKind::LocalGguf,
            model_path: Some("models/electron-ai-300m.gguf".to_string()),
            base_url: None,
            model_id: Some("electron-ai-300m".to_string()),
            api_key: None,
            bundled: true,
            context_length: 8192,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    System,
    User,
    Assistant,
    Tool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolCall {
    pub id: String,
    pub name: String,
    pub arguments: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolResult {
    pub tool_call_id: String,
    pub name: String,
    pub output: String,
    pub is_error: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Message {
    pub id: String,
    pub role: Role,
    pub content: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thought: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tool_calls: Vec<ToolCall>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tool_result: Option<ToolResult>,
    pub created_at: DateTime<Utc>,
}

impl Message {
    pub fn new(role: Role, content: impl Into<String>) -> Self {
        Self {
            id: Uuid::new_v4().to_string(),
            role,
            content: content.into(),
            thought: None,
            tool_calls: Vec::new(),
            tool_result: None,
            created_at: Utc::now(),
        }
    }

    pub fn tool(result: ToolResult) -> Self {
        let content = result.output.clone();
        Self {
            id: Uuid::new_v4().to_string(),
            role: Role::Tool,
            content,
            thought: None,
            tool_calls: Vec::new(),
            tool_result: Some(result),
            created_at: Utc::now(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolDefinition {
    pub name: String,
    pub description: String,
    pub parameters: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompletionResponse {
    pub content: String,
    pub thought: Option<String>,
    pub tool_calls: Vec<ToolCall>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum AgentEvent {
    Thinking { text: String },
    ToolCallStarted { call: ToolCall },
    ToolCallFinished { result: ToolResult },
    AssistantMessage { message: Message },
    Error { message: String },
    Done,
}
