//! Safe game relocation engine (instant same-volume rename & streaming cross-volume copy).
//!
//! Enforces:
//! - Running-process checks before moving.
//! - Target space checks with a 5% safety margin for cross-volume moves.
//! - 256 KB buffered streaming copy with cooperative cancellation and throttled progress events.
//! - Exact file-count and byte-size verification before updating library config.
//! - Source deletion ONLY after copy verification AND library config update succeed.
//! - Automatic rollback (deleting partial destination) on error or cancellation.

use once_cell::sync::Lazy;
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use sysinfo::Disks;
use tauri::{AppHandle, Emitter};
use walkdir::WalkDir;

use super::models::{MoveGameResult, StorageMoveProgressEvent};
use super::safety;

const COPY_BUFFER_SIZE: usize = 256 * 1024;
const PROGRESS_THROTTLE_MS: u64 = 150;
const DEFAULT_TARGET_SUBDIR: &str = "SaveCloudGames";
const MOVE_PROGRESS_EVENT: &str = "storage-move-progress";

static ACTIVE_MOVES: Lazy<Mutex<HashMap<String, Arc<AtomicBool>>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

/// RAII guard that removes a `game_id` entry from `ACTIVE_MOVES` on drop.
struct ActiveMoveGuard {
    key: String,
}

impl ActiveMoveGuard {
    fn register(game_id: &str) -> Result<(Self, Arc<AtomicBool>), String> {
        let key = game_id.trim().to_ascii_lowercase();
        let mut map = ACTIVE_MOVES
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if map.contains_key(&key) {
            return Err(format!(
                "A move operation is already in progress for '{game_id}'."
            ));
        }
        let flag = Arc::new(AtomicBool::new(false));
        map.insert(key.clone(), Arc::clone(&flag));
        Ok((Self { key }, flag))
    }
}

impl Drop for ActiveMoveGuard {
    fn drop(&mut self) {
        let mut map = ACTIVE_MOVES
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        map.remove(&self.key);
    }
}

/// Signals an active move operation for `game_id` to cancel cooperatively.
pub fn cancel_move(game_id: &str) -> Result<(), String> {
    let key = game_id.trim().to_ascii_lowercase();
    if key.is_empty() {
        return Err("Game ID cannot be empty.".to_string());
    }
    let map = ACTIVE_MOVES
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    if let Some(flag) = map.get(&key) {
        flag.store(true, Ordering::SeqCst);
    }
    Ok(())
}

/// Summary of a completed directory transfer before config update / source cleanup.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TransferStats {
    pub bytes_moved: u64,
    pub files_moved: u64,
    pub used_instant_rename: bool,
}

/// Counts regular files and total bytes inside `source_dir` without following symlinks.
pub fn scan_directory_totals(source_dir: &Path) -> Result<(u64, u64), String> {
    let mut total_files: u64 = 0;
    let mut total_bytes: u64 = 0;

    for entry in WalkDir::new(source_dir).follow_links(false) {
        let entry = entry.map_err(|e| format!("Failed to scan source directory: {e}"))?;
        if entry.file_type().is_file() {
            let meta = entry
                .metadata()
                .map_err(|e| format!("Failed to read file metadata: {e}"))?;
            total_files = total_files.saturating_add(1);
            total_bytes = total_bytes.saturating_add(meta.len());
        }
    }

    Ok((total_files, total_bytes))
}

