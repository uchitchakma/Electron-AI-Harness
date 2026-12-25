use crate::provider::ModelProvider;
use crate::tools::{builtin_definitions, ToolExecutor};
use crate::types::{AgentEvent, Message, Role};

pub struct AgentRunner<'a> {
    provider: &'a dyn ModelProvider,
    tools: ToolExecutor,
    max_steps: usize,
}

impl<'a> AgentRunner<'a> {
    pub fn new(provider: &'a dyn ModelProvider, tools: ToolExecutor) -> Self {
        Self {
            provider,
            tools,
            max_steps: 8,
        }
    }

    pub fn with_max_steps(mut self, max_steps: usize) -> Self {
        self.max_steps = max_steps;
        self
    }

    /// Runs the agentic loop: call model -> execute any requested tools -> feed results back -> repeat.
    pub async fn run<F>(
        &self,
        history: &mut Vec<Message>,
        mut on_event: F,
    ) -> Result<(), String>
    where
        F: FnMut(AgentEvent),
    {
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
                let result = self.tools.execute(&call).await;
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
}
