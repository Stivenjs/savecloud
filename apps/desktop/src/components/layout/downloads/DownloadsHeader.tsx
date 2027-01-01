import { Button } from "@heroui/react";
import { CaretDown, CaretUp, DownloadSimple } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";

export interface DownloadsHeaderProps {
  totalActive: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  consoleMode?: boolean;
  aggregatePercent?: number;
}

export function DownloadsHeader({
  totalActive,
  collapsed,
  onToggleCollapse,
  consoleMode = false,
  aggregatePercent,
}: DownloadsHeaderProps) {
  const { t } = useTranslation();

  return (
    <div className={`flex items-center justify-between ${consoleMode ? "mb-4" : "mb-3"}`}>
      <div className={`flex items-center ${consoleMode ? "gap-3.5" : "gap-2.5"}`}>
        <div
          className={`flex items-center justify-center rounded-xl bg-content2 text-foreground ${
            consoleMode ? "h-11 w-11" : "h-8 w-8 rounded-lg"
          }`}>
          <DownloadSimple size={consoleMode ? 22 : 16} weight="light" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <p
              className={`font-bold leading-tight text-foreground ${consoleMode ? "text-base sm:text-lg" : "text-sm font-semibold"}`}>
              {t("downloads.title")}
            </p>
            {collapsed && aggregatePercent != null && (
              <span className="rounded-md bg-content2 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-foreground">
                {aggregatePercent}%
              </span>
            )}
          </div>
          <p className={`text-default-400 ${consoleMode ? "text-xs sm:text-sm mt-0.5" : "text-xs"}`}>
            {t("downloads.active", { count: totalActive })}
          </p>
        </div>
      </div>
      <Button
        isIconOnly
        size={consoleMode ? "md" : "sm"}
        variant="ghost"
        aria-label={collapsed ? t("downloads.expand") : t("downloads.collapse")}
        className={
          consoleMode
            ? "h-10 w-10 min-w-10 rounded-xl text-default-400 hover:bg-content2 hover:text-foreground"
            : "h-8 w-8 min-w-8 rounded-lg text-default-400 hover:bg-content2 hover:text-foreground"
        }
        onPress={onToggleCollapse}>
        {collapsed ? (
          <CaretUp size={consoleMode ? 18 : 15} weight="light" />
        ) : (
          <CaretDown size={consoleMode ? 18 : 15} weight="light" />
        )}
      </Button>
    </div>
  );
}
