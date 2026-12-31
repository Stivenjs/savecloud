//! Módulo de backup completo de juegos mediante archivo `.tar` en S3.
//!
//! Agrupa todos los archivos de un juego en un único archivo TAR para optimizar
//! la transferencia hacia y desde almacenamiento remoto. El modo streaming almacena
//! el TAR comprimido con Zstandard; el modo multipart tradicional almacena TAR puro.
//!
//! Flujo de operación:
//!
//! 1. Empaquetado del directorio del juego en un archivo `.tar`.
//! 2. Subida del archivo mediante multipart upload.
//! 3. Identificación y gestión del backup mediante su clave en S3.
//! 4. Descarga y extracción del contenido en el sistema local.
//!
//! Este enfoque reduce la sobrecarga asociada a la transferencia de
//! múltiples archivos pequeños, siendo especialmente útil para juegos
//! con grandes volúmenes de datos.

use futures_util::StreamExt;
use std::fs;
use std::io::{BufWriter, ErrorKind, Read};
use std::path::{Path, PathBuf};
use tokio::io::AsyncWriteExt;
use tokio_util::io::SyncIoBridge;

use super::api;
use super::context::ApiContext;
use super::events::{
    emit_full_backup_done, emit_sync_download_done, emit_sync_download_progress,
    emit_sync_terminal, emit_sync_upload_done, emit_sync_upload_progress, sync_status_from_result,
};
use super::models::{SyncOperationStrategy, SyncProgressPayload};
use super::multipart_upload;
use super::streaming;
use crate::cloud::api_error;
use crate::config;
use crate::config::models::FULL_BACKUP_PACKAGED_ZSTD_DEFAULT;
use crate::network::DATA_CLIENT;
use crate::tray::tray_state::TrayState;
use crate::utils::path_utils;
use crate::utils::transfer_metrics::{TransferProgressThrottle, PACKAGED_PROGRESS_POLICY};
use tauri::{AppHandle, Manager, State};

use crate::shutdown::coordinator::{ShutdownCoordinator, ShutdownPhase};
use crate::shutdown::{ShutdownBus, ShutdownGuard};

/// Prefijo S3 para backups (key = userId/gameId/backups/<filename>.tar).
const BACKUPS_PREFIX: &str = "backups/";

fn get_api_context() -> Result<ApiContext, String> {
    super::context::resolve_api_context()
}

/// Crea un archivo .tar con el contenido de todas las rutas configuradas en `paths` y lo escribe en `dest_path`.
/// Soporta empaquetar una o múltiples rutas con prefijos de carpeta ([`crate::utils::path_utils::compute_sync_multi_root_prefixes`]).
fn create_tar_archive(paths: &[String], dest_path: &Path) -> Result<u64, String> {
    let file = fs::File::create(dest_path).map_err(|e| e.to_string())?;
    let writer = BufWriter::new(file);
    let mut builder = tar::Builder::new(writer);
    builder.follow_symlinks(false);

    let folder_prefixes = crate::utils::path_utils::compute_sync_multi_root_prefixes(paths);

    for (root_idx, raw) in paths.iter().enumerate() {
        let Some(expanded_str) = crate::utils::path_utils::expand_path(raw.trim()) else {
            continue;
        };
        let root_path = PathBuf::from(&expanded_str);
        if !root_path.exists() {
            continue;
        }

        let prefix = folder_prefixes
            .get(root_idx)
            .map(|s| s.as_str())
            .unwrap_or("");

        if root_path.is_file() {
            let file_name = root_path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("file");
            let tar_rel_path = format!("{prefix}{file_name}");
            let mut f = fs::File::open(&root_path).map_err(|e| e.to_string())?;
            builder
                .append_file(&tar_rel_path, &mut f)
                .map_err(|e| e.to_string())?;
        } else if root_path.is_dir() {
            if !prefix.is_empty() {
                let root_dir_name = prefix.trim_end_matches('/');
                let _ = builder.append_dir(root_dir_name, &root_path);
            }

            let walker = walkdir::WalkDir::new(&root_path)
                .follow_links(false)
                .same_file_system(true)
                .into_iter();

            for entry_res in walker {
                let entry = entry_res.map_err(|e| e.to_string())?;
                let rel = entry
                    .path()
                    .strip_prefix(&root_path)
                    .map_err(|e| e.to_string())?;
                if rel == Path::new("") || rel == Path::new(".") {
                    continue;
                }
                let rel_str = rel.to_string_lossy().replace('\\', "/");
                let tar_rel_path = format!("{prefix}{rel_str}");

                let ft = entry.file_type();
                if ft.is_dir() {
                    builder
                        .append_dir(&tar_rel_path, entry.path())
                        .map_err(|e| e.to_string())?;
                } else if ft.is_file() {
                    let mut f = fs::File::open(entry.path()).map_err(|e| e.to_string())?;
                    builder
                        .append_file(&tar_rel_path, &mut f)
                        .map_err(|e| e.to_string())?;
                } else if ft.is_symlink() {
                    builder
                        .append_path_with_name(entry.path(), &tar_rel_path)
                        .map_err(|e| e.to_string())?;
                }
            }
        }
    }

    builder.finish().map_err(|e| e.to_string())?;
    fs::metadata(dest_path)
        .map(|m| m.len())
        .map_err(|e| e.to_string())
}

