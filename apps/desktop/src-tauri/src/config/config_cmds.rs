//! Comandos Tauri expuestos hacia el frontend de la aplicación.
//!
//! Contiene el mapeo de llamadas IPC responsables de la orquestación del
//! almacenamiento S3, importación/exportación de estado y manipulaciones
//! del árbol de juegos.

use crate::cloud::api_error::ensure_success;
use crate::commands::sync::api::{api_request, get_download_urls, sync_list_remote_saves_for_user};
use crate::commands::sync::context::resolve_api_context;
use crate::config::encrypted_export;
use crate::config::gamification::GamificationStateDto;
use crate::config::{self, Config, ConfigDto, ConfiguredGame, GameDto, OperationLogEntryDto};
use crate::errors::{AppError, AppResult};
use crate::steam;
use crate::time;
use crate::utils::launch_exe;
use base64::Engine;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{Emitter, Manager};
use zeroize::Zeroizing;

/// Resuelve interpolaciones del sistema y variables de entorno dentro de una ruta.
///
/// # Arguments
///
/// * `raw` - Ruta original conteniendo posibles variables (ej. `%APPDATA%` o `~`).
///
/// # Returns
///
/// Devuelve el `PathBuf` resuelto si la transformación resulta en una ruta válida.
fn expand_path(raw: &str) -> Option<PathBuf> {
    let mut result = raw.to_string();
    let re = Regex::new(r"%([^%]+)%").ok()?;
    for cap in re.captures_iter(raw) {
        let var = cap.get(1)?.as_str();
        let val = std::env::var(var).unwrap_or_default();
        result = result.replace(&format!("%{}%", var), &val);
    }
    if result.starts_with('~') {
        let home = std::env::var("USERPROFILE")
            .or_else(|_| std::env::var("HOME"))
            .unwrap_or_default();
        if !home.is_empty() {
            let rest = result.trim_start_matches('~').trim_start_matches('/');
            result = if rest.is_empty() {
                home
            } else {
                format!("{}/{}", home.trim_end_matches(['/', '\\']), rest)
            };
        }
    }
    if result.is_empty() {
        None
    } else {
        Some(PathBuf::from(result))
    }
}

/// Extrae y compone el objeto de configuración principal para ser entregado a la UI.
///
/// — Lee solo ajustes del perfil activo; la biblioteca tiene su propio comando.
/// — Evita cargar la lista completa de juegos para consultar preferencias globales.
#[tauri::command]
pub fn get_config() -> ConfigDto {
    let settings = config::load_settings();

    ConfigDto {
        api_base_url: settings.api_base_url.clone(),
        ws_base_url: settings.ws_base_url.clone(),
        api_key: settings
            .api_key
            .as_ref()
            .filter(|k| !k.trim().is_empty())
            .map(|_| config::MASKED_API_KEY.to_string()),
        user_id: settings.user_id.clone(),
        active_cloud_host_user_id: settings.active_cloud_host_user_id.clone(),
        cloud_host_api_base_urls: settings.cloud_host_api_base_urls.clone(),
        cloud_host_ws_base_urls: settings.cloud_host_ws_base_urls.clone(),
        custom_scan_paths: settings.custom_scan_paths.clone(),
        keep_backups_per_game: settings.keep_backups_per_game,
        full_backup_streaming: settings.full_backup_streaming,
        full_backup_streaming_dry_run: settings.full_backup_streaming_dry_run,
        full_backup_packaged_compression_level: settings.full_backup_packaged_compression_level,
        preferred_gamepad_layout: settings.preferred_gamepad_layout.clone(),
        startup_window_mode: settings.startup_window_mode.clone(),
        default_source_download_dir: settings.default_source_download_dir.clone(),
        total_playtime: time::get_total_playtime(),
        profile_background: settings.profile_background.clone(),
        profile_avatar: settings.profile_avatar.clone(),
        profile_frame: settings.profile_frame.clone(),
        steam_web_api_key: settings
            .steam_web_api_key
            .as_ref()
            .filter(|k| !k.trim().is_empty())
            .map(|_| config::MASKED_STEAM_WEB_API_KEY.to_string()),
        share_visual_profile_with_hosts: settings.share_visual_profile_with_hosts,
        share_visual_profile_with_members: settings.share_visual_profile_with_members,
        share_game_inventory_with_cloud: settings.share_game_inventory_with_cloud,
        auto_extract_downloads: settings.auto_extract_downloads,
        low_performance_mode: settings.low_performance_mode,
        disable_hardware_acceleration: settings.disable_hardware_acceleration,
        game_mode_enabled: settings.game_mode_enabled,
        game_mode_apply_power_profile: settings.game_mode_apply_power_profile,
        game_mode_reduce_capture_overhead: settings.game_mode_reduce_capture_overhead,
        game_mode_throttle_savecloud_background: settings.game_mode_throttle_savecloud_background,
        game_mode_boost_detected_game_cpu: settings.game_mode_boost_detected_game_cpu,
        developer_mode: settings.developer_mode,
        proxy_url: settings.proxy_url.clone(),
        language: settings.language.clone(),
        emulator_paths: settings.emulator_paths.clone(),
        overlay_sound_enabled: settings.overlay_sound_enabled,
        overlay_notification_volume: settings.overlay_notification_volume,
        gamepad_ignore_background: settings.gamepad_ignore_background,
        torrent_download_limit_kbs: settings.torrent_download_limit_kbs,
        torrent_upload_limit_kbs: settings.torrent_upload_limit_kbs,
        torrent_seeding_mode: settings.torrent_seeding_mode,
        auto_sync_on_game_exit: settings.auto_sync_on_game_exit,
        overlay_notification_position: settings.overlay_notification_position,
    }
}

/// Obtiene la biblioteca del perfil activo sin incluirla en `get_config`.
#[tauri::command]
pub fn get_library() -> Vec<GameDto> {
    let steam_map = steam::get_steam_path_to_appid_map();
    config::load_library()
        .games
        .into_iter()
        .map(|game| {
            let ConfiguredGame {
                id,
                paths,
                steam_app_id,
                image_url,
                executable_names,
                edition_label,
                source_url,
                magnet_link,
                launch_executable_path,
                playtime_seconds,
                last_played_at,
            } = game;
            let steam_app_id = steam_app_id.or_else(|| {
                if image_url.is_none() {
                    steam::resolve_app_id_for_game(&paths, &steam_map)
                } else {
                    None
                }
            });
            GameDto {
                id,
                paths,
                steam_app_id,
                image_url,
                edition_label,
                source_url,
                magnet_link,
                executable_names,
                launch_executable_path,
                playtime_seconds,
                last_played_at,
            }
        })
        .collect()
}

/// Devuelve la ubicación absoluta del directorio de configuración de la app en disco.
#[tauri::command]
pub fn get_config_path() -> String {
    config::paths::data_dir()
        .and_then(|p| p.into_os_string().into_string().ok())
        .unwrap_or_default()
}

