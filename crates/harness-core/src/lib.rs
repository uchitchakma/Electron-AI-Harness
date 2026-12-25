pub mod agent;
pub mod provider;
pub mod skills;
pub mod tools;
pub mod types;

pub use agent::AgentRunner;
pub use provider::{build_provider, LocalGgufProvider, ModelProvider, OpenAiCompatProvider, ProviderError};
pub use skills::{builtin_skills, load_workspace_context, SkillDoc};
pub use tools::{builtin_definitions, ToolExecutor};
pub use types::{
    AgentEvent, CompletionResponse, Message, ModelProfile, ProviderKind, Role, ToolCall,
    ToolDefinition, ToolResult,
};

#[cfg(test)]
mod tests {
    use super::*;
    use async_trait::async_trait;
    use serde_json::json;
    use std::sync::{Arc, Mutex};

    struct MockProvider {
        responses: Arc<Mutex<Vec<CompletionResponse>>>,
    }

    #[async_trait]
    impl ModelProvider for MockProvider {
        async fn complete(
            &self,
            _messages: &[Message],
            _tools: &[ToolDefinition],
        ) -> Result<CompletionResponse, ProviderError> {
            Ok(self.responses.lock().unwrap().remove(0))
        }
    }

    #[tokio::test]
    async fn agent_loop_executes_tool_and_finishes() {
        let dir = std::env::temp_dir().join(format!("eai-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("hello.txt"), "hello electron").unwrap();

        let provider = MockProvider {
            responses: Arc::new(Mutex::new(vec![
                CompletionResponse {
                    content: String::new(),
                    thought: Some("Let me inspect hello.txt".into()),
                    tool_calls: vec![ToolCall {
                        id: "call_1".into(),
                        name: "read_file".into(),
                        arguments: json!({ "path": "hello.txt" }),
                    }],
                },
                CompletionResponse {
                    content: "The file says: hello electron".into(),
                    thought: None,
                    tool_calls: vec![],
                },
            ])),
        };

        let mut history = vec![Message::new(Role::User, "Read hello.txt")];
        let mut events = Vec::new();
        let runner = AgentRunner::new(&provider, ToolExecutor::new(&dir));
        runner.run(&mut history, |ev| events.push(ev)).await.unwrap();

        assert_eq!(history.len(), 4);
        assert!(events.iter().any(|e| matches!(e, AgentEvent::ToolCallFinished { .. })));
        assert!(events.iter().any(|e| matches!(e, AgentEvent::Done)));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn tool_executor_blocks_workspace_escape() {
        let dir = std::env::temp_dir().join(format!("eai-sec-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();

        let executor = ToolExecutor::new(&dir);
        let result = executor
            .execute(&ToolCall {
                id: "call_sec".into(),
                name: "read_file".into(),
                arguments: json!({ "path": "../../etc/passwd" }),
            })
            .await;

        assert!(result.is_error);
        assert!(result.output.contains("escapes workspace root"));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn edit_file_replaces_exact_snippet() {
        let dir = std::env::temp_dir().join(format!("eai-edit-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("app.js");
        std::fs::write(&file, "const color = 'red';\nconsole.log(color);\n").unwrap();

        let executor = ToolExecutor::new(&dir);
        let res = executor
            .execute(&ToolCall {
                id: "call_edit".into(),
                name: "edit_file".into(),
                arguments: json!({
                    "path": "app.js",
                    "target": "const color = 'red';",
                    "replacement": "const color = 'green';"
                }),
            })
            .await;

        assert!(!res.is_error, "{}", res.output);
        let after = std::fs::read_to_string(&file).unwrap();
        assert!(after.contains("const color = 'green';"));
        assert!(after.contains("console.log(color);"));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn agent_spawns_subagent_and_returns_summary() {
        let dir = std::env::temp_dir().join(format!("eai-sub-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();

        let provider = MockProvider {
            responses: Arc::new(Mutex::new(vec![
                // Parent asks for a subagent
                CompletionResponse {
                    content: String::new(),
                    thought: None,
                    tool_calls: vec![ToolCall {
                        id: "p1".into(),
                        name: "spawn_subagent".into(),
                        arguments: json!({
                            "role": "CSS Inspector",
                            "task": "Report the primary button color"
                        }),
                    }],
                },
                // Child runs in its own fresh context and finishes
                CompletionResponse {
                    content: "Primary button color is #4E7525.".into(),
                    thought: None,
                    tool_calls: vec![],
                },
                // Parent receives the summary and finishes
                CompletionResponse {
                    content: "Subagent found: #4E7525.".into(),
                    thought: None,
                    tool_calls: vec![],
                },
            ])),
        };

        let mut history = vec![Message::new(Role::User, "Check the button color")];
        let mut events = Vec::new();
        let runner = AgentRunner::new(&provider, ToolExecutor::new(&dir));
        runner.run(&mut history, |ev| events.push(ev)).await.unwrap();

        assert!(history.iter().any(|m| m.role == Role::Tool && m.content.contains("#4E7525")));
        assert_eq!(history.last().unwrap().content, "Subagent found: #4E7525.");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn subagent_blocks_nested_recursion() {
        let dir = std::env::temp_dir().join(format!("eai-subrec-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();

        let provider = MockProvider {
            responses: Arc::new(Mutex::new(vec![
                CompletionResponse {
                    content: String::new(),
                    thought: None,
                    tool_calls: vec![ToolCall {
                        id: "p1".into(),
                        name: "spawn_subagent".into(),
                        arguments: json!({ "task": "child task" }),
                    }],
                },
                CompletionResponse {
                    content: String::new(),
                    thought: None,
                    tool_calls: vec![ToolCall {
                        id: "c1".into(),
                        name: "spawn_subagent".into(),
                        arguments: json!({ "task": "grandchild blocked" }),
                    }],
                },
                CompletionResponse {
                    content: "Handled depth limit.".into(),
                    thought: None,
                    tool_calls: vec![],
                },
                CompletionResponse {
                    content: "Done.".into(),
                    thought: None,
                    tool_calls: vec![],
                },
            ])),
        };

        let mut history = vec![Message::new(Role::User, "Test depth limit")];
        let runner = AgentRunner::new(&provider, ToolExecutor::new(&dir)).with_max_depth(1);
        runner.run(&mut history, |_| {}).await.unwrap();
        assert_eq!(history.last().unwrap().content, "Done.");

        let _ = std::fs::remove_dir_all(&dir);
    }
}
