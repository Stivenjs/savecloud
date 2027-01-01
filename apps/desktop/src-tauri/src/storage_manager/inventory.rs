//! Disk, game library, backup, and cache storage inventory scanner.
//!
//! Designed to execute inside `tokio::task::spawn_blocking` so filesystem
//! traversal never blocks the async runtime or UI thread.

use std::collections::HashSet;
use std::fs;
use std::path::Path;
use sysinfo::Disks;
use walkdir::WalkDir;

use super::cleanup::measure_app_cache_bytes;
use super::models::{StorageDriveInfo, StorageGameItem, StorageOverview};
use super::safety;

/// Computes the total byte size of regular files in `dir` without following symlinks.
pub fn dir_size_no_symlinks(dir: &Path) -> u64 {
    let mut total: u64 = 0;
    for entry in WalkDir::new(dir).follow_links(false).into_iter().flatten() {
        if entry.file_type().is_file() {
            if let Ok(meta) = entry.metadata() {
                total = total.saturating_add(meta.len());
            }
        }
    }
    total
}

/// Finds the index of the mounted drive whose mount point is the longest matching
/// prefix for `path`.
pub fn find_best_mount_index(path: &Path, drives: &[StorageDriveInfo]) -> Option<usize> {
    let path_key = safety::comparable_path_key(path);
    let mut best: Option<(usize, usize)> = None;

    for (idx, drive) in drives.iter().enumerate() {
        let mount_key = safety::comparable_path_key(Path::new(&drive.mount_point));
        let matches = if mount_key == "/" {
            path_key.starts_with('/')
        } else {
            path_key == mount_key
                || path_key
                    .strip_prefix(&mount_key)
                    .is_some_and(|rest| rest.starts_with('/'))
        };

        if matches {
            let len = mount_key.len();
            if best.is_none_or(|(_, best_len)| len > best_len) {
                best = Some((idx, len));
            }
        }
    }

    best.map(|(idx, _)| idx)
}