/// Expone el listado cronológico de operaciones históricas hacia el dashboard de la UI.
#[tauri::command]
pub fn list_operation_history() -> Vec<OperationLogEntryDto> {
    config::load_history()
        .entries
        .into_iter()
        .map(|e| OperationLogEntryDto {
            timestamp: e.timestamp,
            kind: e.kind,
            game_id: e.game_id,
            file_count: e.file_count,
            err_count: e.err_count,
            errors: e.errors,
        })
        .collect()
}

/// Establece las variables principales de entorno de red y usuario.
///
/// # Errors
///
/// Devuelve `Err` si la serialización falla o el SO deniega la escritura en disco.
#[tauri::command]
pub fn create_config_file(
    api_base_url: Option<String>,
    ws_base_url: Option<String>,
    api_key: Option<String>,
    user_id: Option<String>,
    steam_web_api_key: Option<String>,
) -> Result<String, String> {
    let mut settings = config::load_settings();

    if let Some(url) = api_base_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        settings.api_base_url = Some(url.to_string());
    }

    if let Some(url) = ws_base_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        settings.ws_base_url = Some(url.to_string());
    }

    if let Some(key) = api_key
        .as_deref()
        .map(str::trim)
        .filter(|k| *k != config::MASKED_API_KEY && !k.is_empty())
    {
        settings.api_key = Some(key.to_string());
    }

    if let Some(id) = user_id.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        settings.user_id = Some(id.to_string());
    }

    if let Some(key) = steam_web_api_key
        .as_deref()
        .map(str::trim)
        .filter(|k| *k != config::MASKED_STEAM_WEB_API_KEY && !k.is_empty())
    {
        settings.steam_web_api_key = Some(key.to_string());
    }

    config::save_settings(&settings)?;
    Ok(get_config_path())
}

/// Guarda la clave Steam Web API únicamente en el almacén seguro del perfil activo.
#[tauri::command]
pub fn set_steam_web_api_key(api_key: String) -> Result<(), String> {
    let key = api_key.trim();
    if key.is_empty() {
        return Err("La clave Steam Web API no puede estar vacía".into());
    }

    let mut settings = config::load_settings();
    settings.steam_web_api_key = Some(key.to_string());
    config::save_settings(&settings)
}

#[tauri::command]
pub fn set_active_cloud_host_user_id(host_user_id: Option<String>) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.active_cloud_host_user_id = host_user_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    config::save_settings(&settings)
}

#[tauri::command]
pub fn set_cloud_host_ws_url(host_user_id: String, ws_url: String) -> Result<(), String> {
    let mut settings = config::load_settings();
    let host = host_user_id.trim();
    let url = ws_url.trim();
    if !host.is_empty() && !url.is_empty() {
        settings
            .cloud_host_ws_base_urls
            .insert(host.to_string(), url.to_string());
        config::save_settings(&settings)?;
    }
    Ok(())
}

/// Modifica la política local de retención máxima de respaldos por juego.
#[tauri::command]
pub fn set_keep_backups_per_game(keep_last_n: u32) -> Result<(), String> {
    if keep_last_n > crate::commands::sync::backup::MAX_KEEP_BACKUPS_PER_GAME {
        return Err(format!(
            "La retención máxima es de {} copias por juego.",
            crate::commands::sync::backup::MAX_KEEP_BACKUPS_PER_GAME
        ));
    }
    let mut settings = config::load_settings();
    settings.keep_backups_per_game = Some(keep_last_n);
    config::save_settings(&settings)
}

/// Activa o desactiva la compresión on-the-fly para el empaquetado TAR.
#[tauri::command]
pub fn set_full_backup_streaming(enabled: bool) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.full_backup_streaming = Some(enabled);
    config::save_settings(&settings)
}

/// Ajusta la configuración de ejecución de pruebas (Dry Run) de flujos.
#[tauri::command]
pub fn set_full_backup_streaming_dry_run(enabled: bool) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.full_backup_streaming_dry_run = Some(enabled);
    config::save_settings(&settings)
}

/// Nivel Zstd (1–12) para backups completos empaquetados en modo streaming. `None` en disco restaura el valor por defecto (5).
#[tauri::command]
pub fn set_full_backup_packaged_compression_level(level: Option<i32>) -> Result<(), String> {
    if let Some(n) = level {
        if !(1..=12).contains(&n) {
            return Err("El nivel debe estar entre 1 y 12 (Zstd).".to_string());
        }
    }
    let mut settings = config::load_settings();
    settings.full_backup_packaged_compression_level = level;
    config::save_settings(&settings)
}

/// Activa o desactiva el modo desarrollador del **perfil activo** (`settings.json` bajo ese perfil).
#[tauri::command]
pub fn set_developer_mode(app: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.developer_mode = enabled;
    config::save_settings(&settings)?;
    let _ = app.emit("config-changed", ());
    let _ = app.emit("developer-mode-changed", enabled);
    Ok(())
}

/// Activa o desactiva el modo bajo rendimiento.
#[tauri::command]
pub fn set_low_performance_mode(app: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.low_performance_mode = enabled;
    config::save_settings(&settings)?;
    let _ = app.emit("config-changed", ());
    Ok(())
}

/// Activa o desactiva la desactivación de aceleración por hardware.
#[tauri::command]
pub fn set_disable_hardware_acceleration(
    app: tauri::AppHandle,
    enabled: bool,
) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.disable_hardware_acceleration = enabled;
    config::save_settings(&settings)?;
    let _ = app.emit("config-changed", ());
    Ok(())
}

/// Obtiene la configuración de sonido del overlay (activado/desactivado y volumen).
#[tauri::command]
pub fn get_overlay_sound_settings() -> Result<crate::config::OverlaySoundSettingsDto, String> {
    let settings = config::load_settings();
    Ok(crate::config::OverlaySoundSettingsDto {
        enabled: settings.overlay_sound_enabled,
        volume: settings.overlay_notification_volume,
    })
}

/// Guarda la configuración de sonido del overlay y notifica en tiempo real a las ventanas.
#[tauri::command]
pub fn set_overlay_sound_settings(
    app: tauri::AppHandle,
    enabled: bool,
    volume: f32,
) -> Result<(), String> {
    let clamped_volume = volume.clamp(0.0, 1.0);
    let mut settings = config::load_settings();
    settings.overlay_sound_enabled = enabled;
    settings.overlay_notification_volume = clamped_volume;
    config::save_settings(&settings)?;

    let payload = crate::config::OverlaySoundSettingsDto {
        enabled,
        volume: clamped_volume,
    };
    let _ = app.emit("overlay-sound-settings-changed", payload);
    log::info!(
        "[Overlay] Sonido actualizado: activado={}, volumen={:.2}",
        enabled,
        clamped_volume
    );
    Ok(())
}

/// Obtiene la posición configurada para las notificaciones de overlay.
#[tauri::command]
pub fn get_overlay_position() -> Result<String, String> {
    let settings = config::load_settings();
    Ok(settings.overlay_notification_position)
}

