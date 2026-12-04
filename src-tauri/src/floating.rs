use std::{
    fs,
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
};

use tauri::{menu::CheckMenuItem, AppHandle, Emitter, Manager, WebviewWindow, Wry};

const MAIN: &str = "main";
const FLOATING: &str = "floating";

struct FloatOnClose {
    path: Option<PathBuf>,
    enabled: AtomicBool,
}

pub fn setup_preference(app: &AppHandle) -> tauri::Result<CheckMenuItem<Wry>> {
    let path = app
        .path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join("float-on-close"));
    let enabled = path.as_deref().is_some_and(read_preference);
    let item = CheckMenuItem::with_id(
        app,
        "float-on-close",
        "关闭主窗口时切换到悬浮播放器",
        true,
        enabled,
        None::<&str>,
    )?;
    app.manage(FloatOnClose {
        path,
        enabled: AtomicBool::new(enabled),
    });
    Ok(item)
}

pub fn auto_float(app: &AppHandle) -> bool {
    app.state::<FloatOnClose>().enabled.load(Ordering::Relaxed)
}

pub fn save_preference(app: &AppHandle, item: &CheckMenuItem<Wry>) {
    let Ok(enabled) = item.is_checked() else {
        return;
    };
    let state = app.state::<FloatOnClose>();
    state.enabled.store(enabled, Ordering::Relaxed);
    if let Some(path) = &state.path {
        if let Err(error) = write_preference(path, enabled) {
            eprintln!("Could not save floating-player preference: {error}");
        }
    }
}

fn read_preference(path: &Path) -> bool {
    fs::read_to_string(path).is_ok_and(|value| value.trim() == "true")
}

fn write_preference(path: &Path, enabled: bool) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(path, if enabled { "true" } else { "false" })
}

fn get_window(app: &AppHandle, label: &str) -> Result<WebviewWindow, String> {
    app.get_webview_window(label)
        .ok_or_else(|| format!("Missing window: {label}"))
}

pub fn show_floating(app: &AppHandle) -> Result<(), String> {
    let main = get_window(app, MAIN)?;
    let floating = get_window(app, FLOATING)?;
    floating.show().map_err(|error| error.to_string())?;
    if let Err(error) = main.hide() {
        let _ = floating.hide();
        return Err(error.to_string());
    }
    let _ = floating.set_focus();
    Ok(())
}

pub fn show_main(app: &AppHandle) -> Result<(), String> {
    let main = get_window(app, MAIN)?;
    main.show().map_err(|error| error.to_string())?;
    let _ = main.unminimize();
    if let Some(floating) = app.get_webview_window(FLOATING) {
        let _ = floating.hide();
        let _ = app.emit_to(FLOATING, "floating-hidden", ());
    }
    let _ = main.set_focus();
    Ok(())
}

#[tauri::command]
pub fn enter_floating(window: WebviewWindow) -> Result<(), String> {
    if window.label() != MAIN {
        return Err("Only the main window can enter floating mode".into());
    }
    show_floating(window.app_handle())
}

#[tauri::command]
pub fn return_to_main(window: WebviewWindow) -> Result<(), String> {
    if window.label() != FLOATING {
        return Err("Only the floating window can return to the main window".into());
    }
    show_main(window.app_handle())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn float_on_close_defaults_to_false_and_round_trips() {
        let path = std::env::temp_dir().join(format!("zi-float-on-close-{}", std::process::id()));
        assert!(!read_preference(&path));
        write_preference(&path, true).unwrap();
        assert!(read_preference(&path));
        write_preference(&path, false).unwrap();
        assert!(!read_preference(&path));
        fs::remove_file(path).unwrap();
    }
}
