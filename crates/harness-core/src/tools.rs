use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use tokio::process::Command;

use crate::types::{ToolCall, ToolDefinition, ToolResult};

pub fn builtin_definitions() -> Vec<ToolDefinition> {
    vec![
        ToolDefinition {
            name: "list_dir".to_string(),
            description: "List files and directories inside a workspace-relative path.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "Relative path from workspace root (defaults to '.')." }
                }
            }),
        },
        ToolDefinition {
            name: "read_file".to_string(),
            description: "Read a UTF-8 text file inside the workspace.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "Workspace-relative file path." }
                },
                "required": ["path"]
            }),
        },
        ToolDefinition {
            name: "write_file".to_string(),
            description: "Create or overwrite a UTF-8 text file inside the workspace.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "Workspace-relative file path." },
                    "content": { "type": "string", "description": "Full file contents to write." }
                },
                "required": ["path", "content"]
            }),
        },
        ToolDefinition {
            name: "edit_file".to_string(),
            description: "Replace an exact text snippet inside an existing workspace file.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "path": { "type": "string", "description": "Workspace-relative file path." },
                    "target": { "type": "string", "description": "Exact existing text to replace." },
                    "replacement": { "type": "string", "description": "New replacement text." }
                },
                "required": ["path", "target", "replacement"]
            }),
        },
        ToolDefinition {
            name: "run_command".to_string(),
            description: "Execute a shell command with the workspace root as working directory.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "command": { "type": "string", "description": "Shell command to run." }
                },
                "required": ["command"]
            }),
        },
        ToolDefinition {
            name: "spawn_subagent".to_string(),
            description: "Delegate a focused subtask to a fresh subagent with its own clean context window.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "role": { "type": "string", "description": "Short role label (e.g. 'CSS Inspector')." },
                    "task": { "type": "string", "description": "Clear, focused subtask and what to return." }
                },
                "required": ["task"]
            }),
        },
        ToolDefinition {
            name: "web_search".to_string(),
            description: "Search the live internet and return top titles, URLs, and snippets.".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "query": { "type": "string", "description": "Search query." }
                },
                "required": ["query"]
            }),
        },
        ToolDefinition {
            name: "fetch_url".to_string(),
            description: "Fetch a public http/https URL and return readable text (truncated to 8000 chars).".to_string(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "url": { "type": "string", "description": "Full http:// or https:// URL." }
                },
                "required": ["url"]
            }),
        },
    ]
}

/// Executes built-in tools scoped safely to a single workspace root directory.
pub struct ToolExecutor {
    workspace_root: PathBuf,
}

impl ToolExecutor {
    pub fn new(workspace_root: impl Into<PathBuf>) -> Self {
        Self {
            workspace_root: workspace_root.into(),
        }
    }

    pub fn workspace_root(&self) -> &Path {
        &self.workspace_root
    }

    pub async fn execute(&self, call: &ToolCall) -> ToolResult {
        let outcome = match call.name.as_str() {
            "list_dir" => self.list_dir(&call.arguments).await,
            "read_file" => self.read_file(&call.arguments).await,
            "write_file" => self.write_file(&call.arguments).await,
            "edit_file" => self.edit_file(&call.arguments).await,
            "run_command" => self.run_command(&call.arguments).await,
            "web_search" => self.web_search(&call.arguments).await,
            "fetch_url" => self.fetch_url(&call.arguments).await,
            other => Err(format!("unknown tool: {other}")),
        };

        match outcome {
            Ok(output) => ToolResult {
                tool_call_id: call.id.clone(),
                name: call.name.clone(),
                output,
                is_error: false,
            },
            Err(err) => ToolResult {
                tool_call_id: call.id.clone(),
                name: call.name.clone(),
                output: err,
                is_error: true,
            },
        }
    }

    fn resolve_workspace_path(&self, raw: &str) -> Result<PathBuf, String> {
        let trimmed = raw.trim();
        let candidate = if trimmed.is_empty() || trimmed == "." {
            self.workspace_root.clone()
        } else {
            let p = Path::new(trimmed);
            if p.is_absolute() {
                p.to_path_buf()
            } else {
                self.workspace_root.join(p)
            }
        };

        let root_canon = self
            .workspace_root
            .canonicalize()
            .unwrap_or_else(|_| self.workspace_root.clone());

        let normalized = candidate
            .canonicalize()
            .unwrap_or_else(|_| normalize_lexical(&candidate));

        if !normalized.starts_with(&root_canon) {
            return Err(format!(
                "path escapes workspace root: {}",
                candidate.display()
            ));
        }

        Ok(normalized)
    }

