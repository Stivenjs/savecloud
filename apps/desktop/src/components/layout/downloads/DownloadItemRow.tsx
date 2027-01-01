import { ProgressBar, cn } from "@heroui/react";
import { ArrowUp, Clock, Lightning, Pause, Play, Stack, Users, X } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { PlayingGameThumbnail } from "@features/games/PlayingGameThumbnail";
import { formatBytes } from "@utils/format";
import { formatEta, formatSpeed } from "@utils/progress";
import type { SourceSyncProgressPayload } from "@services/tauri";
import type { DownloadRow } from "./types";

export interface DownloadItemRowProps {
  row: DownloadRow;
  consoleMode?: boolean;
  togglingHash?: string | null;
  sourcesSyncProgress?: SourceSyncProgressPayload | null;
  onToggleTorrentPause: (infoHash: string, isPaused: boolean) => void;
  onCancelTorrent: (infoHash: string) => void;
  onPauseSync: () => void;
  onCancelSync: () => void;
  onResumeSync: () => void;
  onCancelSource: (jobId: string, infoHash?: string) => void;
  onPauseSource: (jobId: string) => void;
  onResumeSource: (jobId: string) => void;
}

export function DownloadItemRow({
  row,
  consoleMode = false,
  togglingHash,
  sourcesSyncProgress,
  onToggleTorrentPause,
  onCancelTorrent,
  onPauseSync,
  onCancelSync,
  onResumeSync,
  onCancelSource,
  onPauseSource,
  onResumeSource,
}: DownloadItemRowProps) {
  const { t } = useTranslation();

  const isPaused = row.isPaused || row.torrentExtra?.state === "paused";
  const protocolLabel =
    row.id === "remote-sources-sync"
      ? null
      : row.source === "torrent" || row.torrentExtra
        ? "P2P"
        : row.source === "sync"
          ? "Cloud"
          : "HTTP";

  const progressFillClass = isPaused
    ? "bg-warning rounded-full"
    : row.status === "extracting"
      ? "bg-success rounded-full"
      : "bg-foreground rounded-full";

  return (
    <div
      className={`group bg-content2/75 transition-colors hover:bg-content2 ${
        consoleMode ? "rounded-2xl p-4" : "rounded-xl p-3"
      }`}>
      {/* Título, subtítulo, porcentaje y carátula del juego */}
      <div className={`flex items-center ${consoleMode ? "mb-3 gap-3.5" : "mb-2.5 gap-2.5"}`}>
        {/* Carátula del juego o icono según tipo de descarga */}
        {row.id === "remote-sources-sync" ? (
          <div
            className={cn(
              "flex shrink-0 items-center justify-center bg-content3/80 text-foreground",
              consoleMode ? "h-12 w-20 rounded-xl" : "h-9 w-14 rounded-lg"
            )}>
            <Stack size={consoleMode ? 20 : 16} weight="light" />
          </div>
        ) : (
          <PlayingGameThumbnail
            gameId={row.gameId}
            gameName={row.gameName || row.label}
            steamAppId={row.steamAppId}
            imageUrl={row.imageUrl}
            size={consoleMode ? "lg" : "md"}
            className={cn("shrink-0 object-cover", consoleMode ? "h-12 w-20 rounded-xl" : "h-9 w-14 rounded-lg")}
          />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <p
              className={`truncate leading-tight text-foreground ${
                consoleMode ? "text-[15px] sm:text-base font-bold" : "text-sm font-semibold"
              }`}
              title={row.label}>
              {row.label}
            </p>
            {protocolLabel && (
              <span className="shrink-0 rounded bg-content3/80 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-default-400">
                {protocolLabel}
              </span>
            )}
          </div>
          <p
            key={row.subtitle}
            className={`animate-text-swap truncate ${
              consoleMode ? "text-xs sm:text-[13px] mt-1" : "text-xs mt-0.5"
            } ${isPaused ? "font-medium text-warning" : row.statusDetail ? "font-medium text-foreground/80" : "text-default-400"}`}>
            {row.subtitle}
          </p>
        </div>

        <span
          className={`shrink-0 tabular-nums text-foreground ${
            consoleMode ? "rounded-lg bg-content3/80 px-2.5 py-1 text-xs sm:text-sm font-bold" : "text-xs font-bold"
          }`}>
          {row.value}%
        </span>
      </div>

      {/* Barra de progreso */}
      <ProgressBar size={consoleMode ? "md" : "sm"} value={row.value} aria-label={row.label}>
        <ProgressBar.Track
          className={consoleMode ? "h-1.5 bg-default-200/60 rounded-full" : "h-1.5 bg-default-200/60 rounded-full"}>
          <ProgressBar.Fill className={progressFillClass} />
        </ProgressBar.Track>
      </ProgressBar>

      {/* Stats comunes: bytes, velocidad de bajada y ETA */}
      {row.id === "remote-sources-sync" ? (
        <div
          className={`flex items-center justify-between text-default-500 ${
            consoleMode ? "mt-2.5 text-xs sm:text-sm" : "mt-2 text-xs"
          }`}>
          <span className="tabular-nums font-medium text-foreground/80">
            {sourcesSyncProgress?.currentIndex ?? 0} / {sourcesSyncProgress?.totalSources ?? 0}{" "}
            {t("sources.sync.sourcesCountLabel", { defaultValue: "fuentes" })}
          </span>
          {sourcesSyncProgress?.itemsCount != null && (
            <span className="text-[11px] sm:text-xs font-semibold tabular-nums text-success">
              +{sourcesSyncProgress.itemsCount.toLocaleString()}{" "}
              {t("sources.sync.gamesLabel", { defaultValue: "juegos" })}
            </span>
          )}
        </div>
      ) : (
        <div
          className={`flex flex-wrap items-center justify-between gap-y-1 text-default-400 ${
            consoleMode ? "mt-2.5 text-xs sm:text-sm font-medium" : "mt-2 text-[11px]"
          }`}>
          <span className="tabular-nums">
            {formatBytes(row.loaded ?? 0)}
            {(row.total ?? 0) > 0 ? ` / ${formatBytes(row.total ?? 0)}` : ""}
          </span>
          <div className="flex items-center gap-2.5">
            {row.status !== "extracting" && (
              <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                <Lightning size={consoleMode ? 14 : 12} weight="light" className="text-default-400" />
                <span className="tabular-nums">{formatSpeed(row.speedBps ?? null)}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <Clock size={consoleMode ? 14 : 12} weight="light" className="text-default-400" />
              <span className="tabular-nums">{formatEta(row.etaSeconds ?? null)}</span>
            </span>
          </div>
        </div>
      )}

      {/* Stats extra exclusivos de torrents: subida y peers */}
      {row.torrentExtra ? (
        <div
          className={`flex items-center text-default-400 ${
            consoleMode ? "mt-1.5 gap-4 text-xs sm:text-sm" : "mt-1 gap-3 text-[11px]"
          }`}>
          <span className="inline-flex items-center gap-1">
            <ArrowUp size={consoleMode ? 13 : 11} weight="light" className="shrink-0 text-default-400" aria-hidden />
            <span className="tabular-nums">{formatSpeed(row.torrentExtra.uploadSpeedBytes)}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <Users size={consoleMode ? 13 : 11} weight="light" className="shrink-0 text-default-400" aria-hidden />
            <span className="tabular-nums">{t("downloads.peer", { count: row.torrentExtra.peersConnected })}</span>
          </span>
        </div>
      ) : null}

      {/* Acciones para sync */}
      {row.source === "sync" && (row.canPause || row.canResume || row.canCancel) ? (
        <div className={`flex items-center justify-end ${consoleMode ? "mt-3 gap-2" : "mt-2.5 gap-1.5"}`}>
          {row.canPause || row.canResume ? (
            <button
              type="button"
              className={`inline-flex cursor-pointer items-center bg-content3/80 font-medium text-foreground transition-colors hover:bg-content3 active:scale-95 ${
                consoleMode
                  ? "h-9 px-3.5 text-xs sm:text-sm rounded-xl gap-2"
                  : "rounded-lg px-2.5 py-1 text-xs gap-1.5"
              }`}
              onClick={row.canResume ? onResumeSync : onPauseSync}>
              {row.canResume ? (
                <Play size={consoleMode ? 14 : 12} weight="fill" />
              ) : (
                <Pause size={consoleMode ? 14 : 12} weight="fill" />
              )}
              {row.canResume ? t("downloads.resume") : t("downloads.pause")}
            </button>
          ) : null}
          {row.canCancel ? (
            <button
              type="button"
              className={`inline-flex cursor-pointer items-center bg-danger/10 font-medium text-danger transition-colors hover:bg-danger/20 active:scale-95 ${
                consoleMode
                  ? "h-9 px-3.5 text-xs sm:text-sm rounded-xl gap-2"
                  : "rounded-lg px-2.5 py-1 text-xs gap-1.5"
              }`}
              onClick={onCancelSync}>
              <X size={consoleMode ? 14 : 12} weight="bold" />
              {t("downloads.cancel")}
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Acciones para sources */}
      {row.source === "sources" && row.jobId ? (
        <div className={`flex items-center justify-end ${consoleMode ? "mt-3 gap-2" : "mt-2.5 gap-1.5"}`}>
          {row.canPause ? (
            <button
              type="button"
              className={`inline-flex cursor-pointer items-center bg-content3/80 font-medium text-foreground transition-colors hover:bg-content3 active:scale-95 ${
                consoleMode
                  ? "h-9 px-3.5 text-xs sm:text-sm rounded-xl gap-2"
                  : "rounded-lg px-2.5 py-1 text-xs gap-1.5"
              }`}
              onClick={() => onPauseSource(row.jobId!)}>
              <Pause size={consoleMode ? 14 : 12} weight="fill" />
              {t("downloads.pause")}
            </button>
          ) : null}
          {row.canResume ? (
            <button
              type="button"
              className={`inline-flex cursor-pointer items-center bg-success/15 font-medium text-success transition-colors hover:bg-success/25 active:scale-95 ${
                consoleMode
                  ? "h-9 px-3.5 text-xs sm:text-sm rounded-xl gap-2"
                  : "rounded-lg px-2.5 py-1 text-xs gap-1.5"
              }`}
              onClick={() => onResumeSource(row.jobId!)}>
              <Play size={consoleMode ? 14 : 12} weight="fill" />
              {t("downloads.resume")}
            </button>
          ) : null}
          {row.canCancel ? (
            <button
              type="button"
              className={`inline-flex cursor-pointer items-center bg-danger/10 font-medium text-danger transition-colors hover:bg-danger/20 active:scale-95 ${
                consoleMode
                  ? "h-9 px-3.5 text-xs sm:text-sm rounded-xl gap-2"
                  : "rounded-lg px-2.5 py-1 text-xs gap-1.5"
              }`}
              onClick={() => onCancelSource(row.jobId!, row.infoHash)}>
              <X size={consoleMode ? 14 : 12} weight="bold" />
              {t("downloads.cancel")}
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Acciones para torrents directos (sin job de sources) */}
      {row.source === "torrent" && row.infoHash && (row.canPause || row.canCancel) ? (
        <div className={`flex items-center justify-end ${consoleMode ? "mt-3 gap-2" : "mt-2.5 gap-1.5"}`}>
          {row.canPause ? (
            <button
              type="button"
              disabled={togglingHash === row.infoHash}
              className={`inline-flex cursor-pointer items-center bg-content3/80 font-medium text-foreground transition-colors hover:bg-content3 active:scale-95 disabled:opacity-50 ${
                consoleMode
                  ? "h-9 px-3.5 text-xs sm:text-sm rounded-xl gap-2"
                  : "rounded-lg px-2.5 py-1 text-xs gap-1.5"
              }`}
              onClick={() => onToggleTorrentPause(row.infoHash!, !!row.isPaused)}>
              {row.isPaused ? (
                <Play size={consoleMode ? 14 : 12} weight="fill" />
              ) : (
                <Pause size={consoleMode ? 14 : 12} weight="fill" />
              )}
              {row.isPaused ? t("downloads.resume") : t("downloads.pause")}
            </button>
          ) : null}
          {row.canCancel ? (
            <button
              type="button"
              className={`inline-flex cursor-pointer items-center bg-danger/10 font-medium text-danger transition-colors hover:bg-danger/20 active:scale-95 ${
                consoleMode
                  ? "h-9 px-3.5 text-xs sm:text-sm rounded-xl gap-2"
                  : "rounded-lg px-2.5 py-1 text-xs gap-1.5"
              }`}
              onClick={() => onCancelTorrent(row.infoHash!)}>
              <X size={consoleMode ? 14 : 12} weight="bold" />
              {t("downloads.cancel")}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
