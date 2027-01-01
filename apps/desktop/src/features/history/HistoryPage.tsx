import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useBigPictureConsole } from "@hooks/useBigPictureConsole";
import { BigPictureHistoryPage } from "@features/history/big-picture/BigPictureHistoryPage";
import { Card, Chip, Spinner, Tabs } from "@heroui/react";
import { ChevronDown, History } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { listOperationHistory, type OperationLogEntry } from "@services/tauri";
import { formatGameDisplayName } from "@utils/gameImage";
import { getUnknownErrorMessage } from "@utils/errorMessage";
import {
  OPERATION_LOG_KIND_CHIP_COLOR,
  OPERATION_LOG_KIND_ICON,
  computeOperationLogSummary,
  formatOperationLogKind,
  formatOperationLogRelativeTime,
  formatOperationLogTimestamp,
  groupOperationLogEntriesByDay,
  type OperationLogSummary,
} from "@utils/operationHistory";
import { useNavigationStore } from "@features/input/store";
import { useRegisterGlobalBack } from "@hooks/useRegisterGlobalBack";
import { PlayingGameThumbnail } from "@features/games/PlayingGameThumbnail";

type HistoryFilter = "all" | OperationLogEntry["kind"];

interface HistoryEntryCardProps {
  entry: OperationLogEntry;
}

function toV3ChipColor(color: string): "default" | "accent" | "success" | "warning" | "danger" {
  if (color === "primary") return "accent";
  if (color === "secondary") return "default";
  if (color === "accent" || color === "success" || color === "warning" || color === "danger") return color;
  return "default";
}

