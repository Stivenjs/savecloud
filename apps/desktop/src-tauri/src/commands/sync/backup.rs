//! Módulo de gestión de backups locales.
//!
//! Proporciona funcionalidades para administrar copias de seguridad
//! almacenadas en el sistema local, incluyendo:
//!
//! - Listado de backups disponibles.
//! - Restauración de backups existentes.
//! - Eliminación de backups obsoletos o innecesarios.
//!
//! Está diseñado para facilitar la recuperación de datos y el
//! mantenimiento del almacenamiento local.

use std::fs;
use std::path::Path;
use std::time::UNIX_EPOCH;

use super::models::{BackupInfoDto, CleanupBackupsResultDto, SyncResultDto};
use crate::utils::path_utils;

fn count_files_recursive(dir: &Path) -> u32 {
    let Ok(entries) = fs::read_dir(dir) else {
        return 0;
    };
    let mut count = 0u32;
    for e in entries.flatten() {
        let p = e.path();
        if p.is_dir() {
            count += count_files_recursive(&p);
        } else {
            count += 1;
        }
    }
    count
}

fn copy_recursive_to(
    src_root: &Path,
    src: &Path,
    game_paths: &[String],
    ok_count: &mut u32,
    errors: &mut Vec<String>,
) {
    let Ok(entries) = fs::read_dir(src) else {
        return;
    };
    for e in entries.flatten() {
        let path = e.path();
        let rel = path.strip_prefix(src_root).ok();
        let Some(rel) = rel else {
            continue;
        };
        let rel_str = rel.to_string_lossy().replace('\\', "/");
        if path.is_dir() {
            copy_recursive_to(src_root, &path, game_paths, ok_count, errors);
        } else if path.is_file() {
            let Some(dest_path) = path_utils::sync_abs_path_for_cloud_save(game_paths, &rel_str)
            else {
                errors.push(format!("{}: no se pudo resolver ruta destino", rel_str));
                continue;
            };
            if let Some(parent) = dest_path.parent() {
                let _ = fs::create_dir_all(parent);
            }
            match fs::copy(&path, &dest_path) {
                Ok(_) => *ok_count += 1,
                Err(e) => {
                    errors.push(format!("{}: {}", rel.display(), e));
                }
            }
        }
    }
}

/// Lista los backups locales disponibles para un juego.
#[tauri::command]
pub fn list_backups(game_id: String) -> Result<Vec<BackupInfoDto>, String> {
    let _game = crate::config::load_game(&game_id)?
        .ok_or_else(|| format!("Juego no encontrado: {}", game_id))?;

    let backup_root = crate::config::config_dir()
        .ok_or("No se pudo obtener directorio de configuración")?
        .join("backups")
        .join(&game_id);

    if !backup_root.exists() || !backup_root.is_dir() {
        return Ok(Vec::new());
    }

    let mut backups = Vec::new();
    let entries = fs::read_dir(&backup_root).map_err(|e| e.to_string())?;

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let id = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_string();
        if id.is_empty() {
            continue;
        }

        let meta = fs::metadata(&path).map_err(|e| e.to_string())?;
        let created = meta
            .modified()
            .ok()
            .and_then(|t| {
                t.duration_since(UNIX_EPOCH).ok().and_then(|d| {
                    chrono::DateTime::from_timestamp(d.as_secs() as i64, d.subsec_nanos())
                })
            })
            .unwrap_or_else(chrono::Utc::now);
        let created_at = created.format("%Y-%m-%d %H:%M").to_string();

        let file_count = count_files_recursive(&path);

        backups.push(BackupInfoDto {
            id,
            created_at,
            file_count,
        });
    }

    backups.sort_by(|a, b| b.id.cmp(&a.id)); // más reciente primero
    Ok(backups)
}

