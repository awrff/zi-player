mod audio_server;
mod bilibili;
mod commands;
mod floating;
mod taskbar;

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, WindowEvent,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            commands::resolve_video,
            commands::probe_video_collection,
            commands::download_audio,
            commands::fetch_cover,
            commands::delete_song_cache,
            commands::audio_url,
            commands::check_sidecars,
            commands::cancel_import,
            taskbar::set_taskbar_transport,
            floating::enter_floating,
            floating::return_to_main
        ])
        .setup(|app| {
            #[cfg(windows)]
            if let Some(window) = app.get_webview_window("main") {
                if let Ok(hwnd) = window.hwnd() {
                    taskbar::attach(app.handle().clone(), hwnd);
                }
            }

            let show_item = MenuItem::with_id(app, "show", "显示", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let preference = floating::setup_preference(app.handle())?;
            let menu = Menu::with_items(app, &[&show_item, &preference, &quit_item])?;

            let _tray = TrayIconBuilder::new()
                .icon(
                    app.default_window_icon()
                        .expect("missing window icon")
                        .clone(),
                )
                .tooltip("ZI Player")
                .menu(&menu)
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "show" => {
                        let _ = floating::show_main(app);
                    }
                    "float-on-close" => floating::save_preference(app, &preference),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let _ = floating::show_main(tray.app_handle());
                    }
                })
                .build(app)?;

            // Serve cached audio over a loopback HTTP server: WebKitGTK's media
            // backend can only load <audio> from a standard http(s) scheme, not
            // the asset:// custom protocol or blob: URLs.
            let root = app.path().app_data_dir()?;
            let port = audio_server::start(root)
                .map_err(|e| -> Box<dyn std::error::Error> { e.into() })?;
            app.manage(audio_server::AudioServerState { port });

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