/// Guarda la posición del overlay y emite el evento en tiempo real.
#[tauri::command]
pub fn set_overlay_position(app: tauri::AppHandle, position: String) -> Result<(), String> {
    let trimmed = position.trim();
    let valid_positions = ["bottom-right", "top-right", "top-left", "bottom-left"];
    if !valid_positions.contains(&trimmed) {
        return Err(format!(
            "Posición '{}' inválida. Opciones válidas: {:?}",
            trimmed, valid_positions
        ));
    }
    let mut settings = config::load_settings();
    settings.overlay_notification_position = trimmed.to_string();
    config::save_settings(&settings)?;

    let _ = app.emit("overlay-position-changed", trimmed);
    log::info!("[Overlay] Posición actualizada: {}", trimmed);
    Ok(())
}

/// Obtiene la configuración combinada del overlay (sonido, volumen y posición).
#[tauri::command]
pub fn get_overlay_settings() -> Result<crate::config::OverlaySettingsDto, String> {
    let settings = config::load_settings();
    Ok(crate::config::OverlaySettingsDto {
        enabled: settings.overlay_sound_enabled,
        volume: settings.overlay_notification_volume,
        position: settings.overlay_notification_position,
    })
}

/// Guarda la configuración completa del overlay (sonido, volumen y posición).
#[tauri::command]
pub fn set_overlay_settings(
    app: tauri::AppHandle,
    enabled: bool,
    volume: f32,
    position: String,
) -> Result<(), String> {
    let clamped_volume = volume.clamp(0.0, 1.0);
    let trimmed_pos = position.trim();
    let valid_positions = ["bottom-right", "top-right", "top-left", "bottom-left"];
    if !valid_positions.contains(&trimmed_pos) {
        return Err(format!(
            "Posición '{}' inválida. Opciones válidas: {:?}",
            trimmed_pos, valid_positions
        ));
    }

    let mut settings = config::load_settings();
    settings.overlay_sound_enabled = enabled;
    settings.overlay_notification_volume = clamped_volume;
    settings.overlay_notification_position = trimmed_pos.to_string();
    config::save_settings(&settings)?;

    let payload = crate::config::OverlaySettingsDto {
        enabled,
        volume: clamped_volume,
        position: trimmed_pos.to_string(),
    };
    let _ = app.emit("overlay-settings-changed", payload.clone());
    let _ = app.emit(
        "overlay-sound-settings-changed",
        crate::config::OverlaySoundSettingsDto {
            enabled,
            volume: clamped_volume,
        },
    );
    let _ = app.emit("overlay-position-changed", trimmed_pos);
    log::info!(
        "[Overlay] Ajustes actualizados: activado={}, volumen={:.2}, posición={}",
        enabled,
        clamped_volume,
        trimmed_pos
    );
    Ok(())
}

/// Obtiene si se ignora el mando en segundo plano cuando la app pierde el foco.
#[tauri::command]
pub fn get_gamepad_ignore_background() -> Result<bool, String> {
    let settings = config::load_settings();
    Ok(settings.gamepad_ignore_background)
}

/// Modifica el comportamiento de ignorar el mando cuando SaveCloud no tiene el foco.
#[tauri::command]
pub fn set_gamepad_ignore_background(app: tauri::AppHandle, ignore: bool) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.gamepad_ignore_background = ignore;
    config::save_settings(&settings)?;
    let _ = app.emit("gamepad-ignore-background-changed", ignore);
    log::info!("[Gamepad] Ignorar en segundo plano: {}", ignore);
    Ok(())
}

/// Obtiene los límites de velocidad de descarga y subida del motor torrent.
#[tauri::command]
pub fn get_torrent_rate_limits() -> Result<crate::config::TorrentRateLimitsDto, String> {
    let settings = config::load_settings();
    Ok(crate::config::TorrentRateLimitsDto {
        download_limit_kbs: settings.torrent_download_limit_kbs,
        upload_limit_kbs: settings.torrent_upload_limit_kbs,
    })
}

/// Actualiza los límites de velocidad de descarga y subida del motor torrent en disco y memoria.
#[tauri::command]
pub async fn set_torrent_rate_limits(
    app: tauri::AppHandle,
    download_limit_kbs: Option<u32>,
    upload_limit_kbs: Option<u32>,
) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.torrent_download_limit_kbs = download_limit_kbs;
    settings.torrent_upload_limit_kbs = upload_limit_kbs;
    config::save_settings(&settings)?;

    // Aplicar inmediatamente en la sesión activa si el motor torrent está instanciado
    if let Some(engine_state) =
        app.try_state::<std::sync::Arc<tokio::sync::Mutex<crate::torrent::engine::TorrentEngine>>>()
    {
        let eng = engine_state.lock().await;
        eng.update_rate_limits(download_limit_kbs, upload_limit_kbs);
    }

    let payload = crate::config::TorrentRateLimitsDto {
        download_limit_kbs,
        upload_limit_kbs,
    };
    let _ = app.emit("torrent-rate-limits-changed", payload);
    log::info!(
        "[Torrent] Límites actualizados: bajada={:?} KiB/s, subida={:?} KiB/s",
        download_limit_kbs,
        upload_limit_kbs
    );
    Ok(())
}

/// Obtiene el modo de seeding actual ("stop_on_complete" o "seed_ratio_1").
#[tauri::command]
pub fn get_torrent_seeding_mode() -> Result<String, String> {
    let settings = config::load_settings();
    Ok(settings.torrent_seeding_mode)
}

/// Actualiza la política de seeding tras descarga.
#[tauri::command]
pub fn set_torrent_seeding_mode(app: tauri::AppHandle, mode: String) -> Result<(), String> {
    let trimmed = mode.trim();
    if trimmed != "stop_on_complete" && trimmed != "seed_ratio_1" {
        return Err(format!(
            "Modo de seeding '{}' inválido. Debe ser 'stop_on_complete' o 'seed_ratio_1'.",
            trimmed
        ));
    }

    let mut settings = config::load_settings();
    settings.torrent_seeding_mode = trimmed.to_string();
    config::save_settings(&settings)?;

    let _ = app.emit("torrent-seeding-mode-changed", trimmed);
    log::info!("[Torrent] Modo seeding actualizado: {}", trimmed);
    Ok(())
}

/// Obtiene si está habilitada la subida automática a la nube al cerrar un juego.
#[tauri::command]
pub fn get_auto_sync_on_game_exit() -> Result<bool, String> {
    let settings = config::load_settings();
    Ok(settings.auto_sync_on_game_exit)
}

/// Configura la subida automática de partidas al salir del juego.
#[tauri::command]
pub fn set_auto_sync_on_game_exit(app: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.auto_sync_on_game_exit = enabled;
    config::save_settings(&settings)?;

    let _ = app.emit("auto-sync-on-game-exit-changed", enabled);
    log::info!("[Sync] Subir al salir del juego: {}", enabled);
    Ok(())
}

/// Guarda la URL del proxy HTTP/HTTPS/SOCKS5 para descargas de fuentes.
#[tauri::command]
pub fn set_proxy_url(proxy_url: Option<String>) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.proxy_url = proxy_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    config::save_settings(&settings)
}

