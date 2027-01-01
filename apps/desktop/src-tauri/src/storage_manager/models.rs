//! DTOs for the Visual Storage Manager IPC commands and progress events.

use serde::{Deserialize, Serialize};

/// Complete snapshot of mounted drives, library games, backups, and cache usage.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageOverview {
    pub drives: Vec<StorageDriveInfo>,
    pub games: Vec<StorageGameItem>,
    pub total_games_bytes: u64,
    pub total_backups_bytes: u64,
    pub cache_bytes: u64,
}

/// Space breakdown for a single mounted drive or volume.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageDriveInfo {
    pub mount_point: String,
    pub name: String,
    pub total_space: u64,
    pub available_space: u64,
    pub used_space: u64,
    pub games_space: u64,
    pub backups_space: u64,
    pub other_space: u64,
    pub is_removable: bool,
    pub game_count: u32,
}

/// Storage metrics and move eligibility for a configured library game.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageGameItem {
    pub game_id: String,
    pub display_name: String,
    pub steam_app_id: Option<String>,
    pub image_url: Option<String>,
    pub install_dir: Option<String>,
    pub launch_executable_path: Option<String>,
    pub mount_point: Option<String>,
    pub install_size_bytes: u64,
    pub backups_size_bytes: u64,
    pub backup_count: u32,
    pub can_move: bool,
    pub move_blocked_reason: Option<String>,
}

/// Summary returned after successfully relocating a game to another disk/folder.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveGameResult {
    pub game_id: String,
    pub new_install_dir: String,
    pub new_launch_executable_path: String,
    pub bytes_moved: u64,
    pub files_moved: u64,
    pub used_instant_rename: bool,
}

/// Progress event payload emitted on `"storage-move-progress"`.
///
/// `phase` is one of:
/// `"verifying" | "copying" | "updating_config" | "cleaning_source" | "completed" | "cancelled" | "failed"`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageMoveProgressEvent {
    pub game_id: String,
    pub phase: String,
    pub copied_bytes: u64,
    pub total_bytes: u64,
    pub copied_files: u64,
    pub total_files: u64,
    pub percent: u8,
}

/// Result returned after pruning old local save backups for a game.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupBackupsResult {
    pub game_id: String,
    pub removed_count: u32,
    pub freed_bytes: u64,
}
