mod cloud;
mod commands;
mod compat;
mod config;
mod controller;
mod devtools_cmds;
mod errors;
mod game_mode;
mod ipc;
mod manifest;
mod network;
mod notifications;
mod observability;
mod overlay;
mod peer_inventory;
mod peer_lan;
mod plugins;
mod setup;
mod shutdown;
mod sources;
mod sqlite;
mod steam;
mod steam_cache;
mod steam_catalog;
mod storage_manager;
mod streaming;
mod system;
mod time;
mod torrent;
mod tray;
mod utils;
mod voice;
use tauri::Manager;

fn load_dotenv() {
    let _ = dotenvy::dotenv();
}

fn init_logging() {
    commands::logs::file_logger::init_logging();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    load_dotenv();
    init_logging();

    let settings = config::load_settings();
    if settings.disable_hardware_acceleration {
        log::info!("Disabling hardware acceleration (GPU) by user preference");
        std::env::set_var(
            "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
            "--disable-gpu --disable-gpu-rasterization",
        );
        std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "1");
    }

    let _ = rustls::crypto::ring::default_provider().install_default();

    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        // Referencia en builds debug para evitar aviso cargo::unused_dependencies
        #[cfg(debug_assertions)]
        use tauri_plugin_single_instance as _;

        #[cfg(not(debug_assertions))]
        {
            builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.set_focus();
                    crate::system::window_memory::set_webview_memory_level(&window, false);
                }
            }));
        }
    }

    builder = ipc::handlers::register_all_commands(builder);

    builder
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .on_window_event(|window, event| {
            crate::streaming::input_listener::handle_window_event(window, event);

            match event {
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    let label = window.label();
                    if label == "main" {
                        let _ = window.hide();
                        api.prevent_close();
                        crate::system::window_memory::set_window_memory_level(window, true);
                    }
                }
                tauri::WindowEvent::Focused(focused) => {
                    if *focused {
                        crate::system::window_memory::set_window_memory_level(window, false);
                    } else if !window.is_visible().unwrap_or(true)
                        || window.is_minimized().unwrap_or(false)
                    {
                        crate::system::window_memory::set_window_memory_level(window, true);
                    }
                }
                _ => {}
            }
        })
        .setup(|app| {
            tray::create_tray(app)?;

            setup::init_states_and_background_tasks(app)?;

            app.manage(crate::game_mode::GameModeCtl::default());
            let game_mode_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                crate::game_mode::apply::reconcile_orphans(game_mode_handle).await;
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