/// Activa o desactiva la extracción automática de juegos descargados.
#[tauri::command]
pub fn set_auto_extract_downloads(enabled: bool) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.auto_extract_downloads = enabled;
    config::save_settings(&settings)
}

/// Lee el layout de mando preferido persistido en configuración.
#[tauri::command]
pub fn get_preferred_gamepad_layout() -> Option<String> {
    config::load_settings().preferred_gamepad_layout
}

/// Guarda el layout de mando preferido (`xbox`, `playstation`, `nintendo`, `generic` o `None` para automático).
#[tauri::command]
pub fn set_preferred_gamepad_layout(layout: Option<String>) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.preferred_gamepad_layout = layout
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    config::save_settings(&settings)
}

/// Guarda cómo debe mostrarse la ventana principal al iniciar: `normal` o `big_picture`.
#[tauri::command]
pub fn set_startup_window_mode(mode: String) -> Result<(), String> {
    let m = mode.trim().to_ascii_lowercase();
    if m != "normal" && m != "big_picture" {
        return Err("Modo de ventana inválido: usa «normal» o «big_picture».".to_string());
    }
    let mut settings = config::load_settings();
    settings.startup_window_mode = Some(m);
    config::save_settings(&settings)
}

/// Guarda el idioma preferido de la aplicación ("es", "en" o None para automático).
#[tauri::command]
pub fn set_language(app: tauri::AppHandle, language: Option<String>) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.language = language
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_lowercase());
    config::save_settings(&settings)?;
    let _ = app.emit("config-changed", ());
    Ok(())
}

/// Lee la carpeta destino por defecto para descargas desde fuentes.
#[tauri::command]
pub fn get_default_source_download_dir() -> Option<String> {
    config::load_settings().default_source_download_dir
}

/// Guarda la carpeta destino por defecto para descargas desde fuentes.
#[tauri::command]
pub fn set_default_source_download_dir(path: Option<String>) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.default_source_download_dir = path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    config::save_settings(&settings)
}

/// Persiste la apariencia del perfil (fondo, avatar, marco). Cadenas vacías o `None` borran el valor.
#[tauri::command]
pub fn set_profile_appearance(
    profile_background: Option<String>,
    profile_avatar: Option<String>,
    profile_frame: Option<String>,
) -> Result<(), String> {
    fn norm(s: Option<String>) -> Option<String> {
        s.map(|x| x.trim().to_string()).filter(|x| !x.is_empty())
    }

    let mut settings = config::load_settings();
    settings.profile_background = norm(profile_background);
    settings.profile_avatar = norm(profile_avatar);
    settings.profile_frame = norm(profile_frame);
    config::save_settings(&settings)
}

/// Permite a los anfitriones de nubes compartidas ver avatar, fondo y marco al cargar tu perfil.
#[tauri::command]
pub fn set_share_visual_profile_with_hosts(enabled: bool) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.share_visual_profile_with_hosts = enabled;
    config::save_settings(&settings)
}

/// Permite a los miembros de tu nube ver avatar, fondo y marco al cargar tu perfil.
#[tauri::command]
pub fn set_share_visual_profile_with_members(enabled: bool) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.share_visual_profile_with_members = enabled;
    config::save_settings(&settings)
}

#[tauri::command]
pub fn set_game_mode_apply_power_profile(enabled: bool) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.game_mode_apply_power_profile = enabled;
    config::save_settings(&settings)
}

#[tauri::command]
pub fn set_game_mode_reduce_capture_overhead(enabled: bool) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.game_mode_reduce_capture_overhead = enabled;
    config::save_settings(&settings)
}

#[tauri::command]
pub fn set_game_mode_throttle_savecloud_background(enabled: bool) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.game_mode_throttle_savecloud_background = enabled;
    config::save_settings(&settings)
}

#[tauri::command]
pub fn set_game_mode_boost_detected_game_cpu(enabled: bool) -> Result<(), String> {
    let mut settings = config::load_settings();
    settings.game_mode_boost_detected_game_cpu = enabled;
    config::save_settings(&settings)
}

/// Registra un nuevo juego dentro del manifiesto local.
///
/// Agrupa rutas de guardado bajo un único identificador lógico, ignorando la
/// petición de duplicidad si el ID ya existe, pero adjuntando la ruta si esta es nueva.
///
/// # Errors
///
/// Devuelve `Err` si el ID proporcionado o la ruta enviada desde UI son nulas.
#[tauri::command]
pub fn add_game(
    game_id: String,
    paths: Vec<String>,
    edition_label: Option<String>,
    source_url: Option<String>,
    steam_app_id: Option<String>,
    image_url: Option<String>,
) -> Result<(), String> {
    let mut library = config::load_library();
    let game_id = game_id.trim().to_string();

    let paths: Vec<String> = paths
        .into_iter()
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty())
        .collect();

    if game_id.is_empty() {
        return Err("Identificador ausente".to_string());
    }

    let trim_opt =
        |opt: Option<String>| opt.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());

    if let Some(g) = library
        .games
        .iter_mut()
        .find(|g| g.id.eq_ignore_ascii_case(&game_id))
    {
        for p in paths {
            if !g.paths.contains(&p) {
                g.paths.push(p);
            }
        }
        if let Some(label) = trim_opt(edition_label) {
            g.edition_label = Some(label);
        }
        if let Some(url) = trim_opt(source_url) {
            g.source_url = Some(url);
        }
        if let Some(app_id) = trim_opt(steam_app_id) {
            g.steam_app_id = Some(app_id);
        }
        if let Some(img) = trim_opt(image_url) {
            g.image_url = Some(img);
        }
    } else {
        library.games.push(ConfiguredGame {
            id: game_id,
            paths,
            steam_app_id: trim_opt(steam_app_id),
            image_url: trim_opt(image_url),
            executable_names: None,
            edition_label: trim_opt(edition_label),
            source_url: trim_opt(source_url),
            magnet_link: None,
            launch_executable_path: None,
            playtime_seconds: 0,
            last_played_at: None,
        });
    }
    config::save_library(&library)
}

/// Transacciona metadatos de un nodo de juego preexistente.
///
/// # Errors
///
/// Devuelve `Err` si el identificador lógico provisto no coincide con la base local.
#[tauri::command]
pub fn update_game(
    game_id: String,
    paths: Vec<String>,
    edition_label: Option<String>,
    source_url: Option<String>,
    steam_app_id: Option<String>,
    image_url: Option<String>,
) -> Result<(), String> {
    let mut library = config::load_library();
    let game_id = game_id.trim();
    if game_id.is_empty() {
        return Err("Requiere un identificador de juego".to_string());
    }

    let paths: Vec<String> = paths
        .into_iter()
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty())
        .collect();

    let trim_opt =
        |opt: Option<String>| opt.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    let g = library
        .games
        .iter_mut()
        .find(|g| g.id.eq_ignore_ascii_case(game_id))
        .ok_or_else(|| format!("Nodo huérfano: {}", game_id))?;

    g.paths = paths;
    g.edition_label = trim_opt(edition_label);
    g.source_url = trim_opt(source_url);
    g.steam_app_id = trim_opt(steam_app_id);
    g.image_url = trim_opt(image_url);

    config::save_library(&library)
}