/// Restaura un backup local sobre los guardados del juego.
#[tauri::command]
pub fn restore_backup(game_id: String, backup_id: String) -> Result<SyncResultDto, String> {
    let game = crate::config::load_game(&game_id)?
        .ok_or_else(|| format!("Juego no encontrado: {}", game_id))?;

    if crate::system::process_check::is_game_running(&game_id, &game.paths) {
        return Err(format!(
            "El juego está en ejecución. Cierra {} antes de restaurar.",
            game.id
        ));
    }

    if game.paths.is_empty() {
        return Err("El juego no tiene rutas de guardado configuradas".into());
    }

    // Validar que backup_id sea un único segmento normal (sin traversal ni separadores).
    let trimmed_backup_id = backup_id.trim();
    if trimmed_backup_id.is_empty()
        || trimmed_backup_id.contains('/')
        || trimmed_backup_id.contains('\\')
        || trimmed_backup_id.contains('\0')
        || trimmed_backup_id.contains(':')
    {
        return Err("Identificador de backup inválido.".into());
    }
    let mut comps = std::path::Path::new(trimmed_backup_id).components();
    match (comps.next(), comps.next()) {
        (Some(std::path::Component::Normal(_)), None) => {}
        _ => return Err("Identificador de backup no permitido.".into()),
    }

    let backups_game_root = crate::config::config_dir()
        .ok_or("No se pudo obtener directorio de configuración")?
        .join("backups")
        .join(&game_id);
    let backup_dir = backups_game_root.join(trimmed_backup_id);

    if !backup_dir.exists() || !backup_dir.is_dir() {
        return Err(format!("Backup no encontrado: {}", backup_id));
    }

    let canon_root = std::fs::canonicalize(&backups_game_root)
        .map_err(|e| format!("No se pudo resolver directorio de backups: {}", e))?;
    let canon_backup = std::fs::canonicalize(&backup_dir)
        .map_err(|e| format!("No se pudo resolver backup: {}", e))?;
    if !canon_backup.starts_with(&canon_root) || canon_backup == canon_root {
        return Err("La ruta del backup escapa del directorio permitido.".into());
    }

    let mut ok_count = 0u32;
    let mut errors = Vec::new();

    copy_recursive_to(
        &canon_backup,
        &canon_backup,
        &game.paths,
        &mut ok_count,
        &mut errors,
    );

    Ok(SyncResultDto {
        ok_count,
        err_count: errors.len() as u32,
        errors,
    })
}

/// Cuántos backups se mantienen por juego tras cada descarga (auto-limpieza).
pub const DEFAULT_KEEP_BACKUPS_PER_GAME: u32 = 10;
/// Límite superior configurable para la retención local por juego.
pub const MAX_KEEP_BACKUPS_PER_GAME: u32 = 20;

/// Elimina backups antiguos: mantiene solo los `keep_last_n` más recientes por juego.
/// Devuelve cuántos backups se borraron y en cuántos juegos.
#[tauri::command]
pub fn cleanup_old_backups(keep_last_n: u32) -> Result<CleanupBackupsResultDto, String> {
    if keep_last_n > MAX_KEEP_BACKUPS_PER_GAME {
        return Err(format!(
            "La retención máxima es de {MAX_KEEP_BACKUPS_PER_GAME} copias por juego."
        ));
    }

    let backup_root = crate::config::config_dir()
        .ok_or("No se pudo obtener directorio de configuración")?
        .join("backups");

    if !backup_root.exists() || !backup_root.is_dir() {
        return Ok(CleanupBackupsResultDto {
            backups_deleted: 0,
            games_affected: 0,
        });
    }

    let mut total_deleted = 0u32;
    let mut games_affected = 0u32;

    for game_entry in fs::read_dir(&backup_root)
        .map_err(|error| error.to_string())?
        .flatten()
    {
        let game_backup_dir = game_entry.path();
        if !game_backup_dir.exists() || !game_backup_dir.is_dir() {
            continue;
        }

        let mut entries: Vec<_> = fs::read_dir(&game_backup_dir)
            .map_err(|e| e.to_string())?
            .flatten()
            .filter(|e| e.path().is_dir())
            .collect();

        entries.sort_by(|a, b| {
            let na = a
                .path()
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("")
                .to_string();
            let nb = b
                .path()
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("")
                .to_string();
            nb.cmp(&na)
        });

        let keep = keep_last_n as usize;
        let to_remove = if keep >= entries.len() {
            0
        } else {
            entries.len() - keep
        };

        for entry in entries.into_iter().skip(keep) {
            let path = entry.path();
            if fs::remove_dir_all(&path).is_ok() {
                total_deleted += 1;
            }
        }
        if to_remove > 0 {
            games_affected += 1;
        }
    }

    Ok(CleanupBackupsResultDto {
        backups_deleted: total_deleted,
        games_affected,
    })
}

/// Elimina todos los backups locales (carpeta SaveCloud/backups completa).
#[tauri::command]
pub fn delete_all_local_backups() -> Result<(), String> {
    let backup_root = crate::config::config_dir()
        .ok_or("No se pudo obtener directorio de configuración")?
        .join("backups");

    if !backup_root.exists() || !backup_root.is_dir() {
        return Ok(());
    }

    std::fs::remove_dir_all(&backup_root).map_err(|e| e.to_string())
}
