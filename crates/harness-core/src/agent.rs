use crate::provider::ModelProvider;
use crate::tools::{builtin_definitions, ToolExecutor};
use crate::types::{AgentEvent, Message, Role, ToolResult};

pub struct AgentRunner<'a> {
    provider: &'a dyn ModelProvider,
    tools: ToolExecutor,
    max_steps: usize,
    depth: usize,
    max_depth: usize,
}

impl<'a> AgentRunner<'a> {
    pub fn new(provider: &'a dyn ModelProvider, tools: ToolExecutor) -> Self {
        Self {
            provider,
            tools,
            max_steps: 100,
            depth: 0,
            max_depth: 1,
        }
    }

    pub fn with_max_steps(mut self, max_steps: usize) -> Self {
        self.max_steps = max_steps;
        self
    }

    pub fn with_max_depth(mut self, max_depth: usize) -> Self {
        self.max_depth = max_depth;
        self
    }

    /// Runs the agentic loop: call model -> execute any requested tools -> feed results back -> repeat.
    pub async fn run<F>(
        &self,
        history: &mut Vec<Message>,
        mut on_event: F,
    ) -> Result<(), String>
    where
        F: FnMut(AgentEvent) + Send,
    {
        self.run_dyn(history, &mut on_event).await
    }

    async fn run_dyn(
        &self,
        history: &mut Vec<Message>,
        on_event: &mut (dyn FnMut(AgentEvent) + Send),
    ) -> Result<(), String> {
        let tool_defs = builtin_definitions();
        let known_tools: Vec<&str> = tool_defs.iter().map(|t| t.name.as_str()).collect();
        let allowed_csv = known_tools.join(", ");
        let mut consecutive_unknown_turns: usize = 0;

        for _step in 0..self.max_steps {
            let response = match self.provider.complete(history, &tool_defs).await {
                Ok(res) => res,
                Err(err) => {
                    let msg = err.to_string();
                    on_event(AgentEvent::Error {
                        message: msg.clone(),
                    });
                    return Err(msg);
                }
            };

            if let Some(thought) = &response.thought {
                if !thought.trim().is_empty() {
                    on_event(AgentEvent::Thinking {
                        text: thought.clone(),
                    });
                }
            }

            let mut assistant_msg = Message::new(Role::Assistant, response.content);
            assistant_msg.thought = response.thought;
            assistant_msg.tool_calls = response.tool_calls.clone();

            history.push(assistant_msg.clone());
            on_event(AgentEvent::AssistantMessage {
                message: assistant_msg,
            });

            if response.tool_calls.is_empty() {
                on_event(AgentEvent::Done);
                return Ok(());
            }

            let mut any_known_tool = false;
            for call in response.tool_calls {
                let is_known = call.name == "spawn_subagent"
                    || known_tools.iter().any(|k| *k == call.name);
                on_event(AgentEvent::ToolCallStarted { call: call.clone() });
                let result = if !is_known {
                    ToolResult {
                        tool_call_id: call.id.clone(),
                        name: call.name.clone(),
                        output: format!(
                            "ERROR: unknown tool '{}'. Available tools: {}. Do NOT invent tool names; if no file/shell action is needed, answer the user directly in plain text or code without <tool> tags.",
                            call.name, allowed_csv
                        ),
                        is_error: true,
                    }
                } else if call.name == "spawn_subagent" {
                    any_known_tool = true;
                    self.run_subagent(&call.id, &call.arguments, on_event).await
                } else {
                    any_known_tool = true;
                    self.tools.execute(&call).await
                };
                on_event(AgentEvent::ToolCallFinished {
                    result: result.clone(),
                });
                history.push(Message::tool(result));
            }

            if any_known_tool {
                consecutive_unknown_turns = 0;
            } else {
                consecutive_unknown_turns += 1;
                if consecutive_unknown_turns >= 2 {
                    on_event(AgentEvent::Done);
                    return Ok(());
                }
            }
        }

        let msg = format!("reached maximum agent steps ({})", self.max_steps);
        on_event(AgentEvent::Error {
            message: msg.clone(),
        });
        Err(msg)
    }