/// Scans all mounted drives, library games, local game backups, and app cache.
pub fn collect_storage_overview() -> Result<StorageOverview, String> {
    let disks = Disks::new_with_refreshed_list();
    let mut seen_mounts: HashSet<String> = HashSet::new();
    let mut drives: Vec<StorageDriveInfo> = Vec::new();

    for disk in &disks {
        let mount_point = disk.mount_point().to_string_lossy().to_string();
        let mount_key = safety::comparable_path_key(disk.mount_point());
        if !seen_mounts.insert(mount_key) {
            continue;
        }
        let total_space = disk.total_space();
        let available_space = disk.available_space();
        let used_space = total_space.saturating_sub(available_space);

        drives.push(StorageDriveInfo {
            mount_point,
            name: disk.name().to_string_lossy().to_string(),
            total_space,
            available_space,
            used_space,
            games_space: 0,
            backups_space: 0,
            other_space: 0,
            is_removable: disk.is_removable(),
            game_count: 0,
        });
    }

    let library = crate::config::load_library();
    let backups_root = crate::config::config_dir().map(|d| d.join("backups"));
    let backups_drive_idx = backups_root
        .as_deref()
        .and_then(|root| find_best_mount_index(root, &drives));

    let mut games: Vec<StorageGameItem> = Vec::with_capacity(library.games.len());
    let mut total_games_bytes: u64 = 0;
    let mut total_backups_bytes: u64 = 0;

    for game in library.games {
        let launch_exe = game
            .launch_executable_path
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);

        let (install_dir_str, mount_point, install_size_bytes, can_move, move_blocked_reason) =
            match launch_exe.as_deref() {
                None => (
                    None,
                    None,
                    0,
                    false,
                    Some("No launch executable configured for this game.".to_string()),
                ),
                Some(exe_str) => {
                    let exe_path = Path::new(exe_str);
                    if !exe_path.is_file() {
                        (
                            exe_path
                                .parent()
                                .map(|p| p.to_string_lossy().to_string()),
                            None,
                            0,
                            false,
                            Some("Configured launch executable does not exist on disk.".to_string()),
                        )
                    } else if let Some(candidate_dir) = safety::resolve_game_install_dir(exe_path) {
                        match safety::validate_movable_source_dir(&candidate_dir) {
                            Ok(canon_dir) => {
                                let size = dir_size_no_symlinks(&canon_dir);
                                let drive_idx = find_best_mount_index(&canon_dir, &drives);
                                let mp = drive_idx.map(|i| {
                                    drives[i].games_space =
                                        drives[i].games_space.saturating_add(size);
                                    drives[i].game_count = drives[i].game_count.saturating_add(1);
                                    drives[i].mount_point.clone()
                                });
                                total_games_bytes = total_games_bytes.saturating_add(size);
                                (
                                    Some(canon_dir.to_string_lossy().to_string()),
                                    mp,
                                    size,
                                    true,
                                    None,
                                )
                            }
                            Err(reason) => {
                                let mp = find_best_mount_index(&candidate_dir, &drives)
                                    .map(|i| drives[i].mount_point.clone());
                                (
                                    Some(candidate_dir.to_string_lossy().to_string()),
                                    mp,
                                    0,
                                    false,
                                    Some(reason),
                                )
                            }
                        }
                    } else {
                        (
                            None,
                            None,
                            0,
                            false,
                            Some("Could not determine install directory from executable.".to_string()),
                        )
                    }
                }
            };

        let (backups_size_bytes, backup_count) = backups_root
            .as_deref()
            .map(|root| measure_game_backups(root, &game.id))
            .unwrap_or((0, 0));

        total_backups_bytes = total_backups_bytes.saturating_add(backups_size_bytes);
        if let Some(idx) = backups_drive_idx {
            drives[idx].backups_space = drives[idx]
                .backups_space
                .saturating_add(backups_size_bytes);
        }

        games.push(StorageGameItem {
            game_id: game.id.clone(),
            display_name: game.id,
            steam_app_id: game.steam_app_id,
            image_url: game.image_url,
            install_dir: install_dir_str,
            launch_executable_path: launch_exe,
            mount_point,
            install_size_bytes,
            backups_size_bytes,
            backup_count,
            can_move,
            move_blocked_reason,
        });
    }

    for drive in &mut drives {
        let tracked = drive.games_space.saturating_add(drive.backups_space);
        drive.other_space = drive.used_space.saturating_sub(tracked);
    }

    games.sort_by(|a, b| {
        b.install_size_bytes
            .cmp(&a.install_size_bytes)
            .then_with(|| b.backups_size_bytes.cmp(&a.backups_size_bytes))
            .then_with(|| a.game_id.to_lowercase().cmp(&b.game_id.to_lowercase()))
    });

    let cache_bytes = measure_app_cache_bytes();

    Ok(StorageOverview {
        drives,
        games,
        total_games_bytes,
        total_backups_bytes,
        cache_bytes,
    })
}

/// Counts local backup folders and total bytes for a single game without following symlinks.
fn measure_game_backups(backups_root: &Path, game_id: &str) -> (u64, u32) {
    let game_dir = backups_root.join(game_id);
    let Ok(canon_game_dir) = safety::validate_path_inside_root(backups_root, &game_dir) else {
        return (0, 0);
    };
    if !canon_game_dir.is_dir() {
        return (0, 0);
    }

    let Ok(entries) = fs::read_dir(&canon_game_dir) else {
        return (0, 0);
    };

    let mut total_bytes: u64 = 0;
    let mut count: u32 = 0;

    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.file_type().is_symlink() || !meta.is_dir() {
            continue;
        }
        count = count.saturating_add(1);
        total_bytes = total_bytes.saturating_add(dir_size_no_symlinks(&path));
    }

    (total_bytes, count)
}