function HistoryEntryCard({ entry }: HistoryEntryCardProps) {
  const { t } = useTranslation();
  const Icon = OPERATION_LOG_KIND_ICON[entry.kind];
  const chipColor = toV3ChipColor(OPERATION_LOG_KIND_CHIP_COLOR[entry.kind]);
  const hasErrors = entry.errCount > 0;
  const hasErrorDetails = hasErrors && entry.errors.length > 0;
  const relative = formatOperationLogRelativeTime(entry.timestamp);
  const displayName = formatGameDisplayName(entry.gameId);
  const [expanded, setExpanded] = useState(false);

  return (
    <Card
      className={`transition-all duration-200 hover:border-default-400/60 ${
        hasErrors
          ? "border border-default-300/80 bg-content1 shadow-xs dark:border-white/10 dark:bg-content1"
          : "border border-default-200/60 bg-content1/80 shadow-xs backdrop-blur-xs"
      }`}>
      <Card.Content className="flex flex-col gap-0 p-0">
        <div
          className={`flex items-center justify-between gap-3 p-3 sm:p-3.5 ${hasErrorDetails ? "cursor-pointer select-none" : ""}`}
          onClick={() => hasErrorDetails && setExpanded((v) => !v)}
          role={hasErrorDetails ? "button" : undefined}
          aria-expanded={hasErrorDetails ? expanded : undefined}>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <PlayingGameThumbnail gameId={entry.gameId} size="md" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h3 className="truncate text-sm font-semibold text-foreground">{displayName}</h3>
                {entry.gameId.toLowerCase() !== displayName.toLowerCase() && (
                  <span className="hidden sm:inline-block truncate font-mono text-[10.5px] text-default-400">
                    ({entry.gameId})
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                <Chip size="sm" color={chipColor} variant="soft" className="h-5 gap-1 text-[11px] font-medium">
                  <Icon size={13} className="ml-1" />
                  {formatOperationLogKind(entry.kind)}
                </Chip>
                <span className="text-default-400">·</span>
                <span className="text-default-500 text-[11.5px]">
                  {t("history.entry.filesOk", { count: entry.fileCount })}
                </span>
                {hasErrors ? (
                  <>
                    <span className="text-default-400">·</span>
                    <Chip size="sm" color="danger" variant="soft" className="h-5 text-[10.5px] font-semibold">
                      {t("history.entry.errors", { count: entry.errCount })}
                    </Chip>
                  </>
                ) : null}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div className="flex flex-col items-end gap-0.5 text-right">
              {relative ? <span className="text-xs font-semibold text-foreground/90">{relative}</span> : null}
              <span className="text-[11px] text-default-400 font-mono">
                {formatOperationLogTimestamp(entry.timestamp)}
              </span>
            </div>
            {hasErrorDetails ? (
              <span className="text-default-400 hover:text-foreground shrink-0 transition-colors">
                <ChevronDown
                  size={15}
                  className={`transition-transform duration-300 ease-in-out ${expanded ? "rotate-0" : "-rotate-90"}`}
                />
              </span>
            ) : null}
          </div>
        </div>

        {hasErrorDetails ? (
          <div
            className={`grid transition-[grid-template-rows,opacity] duration-300 ease-in-out ${
              expanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"
            }`}>
            <div className="overflow-hidden">
              <div className="border-t border-default-200/60 bg-default-50/60 px-3 pb-3 pt-2.5 dark:border-white/5 dark:bg-black/30">
                <div className="mb-2 flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-default-500">
                  <span className="h-1.5 w-1.5 rounded-full bg-danger shrink-0" />
                  <span>{t("history.entry.errorDetails", { count: entry.errors.length })}</span>
                </div>
                <ul className="flex flex-col gap-1.5">
                  {entry.errors.map((msg, i) => (
                    <li
                      key={i}
                      className="rounded-lg border border-default-200/80 bg-default-100/70 px-3 py-2 font-mono text-[11px] leading-relaxed text-default-800 break-all select-text shadow-xs dark:border-white/10 dark:bg-zinc-950/80 dark:text-zinc-200">
                      {msg}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ) : null}
      </Card.Content>
    </Card>
  );
}

interface HistorySummaryProps extends OperationLogSummary {}

function HistorySummary({ total, byKind, lastTimestamp }: HistorySummaryProps) {
  const { t } = useTranslation();
  const lastLabel = lastTimestamp ? formatOperationLogTimestamp(lastTimestamp) : null;
  return (
    <Card className="border border-default-200/80 bg-default-50/50 dark:border-default-100/20 dark:bg-default-50/10">
      <Card.Content className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <p className="text-default-600">
          {t("history.summary.total", { count: total })}
          {lastLabel ? t("history.summary.last", { date: lastLabel }) : null}
        </p>
        <p className="text-xs text-default-500">
          {t("history.summary.breakdown", {
            upload: byKind.upload,
            download: byKind.download,
            copyFriend: byKind.copy_friend,
          })}
        </p>
      </Card.Content>
    </Card>
  );
}

export function HistoryPage() {
  const { t } = useTranslation();
  const bigPictureConsole = useBigPictureConsole();

  if (bigPictureConsole) return <BigPictureHistoryPage />;

  const [filter, setFilter] = useState<HistoryFilter>("all");
  const popLayer = useNavigationStore((s) => s.popLayer);
  useRegisterGlobalBack(() => {
    switch (true) {
      default:
        popLayer();
        return true;
    }
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ["operation-history"],
    queryFn: listOperationHistory,
  });

  const allEntries = useMemo(() => [...(data ?? [])].reverse(), [data]);

  const entries = useMemo(
    () => (filter === "all" ? allEntries : allEntries.filter((e) => e.kind === filter)),
    [allEntries, filter]
  );

  const groupedByDay = useMemo(() => groupOperationLogEntriesByDay(entries), [entries]);

  const summary = useMemo(() => computeOperationLogSummary(allEntries), [allEntries]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{t("history.title")}</h1>
        <span className="inline-flex h-7 items-center rounded-full bg-default-100 px-3 text-xs text-default-500">
          {t("history.subtitle")}
        </span>
      </div>

      {!isLoading && !error && summary ? <HistorySummary {...summary} /> : null}

      {!isLoading && !error && allEntries.length > 0 ? (
        <Tabs
          selectedKey={filter}
          onSelectionChange={(k) => setFilter((k as HistoryFilter) ?? "all")}
          variant="secondary">
          <Tabs.ListContainer>
            <Tabs.List aria-label={t("history.title")}>
              <Tabs.Tab id="all">
                {t("history.tabs.all")}
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="upload">
                {t("history.tabs.upload")}
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="download">
                {t("history.tabs.download")}
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="copy_friend">
                {t("history.tabs.copyFriend")}
                <Tabs.Indicator />
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>
        </Tabs>
      ) : null}

      {isLoading ? (
        <div className="flex min-h-[20vh] flex-col items-center justify-center gap-3">
          <Spinner size="lg" color="accent" />
          <p className="text-default-500">{t("history.loading")}</p>
        </div>
      ) : null}

      {error && !isLoading ? (
        <Card>
          <Card.Content>
            <p className="text-sm text-danger">
              {t("history.error")}: {getUnknownErrorMessage(error, t("history.unknownError"))}
            </p>
          </Card.Content>
        </Card>
      ) : null}

      {!isLoading && !error && entries.length === 0 && allEntries.length === 0 ? (
        <Card>
          <Card.Content className="flex flex-col items-center gap-3 py-10 text-center">
            <History size={40} className="text-default-400" />
            <p className="text-default-500">{t("history.emptyDetailed")}</p>
          </Card.Content>
        </Card>
      ) : null}

      {!isLoading && !error && entries.length > 0 ? (
        <div className="space-y-6">
          {groupedByDay.map((group) => (
            <section key={group.dayKey} className="space-y-3" aria-labelledby={`history-day-${group.dayKey}`}>
              <h2 id={`history-day-${group.dayKey}`} className="text-sm font-semibold capitalize text-default-600">
                {group.dayLabel}
              </h2>
              <div className="space-y-2">
                {group.entries.map((entry, index) => (
                  <HistoryEntryCard key={`${entry.timestamp}-${entry.gameId}-${entry.kind}-${index}`} entry={entry} />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : null}

      {!isLoading && !error && allEntries.length > 0 && entries.length === 0 ? (
        <Card>
          <Card.Content className="py-8 text-center text-default-500">{t("history.emptyFilter")}</Card.Content>
        </Card>
      ) : null}
    </div>
  );
}