/// Altera el identificador lógico de una entidad de guardado.
#[tauri::command]
pub fn rename_game(old_game_id: String, new_game_id: String) -> Result<(), String> {
    let mut library = config::load_library();
    let old_id = old_game_id.trim();
    let new_id = new_game_id.trim().to_string();

    if old_id.is_empty() || new_id.is_empty() {
        return Err("Requiere argumentos mutables plenos".to_string());
    }
    if old_id == new_id {
        return Ok(());
    }
    if library
        .games
        .iter()
        .any(|g| g.id.eq_ignore_ascii_case(&new_id) && !g.id.eq_ignore_ascii_case(old_id))
    {
        return Err(format!("Colisión de clave primaria '{}'", new_id));
    }

    let g = library
        .games
        .iter_mut()
        .find(|g| g.id.eq_ignore_ascii_case(old_id))
        .ok_or_else(|| format!("No localizable: {}", old_id))?;
    g.id = new_id;
    config::save_library(&library)
}

/// Elimina un nodo de la biblioteca o expulsa una ruta de su lista de monitoreo.
#[tauri::command]
pub fn remove_game(game_id: String, path: Option<String>) -> Result<(), String> {
    let mut library = config::load_library();
    let game_id = game_id.trim();
    let path = path.as_deref().map(|s| s.trim());

    let idx = library
        .games
        .iter()
        .position(|g| g.id.eq_ignore_ascii_case(game_id))
        .ok_or_else(|| format!("Nodo ausente: {}", game_id))?;

    if let Some(p) = path {
        library.games[idx].paths.retain(|x| x != p);
        if library.games[idx].paths.is_empty() {
            library.games.remove(idx);
        }
    } else {
        library.games.remove(idx);
    }

    config::save_library(&library)
}

/// Lista procesos en ejecución (nombre + icono asociado al binario donde el SO lo permite).
#[tauri::command]
pub fn list_running_processes_for_pick() -> Vec<crate::system::process_check::RunningProcessPickRow>
{
    crate::system::process_check::list_running_processes_for_pick()
}

/// Inicia el recurso configurado para este juego (ruta absoluta: .exe, .jar, script, etc.).
#[tauri::command]
pub fn launch_game(game_id: String) -> Result<(), String> {
    let library = config::load_library();
    let game_id = game_id.trim();
    let game = library
        .games
        .iter()
        .find(|g| g.id.eq_ignore_ascii_case(game_id))
        .ok_or_else(|| "Juego no encontrado".to_string())?;
    let path = game
        .launch_executable_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Configura primero el ejecutable del juego".to_string())?;
    if !Path::new(path).is_file() {
        return Err(format!("El archivo no existe: {}", path));
    }

    let ext = Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    let matching_launch_rule =
        crate::commands::emulators::catalog::all()?
            .iter()
            .find_map(|emulator| {
                emulator
                    .launch_rules
                    .iter()
                    .find(|rule| {
                        rule.extensions
                            .iter()
                            .any(|extension| extension.eq_ignore_ascii_case(&ext))
                    })
                    .map(|rule| (emulator, rule))
            });

    if let Some((emulator, rule)) = matching_launch_rule {
        let settings = config::load_settings();
        let configured_path = settings.emulator_paths.get(&emulator.id).map(Path::new);
        let executable = configured_path.and_then(|configured_path| {
            if configured_path.is_file() {
                Some(configured_path.to_path_buf())
            } else if configured_path.is_dir() {
                crate::commands::emulators::find_named_file(
                    configured_path,
                    &emulator.executable_names,
                )
            } else {
                None
            }
        });
        let Some(executable) = executable else {
            return Err(format!(
                "{} no está configurado. Selecciona su ejecutable en Ajustes > Emuladores.",
                emulator.name
            ));
        };
        let mut command = std::process::Command::new(&executable);
        if let Some(directory) = executable.parent() {
            command.current_dir(directory);
        }
        command
            .args(crate::commands::emulators::catalog::launch_arguments(
                &rule.arguments,
                path,
            ))
            .spawn()
            .map(|_| ())
            .map_err(|error| format!("No se pudo iniciar {}: {error}", emulator.name))?;
        return Ok(());
    }

    launch_exe::launch_game_executable(path)
}

/// Guarda la ruta para abrir el juego desde la app (`.exe`, `.jar`, script, etc.; `None` o cadena vacía borra).
#[tauri::command]
pub fn set_game_launch_executable(game_id: String, path: Option<String>) -> Result<(), String> {
    let mut library = config::load_library();
    let game_id = game_id.trim();
    let g = library
        .games
        .iter_mut()
        .find(|g| g.id.eq_ignore_ascii_case(game_id))
        .ok_or_else(|| format!("Juego no encontrado: {}", game_id))?;
    g.launch_executable_path = path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    config::save_library(&library)
}

/// Fija los nombres de proceso usados para detectar si el juego está en ejecución.
/// Lista vacía restaura la detección automática por nombre del juego.
#[tauri::command]
pub fn set_game_executable_names(game_id: String, names: Vec<String>) -> Result<(), String> {
    let mut library = config::load_library();
    let game_id = game_id.trim();
    let g = library
        .games
        .iter_mut()
        .find(|g| g.id.eq_ignore_ascii_case(game_id))
        .ok_or_else(|| format!("Juego no encontrado: {}", game_id))?;
    let filtered: Vec<String> = names
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    g.executable_names = if filtered.is_empty() {
        None
    } else {
        Some(filtered)
    };
    config::save_library(&library)
}

/// Deriva el path físico final a partir de la primera entrada enmascarada del registro.
#[tauri::command]
pub fn get_game_save_path(game_id: String) -> Result<String, String> {
    let library = config::load_library();
    let game = library
        .games
        .iter()
        .find(|g| g.id.eq_ignore_ascii_case(&game_id))
        .ok_or_else(|| format!("Registro nulo: {}", game_id))?;
    let first = game.paths.first().ok_or("Entidad sin rutas vinculadas")?;

    expand_path(first.trim())
        .ok_or("Expansión topológica fallida".to_string())?
        .into_os_string()
        .into_string()
        .map_err(|_| "Formato codificado inválido".to_string())
}

