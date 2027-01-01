import { useMemo } from "react";
import { formatBytes } from "@utils/format";
import { useTranslation } from "react-i18next";
import { useGameSessionDuration } from "@store/GameSessionStore";

export interface GameCardSyncBadgeProps {
  gameId?: string | null;
  syncStatus?: "pending_upload" | "pending_download" | "in_sync" | null;
  isGameRunning?: boolean;
  cloudBackupCount?: number;
  localSizeBytes?: number | null;
}

export function GameCardSyncBadge({
  gameId,
  syncStatus,
  isGameRunning,
  cloudBackupCount = 0,
  localSizeBytes,
}: GameCardSyncBadgeProps) {
  const { t } = useTranslation();

  const { formattedDuration, sessionSeconds } = useGameSessionDuration({
    gameId,
    isRunning: isGameRunning,
  });

  const badge = useMemo(() => {
    const hasSize = localSizeBytes != null && localSizeBytes > 0;

    if (isGameRunning) {
      return (
        <div className="absolute left-2.5 top-2.5 z-20 flex items-center gap-2 rounded-full bg-zinc-950/80 px-2.5 py-1 ring-1 ring-white/12 shadow-[0_4px_16px_rgba(0,0,0,0.45)] backdrop-blur-md select-none">
          <span className="size-2 shrink-0 rounded-full bg-success ring-2 ring-success/30" aria-hidden />
          <span className="text-[10.5px] font-semibold tracking-wide text-white leading-none">
            {t("library.syncBadge.playing")}
          </span>
          {sessionSeconds > 0 && (
            <span className="font-mono text-[10px] font-medium tabular-nums text-white/75 leading-none">
              {formattedDuration}
            </span>
          )}
          {hasSize && (
            <span className="border-l border-white/15 pl-2 font-mono text-[10px] font-medium tabular-nums text-white/70 leading-none">
              {formatBytes(localSizeBytes)}
              {cloudBackupCount > 0 ? ` (${cloudBackupCount})` : ""}
            </span>
          )}
        </div>
      );
    }

    let badgeText = "";
    let dotClass = "";

    if (syncStatus === "pending_upload") {
      badgeText = t("library.syncBadge.modified");
      dotClass = "bg-warning";
    } else if (syncStatus === "pending_download") {
      badgeText = t("library.syncBadge.newCloud");
      dotClass = "bg-white";
    } else if (syncStatus === "in_sync") {
      badgeText = t("library.syncBadge.inSync");
      dotClass = "bg-success";
    } else if (cloudBackupCount > 0) {
      badgeText = t("library.syncBadge.backups");
      dotClass = "bg-zinc-400";
    }

    if (!badgeText && !hasSize) return null;

    return (
      <div className="absolute left-2.5 top-2.5 z-20 flex items-center gap-1.5 rounded-full bg-zinc-950/75 px-2.5 py-1 ring-1 ring-white/10 shadow-[0_4px_14px_rgba(0,0,0,0.4)] backdrop-blur-md select-none">
        {badgeText && (
          <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold tracking-wide text-white/95 leading-none">
            <span className={`size-1.5 shrink-0 rounded-full ${dotClass}`} aria-hidden />
            {badgeText}
          </span>
        )}
        {hasSize && (
          <span
            className={`font-mono text-[10px] font-medium tabular-nums text-white/70 leading-none ${
              badgeText ? "border-l border-white/15 pl-1.5" : ""
            }`}>
            {formatBytes(localSizeBytes)}
            {cloudBackupCount > 0 ? ` (${cloudBackupCount})` : ""}
          </span>
        )}
      </div>
    );
  }, [isGameRunning, sessionSeconds, formattedDuration, syncStatus, cloudBackupCount, localSizeBytes, t]);

  return badge;
}