    async fn run_subagent(
        &self,
        call_id: &str,
        args: &serde_json::Value,
        on_event: &mut (dyn FnMut(AgentEvent) + Send),
    ) -> ToolResult {
        if self.depth >= self.max_depth {
            return ToolResult {
                tool_call_id: call_id.to_string(),
                name: "spawn_subagent".to_string(),
                output: format!("subagent depth limit reached (max_depth={})", self.max_depth),
                is_error: true,
            };
        }

        let task = match args.get("task").and_then(|v| v.as_str()).map(str::trim) {
            Some(t) if !t.is_empty() => t,
            _ => {
                return ToolResult {
                    tool_call_id: call_id.to_string(),
                    name: "spawn_subagent".to_string(),
                    output: "missing required argument 'task'".to_string(),
                    is_error: true,
                };
            }
        };
        let role = args
            .get("role")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("Helper");

        on_event(AgentEvent::Thinking {
            text: format!("Subagent ({role}): {task}"),
        });

        let mut child_history = vec![Message::new(Role::User, format!("[subagent: {role}] {task}"))];
        let child = AgentRunner {
            provider: self.provider,
            tools: ToolExecutor::new(self.tools.workspace_root()),
            max_steps: 4,
            depth: self.depth + 1,
            max_depth: self.max_depth,
        };

        let mut noop = |_ev: AgentEvent| {};
        let outcome = Box::pin(child.run_dyn(&mut child_history, &mut noop)).await;
        match outcome {
            Ok(()) => {
                let summary = child_history
                    .iter()
                    .rev()
                    .find(|m| m.role == Role::Assistant)
                    .map(|m| m.content.clone())
                    .unwrap_or_else(|| "(subagent returned no output)".to_string());
                ToolResult {
                    tool_call_id: call_id.to_string(),
                    name: "spawn_subagent".to_string(),
                    output: summary,
                    is_error: false,
                }
            }
            Err(err) => ToolResult {
                tool_call_id: call_id.to_string(),
                name: "spawn_subagent".to_string(),
                output: format!("subagent ({role}) failed: {err}"),
                is_error: true,
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::provider::ProviderError;
    use crate::types::{CompletionResponse, ToolCall, ToolDefinition};
    use async_trait::async_trait;
    use serde_json::json;
    use std::sync::atomic::{AtomicUsize, Ordering};

    struct AlwaysUnknownToolProvider {
        calls: AtomicUsize,
    }

    #[async_trait]
    impl ModelProvider for AlwaysUnknownToolProvider {
        async fn complete(
            &self,
            _messages: &[Message],
            _tools: &[ToolDefinition],
        ) -> Result<CompletionResponse, ProviderError> {
            let n = self.calls.fetch_add(1, Ordering::SeqCst);
            Ok(CompletionResponse {
                content: String::new(),
                thought: None,
                tool_calls: vec![ToolCall {
                    id: format!("u{n}"),
                    name: "reverse_words".into(),
                    arguments: json!({"s": "hello world"}),
                }],
            })
        }
    }

    #[tokio::test]
    async fn breaks_loop_on_repeated_unknown_tools() {
        let provider = AlwaysUnknownToolProvider {
            calls: AtomicUsize::new(0),
        };
        let runner = AgentRunner::new(&provider, ToolExecutor::new(std::env::temp_dir()))
            .with_max_steps(10);
        let mut history = vec![Message::new(Role::User, "Write JS reverseWords")];
        let mut saw_done = false;
        let res = runner
            .run(&mut history, |ev| {
                if matches!(ev, AgentEvent::Done) {
                    saw_done = true;
                }
            })
            .await;
        assert!(res.is_ok());
        assert!(saw_done);
        assert_eq!(provider.calls.load(Ordering::SeqCst), 2);
        let tool_msgs: Vec<&Message> = history.iter().filter(|m| m.role == Role::Tool).collect();
        assert_eq!(tool_msgs.len(), 2);
        assert!(tool_msgs[0].content.contains("Available tools:"));
    }
}