/// Dispara el administrador de archivos predeterminado del sistema operativo hacia
/// la carpeta que contiene los datos del identificador.
#[tauri::command]
pub fn open_save_folder(game_id: String) -> Result<(), String> {
    let raw_path = get_game_save_path(game_id)?;
    let path = std::fs::canonicalize(&raw_path)
        .map_err(|_| "La carpeta de guardado no existe o no es accesible".to_string())?;
    if !path.is_dir() {
        return Err("La ruta configurada no es un directorio válido".to_string());
    }
    #[cfg(windows)]
    std::process::Command::new("explorer")
        .arg(&path)
        .spawn()
        .map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    std::process::Command::new("open")
        .arg(&path)
        .spawn()
        .map_err(|e| e.to_string())?;
    #[cfg(target_os = "linux")]
    std::process::Command::new("xdg-open")
        .arg(&path)
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

const MAX_IMAGE_BYTES: u64 = 2 * 1024 * 1024;

/// Valida que los magic bytes del archivo correspondan a un formato de imagen soportado.
fn detect_image_mime_from_magic(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() >= 8 && bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        return Some("image/png");
    }
    if bytes.len() >= 3 && bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Some("image/jpeg");
    }
    if bytes.len() >= 6 && (bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a")) {
        return Some("image/gif");
    }
    if bytes.len() >= 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    if bytes.len() >= 2 && bytes.starts_with(b"BM") {
        return Some("image/bmp");
    }
    None
}

/// Serializa el stream de bytes de un archivo de imagen estática local a un Data URI (Base64).
///
/// # Errors
///
/// Devuelve `Err` si el path no puede ser leído, no corresponde a una imagen válida
/// o excede el límite permisible designado en memoria (2MB).
#[tauri::command]
pub fn read_image_as_data_url(path: String) -> Result<String, String> {
    let path = Path::new(path.trim());
    if !path.is_file() {
        return Err("Recurso inaccesible o no existente".to_string());
    }

    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    if !matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp") {
        return Err("Formato de archivo no permitido; solo se aceptan imágenes".to_string());
    }

    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    if meta.len() > MAX_IMAGE_BYTES {
        return Err("Asignación de buffer denegada por límite superado".to_string());
    }

    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    let mime = detect_image_mime_from_magic(&bytes)
        .ok_or_else(|| "El contenido del archivo no corresponde a una imagen válida".to_string())?;

    Ok(format!(
        "data:{};base64,{}",
        mime,
        base64::engine::general_purpose::STANDARD.encode(&bytes)
    ))
}

/// Exporta la configuración como archivo binario cifrado `.scx`.
#[tauri::command]
pub fn export_config_to_file(path: String, password: String) -> Result<String, String> {
    let combined = config::get_combined_config();
    let json = Zeroizing::new(serde_json::to_vec_pretty(&combined).map_err(|e| e.to_string())?);
    let password = Zeroizing::new(password);
    let encrypted = encrypted_export::encrypt_config_json(&json, &password)?;
    fs::write(&path, encrypted).map_err(|e| e.to_string())?;
    Ok(path)
}

/// Ingiere un blob JSON externo parseándolo sobre la topología de la aplicación.
///
/// # Arguments
///
/// * `path` - Ubicación de origen del archivo.
/// * `mode` - Instrucción de sobreescritura (`replace` para drop & insert, `merge` para upsert pacífico).
#[tauri::command]
pub fn import_config_from_file(
    path: String,
    mode: String,
    password: Option<String>,
) -> Result<(), String> {
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    let password = password.map(Zeroizing::new);
    let password_ref = password.as_ref().map(|value| value.as_str());
    let mut imported: Config = if bytes.starts_with(super::local_backup::BACKUP_MAGIC) {
        let contents = super::local_backup::decrypt(&bytes)?;
        serde_json::from_slice(&contents)
            .map_err(|e| format!("Estructura del respaldo local corrupta: {}", e))?
    } else {
        let decrypted = encrypted_export::decrypt_config_export(&bytes, password_ref)?;
        match decrypted {
            Some(contents) => serde_json::from_slice(&contents),
            None => serde_json::from_slice(&bytes),
        }
        .map_err(|e| format!("Estructura de configuración corrupta: {}", e))?
    };
    if imported.proxy_url.is_none() {
        imported.proxy_url = config::load_settings().proxy_url;
    }

    if mode == "replace" {
        return config::apply_combined_config(&imported);
    }

    if mode == "merge" {
        let mut current = config::get_combined_config();

        current.api_base_url = current.api_base_url.or(imported.api_base_url);
        current.ws_base_url = current.ws_base_url.or(imported.ws_base_url);
        current.api_key = current.api_key.or(imported.api_key);
        current.steam_web_api_key = current.steam_web_api_key.or(imported.steam_web_api_key);
        current.user_id = current.user_id.or(imported.user_id);
        current.active_cloud_host_user_id = current
            .active_cloud_host_user_id
            .or(imported.active_cloud_host_user_id);
        for (host_id, api_url) in imported.cloud_host_api_base_urls {
            current
                .cloud_host_api_base_urls
                .entry(host_id)
                .or_insert(api_url);
        }
        for (host_id, ws_url) in imported.cloud_host_ws_base_urls {
            current
                .cloud_host_ws_base_urls
                .entry(host_id)
                .or_insert(ws_url);
        }

        for imp_game in imported.games {
            if let Some(existing) = current
                .games
                .iter_mut()
                .find(|g| g.id.eq_ignore_ascii_case(&imp_game.id))
            {
                for p in imp_game.paths {
                    if !existing.paths.contains(&p) {
                        existing.paths.push(p);
                    }
                }
                if imp_game.steam_app_id.is_some() && existing.steam_app_id.is_none() {
                    existing.steam_app_id = imp_game.steam_app_id;
                }
                if imp_game.image_url.is_some() && existing.image_url.is_none() {
                    existing.image_url = imp_game.image_url;
                }
            } else {
                current.games.push(imp_game);
            }
        }
        for p in imported.custom_scan_paths {
            if !current.custom_scan_paths.contains(&p) {
                current.custom_scan_paths.push(p);
            }
        }
        current.gamification = crate::config::gamification::merge_gamification(
            &current.gamification,
            &imported.gamification,
        );
        if imported.profile_background.is_some() {
            current.profile_background = imported.profile_background.clone();
        }
        if imported.profile_avatar.is_some() {
            current.profile_avatar = imported.profile_avatar.clone();
        }
        if imported.profile_frame.is_some() {
            current.profile_frame = imported.profile_frame.clone();
        }
        current.share_visual_profile_with_hosts =
            current.share_visual_profile_with_hosts || imported.share_visual_profile_with_hosts;
        current.share_visual_profile_with_members =
            current.share_visual_profile_with_members || imported.share_visual_profile_with_members;
        if imported.startup_window_mode.is_some() {
            current.startup_window_mode = imported.startup_window_mode.clone();
        }
        return config::apply_combined_config(&current);
    }

    Err("Instrucción de modo de ingesta no reconocida".into())
}

