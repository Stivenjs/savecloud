//! Módulo de inicialización central de la aplicación.
//!
//! Orquesta el arranque de todos los subsistemas en segundo plano necesarios
//! para el funcionamiento de SaveCloud, incluyendo la gestión de plugins,
//! el motor de descargas P2P (Torrent), la vigilancia de procesos y los
//! demonios de sincronización automática.

use crate::cloud;
use crate::config::cloud_backup::spawn_config_backup_watcher;
use crate::config::storage_layout::ensure_storage_layout;
use crate::controller::start_gamepad_loop;
use crate::peer_lan::spawn_lan_presence_advertiser;
use crate::peer_lan::spawn_pending_session_poller;
use crate::plugins::{log_buffer::new_log_buffer, manager::PluginManager, AppPluginManager};
use crate::shutdown::coordinator::ShutdownPhase;
use crate::shutdown::{ShutdownBus, ShutdownCoordinator, ShutdownGuard};
use crate::sources::commands;
use crate::sources::queue;
use crate::sqlite::AppDb;
use crate::steam_cache::init_steam_cache_db;
use crate::steam_catalog::commands::listing::preload_facets_background;
use crate::steam_catalog::trending::sync_store_trending;
use crate::streaming::session::{StreamingState, SunshineShutdownGuard};
use crate::system::game_exit_sync;
use crate::system::memory;
use crate::system::process_check;
use crate::torrent::{engine::TorrentEngine, state::TorrentState};
use crate::tray::tray_state::TrayState;
use crate::voice::VoiceState;
use std::sync::Arc;
use tauri::{App, Manager};
use tokio::sync::Mutex;

/// Wrapper de estado de Tauri para el guard del TorrentSession.
///
/// Se registra con `app.manage()` para que `engine.rs` pueda completarlo
/// cuando la última sesión de librqbit queda vacía al cerrar.
pub struct TorrentShutdownGuard(pub std::sync::Mutex<Option<ShutdownGuard>>);

