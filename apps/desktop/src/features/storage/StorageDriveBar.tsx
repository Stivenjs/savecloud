import { memo } from "react";
import { Button, Spinner } from "@heroui/react";
import { Broom, HardDrive } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { formatBytes } from "@utils/format";
import type { StorageDriveInfo } from "@services/tauri";

interface StorageDriveBarProps {
  drive: StorageDriveInfo;
  cacheBytes: number;
  isCleaningCache: boolean;
  onCleanupCache: () => void;
}

function toPercent(part: number, total: number): number {
  if (total <= 0 || part <= 0) return 0;
  return Math.min(100, Math.max(0, (part / total) * 100));
}

export const StorageDriveBar = memo(function StorageDriveBar({
  drive,
  cacheBytes,
  isCleaningCache,
  onCleanupCache,
}: StorageDriveBarProps) {
  const { t } = useTranslation();

  const gamesPct = toPercent(drive.gamesSpace, drive.totalSpace);
  const backupsPct = toPercent(drive.backupsSpace, drive.totalSpace);
  const otherPct = toPercent(drive.otherSpace, drive.totalSpace);
  const usedPct = toPercent(drive.usedSpace, drive.totalSpace);

  const driveLabel = drive.name?.trim() ? `${drive.name} (${drive.mountPoint})` : drive.mountPoint;

  return (
    <div className="rounded-xl bg-content1 sc-elevated p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-content2 text-foreground">
            <HardDrive size={20} weight="light" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-foreground truncate">{driveLabel}</h3>
              {drive.isRemovable ? (
                <span className="rounded-full bg-content2 px-2 py-0.5 text-[11px] font-medium text-default-500">
                  {t("storage.drive.removable")}
                </span>
              ) : null}
              <span className="rounded-full bg-content2 px-2 py-0.5 text-[11px] font-medium text-default-500 tabular-nums">
                {t("storage.drive.gamesCount", { count: drive.gameCount })}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-default-500 tabular-nums">
              {t("storage.drive.freeOfTotal", {
                free: formatBytes(drive.availableSpace),
                total: formatBytes(drive.totalSpace),
              })}{" "}
              · {Math.round(usedPct)}% {t("storage.drive.used")}
            </p>
          </div>
        </div>

        {cacheBytes > 0 ? (
          <Button
            size="sm"
            variant="secondary"
            isPending={isCleaningCache}
            onPress={onCleanupCache}
            className="shrink-0">
            {isCleaningCache ? <Spinner size="sm" color="current" /> : <Broom size={15} weight="light" />}
            <span>
              {t("storage.actions.cleanCache")} ({formatBytes(cacheBytes)})
            </span>
          </Button>
        ) : null}
      </div>

      {/* Segmented horizontal storage bar */}
      <div
        className="flex h-3.5 w-full overflow-hidden rounded-full bg-content3/50"
        role="img"
        aria-label={t("storage.drive.barAriaLabel", {
          drive: driveLabel,
          percent: Math.round(usedPct),
        })}>
        {gamesPct > 0 ? (
          <div
            className="h-full bg-foreground transition-[width] duration-300"
            style={{ width: `${gamesPct}%` }}
            title={`${t("storage.legend.games")}: ${formatBytes(drive.gamesSpace)}`}
          />
        ) : null}
        {backupsPct > 0 ? (
          <div
            className="h-full bg-success transition-[width] duration-300"
            style={{ width: `${backupsPct}%` }}
            title={`${t("storage.legend.backups")}: ${formatBytes(drive.backupsSpace)}`}
          />
        ) : null}
        {otherPct > 0 ? (
          <div
            className="h-full bg-default-300 transition-[width] duration-300"
            style={{ width: `${otherPct}%` }}
            title={`${t("storage.legend.other")}: ${formatBytes(drive.otherSpace)}`}
          />
        ) : null}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="size-2.5 shrink-0 rounded-full bg-foreground" aria-hidden />
          <span className="text-default-500">{t("storage.legend.games")}</span>
          <span className="font-medium text-foreground tabular-nums">{formatBytes(drive.gamesSpace)}</span>
        </div>

        <div className="flex items-center gap-2">
          <span className="size-2.5 shrink-0 rounded-full bg-success" aria-hidden />
          <span className="text-default-500">{t("storage.legend.backups")}</span>
          <span className="font-medium text-foreground tabular-nums">{formatBytes(drive.backupsSpace)}</span>
        </div>

        <div className="flex items-center gap-2">
          <span className="size-2.5 shrink-0 rounded-full bg-default-300" aria-hidden />
          <span className="text-default-500">{t("storage.legend.other")}</span>
          <span className="font-medium text-foreground tabular-nums">{formatBytes(drive.otherSpace)}</span>
        </div>

        <div className="flex items-center gap-2">
          <span className="size-2.5 shrink-0 rounded-full bg-content3/50" aria-hidden />
          <span className="text-default-500">{t("storage.legend.free")}</span>
          <span className="font-medium text-foreground tabular-nums">{formatBytes(drive.availableSpace)}</span>
        </div>
      </div>
    </div>
  );
});