/// Negocia transacciones HTTP hacia el Cloud Storage prescrito.
///
/// # Arguments
///
/// * `api_base` - Host URI.
/// * `user_id` - Clave partitiva de la instancia de nube.
/// * `api_key` - Token de autorización pre-empaquetado.
/// * `filename_or_key` - ID lógico o presignado del objeto remoto.
/// * `bytes` - Opcional. Blob de datos de subida (excluyente si `is_upload` es falso).
/// * `is_upload` - Determinador direccional de stream.
///
/// # Errors
///
/// Devuelve `Err` en colisiones HTTP u obstáculos I/O remotos.
pub(super) async fn s3_transfer(
    api_base: &str,
    user_id: &str,
    api_key: &str,
    filename_or_key: &str,
    bytes: Option<Vec<u8>>,
    is_upload: bool,
) -> AppResult<Vec<u8>> {
    let client = reqwest::Client::builder()
        .user_agent("SaveCloud-desktop/1.0")
        .build()
        .map_err(|_| AppError::unexpected())?;

    if is_upload {
        let body = serde_json::json!({ "gameId": "__config__", "filename": filename_or_key });
        let res = api_request(
            api_base,
            user_id,
            api_key,
            "POST",
            "/upload-url",
            Some(body.to_string().as_bytes()),
        )
        .await
        .map_err(|e| e.to_string())?;
        let json: serde_json::Value = ensure_success(res).await?.json().await.map_err(|_| {
            AppError::new(
                "INVALID_RESPONSE",
                "El servidor devolvió una respuesta inválida.",
            )
        })?;
        let url = json
            .get("uploadUrl")
            .and_then(|v| v.as_str())
            .ok_or("Payload API sin puntero URL")?;
        let b = bytes.ok_or_else(|| {
            AppError::new(
                "INVALID_ARGUMENT",
                "Faltan los datos de configuración para subir.",
            )
        })?;
        let put_res = client
            .put(url)
            .body(b.clone())
            .header("Content-Type", "application/json")
            .header("Content-Length", b.len().to_string())
            .send()
            .await
            .map_err(|_| AppError::network())?;
        if !put_res.status().is_success() {
            return Err(AppError::new(
                "STORAGE_UPLOAD_ERROR",
                "El almacenamiento rechazó la subida de la copia.",
            ));
        }
        Ok(vec![])
    } else {
        // Usa download-urls (lote) en lugar de download-url: el caso de uso único valida
        // prefijo userId/gameId y falla para claves de miembros (host::member::...).
        let items = vec![("__config__".to_string(), filename_or_key.to_string())];
        let batch = get_download_urls(api_base, user_id, api_key, &items).await?;
        let url = batch
            .first()
            .map(|(u, _)| u.as_str())
            .ok_or("API no devolvió URL de descarga")?;
        client
            .get(url)
            .send()
            .await
            .map_err(|_| AppError::network())?
            .bytes()
            .await
            .map(|b| b.to_vec())
            .map_err(|_| AppError::network())
    }
}

/// Extrae la imagen en memoria hacia un flujo que termina escrito en S3, simulando el nodo `__config__`.
#[tauri::command]
pub async fn backup_config_to_cloud() -> AppResult<()> {
    crate::config::cloud_backup::backup_config_force()
        .await
        .map_err(AppError::from)
}

