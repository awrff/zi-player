use crate::floating;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WebviewWindow,
};

const MENU_ITEMS: [(&str, &str); 3] = [("show", "显示"), ("settings", "设置"), ("quit", "退出")];

#[derive(Default)]
struct SettingsRequest(AtomicBool);

#[tauri::command]
pub fn take_settings_request(window: WebviewWindow) -> bool {
    window.label() == "main"
        && window
            .state::<SettingsRequest>()
            .0
            .swap(false, Ordering::Relaxed)
}

fn open_settings(app: &AppHandle) {
    app.state::<SettingsRequest>()
        .0
        .store(true, Ordering::Relaxed);
    let _ = floating::show_main(app);
    let _ = app.emit_to("main", "open-settings", ());
}

fn handle_menu_action(app: &AppHandle, id: &str) {
    match id {
        "show" => {
            let _ = floating::show_main(app);
        }
        "settings" => open_settings(app),
        "quit" => app.exit(0),
        _ => {}
    }
}

pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    app.manage(SettingsRequest::default());
    #[cfg(target_os = "linux")]
    {
        use ksni::TrayMethods;
        use std::time::Duration;

        let app = app.clone();
        let image = app.default_window_icon().expect("missing window icon");
        let mut pixels = image.rgba().to_vec();
        for pixel in pixels.chunks_exact_mut(4) {
            pixel.rotate_right(1); // RGBA to network-order ARGB expected by StatusNotifierItem.
        }
        let tray = LinuxTray {
            app: app.clone(),
            icon: ksni::Icon {
                width: image.width() as i32,
                height: image.height() as i32,
                data: pixels,
            },
        };
        tauri::async_runtime::spawn(async move {
            if let Ok(Ok(handle)) = tokio::time::timeout(Duration::from_secs(3), tray.spawn()).await
            {
                app.manage(handle);
                return;
            }
            // The AppIndicator menu is still available where the desktop does not accept SNI activation.
            let fallback = app.clone();
            let _ = app.run_on_main_thread(move || {
                if let Err(error) = setup_native(&fallback) {
                    eprintln!("无法创建系统托盘：{error}");
                }
            });
        });
        Ok(())
    }
    #[cfg(not(target_os = "linux"))]
    setup_native(app)
}

fn setup_native(app: &AppHandle) -> tauri::Result<()> {
    let menu = Menu::new(app)?;
    for (id, label) in MENU_ITEMS {
        let item = MenuItem::with_id(app, id, label, true, None::<&str>)?;
        menu.append(&item)?;
    }
    TrayIconBuilder::new()
        .icon(
            app.default_window_icon()
                .expect("missing window icon")
                .clone(),
        )
        .tooltip("ZI Player")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| handle_menu_action(app, event.id.as_ref()))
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
    Ok(())
}

#[cfg(target_os = "linux")]
struct LinuxTray {
    app: AppHandle,
    icon: ksni::Icon,
}

#[cfg(target_os = "linux")]
impl ksni::Tray for LinuxTray {
    fn id(&self) -> String {
        self.app.config().identifier.clone()
    }

    fn title(&self) -> String {
        "ZI Player".into()
    }

    fn icon_pixmap(&self) -> Vec<ksni::Icon> {
        vec![self.icon.clone()]
    }

    fn activate(&mut self, _x: i32, _y: i32) {
        let app = self.app.clone();
        let _ = self.app.run_on_main_thread(move || {
            let _ = floating::show_main(&app);
        });
    }

    fn menu(&self) -> Vec<ksni::MenuItem<Self>> {
        MENU_ITEMS
            .into_iter()
            .map(|(id, label)| {
                ksni::menu::StandardItem::<Self> {
                    label: label.into(),
                    activate: Box::new(move |tray| {
                        let app = tray.app.clone();
                        let _ = tray
                            .app
                            .run_on_main_thread(move || handle_menu_action(&app, id));
                    }),
                    ..Default::default()
                }
                .into()
            })
            .collect()
    }
}
