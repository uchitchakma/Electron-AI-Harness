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

            for call in response.tool_calls {
                on_event(AgentEvent::ToolCallStarted { call: call.clone() });
                let result = if call.name == "spawn_subagent" {
                    self.run_subagent(&call.id, &call.arguments, on_event).await
                } else {
                    self.tools.execute(&call).await
                };
                on_event(AgentEvent::ToolCallFinished {
                    result: result.clone(),
                });
                history.push(Message::tool(result));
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