/// Extrae el archivo estático de S3 y lo reparte dinámicamente sobre la arquitectura de persistencia.
///
/// El flujo es el siguiente:
/// 1. Emite un volcado del último timestamp a disco por salvaguarda.
/// 2. Evalúa lista de objetos alojados, buscando el archivo JSON más reciente.
/// 3. Inicia stream remoto para consumirlo sobre una estructura monolítica pre-allocada.
/// 4. Distribuye la ingesta atómicamente por cada subsistema.
#[tauri::command]
pub async fn restore_config_from_cloud() -> AppResult<()> {
    let ctx = resolve_api_context()?;

    let saves =
        crate::commands::sync::api::sync_list_remote_saves_for_game("__config__".to_string())
            .await?;
    let mut config_saves: Vec<_> = saves
        .into_iter()
        .filter(|s| s.game_id == "__config__" && s.filename.ends_with("config.json"))
        .collect();
    if config_saves.is_empty() {
        return Err("Incapacidad de resolver nodo remoto de config".into());
    }
    config_saves.sort_by(|a, b| a.last_modified.cmp(&b.last_modified));
    let latest = config_saves
        .pop()
        .ok_or_else(|| "Incapacidad de resolver nodo remoto de config".to_string())?;

    let bytes = s3_transfer(
        &ctx.base_url,
        &ctx.user_id,
        &ctx.api_key,
        &latest.key,
        None,
        false,
    )
    .await?;
    let mut imported: Config = serde_json::from_slice(&bytes).map_err(|_| {
        AppError::new(
            "INVALID_RESPONSE",
            "La copia descargada no tiene un formato válido.",
        )
    })?;

    super::local_backup::migrate_legacy_backups()?;
    super::local_backup::create_before_restore(&config::get_combined_config())?;
    imported.api_key = None;
    imported.steam_web_api_key = None;
    imported.proxy_url = config::load_settings().proxy_url;

    config::apply_combined_config(&imported).map_err(AppError::from)
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FriendProfileDto {
    pub user_id: String,
    pub total_playtime: u64,
    pub profile_background: Option<String>,
    pub profile_avatar: Option<String>,
    pub profile_frame: Option<String>,
    pub share_visual_profile_with_hosts: bool,
    pub share_visual_profile_with_members: bool,
    pub games: Vec<FriendGameDto>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FriendGameDto {
    pub id: String,
    pub steam_app_id: Option<String>,
    pub image_url: Option<String>,
    pub edition_label: Option<String>,
    pub playtime_seconds: u64,
    pub paths: Vec<String>,
    pub source_url: Option<String>,
}

/// Realiza una solicitud pasiva para parsear el bloque público alojado por otro usuario.
///
/// # Arguments
///
/// * `friend_user_id` - Identificador de usuario del amigo a consultar.
///
/// # Returns
///
/// Estructura [`FriendProfileDto`] con la configuración visual y juegos compartidos.
///
/// # Errors
///
/// Devuelve [`AppError`] si el usuario no existe en la nube o la respuesta no es válida.
#[tauri::command]
pub async fn get_friend_config(friend_user_id: String) -> AppResult<FriendProfileDto> {
    let friend_id = friend_user_id.trim();
    if friend_id.is_empty() {
        return Err("Escribe el usuario del amigo.".into());
    }

    let path = format!("/users/{}/profile", friend_id);

    let response = crate::cloud::cloud_api(reqwest::Method::GET, &path)
        .send()
        .await
        .map_err(|e| AppError::new("NETWORK_ERROR", e))?;

    if response.status().as_u16() == 404 {
        return Err(AppError::new(
            "USER_PROFILE_NOT_FOUND",
            "Ese usuario no tiene configuración respaldada en la nube.",
        ));
    }

    let profile = ensure_success(response)
        .await?
        .json::<FriendProfileDto>()
        .await
        .map_err(|_| {
            AppError::new(
                "INVALID_RESPONSE",
                "El servidor devolvió un perfil inválido.",
            )
        })?;

    Ok(profile)
}

/// Realiza solicitudes pasivas en lote para parsear los bloques públicos alojados por varios usuarios.
///
/// # Arguments
///
/// * `friend_user_ids` - Lista de identificadores de usuario a consultar.
///
/// # Returns
///
/// Mapa que relaciona cada identificador de usuario con su perfil opcional [`Option<FriendProfileDto>`].
///
/// # Errors
///
/// Devuelve [`AppError`] si ocurre un error irrecuperable durante la consulta en lote.
#[tauri::command]
pub async fn get_friends_configs(
    friend_user_ids: Vec<String>,
) -> AppResult<std::collections::HashMap<String, Option<FriendProfileDto>>> {
    let futures = friend_user_ids.into_iter().map(|id| {
        let friend_id = id.trim().to_string();

        async move {
            if friend_id.is_empty() {
                return Ok::<_, AppError>((id, None));
            }

            let path = format!("/users/{}/profile", friend_id);

            let response = match crate::cloud::cloud_api(reqwest::Method::GET, &path)
                .send()
                .await
            {
                Ok(r) => r,
                Err(_) => return Ok::<_, AppError>((id, None)),
            };

            if response.status().as_u16() == 404 {
                return Ok::<_, AppError>((id, None));
            }

            let response = ensure_success(response).await?;

            let profile = response.json::<FriendProfileDto>().await.map_err(|_| {
                AppError::new(
                    "INVALID_RESPONSE",
                    "El servidor devolvió un perfil inválido.",
                )
            })?;

            Ok::<_, AppError>((id, Some(profile)))
        }
    });

    let results = futures_util::future::join_all(futures).await;

    let mut map = std::collections::HashMap::new();
    for result in results {
        let (id, config) = result?;
        map.insert(id, config);
    }

    Ok(map)
}

/// Anexa en bucle una matriz serializada enviada por la interfaz correspondiente al perfil amigo.
#[tauri::command]
pub fn add_games_from_friend(friend_games: Vec<GameDto>) -> Result<usize, String> {
    let mut library = config::load_library();
    let mut existing_ids: std::collections::HashSet<String> =
        library.games.iter().map(|g| g.id.to_lowercase()).collect();
    let mut added = 0usize;

    for g in friend_games {
        if g.id.trim().is_empty() || existing_ids.contains(&g.id.to_lowercase()) {
            continue;
        }
        library.games.push(ConfiguredGame {
            id: g.id.trim().to_string(),
            paths: if g.paths.is_empty() {
                vec!["(editar ruta en Configuración)".to_string()]
            } else {
                g.paths
            },
            steam_app_id: g.steam_app_id,
            image_url: g.image_url,
            executable_names: g.executable_names.clone(),
            edition_label: g.edition_label,
            source_url: g.source_url,
            magnet_link: None,
            // Nunca importar rutas de ejecutables de terceros para evitar ejecución arbitraria al pulsar Jugar.
            launch_executable_path: None,
            playtime_seconds: 0,
            last_played_at: None,
        });
        existing_ids.insert(g.id.to_lowercase());
        added += 1;
    }

    if added > 0 {
        config::save_library(&library)?;
    }
    Ok(added)
}

/// Secuestra el snapshot en la nube adjunto a un Target ID y asume control lógico mutando el root ID local.
#[tauri::command]
pub async fn import_friend_config(friend_user_id: String) -> AppResult<()> {
    let friend_id = friend_user_id.trim();
    if friend_id.is_empty() {
        return Err("Escribe el usuario del amigo.".into());
    }

    let ctx = resolve_api_context()?;

    let saves = sync_list_remote_saves_for_user(friend_id.to_string()).await?;
    let mut config_saves: Vec<_> = saves
        .into_iter()
        .filter(|s| s.game_id == "__config__" && s.filename.ends_with("config.json"))
        .collect();
    if config_saves.is_empty() {
        return Err(
            "Ese usuario no tiene configuración respaldada en la nube (no se encontró config.json)."
                .into(),
        );
    }

    config_saves.sort_by(|a, b| a.last_modified.cmp(&b.last_modified));
    let latest = config_saves.pop().unwrap();

    let bytes = s3_transfer(
        &ctx.base_url,
        &ctx.user_id,
        &ctx.api_key,
        &latest.key,
        None,
        false,
    )
    .await?;
    let mut imported: Config = serde_json::from_slice(&bytes).map_err(|_| {
        AppError::new(
            "INVALID_RESPONSE",
            "El archivo de configuración descargado no es válido.",
        )
    })?;

    // Preservar credenciales y endpoints locales confiables; nunca permitir que un amigo sobreescriba la API/WS ni inyecte ejecutables.
    let current = config::load_settings();
    imported.api_base_url = current.api_base_url.clone();
    imported.ws_base_url = current.ws_base_url.clone();
    imported.api_key = current.api_key.clone();
    imported.steam_web_api_key = current.steam_web_api_key.clone();
    imported.cloud_host_api_base_urls = current.cloud_host_api_base_urls.clone();
    imported.cloud_host_ws_base_urls = current.cloud_host_ws_base_urls.clone();
    for game in &mut imported.games {
        game.launch_executable_path = None;
    }

    imported.user_id = Some(friend_id.to_string());

    config::apply_combined_config(&imported).map_err(AppError::from)
}

#[tauri::command]
pub fn get_gamification_state() -> GamificationStateDto {
    let g = config::load_gamification();
    let total = time::get_total_playtime();
    config::gamification::build_state_dto(&g, total)
}

#[tauri::command]
pub fn consume_achievement_toasts() -> Result<Vec<String>, String> {
    let mut g = config::load_gamification();
    let out = std::mem::take(&mut g.pending_achievement_toasts);
    config::save_gamification(&g)?;
    Ok(out)
}

#[tauri::command]
pub fn mark_shortcuts_hint_seen() -> Result<(), String> {
    let mut g = config::load_gamification();
    g.seen_shortcuts_hint = true;
    config::save_gamification(&g)
}

#[tauri::command]
pub fn mark_weekly_digest_notified(week_id: String) -> Result<(), String> {
    let mut g = config::load_gamification();
    g.last_weekly_digest_notification_week_id = week_id;
    config::save_gamification(&g)
}

#[tauri::command]
pub fn should_show_weekly_digest_notification(current_week_id: String) -> bool {
    let g = config::load_gamification();
    g.last_weekly_digest_notification_week_id != current_week_id && g.weekly_playtime_seconds >= 60
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PathValidationResult {
    pub exists: bool,
    pub size_bytes: Option<u64>,
}

/// Verifica asíncronamente si una ruta existe y calcula su tamaño.
#[tauri::command]
pub async fn check_path_size(path: String) -> Result<PathValidationResult, String> {
    let p = std::path::Path::new(&path);
    if !p.exists() || !p.is_dir() {
        return Ok(PathValidationResult {
            exists: false,
            size_bytes: None,
        });
    }

    let path_clone = path.clone();
    let size_bytes = tokio::task::spawn_blocking(move || {
        let mut total_size = 0u64;
        for entry in walkdir::WalkDir::new(path_clone)
            .into_iter()
            .filter_map(|e| e.ok())
        {
            if let Ok(metadata) = entry.metadata() {
                if metadata.is_file() {
                    total_size += metadata.len();
                }
            }
        }
        total_size
    })
    .await
    .unwrap_or(0);

    Ok(PathValidationResult {
        exists: true,
        size_bytes: Some(size_bytes),
    })
}
