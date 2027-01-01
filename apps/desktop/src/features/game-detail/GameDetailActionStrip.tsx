import type { ReactNode } from "react";
import { CalendarBlank, Clock, CloudCheck, HardDrive } from "@phosphor-icons/react";
import { formatBytes, formatPlaytime, formatRelativeDate } from "@utils/format";
import { useGameSessionDuration } from "@store/GameSessionStore";
import type { GameStats } from "@services/tauri";
import type { AmbientColorPalette } from "@hooks/useAmbientColor";
import { GameDetailActions, type GameDetailActionsProps } from "./GameDetailActions";
import { useTranslation } from "react-i18next";

function StatTile({ icon, label, value }: { icon?: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 min-w-0">
      {icon ? <span className="shrink-0 text-default-400">{icon}</span> : null}
      <div className="flex flex-col gap-0.5 min-w-0">
        <span className="text-[0.6rem] font-semibold uppercase tracking-[0.12em] text-default-400 truncate">
          {label}
        </span>
        <span className="text-[0.8125rem] font-semibold tabular-nums text-foreground leading-tight truncate">
          {value}
        </span>
      </div>
    </div>
  );
}

export interface GameDetailActionStripProps extends GameDetailActionsProps {
  stats: GameStats | null;
  /** Paleta ambiental extraída del arte del juego para teñir sutilmente la barra y el botón Jugar. */
  ambientColor?: AmbientColorPalette | null;
}

export function GameDetailActionStrip({
  stats,
  ambientColor,
  isGameRunning,
  ...actionsProps
}: GameDetailActionStripProps) {
  const { t } = useTranslation();
  const { formattedDuration } = useGameSessionDuration({
    gameId: stats?.gameId,
    isRunning: isGameRunning,
  });

  const hasMeta = !!stats;
  const hasActions = Boolean(
    actionsProps.onPlay ||
    actionsProps.onInstall ||
    actionsProps.onOpenGraph ||
    actionsProps.onEdit ||
    actionsProps.onRemove
  );

  if (!hasActions && !hasMeta) {
    return null;
  }

  return (
    <div
      className="sticky top-2 z-30 flex flex-col gap-4 rounded-2xl bg-content1/85 px-4 py-3 backdrop-blur-xl sc-elevated transition-colors lg:flex-row lg:items-center lg:justify-between"
      style={
        ambientColor
          ? {
              backgroundImage: `linear-gradient(120deg, rgba(${ambientColor.rgb}, 0.14) 0%, transparent 55%)`,
            }
          : undefined
      }>
      <GameDetailActions isGameRunning={isGameRunning} ambientColor={ambientColor} {...actionsProps} />
      {hasMeta && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
          {isGameRunning && (
            <div className="flex items-center gap-2">
              <span className="relative flex size-2 shrink-0">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
                <span className="relative inline-flex size-2 rounded-full bg-success" />
              </span>
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[0.6rem] font-semibold uppercase tracking-[0.12em] text-success">
                  {t("library.detail.inSession", { defaultValue: "En sesión" })}
                </span>
                <span className="text-[0.8125rem] font-semibold tabular-nums text-success leading-tight">
                  {formattedDuration}
                </span>
              </div>
            </div>
          )}

          <StatTile
            icon={<Clock size={15} weight="light" />}
            label={t("library.playtime")}
            value={formatPlaytime(stats!.playtimeSeconds)}
          />

          <StatTile
            icon={<HardDrive size={15} weight="light" />}
            label={t("library.localSize")}
            value={formatBytes(stats!.localSizeBytes)}
          />

          {stats!.localLastModified && (
            <StatTile
              icon={<CalendarBlank size={15} weight="light" />}
              label={t("library.modified")}
              value={formatRelativeDate(stats!.localLastModified)}
            />
          )}

          {stats!.cloudLastModified && (
            <StatTile
              icon={<CloudCheck size={15} weight="light" className="text-success" />}
              label={t("library.cloud")}
              value={formatRelativeDate(stats!.cloudLastModified)}
            />
          )}
        </div>
      )}
    </div>
  );
}
