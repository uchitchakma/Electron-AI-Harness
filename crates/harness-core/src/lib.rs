pub mod agent;
pub mod provider;
pub mod tools;
pub mod types;

pub use agent::AgentRunner;
pub use provider::{build_provider, LocalGgufProvider, ModelProvider, OpenAiCompatProvider, ProviderError};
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
}