/// Transfers `source_dir` to `dest_dir` via instant rename (when `same_volume` is true)
/// or verified 256 KB streaming copy with cancellation and partial-destination rollback.
///
/// Note: For cross-volume copies, this function does NOT delete `source_dir`; the caller
/// must update configuration first and only then delete `source_dir`.
pub fn transfer_directory_with_progress<F>(
    source_dir: &Path,
    dest_dir: &Path,
    same_volume: bool,
    total_files: u64,
    total_bytes: u64,
    cancel_flag: &AtomicBool,
    mut on_progress: F,
) -> Result<TransferStats, String>
where
    F: FnMut(&str, u64, u64, u64, u64),
{
    if cancel_flag.load(Ordering::SeqCst) {
        return Err("Move operation was cancelled.".to_string());
    }

    if let Some(parent) = dest_dir.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create destination parent directory: {e}"))?;
    }

    // Fast path: same volume instant rename.
    if same_volume && fs::rename(source_dir, dest_dir).is_ok() {
        on_progress("copying", total_bytes, total_bytes, total_files, total_files);
        return Ok(TransferStats {
            bytes_moved: total_bytes,
            files_moved: total_files,
            used_instant_rename: true,
        });
    }

    // Cross-volume (or rename fallback): streaming copy with 256 KB buffer.
    on_progress("copying", 0, total_bytes, 0, total_files);

    let copy_result = (|| -> Result<(u64, u64), String> {
        fs::create_dir_all(dest_dir)
            .map_err(|e| format!("Failed to create destination directory: {e}"))?;

        let mut buffer = vec![0_u8; COPY_BUFFER_SIZE];
        let mut copied_bytes: u64 = 0;
        let mut copied_files: u64 = 0;
        let mut last_emit = Instant::now();
        let throttle = Duration::from_millis(PROGRESS_THROTTLE_MS);

        for entry in WalkDir::new(source_dir).follow_links(false) {
            if cancel_flag.load(Ordering::Relaxed) {
                return Err("Move operation was cancelled.".to_string());
            }

            let entry = entry.map_err(|e| format!("Error reading source tree: {e}"))?;
            let src_path = entry.path();
            let rel = src_path
                .strip_prefix(source_dir)
                .map_err(|e| format!("Failed to compute relative path: {e}"))?;

            if rel.as_os_str().is_empty() {
                continue;
            }

            let dst_path = dest_dir.join(rel);
            let file_type = entry.file_type();

            // Never follow or recreate symlinks pointing outside the game folder.
            if file_type.is_symlink() {
                continue;
            }

            if file_type.is_dir() {
                fs::create_dir_all(&dst_path)
                    .map_err(|e| format!("Failed to create directory '{}': {e}", dst_path.display()))?;
                continue;
            }

            if file_type.is_file() {
                if let Some(parent) = dst_path.parent() {
                    fs::create_dir_all(parent).map_err(|e| {
                        format!("Failed to create parent directory '{}': {e}", parent.display())
                    })?;
                }

                let mut src_file = File::open(src_path)
                    .map_err(|e| format!("Failed to open '{}': {e}", src_path.display()))?;
                let mut dst_file = File::create(&dst_path)
                    .map_err(|e| format!("Failed to create '{}': {e}", dst_path.display()))?;

                loop {
                    if cancel_flag.load(Ordering::Relaxed) {
                        drop(dst_file);
                        return Err("Move operation was cancelled.".to_string());
                    }

                    let bytes_read = src_file
                        .read(&mut buffer)
                        .map_err(|e| format!("Failed to read '{}': {e}", src_path.display()))?;
                    if bytes_read == 0 {
                        break;
                    }

                    dst_file
                        .write_all(&buffer[..bytes_read])
                        .map_err(|e| format!("Failed to write '{}': {e}", dst_path.display()))?;

                    copied_bytes = copied_bytes.saturating_add(bytes_read as u64);

                    if last_emit.elapsed() >= throttle {
                        on_progress(
                            "copying",
                            copied_bytes,
                            total_bytes,
                            copied_files,
                            total_files,
                        );
                        last_emit = Instant::now();
                    }
                }

                copied_files = copied_files.saturating_add(1);
                if last_emit.elapsed() >= throttle {
                    on_progress(
                        "copying",
                        copied_bytes,
                        total_bytes,
                        copied_files,
                        total_files,
                    );
                    last_emit = Instant::now();
                }
            }
        }

        // Strict post-copy integrity check.
        if copied_files != total_files || copied_bytes != total_bytes {
            return Err(format!(
                "Copy verification mismatch: expected {total_files} files ({total_bytes} bytes), copied {copied_files} files ({copied_bytes} bytes)."
            ));
        }

        on_progress(
            "copying",
            copied_bytes,
            total_bytes,
            copied_files,
            total_files,
        );

        Ok((copied_bytes, copied_files))
    })();

    match copy_result {
        Ok((bytes_moved, files_moved)) => Ok(TransferStats {
            bytes_moved,
            files_moved,
            used_instant_rename: false,
        }),
        Err(err) => {
            // Roll back partial destination so original source remains 100% untouched.
            if dest_dir.exists() {
                let _ = fs::remove_dir_all(dest_dir);
            }
            Err(err)
        }
    }
}

