import { ProgressBar } from "@heroui/react";
import { useTranslation } from "react-i18next";
import type { DownloadsAggregateData } from "./types";

export interface DownloadsAggregateProgressProps {
  aggregate: DownloadsAggregateData;
  consoleMode?: boolean;
}

export function DownloadsAggregateProgress({ aggregate, consoleMode = false }: DownloadsAggregateProgressProps) {
  const { t } = useTranslation();

  return (
    <div className={`rounded-xl bg-content2/70 ${consoleMode ? "mb-4 p-3.5" : "mb-3 p-2.5"}`}>
      <div className={`mb-2 flex items-center justify-between ${consoleMode ? "text-sm" : "text-xs"}`}>
        <span className="text-default-500 font-medium">{t("downloads.totalProgress")}</span>
        <span className={`font-semibold tabular-nums text-foreground ${consoleMode ? "text-sm" : "text-xs"}`}>
          {aggregate.percent}%
        </span>
      </div>
      <ProgressBar
        size={consoleMode ? "md" : "sm"}
        value={aggregate.percent}
        aria-label={t("downloads.aggregateProgressAria")}>
        <ProgressBar.Track
          className={consoleMode ? "h-1.5 bg-default-200/60 rounded-full" : "h-1.5 bg-default-200/60 rounded-full"}>
          <ProgressBar.Fill className="bg-foreground rounded-full" />
        </ProgressBar.Track>
      </ProgressBar>
    </div>
  );
}
