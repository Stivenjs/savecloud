//! Safe local backup pruning and regenerable app cache cleanup.

use std::fs;
use std::path::Path;

use super::inventory::dir_size_no_symlinks;
use super::models::CleanupBackupsResult;
use super::safety;
use crate::config::paths::{REMOTE_SOURCES_FILE_NAME, SOURCES_FILE_NAME};

/// Returns true if a file inside `config::paths::cache_dir()` is a protected catalog file
/// rather than disposable regenerable cache.
fn is_protected_cache_file(file_name: &str) -> bool {
    file_name.eq_ignore_ascii_case(SOURCES_FILE_NAME)
        || file_name.eq_ignore_ascii_case(REMOTE_SOURCES_FILE_NAME)
}

/// Removes older local save backups for `game_id`, always retaining at least
/// `keep_latest.unwrap_or(1).max(1)` most recent backups.
pub fn cleanup_game_backups(
    game_id: &str,
    keep_latest: Option<usize>,
) -> Result<CleanupBackupsResult, String> {
    let trimmed_id = game_id.trim();
    if trimmed_id.is_empty() {
        return Err("Game ID cannot be empty.".to_string());
    }

    // Always keep at least 1 backup so we never wipe a user's last local safety copy.
    let keep = keep_latest.unwrap_or(1).max(1);

    let backups_root = crate::config::config_dir()
        .ok_or_else(|| "Could not resolve SaveCloud configuration directory.".to_string())?
        .join("backups");

    if !backups_root.exists() || !backups_root.is_dir() {
        return Ok(CleanupBackupsResult {
            game_id: trimmed_id.to_string(),
            removed_count: 0,
            freed_bytes: 0,
        });
    }

    let game_backup_dir = backups_root.join(trimmed_id);
    if !game_backup_dir.exists() {
        return Ok(CleanupBackupsResult {
            game_id: trimmed_id.to_string(),
            removed_count: 0,
            freed_bytes: 0,
        });
    }

    let canon_game_dir = safety::validate_path_inside_root(&backups_root, &game_backup_dir)?;
    if !canon_game_dir.is_dir() {
        return Ok(CleanupBackupsResult {
            game_id: trimmed_id.to_string(),
            removed_count: 0,
            freed_bytes: 0,
        });
    }

    let mut backup_entries: Vec<(std::path::PathBuf, Option<std::time::SystemTime>, String)> =
        Vec::new();

    for entry in fs::read_dir(&canon_game_dir)
        .map_err(|e| format!("Failed to read game backups directory: {e}"))?
        .flatten()
    {
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.file_type().is_symlink() || !meta.is_dir() {
            continue;
        }
        let modified = meta.modified().ok();
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default()
            .to_string();
        backup_entries.push((path, modified, name));
    }

    // Sort newest first: by modified time descending, falling back to name descending.
    backup_entries.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| b.2.cmp(&a.2)));

    let mut removed_count: u32 = 0;
    let mut freed_bytes: u64 = 0;

    for (entry_path, _, _) in backup_entries.into_iter().skip(keep) {
        let canon_entry = safety::validate_path_inside_root(&canon_game_dir, &entry_path)?;
        let size = dir_size_no_symlinks(&canon_entry);
        fs::remove_dir_all(&canon_entry)
            .map_err(|e| format!("Failed to remove backup '{}': {e}", canon_entry.display()))?;
        removed_count = removed_count.saturating_add(1);
        freed_bytes = freed_bytes.saturating_add(size);
    }

    Ok(CleanupBackupsResult {
        game_id: trimmed_id.to_string(),
        removed_count,
        freed_bytes,
    })
}

/// Measures regenerable regular files inside `config::paths::cache_dir()`.
pub fn measure_app_cache_bytes() -> u64 {
    let Some(cache_dir) = crate::config::paths::cache_dir() else {
        return 0;
    };
    measure_cache_dir_bytes(&cache_dir)
}

fn measure_cache_dir_bytes(cache_dir: &Path) -> u64 {
    if !cache_dir.is_dir() {
        return 0;
    }
    let Ok(entries) = fs::read_dir(cache_dir) else {
        return 0;
    };
    let mut total: u64 = 0;
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.file_type().is_symlink() || !meta.is_file() {
            continue;
        }
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default();
        if is_protected_cache_file(name) {
            continue;
        }
        total = total.saturating_add(meta.len());
    }
    total
}

/// Safely removes regenerable files inside `config::paths::cache_dir()`,
/// skipping directories, symlinks, and protected non-cache files.
pub fn cleanup_app_cache() -> Result<u64, String> {
    let Some(cache_dir) = crate::config::paths::cache_dir() else {
        return Ok(0);
    };
    if !cache_dir.exists() || !cache_dir.is_dir() {
        return Ok(0);
    }

    let canon_cache = fs::canonicalize(&cache_dir)
        .map(|p| safety::strip_extended_prefix(&p))
        .map_err(|e| format!("Failed to resolve cache directory: {e}"))?;

    let mut freed_bytes: u64 = 0;
    let entries = fs::read_dir(&canon_cache)
        .map_err(|e| format!("Failed to read cache directory: {e}"))?;

    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        // Skip directories and symlinks.
        if meta.file_type().is_symlink() || !meta.is_file() {
            continue;
        }
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default();
        if is_protected_cache_file(name) {
            continue;
        }
        let Ok(canon_file) = safety::validate_path_inside_root(&canon_cache, &path) else {
            continue;
        };
        let len = meta.len();
        if fs::remove_file(&canon_file).is_ok() {
            freed_bytes = freed_bytes.saturating_add(len);
        }
    }

    Ok(freed_bytes)
}