fn emit_progress(
    app: &AppHandle,
    game_id: &str,
    phase: &str,
    copied_bytes: u64,
    total_bytes: u64,
    copied_files: u64,
    total_files: u64,
) {
    let percent = copied_bytes
        .saturating_mul(100)
        .checked_div(total_bytes)
        .map_or(if phase == "completed" { 100 } else { 0 }, |p| p.min(100) as u8);

    let payload = StorageMoveProgressEvent {
        game_id: game_id.to_string(),
        phase: phase.to_string(),
        copied_bytes,
        total_bytes,
        copied_files,
        total_files,
        percent,
    };
    let _ = app.emit(MOVE_PROGRESS_EVENT, payload);
}

/// Relocates a library game's installation directory to `target_mount_point`.
///
/// Must be called inside `tokio::task::spawn_blocking`.
pub fn move_game_to_disk_blocking(
    app: AppHandle,
    game_id: String,
    target_mount_point: String,
    target_subdir: Option<String>,
) -> Result<MoveGameResult, String> {
    let trimmed_id = game_id.trim();
    if trimmed_id.is_empty() {
        return Err("Game ID cannot be empty.".to_string());
    }

    let (_guard, cancel_flag) = ActiveMoveGuard::register(trimmed_id)?;

    let library = crate::config::load_library();
    let game = library
        .games
        .iter()
        .find(|g| g.id.eq_ignore_ascii_case(trimmed_id))
        .ok_or_else(|| format!("Game not found in library: '{trimmed_id}'"))?;

    let canonical_game_id = game.id.clone();

    let exe_raw = game
        .launch_executable_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Game has no configured launch executable.".to_string())?;
    let exe_path = Path::new(exe_raw);
    if !exe_path.is_file() {
        return Err(format!(
            "Configured launch executable does not exist: '{exe_raw}'"
        ));
    }

    let canon_exe = fs::canonicalize(exe_path)
        .map(|p| safety::strip_extended_prefix(&p))
        .map_err(|e| format!("Failed to resolve launch executable path: {e}"))?;

    let candidate_source = safety::resolve_game_install_dir(&canon_exe)
        .ok_or_else(|| "Could not determine game install directory.".to_string())?;
    let canon_source = safety::validate_movable_source_dir(&candidate_source)?;

    let rel_exe = canon_exe
        .strip_prefix(&canon_source)
        .map_err(|_| "Launch executable is not inside the resolved install directory.".to_string())?
        .to_path_buf();

    if safety::is_game_executable_running(&canon_exe, game.executable_names.as_deref()) {
        return Err(format!(
            "Cannot move '{}' while the game is running. Please close it first.",
            canonical_game_id
        ));
    }

    // Resolve target mounted drive.
    let disks = Disks::new_with_refreshed_list();
    let target_mount_key = safety::comparable_path_key(Path::new(target_mount_point.trim()));
    let target_disk = disks
        .iter()
        .find(|d| safety::comparable_path_key(d.mount_point()) == target_mount_key)
        .ok_or_else(|| format!("Target drive '{}' is not mounted.", target_mount_point))?;

    let target_available = target_disk.available_space();
    let target_root = target_disk.mount_point().to_path_buf();

    // Determine source mount point to detect same-volume moves.
    let source_mount_key = disks
        .iter()
        .filter(|d| {
            let mk = safety::comparable_path_key(d.mount_point());
            let sk = safety::comparable_path_key(&canon_source);
            if mk == "/" {
                sk.starts_with('/')
            } else {
                sk == mk || sk.strip_prefix(&mk).is_some_and(|r| r.starts_with('/'))
            }
        })
        .max_by_key(|d| safety::comparable_path_key(d.mount_point()).len())
        .map(|d| safety::comparable_path_key(d.mount_point()));

    let same_volume = source_mount_key.as_deref() == Some(target_mount_key.as_str());

    let subdir = match target_subdir
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(custom) => safety::sanitize_subdir_name(custom)?,
        None => DEFAULT_TARGET_SUBDIR.to_string(),
    };

    let source_folder_name = canon_source
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "Could not determine source folder name.".to_string())?;
    let safe_folder_name = safety::sanitize_subdir_name(source_folder_name)?;

    let dest_dir: PathBuf = target_root.join(&subdir).join(&safe_folder_name);
    safety::validate_move_target(&canon_source, &dest_dir)?;

    emit_progress(&app, &canonical_game_id, "verifying", 0, 0, 0, 0);

    let (total_files, total_bytes) = scan_directory_totals(&canon_source)?;
    if !same_volume {
        if let Err(err) = safety::check_available_space(target_available, total_bytes) {
            emit_progress(&app, &canonical_game_id, "failed", 0, total_bytes, 0, total_files);
            return Err(err);
        }
    }

    let transfer = transfer_directory_with_progress(
        &canon_source,
        &dest_dir,
        same_volume,
        total_files,
        total_bytes,
        &cancel_flag,
        |phase, copied_b, total_b, copied_f, total_f| {
            emit_progress(
                &app,
                &canonical_game_id,
                phase,
                copied_b,
                total_b,
                copied_f,
                total_f,
            );
        },
    );

    let stats = match transfer {
        Ok(s) => s,
        Err(err) => {
            let phase = if cancel_flag.load(Ordering::SeqCst) {
                "cancelled"
            } else {
                "failed"
            };
            emit_progress(&app, &canonical_game_id, phase, 0, total_bytes, 0, total_files);
            return Err(err);
        }
    };

    let new_exe_path = dest_dir.join(&rel_exe);
    if !new_exe_path.is_file() {
        // Roll back if the expected executable is missing at destination.
        if stats.used_instant_rename {
            let _ = fs::rename(&dest_dir, &canon_source);
        } else {
            let _ = fs::remove_dir_all(&dest_dir);
        }
        emit_progress(&app, &canonical_game_id, "failed", 0, total_bytes, 0, total_files);
        return Err("Verification failed: launch executable missing at destination.".to_string());
    }

    // Update SaveCloud's library configuration BEFORE deleting source.
    emit_progress(
        &app,
        &canonical_game_id,
        "updating_config",
        stats.bytes_moved,
        total_bytes,
        stats.files_moved,
        total_files,
    );

    let new_exe_str = new_exe_path.to_string_lossy().to_string();
    let config_update = (|| -> Result<(), String> {
        let mut updated_library = crate::config::load_library();
        let entry = updated_library
            .games
            .iter_mut()
            .find(|g| g.id.eq_ignore_ascii_case(&canonical_game_id))
            .ok_or_else(|| format!("Game '{}' disappeared from library.", canonical_game_id))?;
        entry.launch_executable_path = Some(new_exe_str.clone());
        crate::config::save_library(&updated_library)
    })();

    if let Err(err) = config_update {
        // Roll back destination so the original game stays untouched.
        if stats.used_instant_rename {
            let _ = fs::rename(&dest_dir, &canon_source);
        } else {
            let _ = fs::remove_dir_all(&dest_dir);
        }
        emit_progress(&app, &canonical_game_id, "failed", 0, total_bytes, 0, total_files);
        return Err(format!("Failed to update game library configuration: {err}"));
    }

    // ONLY NOW delete the original source directory (for cross-volume copies).
    if !stats.used_instant_rename {
        emit_progress(
            &app,
            &canonical_game_id,
            "cleaning_source",
            stats.bytes_moved,
            total_bytes,
            stats.files_moved,
            total_files,
        );

        if let Err(err) = fs::remove_dir_all(&canon_source) {
            log::warn!(
                "[StorageManager] Game '{}' moved to '{}', but failed to clean old source '{}': {}",
                canonical_game_id,
                dest_dir.display(),
                canon_source.display(),
                err
            );
        }
    }

    emit_progress(
        &app,
        &canonical_game_id,
        "completed",
        stats.bytes_moved,
        total_bytes,
        stats.files_moved,
        total_files,
    );

    Ok(MoveGameResult {
        game_id: canonical_game_id,
        new_install_dir: dest_dir.to_string_lossy().to_string(),
        new_launch_executable_path: new_exe_str,
        bytes_moved: stats.bytes_moved,
        files_moved: stats.files_moved,
        used_instant_rename: stats.used_instant_rename,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn cross_dir_copy_verifies_files_and_bytes() {
        let tmp = tempdir().expect("tempdir");
        let src = tmp.path().join("SourceGames").join("HollowKnight");
        let dst = tmp.path().join("TargetGames").join("HollowKnight");
        fs::create_dir_all(src.join("data")).expect("create src");

        let exe_bytes = vec![0x42_u8; 300_000]; // > 256 KB buffer to exercise multiple chunks
        let data_bytes = b"savecloud-test-asset".to_vec();
        fs::write(src.join("hollow_knight.exe"), &exe_bytes).expect("write exe");
        fs::write(src.join("data").join("level.pak"), &data_bytes).expect("write data");

        let (total_files, total_bytes) = scan_directory_totals(&src).expect("scan totals");
        assert_eq!(total_files, 2);
        assert_eq!(total_bytes, (exe_bytes.len() + data_bytes.len()) as u64);

        let cancel_flag = AtomicBool::new(false);
        let mut saw_copying = false;

        let stats = transfer_directory_with_progress(
            &src,
            &dst,
            false,
            total_files,
            total_bytes,
            &cancel_flag,
            |phase, _, _, _, _| {
                if phase == "copying" {
                    saw_copying = true;
                }
            },
        )
        .expect("transfer succeeded");

        assert!(saw_copying);
        assert!(!stats.used_instant_rename);
        assert_eq!(stats.files_moved, 2);
        assert_eq!(stats.bytes_moved, total_bytes);
        assert_eq!(
            fs::read(dst.join("hollow_knight.exe")).expect("read dst exe"),
            exe_bytes
        );
        assert_eq!(
            fs::read(dst.join("data").join("level.pak")).expect("read dst data"),
            data_bytes
        );
        // Source remains intact until caller updates config and cleans it.
        assert!(src.join("hollow_knight.exe").is_file());
    }

    #[test]
    fn rollback_deletes_partial_destination_on_cancellation() {
        let tmp = tempdir().expect("tempdir");
        let src = tmp.path().join("SourceGames").join("Celeste");
        let dst = tmp.path().join("TargetGames").join("Celeste");
        fs::create_dir_all(&src).expect("create src");

        let payload = vec![0xAB_u8; 512 * 1024];
        fs::write(src.join("celeste.exe"), &payload).expect("write exe");

        let (total_files, total_bytes) = scan_directory_totals(&src).expect("scan totals");
        let cancel_flag = AtomicBool::new(true);

        let result = transfer_directory_with_progress(
            &src,
            &dst,
            false,
            total_files,
            total_bytes,
            &cancel_flag,
            |_, _, _, _, _| {},
        );

        assert!(result.is_err());
        assert!(!dst.exists(), "partial destination should be removed on cancel");
        assert!(
            src.join("celeste.exe").is_file(),
            "original source must remain untouched"
        );
    }

    #[test]
    fn same_volume_uses_instant_rename() {
        let tmp = tempdir().expect("tempdir");
        let src = tmp.path().join("GamesA").join("Stardew");
        let dst = tmp.path().join("GamesB").join("Stardew");
        fs::create_dir_all(&src).expect("create src");
        fs::write(src.join("stardew.exe"), b"binary").expect("write exe");

        let (total_files, total_bytes) = scan_directory_totals(&src).expect("scan totals");
        let cancel_flag = AtomicBool::new(false);

        let stats = transfer_directory_with_progress(
            &src,
            &dst,
            true,
            total_files,
            total_bytes,
            &cancel_flag,
            |_, _, _, _, _| {},
        )
        .expect("instant rename succeeded");

        assert!(stats.used_instant_rename);
        assert!(dst.join("stardew.exe").is_file());
        assert!(!src.exists());
    }
}