    async fn list_dir(&self, args: &Value) -> Result<String, String> {
        let rel = args.get("path").and_then(Value::as_str).unwrap_or(".");
        let target = self.resolve_workspace_path(rel)?;
        let mut entries = tokio::fs::read_dir(&target)
            .await
            .map_err(|e| format!("failed to read directory: {e}"))?;

        let mut names = Vec::new();
        while let Some(entry) = entries
            .next_entry()
            .await
            .map_err(|e| format!("failed to iterate directory: {e}"))?
        {
            let file_type = entry
                .file_type()
                .await
                .map_err(|e| format!("failed to inspect entry: {e}"))?;
            let suffix = if file_type.is_dir() { "/" } else { "" };
            names.push(format!("{}{}", entry.file_name().to_string_lossy(), suffix));
        }
        names.sort();
        Ok(names.join("\n"))
    }

    async fn read_file(&self, args: &Value) -> Result<String, String> {
        let rel = args
            .get("path")
            .and_then(Value::as_str)
            .ok_or_else(|| "missing required argument 'path'".to_string())?;
        let target = self.resolve_workspace_path(rel)?;
        tokio::fs::read_to_string(&target)
            .await
            .map_err(|e| format!("failed to read '{}': {e}", target.display()))
    }

    async fn write_file(&self, args: &Value) -> Result<String, String> {
        let rel = args
            .get("path")
            .and_then(Value::as_str)
            .ok_or_else(|| "missing required argument 'path'".to_string())?;
        let content = args
            .get("content")
            .and_then(Value::as_str)
            .ok_or_else(|| "missing required argument 'content'".to_string())?;
        let target = self.resolve_workspace_path(rel)?;
        if let Some(parent) = target.parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|e| format!("failed to create parent directory: {e}"))?;
        }
        tokio::fs::write(&target, content)
            .await
            .map_err(|e| format!("failed to write '{}': {e}", target.display()))?;
        Ok(format!("Wrote {} bytes to {rel}", content.len()))
    }

    async fn edit_file(&self, args: &Value) -> Result<String, String> {
        let rel = args
            .get("path")
            .and_then(Value::as_str)
            .ok_or_else(|| "missing required argument 'path'".to_string())?;
        let needle = args
            .get("target")
            .and_then(Value::as_str)
            .ok_or_else(|| "missing required argument 'target'".to_string())?;
        let replacement = args
            .get("replacement")
            .and_then(Value::as_str)
            .ok_or_else(|| "missing required argument 'replacement'".to_string())?;
        if needle.is_empty() {
            return Err("argument 'target' must not be empty".to_string());
        }
        let target_path = self.resolve_workspace_path(rel)?;
        let current = tokio::fs::read_to_string(&target_path)
            .await
            .map_err(|e| format!("failed to read '{}': {e}", target_path.display()))?;
        if !current.contains(needle) {
            return Err(format!("target snippet not found in '{rel}'"));
        }
        let count = current.matches(needle).count();
        let updated = current.replacen(needle, replacement, 1);
        tokio::fs::write(&target_path, &updated)
            .await
            .map_err(|e| format!("failed to write '{}': {e}", target_path.display()))?;
        if count > 1 {
            Ok(format!("Replaced first of {count} matches in {rel}"))
        } else {
            Ok(format!("Edited {rel} (1 replacement)"))
        }
    }

    async fn web_search(&self, args: &Value) -> Result<String, String> {
        let query = args
            .get("query")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "missing required argument 'query'".to_string())?;
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(12))
            .user_agent("ElectronHarness/1.0")
            .build()
            .map_err(|e| format!("http client error: {e}"))?;
        let mut lines: Vec<String> = Vec::new();
        if let Ok(resp) = client
            .get("https://api.duckduckgo.com/")
            .query(&[("q", query), ("format", "json"), ("no_html", "1")])
            .send()
            .await
        {
            if let Ok(val) = resp.json::<Value>().await {
                if let Some(text) = val.get("AbstractText").and_then(Value::as_str).filter(|s| !s.is_empty()) {
                    let url = val.get("AbstractURL").and_then(Value::as_str).unwrap_or("");
                    lines.push(format!("[DuckDuckGo]\n{text}\n{url}"));
                }
            }
        }
        if let Ok(resp) = client
            .get("https://en.wikipedia.org/w/api.php")
            .query(&[
                ("action", "query"),
                ("list", "search"),
                ("srsearch", query),
                ("format", "json"),
                ("srlimit", "4"),
            ])
            .send()
            .await
        {
            if let Ok(val) = resp.json::<Value>().await {
                if let Some(arr) = val.pointer("/query/search").and_then(Value::as_array) {
                    for h in arr.iter().take(4) {
                        if let Some(title) = h.get("title").and_then(Value::as_str) {
                            let snippet = strip_html_basic(h.get("snippet").and_then(Value::as_str).unwrap_or(""));
                            let slug = title.replace(' ', "_");
                            lines.push(format!("[Wikipedia] {title}\nhttps://en.wikipedia.org/wiki/{slug}\n{snippet}"));
                        }
                    }
                }
            }
        }
        if lines.is_empty() {
            Ok("No public search results found. Try fetch_url with a specific URL.".to_string())
        } else {
            Ok(lines.join("\n\n").chars().take(6000).collect())
        }
    }

    async fn fetch_url(&self, args: &Value) -> Result<String, String> {
        let url = args
            .get("url")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|u| u.starts_with("http://") || u.starts_with("https://"))
            .ok_or_else(|| "url must start with http:// or https://".to_string())?;
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(12))
            .user_agent("ElectronHarness/1.0")
            .build()
            .map_err(|e| format!("http client error: {e}"))?;
        let resp = client
            .get(url)
            .send()
            .await
            .map_err(|e| format!("fetch failed: {e}"))?;
        let status = resp.status();
        let body = resp
            .text()
            .await
            .map_err(|e| format!("failed to read body: {e}"))?;
        if !status.is_success() {
            return Err(format!("HTTP {status}: {}", body.chars().take(300).collect::<String>()));
        }
        Ok(strip_html_basic(&body).chars().take(8000).collect())
    }

    async fn run_command(&self, args: &Value) -> Result<String, String> {
        let cmd = args
            .get("command")
            .and_then(Value::as_str)
            .ok_or_else(|| "missing required argument 'command'".to_string())?;

        #[cfg(target_os = "windows")]
        let output = Command::new("cmd")
            .args(["/C", cmd])
            .current_dir(&self.workspace_root)
            .output()
            .await
            .map_err(|e| format!("failed to execute command: {e}"))?;

        #[cfg(not(target_os = "windows"))]
        let output = Command::new("sh")
            .args(["-c", cmd])
            .current_dir(&self.workspace_root)
            .output()
            .await
            .map_err(|e| format!("failed to execute command: {e}"))?;

        let stdout = String::from_utf8_lossy(&output.stdout);
        let stderr = String::from_utf8_lossy(&output.stderr);
        let combined = match (stdout.is_empty(), stderr.is_empty()) {
            (true, true) => "(no output)".to_string(),
            (false, true) => stdout.to_string(),
            (true, false) => stderr.to_string(),
            (false, false) => format!("{stdout}\n{stderr}"),
        };

        if output.status.success() {
            Ok(combined)
        } else {
            Err(format!(
                "exit status {:?}:\n{combined}",
                output.status.code()
            ))
        }
    }
}

fn normalize_lexical(path: &Path) -> PathBuf {
    use std::path::Component;
    let mut out = PathBuf::new();
    for component in path.components() {
        match component {
            Component::ParentDir => {
                out.pop();
            }
            Component::CurDir => {}
            other => out.push(other.as_os_str()),
        }
    }
    out
}

fn strip_html_basic(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut in_tag = false;
    let mut prev_space = false;
    for ch in input.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => {
                in_tag = false;
                if !prev_space {
                    out.push(' ');
                    prev_space = true;
                }
            }
            _ if !in_tag => {
                if ch.is_whitespace() {
                    if !prev_space {
                        out.push(' ');
                        prev_space = true;
                    }
                } else {
                    out.push(ch);
                    prev_space = false;
                }
            }
            _ => {}
        }
    }
    out.trim().to_string()
}