/// Calcula el tamaño total de todas las rutas válidas configuradas para el juego.
fn calculate_total_paths_size(paths: &[String]) -> u64 {
    fn dir_size(path: &Path) -> u64 {
        let mut total = 0u64;
        let Ok(meta) = std::fs::metadata(path) else {
            return 0;
        };
        if meta.is_file() {
            return meta.len();
        }
        let Ok(read_dir) = std::fs::read_dir(path) else {
            return 0;
        };
        for entry in read_dir.flatten() {
            total += dir_size(&entry.path());
        }
        total
    }

    let mut total = 0u64;
    for raw in paths {
        if let Some(expanded) = crate::utils::path_utils::expand_path(raw.trim()) {
            let p = PathBuf::from(expanded);
            if p.exists() {
                total += dir_size(&p);
            }
        }
    }
    total
}

/// Guard que elimina un archivo temporal al salir del scope (éxito o error).
struct TempFileGuard(PathBuf);
impl Drop for TempFileGuard {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackupDto {
    key: String,
    last_modified: String,
    size: Option<u64>,
    filename: String,
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudBackupInfo {
    pub key: String,
    pub last_modified: String,
    pub size: Option<u64>,
    pub filename: String,
}

/// Lista los backups en la nube para un juego.
pub async fn list_cloud_backups(
    api_base: &str,
    user_id: &str,
    api_key: &str,
    game_id: &str,
) -> Result<Vec<CloudBackupInfo>, String> {
    let path = format!("/backups?gameId={}", urlencoding::encode(game_id));

    let res = api::api_request(api_base, user_id, api_key, "GET", &path, None)
        .await
        .map_err(|e| format!("GET /backups: {}", e))?;

    if !res.status().is_success() {
        return Err(api_error::response_message(res).await);
    }

    #[derive(serde::Deserialize)]
    struct Response {
        backups: Vec<BackupDto>,
    }

    let body: Response = res.json().await.map_err(|e| e.to_string())?;
    Ok(body
        .backups
        .into_iter()
        .map(|b| CloudBackupInfo {
            key: b.key,
            last_modified: b.last_modified,
            size: b.size,
            filename: b.filename,
        })
        .collect())
}

/// Quita solo lectura para poder borrar/sobrescribir (Unity y otros suelen dejar `.json` read-only).
#[cfg(windows)]
fn strip_readonly_for_overwrite(path: &Path) {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::{
        GetFileAttributesW, SetFileAttributesW, FILE_ATTRIBUTE_READONLY, INVALID_FILE_ATTRIBUTES,
    };

    let wide: Vec<u16> = OsStr::new(path).encode_wide().chain(Some(0)).collect();
    unsafe {
        let attrs = GetFileAttributesW(wide.as_ptr());
        if attrs == INVALID_FILE_ATTRIBUTES {
            return;
        }
        if attrs & FILE_ATTRIBUTE_READONLY != 0 {
            let _ = SetFileAttributesW(wide.as_ptr(), attrs & !FILE_ATTRIBUTE_READONLY);
        }
    }
}

#[cfg(not(windows))]
fn strip_readonly_for_overwrite(path: &Path) {
    use std::os::unix::fs::PermissionsExt;
    if let Ok(meta) = fs::metadata(path) {
        if meta.is_file() {
            let mut perm = meta.permissions();
            perm.set_mode(perm.mode() | 0o200);
            let _ = fs::set_permissions(path, perm);
        }
    }
}

/// Borra un archivo existente antes de que `tar` escriba de nuevo (evita fallos en Windows con atributo solo lectura).
fn remove_existing_file_for_unpack(target_path: &Path) -> Result<(), String> {
    if !target_path.exists() || !target_path.is_file() {
        return Ok(());
    }
    strip_readonly_for_overwrite(target_path);
    fs::remove_file(target_path).map_err(|e| {
        format!(
            "No se pudo sobrescribir \"{}\": {}. Cierra el juego si está en ejecución (el archivo puede estar bloqueado) e inténtalo de nuevo.",
            target_path.display(),
            e
        )
    })
}

fn unpack_extraction_hint(e: &std::io::Error) -> &'static str {
    match e.kind() {
        ErrorKind::PermissionDenied => {
            " Cierra el juego, revisa que el antivirus no bloquee la carpeta y vuelve a intentar."
        }
        ErrorKind::AlreadyExists => {
            " Si el error persiste, borra manualmente el archivo indicado e inténtalo de nuevo."
        }
        _ => {
            let msg = e.to_string().to_lowercase();
            if msg.contains("being used")
                || msg.contains("en uso")
                || msg.contains("denied")
                || msg.contains("acc")
            {
                " Cierra el juego y cualquier programa que use esa carpeta, luego reintenta."
            } else {
                ""
            }
        }
    }
}

fn unpack_archive_resilient<R: std::io::Read>(
    archive: &mut tar::Archive<R>,
    game_paths: &[String],
) -> Result<(), String> {
    let entries = archive
        .entries()
        .map_err(|e| format!("Fallo al leer entradas del backup: {}", e))?;

    for entry in entries {
        let mut entry = entry.map_err(|e| format!("Entrada TAR inválida: {}", e))?;
        let rel_path = entry
            .path()
            .map_err(|e| format!("Ruta TAR inválida: {}", e))?
            .into_owned();

        let rel_str = rel_path.to_string_lossy().replace('\\', "/");
        if rel_str.trim().is_empty() || rel_str == "." {
            continue;
        }

        let Some(target_path) =
            crate::utils::path_utils::sync_abs_path_for_cloud_save(game_paths, &rel_str)
        else {
            return Err(format!(
                "Ruta insegura o no mapeable al extraer backup: {}",
                rel_str
            ));
        };

        let entry_type = entry.header().entry_type();
        if entry_type.is_dir() {
            fs::create_dir_all(&target_path).map_err(|e| {
                format!(
                    "Fallo creando directorio [{}]: {}",
                    target_path.display(),
                    e
                )
            })?;
        } else if entry_type.is_file() {
            if let Some(parent) = target_path.parent() {
                fs::create_dir_all(parent).map_err(|e| {
                    format!(
                        "Fallo creando directorio padre [{}]: {}",
                        parent.display(),
                        e
                    )
                })?;
            }

            if target_path.exists() {
                remove_existing_file_for_unpack(&target_path)?;
            }

            entry.unpack(&target_path).map_err(|e| {
                let hint = unpack_extraction_hint(&e);
                format!(
                    "Fallo en extracción [{}]: {}{}",
                    target_path.display(),
                    e,
                    hint
                )
            })?;
        } else if entry_type.is_symlink() || entry_type.is_hard_link() {
            // Rechazar symlinks y hardlinks en backups de guardados para prevenir Tar-Slip / escrituras arbitrarias.
            log::warn!(
                "Ignorando enlace simbólico/duro inseguro en backup: {}",
                target_path.display()
            );
            continue;
        }
    }

    Ok(())
}

/// Crea una copia de seguridad local de los archivos de guardado existentes antes de
/// restaurar un backup completo empaquetado (garantía Zero Data Loss).
fn snapshot_existing_saves_before_full_restore(
    game_id: &str,
    game_paths: &[String],
    keep_backups: Option<u32>,
) {
    let Some(cfg_dir) = config::config_dir() else {
        return;
    };
    let ts = chrono::Utc::now().format("%Y%m%d_%H%M%S").to_string();
    let backup_dir = cfg_dir.join("backups").join(game_id).join(&ts);
    let mut copied_any = false;

    for (idx, raw_root) in game_paths.iter().enumerate() {
        let Some(expanded) = path_utils::expand_path(raw_root.trim()) else {
            continue;
        };
        let root_path = std::path::PathBuf::from(expanded);
        if !root_path.exists() {
            continue;
        }
        let target_base = if game_paths.len() > 1 {
            backup_dir.join(format!("root_{}", idx))
        } else {
            backup_dir.clone()
        };

        if root_path.is_file() {
            if let Some(name) = root_path.file_name() {
                if fs::create_dir_all(&target_base).is_ok()
                    && fs::copy(&root_path, target_base.join(name)).is_ok()
                {
                    copied_any = true;
                }
            }
            continue;
        }

        for entry in walkdir::WalkDir::new(&root_path)
            .follow_links(false)
            .into_iter()
            .filter_map(|e| e.ok())
        {
            if !entry.file_type().is_file() {
                continue;
            }
            let Ok(rel) = entry.path().strip_prefix(&root_path) else {
                continue;
            };
            let dest = target_base.join(rel);
            if let Some(parent) = dest.parent() {
                let _ = fs::create_dir_all(parent);
            }
            if fs::copy(entry.path(), &dest).is_ok() {
                copied_any = true;
            }
        }
    }

    if copied_any {
        let keep = keep_backups.unwrap_or(crate::commands::sync::backup::DEFAULT_KEEP_BACKUPS_PER_GAME);
        let _ = crate::commands::sync::backup::cleanup_old_backups(keep);
    }
}

/// Detecta si el flujo contiene TAR puro o un TAR comprimido con Zstandard y lo extrae.
///
/// La detección por magic bytes mantiene compatibles los backups creados por ambos
/// modos de subida, aunque ambos usen la extensión `.tar` en S3.
fn unpack_tar_or_zstd<R: std::io::Read>(reader: R, game_paths: &[String]) -> Result<(), String> {
    const ZSTD_FRAME_MAGIC: [u8; 4] = [0x28, 0xB5, 0x2F, 0xFD];

    let mut reader = reader;
    let mut prefix = [0_u8; ZSTD_FRAME_MAGIC.len()];
    reader
        .read_exact(&mut prefix)
        .map_err(|e| format!("Backup truncado o inválido: {}", e))?;

    let reader = std::io::Cursor::new(prefix).chain(reader);
    if prefix == ZSTD_FRAME_MAGIC {
        let decoder = zstd::stream::read::Decoder::new(reader)
            .map_err(|e| format!("Fallo al inicializar descompresor Zstandard: {}", e))?;
        let mut archive = tar::Archive::new(decoder);
        unpack_archive_resilient(&mut archive, game_paths)
    } else {
        let mut archive = tar::Archive::new(reader);
        unpack_archive_resilient(&mut archive, game_paths)
    }
}

/// Implementa la descarga y extracción en streaming puro de un backup empaquetado.
///
/// Esta arquitectura elimina la necesidad de archivos temporales. Crea una tubería
/// bidireccional (pipe) en memoria RAM. El flujo de red escribe en el transmisor (`tx`)
/// mientras un hilo bloqueante dedicado consume el receptor (`rx`) y extrae los
/// archivos directamente a su destino final utilizando `SyncIoBridge`.
///
/// Esto proporciona el máximo rendimiento de I/O posible y reduce a la mitad
/// las escrituras físicas en el disco de almacenamiento.
///
/// # Parameters
///
/// * `game_id` - El identificador único del juego.
/// * `backup_key` - La clave o ruta del objeto en el almacenamiento remoto.
/// * `app` - El manejador de la aplicación Tauri, utilizado para emitir eventos de progreso.
/// * `tray_state` - Referencia atómica al estado de la bandeja del sistema.
/// * `emit_done` - Bandera que indica si se debe emitir el evento `sync-download-done` al finalizar.
///
/// # Errors
///
/// Retorna `Err(String)` ante fallos de red, errores de tubería en memoria,
/// o fallos de descompresión en el hilo secundario.
pub async fn download_and_restore_full_backup_impl(
    game_id: String,
    backup_key: String,
    destination_path: Option<String>,
    app: AppHandle,
    tray_state: std::sync::Arc<crate::tray::tray_state::TrayStateInner>,
    emit_done: bool,
) -> Result<(), String> {
    let ctx = get_api_context()?;
    let game =
        config::load_game(&game_id)?.ok_or_else(|| format!("Juego no encontrado: {}", game_id))?;

    let game_paths =
        path_utils::resolve_cloud_download_roots(&game.paths, destination_path.as_deref())?;

    // Zero Data Loss: respaldar los guardados locales existentes antes de sobrescribir con el backup completo.
    let backup_game_id = game_id.clone();
    let backup_roots = game_paths.clone();
    let backup_keep = config::load_settings().keep_backups_per_game;
    let _ = tokio::task::spawn_blocking(move || {
        snapshot_existing_saves_before_full_restore(&backup_game_id, &backup_roots, backup_keep);
    })
    .await;

    if let Some(pm) = app.try_state::<crate::plugins::AppPluginManager>() {
        let pm = pm.lock().await;
        pm.execute_pre_download(&game_id);
    }

    // Resolución de URL pre-firmada
    let body = serde_json::json!({ "gameId": game_id, "key": backup_key });
    let res = api::api_request(
        &ctx.base_url,
        &ctx.user_id,
        &ctx.api_key,
        "POST",
        "/download-url",
        Some(body.to_string().as_bytes()),
    )
    .await
    .map_err(|e| format!("download-url: {}", e))?;

    if !res.status().is_success() {
        return Err(api_error::response_message(res).await);
    }

    let json: serde_json::Value = res.json().await.map_err(|e| e.to_string())?;
    let download_url = json
        .get("downloadUrl")
        .and_then(|v| v.as_str())
        .ok_or("API no devolvió downloadUrl")?;

    let tar_name = backup_key.rsplit('/').next().unwrap_or("backup.tar");

    let res = DATA_CLIENT
        .get(download_url)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !res.status().is_success() {
        return Err(format!("Descarga del backup: HTTP {}", res.status()));
    }

    let total = res.content_length().unwrap_or(0);
    let mut stream = res.bytes_stream();

    // Arquitectura de Streaming: Tubería (Pipe) en memoria RAM con capacidad de 5MB.
    // Proporciona retroalimentación de presión (backpressure): si el disco extrae
    // más lento de lo que la red descarga, la red se pausará temporalmente.
    let (mut tx, rx) = tokio::io::duplex(5 * 1024 * 1024);

    // Hilo dedicado a la descompresión y extracción. Se ejecuta en paralelo a la descarga.
    let extract_task = tokio::task::spawn_blocking(move || {
        // SyncIoBridge convierte el canal asíncrono 'rx' en un lector bloqueante.
        unpack_tar_or_zstd(SyncIoBridge::new(rx), &game_paths)
    });

    let mut loaded: u64 = 0;
    let mut progress_throttle = TransferProgressThrottle::new(PACKAGED_PROGRESS_POLICY);

    // Consumo del flujo de red
    while let Some(item) = stream.next().await {
        let chunk = item.map_err(|e| e.to_string())?;
        let n = chunk.len() as u64;
        loaded += n;

        // Escribir los bytes directamente en la memoria RAM hacia el descompresor
        tx.write_all(&chunk)
            .await
            .map_err(|e| format!("Error en tubería de memoria: {}", e))?;

        let download_finished = total > 0 && loaded >= total;
        if !download_finished && progress_throttle.should_emit(loaded, false) {
            emit_sync_download_progress(
                &app,
                SyncProgressPayload {
                    operation_id: Some(format!("sync-download-{game_id}")),
                    status: Some("running".to_string()),
                    game_id: game_id.clone(),
                    filename: tar_name.to_string(),
                    loaded,
                    total,
                    downloaded_bytes: Some(loaded),
                    total_bytes: Some(total),
                    can_pause: None,
                    can_cancel: None,
                    can_resume: None,
                    strategy: Some(SyncOperationStrategy::DownloadPackaged),
                    state: None,
                    reason_code: None,
                },
            );
        }
    }

    // Clausura del transmisor. Esto inyecta una señal EOF (End Of File) en el receptor,
    // indicando a 'tar::Archive' que el archivo ha finalizado de forma limpia.
    drop(tx);

    // Mantiene la operación visible mientras el hilo bloqueante termina de extraer.
    emit_sync_download_progress(
        &app,
        SyncProgressPayload {
            operation_id: Some(format!("sync-download-{game_id}")),
            status: Some("extracting".to_string()),
            game_id: game_id.clone(),
            filename: tar_name.to_string(),
            loaded,
            total,
            downloaded_bytes: Some(loaded),
            total_bytes: Some(total),
            can_pause: None,
            can_cancel: None,
            can_resume: None,
            strategy: Some(SyncOperationStrategy::DownloadPackaged),
            state: None,
            reason_code: None,
        },
    );

    // Sincronización del hilo principal con la finalización del hilo extractor
    let extraction_result = match extract_task.await {
        Ok(result) => result,
        Err(error) => Err(format!("Pánico en hilo de descompresión: {}", error)),
    };
    if let Err(error) = extraction_result {
        emit_sync_terminal(
            &app,
            format!("sync-download-{game_id}"),
            "failed",
            "download",
            Some(game_id.clone()),
            None,
            Some("EXTRACTION_FAILED".to_string()),
        );
        return Err(error);
    }

    tray_state.set_just_restored(&game_id);
    emit_sync_terminal(
        &app,
        format!("sync-download-{game_id}"),
        "completed",
        "download",
        Some(game_id.clone()),
        None,
        None,
    );
    if emit_done {
        emit_sync_download_done(&app);
    }

    if let Some(pm) = app.try_state::<crate::plugins::AppPluginManager>() {
        let pm = pm.lock().await;
        pm.execute_post_download(&game_id, true, 1, 0);
    }

    Ok(())
}

#[tauri::command]
pub async fn create_and_upload_full_backup(
    game_id: String,
    app: AppHandle,
    tray_state: State<'_, TrayState>,
) -> Result<String, String> {
    let ctx = get_api_context()?;
    let cfg = config::load_settings();
    let game =
        config::load_game(&game_id)?.ok_or_else(|| format!("Juego no encontrado: {}", game_id))?;

    if game.paths.is_empty() {
        return Err("El juego no tiene rutas de guardado configuradas".to_string());
    }

    let paths_for_size = game.paths.clone();
    let estimated_total =
        tokio::task::spawn_blocking(move || calculate_total_paths_size(&paths_for_size))
            .await
            .unwrap_or(0);

    let temp_dir = std::env::temp_dir();
    let filename = format!("{}.tar", chrono::Utc::now().format("%Y-%m-%d_%H-%M-%S"));
    let tar_path = temp_dir.join(&filename);
    let relative_filename = format!("{}{}", BACKUPS_PREFIX, filename);

    tray_state.0.reset_upload_cancel();
    tray_state.0.reset_upload_pause();

    let use_streaming = cfg.full_backup_streaming.unwrap_or(false);
    let dry_run = cfg.full_backup_streaming_dry_run.unwrap_or(false);
    let zstd_packaged_level = cfg
        .full_backup_packaged_compression_level
        .unwrap_or(FULL_BACKUP_PACKAGED_ZSTD_DEFAULT)
        .clamp(1, 22);
    let backup_strategy = if use_streaming {
        SyncOperationStrategy::Streaming
    } else {
        SyncOperationStrategy::Multipart
    };

    emit_sync_upload_progress(
        &app,
        SyncProgressPayload {
            operation_id: Some(format!("sync-upload-{game_id}")),
            status: Some("running".to_string()),
            game_id: game_id.clone(),
            filename: "Empaquetando…".to_string(),
            loaded: 0,
            total: 1,
            downloaded_bytes: Some(0),
            total_bytes: Some(1),
            can_pause: Some(false),
            can_cancel: Some(false),
            can_resume: Some(false),
            strategy: Some(backup_strategy),
            state: None,
            reason_code: None,
        },
    );

    tray_state.0.syncing_inc();
    tray_state.0.update_tooltip();

    let result = if use_streaming && dry_run {
        let strategy = streaming::upload_strategy::UploadStrategy::for_file(estimated_total);

        let (rx, tar_handle) = streaming::tar_stream::spawn_tar_stream(
            game.paths.clone(),
            strategy.tar_channel_capacity,
            zstd_packaged_level,
        );
        let upload_res = streaming::multipart::upload_tar_stream_multipart_dry_run(
            rx,
            &game_id,
            &relative_filename,
            estimated_total,
            zstd_packaged_level,
            app.clone(),
            Some(tray_state.0.clone()),
            None,
        )
        .await;
        let _ = tar_handle.await;
        upload_res.map(|_| ())
    } else if use_streaming {
        let strategy = streaming::upload_strategy::UploadStrategy::for_file(estimated_total);

        let (rx, tar_handle) = streaming::tar_stream::spawn_tar_stream(
            game.paths.clone(),
            strategy.tar_channel_capacity,
            zstd_packaged_level,
        );

        // ── Registrar guard dinámico en el coordinator ──────────────────────
        // Esto garantiza que si el usuario cierra la app durante una subida,
        // el ShutdownCoordinator espera hasta 15 s a que la subida termine
        // (o la aborta y hace multipart_abort en S3 al cancelar el token).
        let shutdown_token = {
            match (
                app.try_state::<ShutdownCoordinator>(),
                app.try_state::<ShutdownBus>(),
            ) {
                (Some(coord), Some(bus)) => {
                    let (guard, handle) =
                        ShutdownGuard::new(format!("multipart_upload_{}", game_id), &bus.token());
                    let coord_clone = (*coord).clone();
                    tauri::async_runtime::spawn(async move {
                        coord_clone
                            .register(ShutdownPhase::NetworkUploads, handle)
                            .await;
                    });
                    Some(guard)
                }
                _ => None,
            }
        };
        let token_for_upload = shutdown_token.as_ref().map(|g| g.token());

        let upload_res = streaming::multipart::upload_tar_stream_multipart(
            rx,
            &game_id,
            &relative_filename,
            estimated_total,
            &ctx.base_url,
            &ctx.user_id,
            &ctx.api_key,
            app.clone(),
            Some(tray_state.0.clone()),
            token_for_upload,
        )
        .await;

        let _ = tar_handle.await;

        // El guard se dropea aquí → ShutdownGuard::drop() lo marca Completed
        // automáticamente si la subida ya terminó (éxito o error).
        drop(shutdown_token);

        upload_res
    } else {
        let game_paths_clone = game.paths.clone();
        let tar_path_clone = tar_path.clone();

        let size = tokio::task::spawn_blocking(move || {
            create_tar_archive(&game_paths_clone, &tar_path_clone)
        })
        .await
        .map_err(|e| e.to_string())??;

        let _temp_guard = TempFileGuard(tar_path.clone());

        emit_sync_upload_progress(
            &app,
            SyncProgressPayload {
                operation_id: Some(format!("sync-upload-{game_id}")),
                status: Some("running".to_string()),
                game_id: game_id.clone(),
                filename: relative_filename.clone(),
                loaded: 0,
                total: size,
                downloaded_bytes: Some(0),
                total_bytes: Some(size),
                can_pause: None,
                can_cancel: None,
                can_resume: None,
                strategy: Some(SyncOperationStrategy::Multipart),
                state: None,
                reason_code: None,
            },
        );

        multipart_upload::upload_one_file_multipart(
            &tar_path,
            &relative_filename,
            size,
            &game_id,
            &ctx.base_url,
            &ctx.user_id,
            &ctx.api_key,
            app.clone(),
            Some(tray_state.0.clone()),
        )
        .await
    };

    tray_state.0.syncing_dec();
    tray_state.0.update_tooltip();

    let status = if tray_state.0.upload_cancel_requested() {
        "cancelled"
    } else {
        sync_status_from_result(&result)
    };
    let reason_code = match &result {
        Err(e) if e.contains("pausa no soportada") => {
            Some("PAUSE_NOT_SUPPORTED_BY_STRATEGY".to_string())
        }
        Err(e) if e.contains("subida cancelada") => Some("CANCELLED_BY_USER".to_string()),
        _ => None,
    };
    emit_sync_terminal(
        &app,
        format!("sync-upload-{game_id}"),
        status,
        "upload",
        Some(game_id.clone()),
        None,
        reason_code,
    );
    emit_full_backup_done(&app);

    if result.is_ok() {
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        emit_sync_upload_done(&app);
    }

    result.map(|_| relative_filename)
}

#[tauri::command]
pub async fn list_full_backups(game_id: String) -> Result<Vec<CloudBackupInfo>, String> {
    let ctx = get_api_context()?;
    list_cloud_backups(&ctx.base_url, &ctx.user_id, &ctx.api_key, &game_id).await
}

#[tauri::command]
pub async fn list_full_backups_batch(
    game_ids: Vec<String>,
) -> Result<std::collections::HashMap<String, Vec<CloudBackupInfo>>, String> {
    use futures_util::FutureExt;

    let game_ids: Vec<String> = game_ids
        .into_iter()
        .filter(|id| !id.trim().is_empty())
        .collect();
    if game_ids.is_empty() {
        return Ok(std::collections::HashMap::new());
    }

    let ctx = get_api_context()?;
    let empty: Vec<CloudBackupInfo> = Vec::new();

    let futures: Vec<_> = game_ids
        .iter()
        .map(|game_id| {
            let game_id = game_id.clone();
            let api_base = ctx.base_url.clone();
            let user_id = ctx.user_id.clone();
            let api_key = ctx.api_key.clone();
            let fallback = empty.clone();

            async move {
                let result = list_cloud_backups(&api_base, &user_id, &api_key, &game_id).await;
                (game_id, result.unwrap_or(fallback))
            }
            .boxed()
        })
        .collect();

    let results = futures_util::future::join_all(futures).await;
    Ok(results.into_iter().collect())
}

#[tauri::command]
pub async fn download_and_restore_full_backup(
    game_id: String,
    backup_key: String,
    destination_path: Option<String>,
    app: AppHandle,
    tray_state: State<'_, TrayState>,
) -> Result<(), String> {
    download_and_restore_full_backup_impl(
        game_id,
        backup_key,
        destination_path,
        app,
        tray_state.0.clone(),
        true,
    )
    .await
}

#[tauri::command]
pub async fn delete_cloud_backup(game_id: String, backup_key: String) -> Result<(), String> {
    let ctx = get_api_context()?;
    let body = serde_json::json!({ "gameId": game_id, "key": backup_key });

    let res = api::api_request(
        &ctx.base_url,
        &ctx.user_id,
        &ctx.api_key,
        "DELETE",
        "/backup",
        Some(body.to_string().as_bytes()),
    )
    .await
    .map_err(|e| format!("delete backup: {}", e))?;

    if !res.status().is_success() && res.status() != reqwest::StatusCode::NO_CONTENT {
        return Err(api_error::response_message(res).await);
    }
    Ok(())
}

#[tauri::command]
pub async fn rename_cloud_backup(
    game_id: String,
    backup_key: String,
    new_filename: String,
) -> Result<(), String> {
    let ctx = get_api_context()?;
    let new_filename = new_filename.trim();

    if new_filename.is_empty() || !new_filename.ends_with(".tar") {
        return Err("El nuevo nombre debe terminar en .tar (ej. mi-backup.tar)".to_string());
    }
    if new_filename.contains('/') || new_filename.contains("..") {
        return Err("El nombre no puede contener rutas.".to_string());
    }

    let body = serde_json::json!({
        "gameId": game_id,
        "key": backup_key,
        "newFilename": new_filename
    });

    let res = api::api_request(
        &ctx.base_url,
        &ctx.user_id,
        &ctx.api_key,
        "PATCH",
        "/backup",
        Some(body.to_string().as_bytes()),
    )
    .await
    .map_err(|e| format!("rename backup: {}", e))?;

    if !res.status().is_success() && res.status() != reqwest::StatusCode::NO_CONTENT {
        return Err(api_error::response_message(res).await);
    }
    Ok(())
}

/// Ejecuta una prueba de compresión y empaquetado streaming TAR (dry-run) para un juego específico
/// con nivel Zstd configurable, sin subir datos a la nube ni alterar el estado remoto.
#[tauri::command]
pub async fn test_streaming_full_backup(
    game_id: String,
    compression_level: Option<i32>,
    app: AppHandle,
    tray_state: State<'_, TrayState>,
) -> Result<streaming::multipart::StreamingDryRunMetrics, String> {
    let cfg = config::load_settings();
    let game =
        config::load_game(&game_id)?.ok_or_else(|| format!("Juego no encontrado: {}", game_id))?;

    if game.paths.is_empty() {
        return Err("El juego no tiene rutas de guardado configuradas".to_string());
    }

    let paths_for_size = game.paths.clone();
    let estimated_total =
        tokio::task::spawn_blocking(move || calculate_total_paths_size(&paths_for_size))
            .await
            .unwrap_or(0);

    let filename = format!("{}.tar", chrono::Utc::now().format("%Y-%m-%d_%H-%M-%S"));
    let relative_filename = format!("{}{}", BACKUPS_PREFIX, filename);

    let zstd_level = compression_level
        .or(cfg.full_backup_packaged_compression_level)
        .unwrap_or(FULL_BACKUP_PACKAGED_ZSTD_DEFAULT)
        .clamp(1, 22);

    let strategy = streaming::upload_strategy::UploadStrategy::for_file(estimated_total);

    tray_state.0.reset_upload_cancel();
    tray_state.0.reset_upload_pause();

    emit_sync_upload_progress(
        &app,
        SyncProgressPayload {
            operation_id: Some(format!("sync-upload-{game_id}")),
            status: Some("running".to_string()),
            game_id: game_id.clone(),
            filename: format!("{} (Prueba Streaming)", filename),
            loaded: 0,
            total: estimated_total.max(1),
            downloaded_bytes: Some(0),
            total_bytes: Some(estimated_total.max(1)),
            can_pause: Some(false),
            can_cancel: Some(true),
            can_resume: Some(false),
            strategy: Some(SyncOperationStrategy::Streaming),
            state: None,
            reason_code: None,
        },
    );

    tray_state.0.syncing_inc();
    tray_state.0.update_tooltip();

    let (rx, tar_handle) = streaming::tar_stream::spawn_tar_stream(
        game.paths.clone(),
        strategy.tar_channel_capacity,
        zstd_level,
    );

    let metrics_result = streaming::multipart::upload_tar_stream_multipart_dry_run(
        rx,
        &game_id,
        &relative_filename,
        estimated_total,
        zstd_level,
        app.clone(),
        Some(tray_state.0.clone()),
        None,
    )
    .await;

    let _ = tar_handle.await;

    tray_state.0.syncing_dec();
    tray_state.0.update_tooltip();

    let status = if tray_state.0.upload_cancel_requested() {
        "cancelled"
    } else {
        sync_status_from_result(&metrics_result)
    };

    emit_sync_terminal(
        &app,
        format!("sync-upload-{game_id}"),
        status,
        "upload",
        Some(game_id.clone()),
        None,
        None,
    );
    emit_full_backup_done(&app);

    metrics_result
}
