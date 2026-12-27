#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use harness_core::{build_provider, AgentEvent, AgentRunner, Message, ModelProfile, ProviderKind, ToolExecutor};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewBuilder, WebviewUrl};

const AGENT_BROWSER_LABEL: &str = "electron-browser";

struct PickedQueue(Mutex<Option<String>>);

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

    let app_for_nav = app.clone();
    let wv_builder = WebviewBuilder::new(AGENT_BROWSER_LABEL, WebviewUrl::External(parsed.clone()))
        .user_agent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15")
        .on_navigation(move |nav_url| {
            if nav_url.host_str() == Some("electron-pick.local") || nav_url.scheme() == "electron-pick" {
                let raw = nav_url.as_str().to_string();
                if let Some(q) = app_for_nav.try_state::<PickedQueue>() {
                    if let Ok(mut guard) = q.0.lock() {
                        *guard = Some(raw.clone());
                    }
                }
                let _ = app_for_nav.emit("browser-element-picked", raw);
                return false;
            }
            true
        });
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
fn browser_take_picked(state: tauri::State<PickedQueue>) -> Option<String> {
    state.0.lock().ok().and_then(|mut g| g.take())
}

#[tauri::command]
fn browser_get_url(app: AppHandle) -> Result<Option<String>, String> {
    if let Some(wv) = app.get_webview(AGENT_BROWSER_LABEL) {
        return Ok(wv.url().ok().map(|u| u.to_string()));
    }
    Ok(None)
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("URL must start with http:// or https://".to_string());
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &url])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn browser_capture_screenshot(
    app: AppHandle,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<String, String> {
    #[cfg(target_os = "macos")]
    {
        let win = app
            .get_window("main")
            .ok_or_else(|| "Main window not found".to_string())?;
        let scale = win.scale_factor().unwrap_or(1.0);
        let win_pos = win
            .outer_position()
            .map_err(|e| e.to_string())?;
        let win_x = win_pos.x as f64 / scale;
        let win_y = win_pos.y as f64 / scale;
        let tb = mac_titlebar_offset(&app);
        let rx = (win_x + x).round() as i32;
        let ry = (win_y + y + tb).round() as i32;
        let rw = width.max(100.0).round() as i32;
        let rh = height.max(100.0).round() as i32;
        let tmp = std::env::temp_dir().join(format!(
            "electron_shot_{}.png",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis())
                .unwrap_or(0)
        ));
        let region = format!("{rx},{ry},{rw},{rh}");
        let status = std::process::Command::new("/usr/sbin/screencapture")
            .args(["-x", "-R", &region])
            .arg(&tmp)
            .status()
            .map_err(|e| format!("screencapture failed: {e}"))?;
        if !status.success() {
            return Err("Screen recording permission needed (System Settings -> Privacy -> Screen Recording).".to_string());
        }
        let bytes = std::fs::read(&tmp).map_err(|e| e.to_string())?;
        let _ = std::fs::remove_file(&tmp);
        // Simple inline base64 encoder (no extra crate dependency)
        const TBL: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let mut out = String::with_capacity((bytes.len() + 2) / 3 * 4);
        for chunk in bytes.chunks(3) {
            let b0 = chunk[0] as u32;
            let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
            let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
            let n = (b0 << 16) | (b1 << 8) | b2;
            out.push(TBL[((n >> 18) & 63) as usize] as char);
            out.push(TBL[((n >> 12) & 63) as usize] as char);
            out.push(if chunk.len() > 1 { TBL[((n >> 6) & 63) as usize] as char } else { '=' });
            out.push(if chunk.len() > 2 { TBL[(n & 63) as usize] as char } else { '=' });
        }
        return Ok(format!("data:image/png;base64,{out}"));
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, x, y, width, height);
        Err("Native screenshot capture is currently macOS-only.".to_string())
    }
}

#[tauri::command]
fn browser_download_url(url: String) -> Result<String, String> {
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("URL must start with http:// or https://".to_string());
    }
    let home = std::env::var("HOME").unwrap_or_else(|_| ".".to_string());
    let downloads = std::path::Path::new(&home).join("Downloads");
    let raw_name = url
        .split('?')
        .next()
        .unwrap_or(&url)
        .rsplit('/')
        .next()
        .filter(|s| !s.is_empty() && s.contains('.'))
        .unwrap_or("page.html");
    let safe_name: String = raw_name
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '.' || c == '-' || c == '_' { c } else { '_' })
        .collect();
    let dest = downloads.join(&safe_name);
    let status = std::process::Command::new("curl")
        .args(["-fsSL", "-L", "-o"])
        .arg(&dest)
        .arg(&url)
        .status()
        .map_err(|e| format!("Download failed: {e}"))?;
    if !status.success() {
        return Err("Download failed (check URL or network).".to_string());
    }
    Ok(dest.to_string_lossy().into_owned())
}

fn main() {
    tauri::Builder::default()
        .manage(PickedQueue(Mutex::new(None)))
        .invoke_handler(tauri::generate_handler![
            default_models,
            run_agent_turn,
            browser_open,
            browser_set_bounds,
            browser_set_visible,
            browser_set_zoom,
            browser_eval,
            browser_get_url,
            browser_take_picked,
            open_external_url,
            browser_capture_screenshot,
            browser_download_url
        ])
        .run(tauri::generate_context!())
        .expect("error while running Electron AI Harness");
}
