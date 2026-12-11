mod audio_server;
mod bilibili;
mod cache;
mod commands;
mod floating;
mod taskbar;
mod tray;

use tauri::{Manager, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // The webview can invoke `media_base` while setup is still running.
        // Register the state before creating windows, then fill in its port in setup.
        .manage(audio_server::AudioServerState::default())
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            let _ = floating::show_main(app);
        }))
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            commands::resolve_video,
            commands::probe_video_collection,
            commands::download_audio,
            commands::fetch_cover,
            commands::delete_song_cache,
            commands::audio_url,
            commands::media_base,
            commands::check_sidecars,
            commands::cancel_import,
            taskbar::set_taskbar_transport,
            floating::enter_floating,
            floating::return_to_main,
            floating::get_float_on_close,
            floating::set_float_on_close,
            cache::cache_settings,
            cache::open_cache_directory,
            cache::pick_cache_directory,
            cache::migrate_cache,
            tray::take_settings_request,
        ])
        .setup(|app| {
            #[cfg(windows)]
            if let Some(window) = app.get_webview_window("main") {
                if let Ok(hwnd) = window.hwnd() {
                    taskbar::attach(app.handle().clone(), hwnd);
                }
            }

            floating::setup_preference(app.handle());

            // Serve cached audio over a loopback HTTP server: WebKitGTK's media
            // backend can only load <audio> from a standard http(s) scheme, not
            // the asset:// custom protocol or blob: URLs.
            let cache = cache::Cache::new(
                app.path().app_data_dir()?,
                app.path().app_config_dir()?.join("cache-location.json"),
            )?;
            let port = audio_server::start(cache.root.clone())
                .map_err(|e| -> Box<dyn std::error::Error> { e.into() })?;
            app.state::<audio_server::AudioServerState>().set_port(port);
            app.manage(cache);
            tray::setup(app.handle())?;

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                match window.label() {
                    "main" => {
                        api.prevent_close();
                        if !floating::auto_float(window.app_handle())
                            || floating::show_floating(window.app_handle()).is_err()
                        {
                            let _ = window.hide();
                        }
                    }
                    "floating" => {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                    _ => {}
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
