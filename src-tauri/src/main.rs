#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use harness_core::{build_provider, AgentEvent, AgentRunner, Message, ModelProfile, ProviderKind, ToolExecutor};
use tauri::{AppHandle, Emitter, Manager};

fn resolve_bundled_model_path(app: &AppHandle, raw: &str) -> String {
    let p = std::path::Path::new(raw);
    if p.is_absolute() && p.exists() {
        return raw.to_string();
    }
    if p.exists() {
        return raw.to_string();
    }
    if let Ok(res_dir) = app.path().resource_dir() {
        for cand in [
            res_dir.join(raw),
            res_dir.join("models/electron-ai-300m.gguf"),
            res_dir.join("_up_/models/electron-ai-300m.gguf"),
            res_dir.join("electron-ai-300m.gguf"),
        ] {
            if cand.exists() {
                return cand.to_string_lossy().into_owned();
            }
        }
    }
    raw.to_string()
}

#[tauri::command]
fn default_models() -> Vec<ModelProfile> {
    vec![ModelProfile::bundled_electron_ai()]
}

#[tauri::command]
async fn run_agent_turn(
    app: AppHandle,
    mut model: ModelProfile,
    workspace_path: String,
    mut history: Vec<Message>,
) -> Result<Vec<Message>, String> {
    if matches!(model.kind, ProviderKind::LocalGguf) {
        let raw = model
            .model_path
            .clone()
            .unwrap_or_else(|| "models/electron-ai-300m.gguf".to_string());
        model.model_path = Some(resolve_bundled_model_path(&app, &raw));
    }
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
