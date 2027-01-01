import { useState } from "react";
import { ScrollShadow } from "@heroui/react";
import { DownloadSimple } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { DownloadsHeader } from "./DownloadsHeader";
import { DownloadsAggregateProgress } from "./DownloadsAggregateProgress";
import { DownloadItemRow } from "./DownloadItemRow";
import type { useDownloadsData } from "./useDownloadsData";
import type { DownloadRow } from "./types";

export interface DesktopDownloadsWidgetProps {
  data: ReturnType<typeof useDownloadsData>;
  forceVisible?: boolean;
}

export function DesktopDownloadsWidget({ data, forceVisible = false }: DesktopDownloadsWidgetProps) {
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
  const estimatedRowHeightPx = 168;
  const listMaxHeightPx = collapsed ? 0 : Math.min(visibleRows * estimatedRowHeightPx, 420);

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 w-96 max-w-[90vw]">
      <div className="pointer-events-auto rounded-2xl bg-content1/95 p-4 sc-overlay-elevated backdrop-blur-xl transition-all duration-200 ease-out">
        {/* Header */}
        <DownloadsHeader
          totalActive={displayedActiveCount}
          collapsed={collapsed}
          aggregatePercent={aggregate.percent}
          onToggleCollapse={() => setCollapsed((v) => !v)}
        />

        {/* Barra de progreso global solo si hay múltiples descargas o está colapsado */}
        {(displayedActiveCount > 1 || collapsed) && <DownloadsAggregateProgress aggregate={aggregate} />}

        {/* Lista de filas de descarga */}
        <div
          className="overflow-hidden transition-[max-height,opacity] duration-300 ease-out"
          style={{ maxHeight: `${listMaxHeightPx}px`, opacity: collapsed ? 0 : 1 }}>
          <ScrollShadow hideScrollBar className="max-h-105 space-y-2.5 pr-1" size={20} orientation="vertical">
            {rows.length === 0 && (keepPanelVisibleForBatch || forceVisible) ? (
              <div className="flex items-center gap-3 rounded-xl bg-content2/75 p-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-content3/80 text-foreground">
                  <DownloadSimple size={18} weight="light" className="animate-pulse" />
                </div>
                <div>
                  <p className="text-sm font-medium">
                    {keepPanelVisibleForBatch ? t("downloads.preparingNext") : t("downloads.preparingDownload")}
                  </p>
                  {keepPanelVisibleForBatch ? (
                    <p className="mt-0.5 text-xs text-default-400">{t("downloads.batchUploadActive")}</p>
                  ) : null}
                </div>
              </div>
            ) : null}

            {rows.map((row: DownloadRow) => (
              <DownloadItemRow
                key={row.id}
                row={row}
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
