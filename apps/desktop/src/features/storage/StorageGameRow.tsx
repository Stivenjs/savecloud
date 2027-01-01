import { memo } from "react";
import { Button, Spinner } from "@heroui/react";
import { ArrowsLeftRight, FolderOpen, Trash, Warning } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { PlayingGameThumbnail } from "@features/games/PlayingGameThumbnail";
import { formatBytes } from "@utils/format";
import type { StorageGameItem } from "@services/tauri";

interface StorageGameRowProps {
  game: StorageGameItem;
  isCleaningBackups: boolean;
  canMoveToAnotherDrive: boolean;
  onMove: (game: StorageGameItem) => void;
  onCleanupBackups: (game: StorageGameItem) => void;
}

export const StorageGameRow = memo(function StorageGameRow({
  game,
  isCleaningBackups,
  canMoveToAnotherDrive,
  onMove,
  onCleanupBackups,
}: StorageGameRowProps) {
  const { t } = useTranslation();

  const moveDisabled = !game.canMove || !canMoveToAnotherDrive;
  const moveTooltip = !game.canMove
    ? game.moveBlockedReason || t("storage.game.moveUnavailable")
    : !canMoveToAnotherDrive
      ? t("storage.game.noOtherDrives")
      : t("storage.actions.moveToDisk");

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-content2/70 px-3.5 py-3 transition-colors duration-150 hover:bg-content2 sm:flex-row sm:items-center sm:justify-between">
      {/* Cover + Title + Path */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <PlayingGameThumbnail
          gameId={game.gameId}
          gameName={game.displayName}
          imageUrl={game.imageUrl}
          steamAppId={game.steamAppId}
          size="md"
        />

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-medium text-foreground">{game.displayName}</p>
            {game.mountPoint ? (
              <span className="shrink-0 rounded-md bg-content3/70 px-1.5 py-0.5 text-[10px] font-mono text-default-500">
                {game.mountPoint}
              </span>
            ) : null}
          </div>

          {game.installDir ? (
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-default-500" title={game.installDir}>
              <FolderOpen size={13} weight="light" className="shrink-0 opacity-75" />
              <span className="truncate font-mono text-[11px]">{game.installDir}</span>
            </div>
          ) : (
            <p className="mt-0.5 text-xs text-default-400">{t("storage.game.noInstallDir")}</p>
          )}

          {!game.canMove && game.moveBlockedReason ? (
            <div className="mt-1 flex items-center gap-1 text-[11px] text-warning-500">
              <Warning size={12} weight="light" className="shrink-0" />
              <span className="truncate">{game.moveBlockedReason}</span>
            </div>
          ) : null}
        </div>
      </div>

      {/* Sizes + Actions */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 sm:justify-end">
        <div className="flex items-center gap-2">
          <div className="text-right">
            <p className="text-sm font-semibold text-foreground tabular-nums">{formatBytes(game.installSizeBytes)}</p>
            <p className="text-[11px] text-default-500">{t("storage.game.installSize")}</p>
          </div>

          {game.backupCount > 0 || game.backupsSizeBytes > 0 ? (
            <span
              className="rounded-full bg-success/12 px-2.5 py-1 text-[11px] font-medium text-success tabular-nums"
              title={t("storage.game.backupsTooltip", { count: game.backupCount })}>
              {formatBytes(game.backupsSizeBytes)} · {t("storage.game.backupsCount", { count: game.backupCount })}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5">
          {game.backupCount > 1 ? (
            <Button
              size="sm"
              variant="tertiary"
              isPending={isCleaningBackups}
              onPress={() => onCleanupBackups(game)}
              aria-label={t("storage.actions.cleanBackups")}>
              {isCleaningBackups ? <Spinner size="sm" color="current" /> : <Trash size={15} weight="light" />}
              <span>{t("storage.actions.cleanBackups")}</span>
            </Button>
          ) : null}

          <span title={moveTooltip}>
            <Button size="sm" variant="secondary" isDisabled={moveDisabled} onPress={() => onMove(game)}>
              <ArrowsLeftRight size={15} weight="light" />
              <span>{t("storage.actions.move")}</span>
            </Button>
          </span>
        </div>
      </div>
    </div>
  );
});
