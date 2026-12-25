#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use harness_core::{build_provider, AgentEvent, AgentRunner, Message, ModelProfile, ToolExecutor};
use tauri::{AppHandle, Emitter};

#[tauri::command]
fn default_models() -> Vec<ModelProfile> {
    vec![ModelProfile::bundled_electron_ai()]
}

#[tauri::command]
async fn run_agent_turn(
    app: AppHandle,
    model: ModelProfile,
    workspace_path: String,
    mut history: Vec<Message>,
) -> Result<Vec<Message>, String> {
    let provider = build_provider(&model);
    let executor = ToolExecutor::new(workspace_path);
    let runner = AgentRunner::new(provider.as_ref(), executor);

    runner
        .run(&mut history, |event: AgentEvent| {
            let _ = app.emit("agent-event", &event);
        })
        .await?;

    Ok(history)
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![default_models, run_agent_turn])
        .run(tauri::generate_context!())
        .expect("error while running Electron AI Harness");
}
