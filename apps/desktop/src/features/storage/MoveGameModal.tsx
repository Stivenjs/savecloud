import { useEffect, useMemo, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { Button, Modal, Spinner } from "@heroui/react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowsLeftRight, CheckCircle, FolderOpen, HardDrive, Warning } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { PlayingGameThumbnail } from "@features/games/PlayingGameThumbnail";
import { CONFIG_QUERY_KEY } from "@hooks/useConfig";
import { LIBRARY_QUERY_KEY } from "@hooks/useLibrary";
import {
  cancelGameMove,
  moveGameToDisk,
  STORAGE_MOVE_PROGRESS_EVENT,
  type StorageDriveInfo,
  type StorageGameItem,
  type StorageMovePhase,
  type StorageMoveProgressEvent,
} from "@services/tauri";
import { formatBytes } from "@utils/format";
import { getUnknownErrorMessage } from "@utils/errorMessage";
import { toastError, toastInfo, toastSuccess } from "@utils/toast";

export const STORAGE_OVERVIEW_QUERY_KEY = ["storage-overview"] as const;

const SPACE_SAFETY_MULTIPLIER = 1.05;

interface MoveGameModalProps {
  game: StorageGameItem | null;
  drives: StorageDriveInfo[];
  onClose: () => void;
}

function getPhaseTranslationKey(phase: StorageMovePhase): string {
  switch (phase) {
    case "verifying":
      return "storage.moveModal.phases.verifying";
    case "copying":
      return "storage.moveModal.phases.copying";
    case "updating_config":
      return "storage.moveModal.phases.updatingConfig";
    case "cleaning_source":
      return "storage.moveModal.phases.cleaningSource";
    case "completed":
      return "storage.moveModal.phases.completed";
    case "cancelled":
      return "storage.moveModal.phases.cancelled";
    case "failed":
      return "storage.moveModal.phases.failed";
  }
}

export function MoveGameModal({ game, drives, onClose }: MoveGameModalProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const [selectedMountPoint, setSelectedMountPoint] = useState<string | null>(null);
  const [targetSubdir, setTargetSubdir] = useState("");
  const [isMoving, setIsMoving] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [progress, setProgress] = useState<StorageMoveProgressEvent | null>(null);

  const isOpen = game !== null;
  const requiredSpaceBytes = game ? Math.ceil(game.installSizeBytes * SPACE_SAFETY_MULTIPLIER) : 0;

  const candidateDrives = useMemo(() => {
    if (!game) return [];
    const currentMount = game.mountPoint?.toLowerCase() ?? null;
    return drives.filter((drive) => drive.mountPoint.toLowerCase() !== currentMount);
  }, [drives, game]);

  const effectiveSelectedMountPoint = useMemo(() => {
    if (!game) return null;
    if (selectedMountPoint) {
      const stillValid = candidateDrives.find(
        (d) => d.mountPoint === selectedMountPoint && d.availableSpace >= requiredSpaceBytes
      );
      if (stillValid) return stillValid.mountPoint;
    }
    const firstFitting = candidateDrives.find((d) => d.availableSpace >= requiredSpaceBytes);
    return firstFitting?.mountPoint ?? null;
  }, [candidateDrives, game, requiredSpaceBytes, selectedMountPoint]);

  useEffect(() => {
    if (!game) return;
    let active = true;
    let unlistenFn: (() => void) | undefined;

    void listen<StorageMoveProgressEvent>(STORAGE_MOVE_PROGRESS_EVENT, (event) => {
      if (!active) return;
      if (event.payload.gameId !== game.gameId) return;
      setProgress(event.payload);
    }).then((unlisten) => {
      if (!active) {
        unlisten();
      } else {
        unlistenFn = unlisten;
      }
    });

    return () => {
      active = false;
      unlistenFn?.();
    };
  }, [game]);

  const resetAndClose = () => {
    setSelectedMountPoint(null);
    setTargetSubdir("");
    setProgress(null);
    setIsMoving(false);
    setIsCancelling(false);
    onClose();
  };

  const handleStartMove = async () => {
    if (!game || !effectiveSelectedMountPoint || isMoving) return;

    setIsMoving(true);
    setIsCancelling(false);
    setProgress({
      gameId: game.gameId,
      phase: "verifying",
      copiedBytes: 0,
      totalBytes: game.installSizeBytes,
      copiedFiles: 0,
      totalFiles: 0,
      percent: 0,
    });

    try {
      const trimmedSubdir = targetSubdir.trim();
      const result = await moveGameToDisk({
        gameId: game.gameId,
        targetMountPoint: effectiveSelectedMountPoint,
        ...(trimmedSubdir ? { targetSubdir: trimmedSubdir } : {}),
      });

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: STORAGE_OVERVIEW_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: CONFIG_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: LIBRARY_QUERY_KEY }),
      ]);

      toastSuccess(
        t("storage.toast.moveSuccessTitle"),
        result.usedInstantRename
          ? t("storage.toast.moveSuccessInstantDesc", {
              game: game.displayName,
              path: result.newInstallDir,
            })
          : t("storage.toast.moveSuccessDesc", {
              game: game.displayName,
              size: formatBytes(result.bytesMoved),
              path: result.newInstallDir,
            })
      );

      resetAndClose();
    } catch (error) {
      const message = getUnknownErrorMessage(error, t("storage.toast.moveErrorFallback"));
      const lower = message.toLowerCase();
      if (lower.includes("cancel")) {
        toastInfo(
          t("storage.toast.moveCancelledTitle"),
          t("storage.toast.moveCancelledDesc", { game: game.displayName })
        );
      } else {
        toastError(t("storage.toast.moveErrorTitle"), message);
      }
      setIsMoving(false);
      setIsCancelling(false);
    }
  };

  const handleCancelMove = async () => {
    if (!game || !isMoving || isCancelling) return;
    setIsCancelling(true);
    try {
      await cancelGameMove(game.gameId);
    } catch (error) {
      toastError(t("storage.toast.cancelErrorTitle"), getUnknownErrorMessage(error));
      setIsCancelling(false);
    }
  };

  const progressPercent = progress ? Math.min(100, Math.max(0, progress.percent)) : 0;

  return (
    <Modal.Backdrop
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open && !isMoving) {
          resetAndClose();
        }
      }}
      variant="blur">
      <Modal.Container placement="center" size="lg">
        <Modal.Dialog className="bg-content1 sc-overlay-elevated">
          {!isMoving ? <Modal.CloseTrigger /> : null}
          <Modal.Header className="flex flex-row items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-content2 text-foreground">
              <ArrowsLeftRight size={18} weight="light" />
            </div>
            <div className="min-w-0">
              <Modal.Heading>{t("storage.moveModal.title")}</Modal.Heading>
              {game ? <p className="text-xs text-default-500 truncate">{game.displayName}</p> : null}
            </div>
          </Modal.Header>

          <Modal.Body className="gap-4">
            {game ? (
              <>
                {/* Source Game Summary */}
                <div className="flex items-center gap-3 rounded-xl bg-content2/70 p-3">
                  <PlayingGameThumbnail
                    gameId={game.gameId}
                    gameName={game.displayName}
                    imageUrl={game.imageUrl}
                    steamAppId={game.steamAppId}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{game.displayName}</p>
                    {game.installDir ? (
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-default-500">
                        <FolderOpen size={13} weight="light" className="shrink-0" />
                        <span className="truncate font-mono text-[11px]">{game.installDir}</span>
                      </div>
                    ) : null}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold text-foreground tabular-nums">
                      {formatBytes(game.installSizeBytes)}
                    </p>
                    <p className="text-[11px] text-default-500">{t("storage.moveModal.requiredSpace")}</p>
                  </div>
                </div>

                {/* Live Move Progress */}
                {isMoving && progress ? (
                  <div className="space-y-3 rounded-xl bg-content2/70 p-4">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-foreground">{t(getPhaseTranslationKey(progress.phase))}</span>
                      <span className="font-semibold text-foreground tabular-nums">{progressPercent.toFixed(1)}%</span>
                    </div>

                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-content3/60">
                      <div
                        className="h-full rounded-full bg-primary transition-[width] duration-200"
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-default-500 tabular-nums">
                      <span>
                        {formatBytes(progress.copiedBytes)} / {formatBytes(progress.totalBytes)}
                      </span>
                      {progress.totalFiles > 0 ? (
                        <span>
                          {t("storage.moveModal.filesProgress", {
                            copied: progress.copiedFiles.toLocaleString(),
                            total: progress.totalFiles.toLocaleString(),
                          })}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Destination Drive Picker */}
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-default-500">{t("storage.moveModal.selectDestination")}</p>

                      {candidateDrives.length === 0 ? (
                        <div className="rounded-xl bg-content2/70 p-4 text-center text-sm text-default-500">
                          {t("storage.moveModal.noOtherDrives")}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {candidateDrives.map((drive) => {
                            const hasEnoughSpace = drive.availableSpace >= requiredSpaceBytes;
                            const isSelected = effectiveSelectedMountPoint === drive.mountPoint;
                            const label = drive.name?.trim() ? `${drive.name} (${drive.mountPoint})` : drive.mountPoint;

                            return (
                              <button
                                key={drive.mountPoint}
                                type="button"
                                disabled={!hasEnoughSpace}
                                onClick={() => setSelectedMountPoint(drive.mountPoint)}
                                className={[
                                  "flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-3 text-left transition-colors duration-150",
                                  !hasEnoughSpace
                                    ? "cursor-not-allowed bg-content2/40 opacity-60"
                                    : isSelected
                                      ? "cursor-pointer bg-primary text-primary-foreground"
                                      : "cursor-pointer bg-content2 hover:bg-content3 text-foreground",
                                ].join(" ")}>
                                <div className="flex min-w-0 items-center gap-3">
                                  <HardDrive size={18} weight="light" className="shrink-0" />
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-medium">{label}</p>
                                    <p
                                      className={[
                                        "text-xs tabular-nums",
                                        isSelected ? "text-primary-foreground/80" : "text-default-500",
                                      ].join(" ")}>
                                      {t("storage.drive.freeOfTotal", {
                                        free: formatBytes(drive.availableSpace),
                                        total: formatBytes(drive.totalSpace),
                                      })}
                                    </p>
                                  </div>
                                </div>

                                <div className="shrink-0">
                                  {!hasEnoughSpace ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-danger/15 px-2.5 py-0.5 text-[11px] font-medium text-danger">
                                      <Warning size={13} weight="light" />
                                      {t("storage.moveModal.insufficientSpace")}
                                    </span>
                                  ) : isSelected ? (
                                    <CheckCircle size={18} weight="light" />
                                  ) : null}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Optional Subdirectory */}
                    {candidateDrives.length > 0 ? (
                      <div className="space-y-1.5">
                        <label htmlFor="storage-move-subdir" className="block text-xs font-medium text-default-500">
                          {t("storage.moveModal.subdirLabel")}
                        </label>
                        <input
                          id="storage-move-subdir"
                          type="text"
                          value={targetSubdir}
                          onChange={(e) => setTargetSubdir(e.target.value)}
                          placeholder={t("storage.moveModal.subdirPlaceholder")}
                          className="w-full rounded-xl bg-content2 px-3 py-2 text-sm text-foreground placeholder:text-default-400 focus:outline-none focus:ring-2 focus:ring-primary/40"
                        />
                      </div>
                    ) : null}
                  </>
                )}
              </>
            ) : null}
          </Modal.Body>

          <Modal.Footer>
            {isMoving ? (
              <Button variant="danger-soft" isPending={isCancelling} onPress={handleCancelMove}>
                {isCancelling ? <Spinner size="sm" color="current" /> : null}
                <span>{t("storage.moveModal.cancelMove")}</span>
              </Button>
            ) : (
              <>
                <Button variant="tertiary" onPress={resetAndClose}>
                  {t("common.cancel")}
                </Button>
                <Button variant="primary" isDisabled={!effectiveSelectedMountPoint} onPress={handleStartMove}>
                  <ArrowsLeftRight size={15} weight="light" />
                  <span>{t("storage.moveModal.confirmMove")}</span>
                </Button>
              </>
            )}
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