/// Ejecuta la secuencia de arranque de los demonios y vincula los estados globales.
///
/// # Arguments
///
/// * `app` - Referencia mutable a la instancia principal de la aplicación Tauri.
pub fn init_states_and_background_tasks(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    ensure_storage_layout()
        .map_err(|error| format!("No se pudo preparar storage layout: {error}"))?;

    // 1. Inspector del webview (DevTools): siempre en builds debug; en release solo si el perfil activo tiene
    //    `developer_mode` en su `settings.json`.
    if let Some(window) = app.get_webview_window("main") {
        let open = cfg!(debug_assertions) || crate::config::load_settings().developer_mode;
        if open {
            window.open_devtools();
        }
    }

    let shutdown_bus = ShutdownBus::new();
    let coordinator = ShutdownCoordinator::new(shutdown_bus.clone());

    // 2. Inicialización del sistema de Plugins
    let plugins_dir = app
        .path()
        .data_dir()
        .map(|base| base.join("SaveCloud").join("plugins"))
        .unwrap_or_else(|_| {
            std::env::current_dir()
                .unwrap_or_else(|_| std::env::temp_dir())
                .join("plugins")
        });

    if !plugins_dir.exists() {
        let _ = std::fs::create_dir_all(&plugins_dir);
    }

    // 3. Inicialización de la base de datos SQLite
    let db = AppDb::open()?;
    db.ping()?;

    init_steam_cache_db(db.clone());

    let db_for_maintenance = db.clone();
    preload_facets_background(db.clone());

    // Pre-cargar la sincronización de tendencias de la tienda en segundo plano
    let db_trending = db.clone();
    tauri::async_runtime::spawn(async move {
        match sync_store_trending(&db_trending).await {
            Ok(_) => {}
            Err(e) => log::warn!(
                "[TrendingPreload] Falló la sincronización de tendencias: {}",
                e
            ),
        }
    });

    let db_post_boot = db.clone();
    app.manage(db);

    // 4. Hilo de mantenimiento de la base de datos (periódico + cierre limpio)
    {
        let (guard, handle) = ShutdownGuard::new("sqlite_maintenance", &shutdown_bus.token());
        let coord = coordinator.clone();
        tauri::async_runtime::block_on(async move {
            coord.register(ShutdownPhase::Cleanup, handle).await;
        });

        tauri::async_runtime::spawn(async move {
            let token = guard.token();
            let mut ticker = tokio::time::interval(std::time::Duration::from_secs(15 * 60));
            ticker.tick().await;

            loop {
                tokio::select! {
                    _ = token.cancelled() => {
                        let db_bg = db_for_maintenance.clone();
                        let _ = tokio::task::spawn_blocking(move || {
                            let _ = db_bg.checkpoint_truncate();
                            let _ = db_bg.compact_if_fragmented(
                                AppDb::DEFAULT_MIN_PAGES_FOR_COMPACTION,
                                AppDb::DEFAULT_FRAGMENTATION_THRESHOLD_PERCENT,
                            );
                            let _ = db_bg.shrink_memory();
                            memory::trim_working_set();
                        }).await;
                        guard.complete();
                        break;
                    }
                    _ = ticker.tick() => {
                        let db_bg = db_for_maintenance.clone();
                        let _ = tokio::task::spawn_blocking(move || {
                            let _ = db_bg.compact_if_fragmented(
                                AppDb::DEFAULT_MIN_PAGES_FOR_COMPACTION,
                                AppDb::DEFAULT_FRAGMENTATION_THRESHOLD_PERCENT,
                            );
                            let _ = db_bg.shrink_memory();
                            memory::trim_working_set();
                        }).await;
                    }
                }
            }
        });

        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_secs(30)).await;
            let _ = db_post_boot.shrink_memory();
            memory::trim_working_set();
        });
    }

    // 5. Buffer de logs y plugin manager
    let logs = new_log_buffer();
    app.manage(logs.clone());

    let shared_manager: AppPluginManager = Arc::new(Mutex::new(PluginManager::new()));
    app.manage(shared_manager.clone());

    let tokio_handle = tauri::async_runtime::handle();
    let handle = app.handle().clone();

    std::thread::spawn(move || {
        let mut manager = PluginManager::new();
        manager.load_all(plugins_dir, handle, logs);
        tokio_handle.block_on(async {
            *shared_manager.lock().await = manager;
        });
    });

    // 6. Inicialización del motor P2P (BitTorrent)
    let temp_base = std::env::temp_dir();
    let current_timestamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let session_name = format!("SaveCloud-torrents-{}", current_timestamp);
    let torrent_dir = temp_base.join(&session_name);
    let session_name_for_cleaner = session_name.clone();

    std::thread::spawn(move || {
        if let Ok(entries) = std::fs::read_dir(&temp_base) {
            for entry in entries.flatten() {
                let file_name = entry.file_name();
                let name_str = file_name.to_string_lossy();
                if name_str.starts_with("SaveCloud-torrents-")
                    && name_str != session_name_for_cleaner
                {
                    let _ = std::fs::remove_dir_all(entry.path());
                }
            }
        }
    });

    let torrent_engine =
        tauri::async_runtime::block_on(async { TorrentEngine::new(torrent_dir).await })
            .map_err(|e| format!("No se pudo inicializar TorrentEngine: {e}"))?;

    app.manage(TorrentState {
        engine: std::sync::Arc::new(tokio::sync::Mutex::new(torrent_engine)),
    });

    if let Err(e) = commands::init_match_config(0.58) {
        log::warn!(
            "[Setup] No se pudieron cargar las stopwords embebidas. El motor de búsqueda funcionará con valores por defecto. Error: {}",
            e
        );
    } else {
        commands::preload_index_background();
    }

    app.manage(queue::SourcesState::new_from_disk());
    app.manage(cloud::CloudWsState::new());
    app.manage(VoiceState::default());

    queue::resume_pending_jobs(app.handle());

    // 7. Estados compartidos del tray
    let tray_state = app.state::<TrayState>();

    {
        let (guard, handle) = ShutdownGuard::new("process_watcher", &shutdown_bus.token());
        let coord = coordinator.clone();
        tauri::async_runtime::block_on(async move {
            coord.register(ShutdownPhase::UiAndWatchers, handle).await;
        });

        let token = guard.token();
        let app_handle = app.handle().clone();

        tauri::async_runtime::spawn(async move {
            process_check::run_watcher_loop_with_token(&app_handle, token).await;
            guard.complete();
        });
    }

    {
        let (guard, handle) = ShutdownGuard::new("game_exit_sync", &shutdown_bus.token());
        let coord = coordinator.clone();
        tauri::async_runtime::block_on(async move {
            coord.register(ShutdownPhase::BackgroundTasks, handle).await;
        });

        let tray_inner = tray_state.inner().0.clone();
        let app_handle = app.handle().clone();
        let token = guard.token();

        tauri::async_runtime::spawn(async move {
            game_exit_sync::spawn_exit_watcher(app_handle, tray_inner);

            token.cancelled().await;
            guard.complete();
        });
    }

    {
        let (guard, handle) = ShutdownGuard::new("torrent_session", &shutdown_bus.token());
        let coord = coordinator.clone();
        tauri::async_runtime::block_on(async move {
            coord.register(ShutdownPhase::TorrentSession, handle).await;
        });

        app.manage(TorrentShutdownGuard(std::sync::Mutex::new(Some(guard))));
    }

    // 9. Estado de Streaming (Sunshine/Moonlight)
    let streaming_state = StreamingState::new(app.handle().clone());

    {
        let (guard, handle) = ShutdownGuard::new("sunshine_host", &shutdown_bus.token());
        let coord = coordinator.clone();
        tauri::async_runtime::block_on(async move {
            coord.register(ShutdownPhase::BackgroundTasks, handle).await;
        });

        let host = streaming_state.host.clone();
        let sunshine_guard = SunshineShutdownGuard::new(host.clone());
        let token = guard.token();
        tauri::async_runtime::spawn(async move {
            let _sg = sunshine_guard;
            token.cancelled().await;
            log::info!("[Shutdown] Deteniendo Sunshine Host en cierre de aplicación...");
            let _ = host.stop().await;
            guard.complete();
        });
    }
    app.manage(streaming_state);

    // 8. Controlador de gamepads y entrada nativa de streaming
    start_gamepad_loop(app.handle().clone());
    crate::streaming::input_listener::start_native_input_listener();

    {
        let (guard, handle) = ShutdownGuard::new("input_listener", &shutdown_bus.token());
        let coord = coordinator.clone();
        tauri::async_runtime::block_on(async move {
            coord.register(ShutdownPhase::UiAndWatchers, handle).await;
        });

        let token = guard.token();
        tauri::async_runtime::spawn(async move {
            token.cancelled().await;
            log::info!("[Shutdown] Desinstalando inmediatamente hooks nativos de entrada...");
            crate::streaming::input_listener::stop_native_input_listener();
            guard.complete();
        });
    }

    app.manage(shutdown_bus);
    app.manage(coordinator);

    spawn_pending_session_poller(app.handle().clone());
    spawn_lan_presence_advertiser();
    if let Err(error) = crate::config::local_backup::migrate_legacy_backups() {
        log::warn!("[config_backup] No se pudieron cifrar los respaldos JSON antiguos: {error}");
    }
    if let Err(error) = spawn_config_backup_watcher() {
        log::warn!("[config_backup] No se pudo iniciar el watcher de configuración: {error}");
    }

    cloud::session_refresh::start_session_refresh_task(app.handle().clone());

    Ok(())
}
