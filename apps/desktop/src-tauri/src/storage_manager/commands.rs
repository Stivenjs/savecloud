//! Tauri IPC command handlers for the Visual Storage Manager.

use tauri::AppHandle;

use super::cleanup;
use super::inventory;
use super::models::{CleanupBackupsResult, MoveGameResult, StorageOverview};
use super::mover;

/// Scans mounted drives, library game sizes, local backups, and regenerable cache.
///
/// Runs filesystem traversal inside `tokio::task::spawn_blocking` to keep the
/// async runtime and UI responsive.
#[tauri::command]
pub async fn get_storage_overview() -> Result<StorageOverview, String> {
    tokio::task::spawn_blocking(inventory::collect_storage_overview)
        .await
        .map_err(|e| format!("Storage overview task failed: {e}"))?
}

/// Moves a configured game's installation directory to `target_mount_point`,
/// emitting `"storage-move-progress"` events during execution.
#[tauri::command]
pub async fn move_game_to_disk(
    app: AppHandle,
    game_id: String,
    target_mount_point: String,
    target_subdir: Option<String>,
) -> Result<MoveGameResult, String> {
    tokio::task::spawn_blocking(move || {
        mover::move_game_to_disk_blocking(app, game_id, target_mount_point, target_subdir)
    })
    .await
    .map_err(|e| format!("Game move task failed: {e}"))?
}

/// Requests cooperative cancellation of an active game move operation.
#[tauri::command]
pub fn cancel_game_move(game_id: String) -> Result<(), String> {
    mover::cancel_move(&game_id)
}

/// Removes old local save backups for a game, always keeping at least one latest copy.
#[tauri::command]
pub async fn cleanup_game_backups(
    game_id: String,
    keep_latest: Option<usize>,
) -> Result<CleanupBackupsResult, String> {
    tokio::task::spawn_blocking(move || cleanup::cleanup_game_backups(&game_id, keep_latest))
        .await
        .map_err(|e| format!("Backup cleanup task failed: {e}"))?
}

/// Removes regenerable cache files inside SaveCloud's cache directory and returns freed bytes.
#[tauri::command]
pub async fn cleanup_app_cache() -> Result<u64, String> {
    tokio::task::spawn_blocking(cleanup::cleanup_app_cache)
        .await
        .map_err(|e| format!("Cache cleanup task failed: {e}"))?
}
