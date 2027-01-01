import { memo, startTransition, addTransitionType } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, Skeleton, cn } from "@heroui/react";
import { ArrowUpRight, DownloadSimple } from "@phosphor-icons/react";
import type { CatalogListItem, SteamAppdetailsMediaResult, SourceBestMatch } from "@services/tauri";
import type { ConfiguredGame } from "@app-types/config";
import { GameCard } from "@features/games/GameCard";
import { catalogListItemToConfiguredGame } from "@features/steam-catalog/model/catalogConfiguredGame";
import { useShellUiStore } from "@store/ShellUiStore";

import type { GamesCardOrientation } from "@hooks/useGamesViewPreferences";

export type CatalogGridItemProps = {
  item: CatalogListItem;
  libraryGame?: ConfiguredGame;
  mediaBySteamAppId: Record<string, SteamAppdetailsMediaResult> | null;
  match: SourceBestMatch[] | undefined;
  selectKey: string | undefined;
  isMatchingPending: boolean;
  onPickChange: (gameName: string, key: string) => void;
  onInstall: (gameName: string) => void;
  onCatalogContextMenu?: (e: React.MouseEvent, game: ConfiguredGame, item: CatalogListItem) => void;
  consoleMode?: boolean;
  orientation?: GamesCardOrientation;
  priority?: boolean;
};

export const CatalogGridItem = memo(function CatalogGridItem({
  item,
  libraryGame,
  mediaBySteamAppId,
  match,
  isMatchingPending,
  onInstall,
  consoleMode = false,
  orientation = "vertical",
  priority = false,
}: CatalogGridItemProps) {
  const { t } = useTranslation();
  const game = libraryGame ?? catalogListItemToConfiguredGame(item);
  const navigate = useNavigate();
  const location = useLocation();
  const candidates = match ?? [];
  const best = candidates.length > 0 ? candidates[0] : undefined;

  const openGame = () => {
    const currentY = window.scrollY || document.documentElement.scrollTop;
    if (currentY > 0) {
      useShellUiStore.getState().setScrollPosition("catalog", currentY);
    }
    const targetId = libraryGame ? libraryGame.id : game.id;
    const state = {
      resolvedSteamAppId: item.steamAppId,
      catalogDisplayName: item.name,
      from: `${location.pathname}${location.search}`,
    };

    if (currentY > 0) {
      navigate(`/games/${targetId}`, { state });
      return;
    }

    startTransition(() => {
      addTransitionType("game-detail");
      navigate(`/games/${targetId}`, { state });
    });
  };

  return (
    <div className="w-full">
      <div className="space-y-2">
        <div
          className="overflow-hidden rounded-xl 
                    transition-all duration-200 
                    group-hover/card:shadow-lg group-hover/card:shadow-primary/10
                    group-hover/card:-translate-y-0.5">
          <GameCard
            variant="catalog"
            orientation={orientation}
            priority={priority}
            game={game}
            cardTitle={item.name}
            resolvedSteamAppId={item.steamAppId}
            mediaBySteamAppId={mediaBySteamAppId ?? null}
            mediaFromBatch
            onCardNavigate={openGame}
          />
        </div>
        <div className={cn("flex flex-col justify-end", consoleMode ? "min-h-12" : "min-h-9")}>
          {isMatchingPending ? (
            <Skeleton className={cn("w-full", consoleMode ? "h-11 rounded-xl" : "h-8 rounded-medium")} />
          ) : libraryGame ? (
            <Button
              size={consoleMode ? "md" : "sm"}
              variant="secondary"
              onPress={openGame}
              className={cn(
                "w-full font-semibold bg-content2 text-foreground transition-colors duration-150 hover:bg-content3 active:scale-[0.98]",
                consoleMode ? "h-11 text-base rounded-xl" : "h-8 text-xs rounded-medium"
              )}>
              {t("steamCatalog.grid.openInLibrary")}
              <ArrowUpRight size={14} weight="light" />
            </Button>
          ) : best ? (
            <Button
              size={consoleMode ? "md" : "sm"}
              variant="primary"
              className={cn(
                "w-full font-semibold tracking-wide transition-all duration-150 active:scale-[0.98]",
                consoleMode ? "h-11 text-base rounded-xl" : "h-8 text-xs rounded-medium"
              )}
              onPress={() => onInstall(item.name)}>
              <DownloadSimple size={consoleMode ? 17 : 14} weight="light" />
              <span>{t("steamCatalog.grid.install")}</span>
              {candidates.length > 1 ? (
                <span className="ml-0.5 rounded-md bg-primary-foreground/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none tabular-nums">
                  {candidates.length}
                </span>
              ) : null}
            </Button>
          ) : (
            <div className="flex flex-1 items-center justify-center py-1.5">
              <p className={cn("text-center text-default-400 font-medium", consoleMode ? "text-sm" : "text-xs")}>
                {t("steamCatalog.grid.notAvailable")}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
