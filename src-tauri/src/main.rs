#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use harness_core::{build_provider, AgentEvent, AgentRunner, Message, ModelProfile, ProviderKind, ToolExecutor};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewBuilder, WebviewUrl};

const AGENT_BROWSER_LABEL: &str = "electron-browser";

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

fn mac_titlebar_offset(app: &AppHandle) -> f64 {
    #[cfg(target_os = "macos")]
    {
        if let Some(win) = app.get_window("main") {
            let scale = win.scale_factor().unwrap_or(1.0);
            let outer_h = win.outer_size().map(|s| s.height as f64 / scale).unwrap_or(0.0);
            let inner_h = win.inner_size().map(|s| s.height as f64 / scale).unwrap_or(0.0);
            let diff = (outer_h - inner_h).max(0.0);
            if diff >= 16.0 {
                return diff;
            }
            // Standard macOS titlebar height when non-fullscreen
            if !win.is_fullscreen().unwrap_or(false) {
                return 28.0;
            }
        }
    }
    0.0
}

/// Open or navigate the real native child WebView (WKWebView / WebView2 / WebKitGTK).
#[tauri::command]
fn browser_open(
    app: AppHandle,
    url: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<String, String> {
    let parsed: tauri::Url = url
        .parse()
        .map_err(|e| format!("Invalid URL '{url}': {e}"))?;
    let adj_y = y + mac_titlebar_offset(&app);

    if let Some(wv) = app.get_webview(AGENT_BROWSER_LABEL) {
        let _ = wv.navigate(parsed.clone());
        let _ = wv.set_position(LogicalPosition::new(x, adj_y));
        let _ = wv.set_size(LogicalSize::new(width.max(100.0), height.max(100.0)));
        let _ = wv.show();
        return Ok(parsed.to_string());
    }

    let window = app
        .get_window("main")
        .ok_or_else(|| "Main window not found".to_string())?;

    let wv_builder = WebviewBuilder::new(AGENT_BROWSER_LABEL, WebviewUrl::External(parsed.clone()))
        .user_agent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15");
    let wv = window
        .add_child(
            wv_builder,
            LogicalPosition::new(x, adj_y),
            LogicalSize::new(width.max(100.0), height.max(100.0)),
        )
        .map_err(|e| format!("Failed to create native browser webview: {e}"))?;
    let _ = wv.set_auto_resize(false);

    Ok(parsed.to_string())
}

#[tauri::command]
fn browser_set_zoom(app: AppHandle, factor: f64) -> Result<(), String> {
    if let Some(wv) = app.get_webview(AGENT_BROWSER_LABEL) {
        let clamped = factor.clamp(0.5, 2.0);
        wv.set_zoom(clamped).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn browser_set_bounds(
    app: AppHandle,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    if let Some(wv) = app.get_webview(AGENT_BROWSER_LABEL) {
        let adj_y = y + mac_titlebar_offset(&app);
        wv.set_position(LogicalPosition::new(x, adj_y))
            .map_err(|e| e.to_string())?;
        wv.set_size(LogicalSize::new(width.max(100.0), height.max(100.0)))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn browser_set_visible(app: AppHandle, visible: bool) -> Result<(), String> {
    if let Some(wv) = app.get_webview(AGENT_BROWSER_LABEL) {
        if visible {
            wv.show().map_err(|e| e.to_string())?;
        } else {
            wv.hide().map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
fn browser_eval(app: AppHandle, script: String) -> Result<(), String> {
    let wv = app
        .get_webview(AGENT_BROWSER_LABEL)
        .ok_or_else(|| "Native browser is not open yet.".to_string())?;
    wv.eval(&script).map_err(|e| e.to_string())
}

#[tauri::command]
fn browser_get_url(app: AppHandle) -> Result<Option<String>, String> {
    if let Some(wv) = app.get_webview(AGENT_BROWSER_LABEL) {
        return Ok(wv.url().ok().map(|u| u.to_string()));
    }
    Ok(None)
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            default_models,
            run_agent_turn,
            browser_open,
            browser_set_bounds,
            browser_set_visible,
            browser_set_zoom,
            browser_eval,
            browser_get_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running Electron AI Harness");
}
