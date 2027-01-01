import { useState } from "react";
import { ScrollShadow } from "@heroui/react";
import { DownloadSimple } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { DownloadsHeader } from "./DownloadsHeader";
import { DownloadsAggregateProgress } from "./DownloadsAggregateProgress";
import { DownloadItemRow } from "./DownloadItemRow";
import type { useDownloadsData } from "./useDownloadsData";
import type { DownloadRow } from "./types";

export interface ConsoleDownloadsWidgetProps {
  data: ReturnType<typeof useDownloadsData>;
  forceVisible?: boolean;
}

export function ConsoleDownloadsWidget({ data, forceVisible = false }: ConsoleDownloadsWidgetProps) {
  const { t } = useTranslation();
  const [collapsed, setCollapsed] = useState(false);

  const {
    rows,
    totalActive,
    aggregate,
    keepPanelVisibleForBatch,
    sourcesSyncProgress,
    togglingHash,
    onToggleTorrentPause,
    onCancelTorrent,
    onPauseSync,
    onCancelSync,
    onResumeSync,
    onCancelSource,
    onPauseSource,
    onResumeSource,
  } = data;

  if (totalActive === 0 && !keepPanelVisibleForBatch && !forceVisible) return null;

  const visibleRows = rows.length > 0 ? rows.length : keepPanelVisibleForBatch || forceVisible ? 1 : 0;
  const displayedActiveCount = totalActive === 0 && forceVisible ? 1 : totalActive;
  const estimatedRowHeightPx = 195;
  const listMaxHeightPx = collapsed ? 0 : Math.min(visibleRows * estimatedRowHeightPx, 520);

  return (
    <div className="pointer-events-none fixed bottom-18 sm:bottom-20 right-6 sm:right-8 z-50 w-md sm:w-lg max-w-[calc(100vw-3rem)]">
      <div className="pointer-events-auto rounded-3xl bg-content1/95 p-5 sm:p-6 sc-overlay-elevated backdrop-blur-xl transition-all duration-200 ease-out">
        {/* Header a escala consola */}
        <DownloadsHeader
          totalActive={displayedActiveCount}
          collapsed={collapsed}
          aggregatePercent={aggregate.percent}
          onToggleCollapse={() => setCollapsed((v) => !v)}
          consoleMode
        />

        {/* Barra de progreso global a escala consola (solo si hay múltiples o está colapsado) */}
        {(displayedActiveCount > 1 || collapsed) && <DownloadsAggregateProgress aggregate={aggregate} consoleMode />}

        {/* Lista de filas de descarga a escala consola */}
        <div
          className="overflow-hidden transition-[max-height,opacity] duration-300 ease-out"
          style={{ maxHeight: `${listMaxHeightPx}px`, opacity: collapsed ? 0 : 1 }}>
          <ScrollShadow hideScrollBar className="max-h-125 space-y-3 pr-1" size={24} orientation="vertical">
            {rows.length === 0 && (keepPanelVisibleForBatch || forceVisible) ? (
              <div className="flex items-center gap-3.5 rounded-2xl bg-content2/75 p-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-content3/80 text-foreground">
                  <DownloadSimple size={22} weight="light" className="animate-pulse" />
                </div>
                <div>
                  <p className="text-base font-semibold text-foreground">
                    {keepPanelVisibleForBatch ? t("downloads.preparingNext") : t("downloads.preparingDownload")}
                  </p>
                  {keepPanelVisibleForBatch ? (
                    <p className="mt-0.5 text-xs sm:text-sm text-default-400">{t("downloads.batchUploadActive")}</p>
                  ) : null}
                </div>
              </div>
            ) : null}

            {rows.map((row: DownloadRow) => (
              <DownloadItemRow
                key={row.id}
                row={row}
                consoleMode
                togglingHash={togglingHash}
                sourcesSyncProgress={sourcesSyncProgress}
                onToggleTorrentPause={onToggleTorrentPause}
                onCancelTorrent={onCancelTorrent}
                onPauseSync={onPauseSync}
                onCancelSync={onCancelSync}
                onResumeSync={onResumeSync}
                onCancelSource={onCancelSource}
                onPauseSource={onPauseSource}
                onResumeSource={onResumeSource}
              />
            ))}
          </ScrollShadow>
        </div>
      </div>
    </div>
  );
}
