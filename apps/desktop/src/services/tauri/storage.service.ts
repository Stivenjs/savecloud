import { invoke } from "@services/tauri/invoke";

export const STORAGE_MOVE_PROGRESS_EVENT = "storage-move-progress" as const;

export interface StorageDriveInfo {
  mountPoint: string;
  name: string;
  totalSpace: number;
  availableSpace: number;
  usedSpace: number;
  gamesSpace: number;
  backupsSpace: number;
  otherSpace: number;
  isRemovable: boolean;
  gameCount: number;
}

export interface StorageGameItem {
  gameId: string;
  displayName: string;
  steamAppId: string | null;
  imageUrl: string | null;
  installDir: string | null;
  launchExecutablePath: string | null;
  mountPoint: string | null;
  installSizeBytes: number;
  backupsSizeBytes: number;
  backupCount: number;
  canMove: boolean;
  moveBlockedReason: string | null;
}

export interface StorageOverview {
  drives: StorageDriveInfo[];
  games: StorageGameItem[];
  totalGamesBytes: number;
  totalBackupsBytes: number;
  cacheBytes: number;
}

export interface MoveGameToDiskParams {
  gameId: string;
  targetMountPoint: string;
  targetSubdir?: string;
}

export interface MoveGameResult {
  gameId: string;
  newInstallDir: string;
  newLaunchExecutablePath: string;
  bytesMoved: number;
  filesMoved: number;
  usedInstantRename: boolean;
}

export interface CleanupBackupsResult {
  gameId: string;
  removedCount: number;
  freedBytes: number;
}

export type StorageCleanupBackupsResult = CleanupBackupsResult;

export type StorageMovePhase =
  | "verifying"
  | "copying"
  | "updating_config"
  | "cleaning_source"
  | "completed"
  | "cancelled"
  | "failed";

export interface StorageMoveProgressEvent {
  gameId: string;
  phase: StorageMovePhase;
  copiedBytes: number;
  totalBytes: number;
  copiedFiles: number;
  totalFiles: number;
  percent: number;
}

export async function getStorageOverview(): Promise<StorageOverview> {
  return invoke<StorageOverview>("get_storage_overview");
}

export async function moveGameToDisk(params: MoveGameToDiskParams): Promise<MoveGameResult> {
  return invoke<MoveGameResult>("move_game_to_disk", { ...params });
}

export async function cancelGameMove(gameId: string): Promise<void> {
  await invoke<void>("cancel_game_move", { gameId });
}

export async function cleanupGameBackups(gameId: string, keepLatest?: number): Promise<CleanupBackupsResult> {
  return invoke<CleanupBackupsResult>("cleanup_game_backups", { gameId, keepLatest });
}

export async function cleanupAppCache(): Promise<number> {
  return invoke<number>("cleanup_app_cache");
}
