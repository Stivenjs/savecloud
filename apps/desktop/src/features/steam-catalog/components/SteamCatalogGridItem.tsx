import { memo, startTransition, addTransitionType } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, ListBox, Select, Skeleton, cn } from "@heroui/react";
import { ArrowUpRight } from "lucide-react";
import type { CatalogListItem, SteamAppdetailsMediaResult, SourceBestMatch } from "@services/tauri";
import type { ConfiguredGame } from "@app-types/config";
import { GameCard } from "@features/games/GameCard";
import { catalogListItemToConfiguredGame } from "@features/steam-catalog/model/catalogConfiguredGame";
import { sourceCandidateKey } from "@utils/sourceMatch";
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

const CONSOLE_SOURCE_ITEM_CLASS =
  "min-h-14 rounded-lg px-4 py-2 text-base font-semibold leading-snug text-foreground sm:text-lg data-[hovered=true]:bg-default-200/55 dark:data-[hovered=true]:bg-default-100/25";

export const CatalogGridItem = memo(function CatalogGridItem({
  item,
  libraryGame,
  mediaBySteamAppId,
  match,
  selectKey,
  isMatchingPending,
  onPickChange,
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
        <div className={cn("flex flex-col justify-end gap-1.5", consoleMode ? "min-h-26" : "min-h-18")}>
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
              <ArrowUpRight size={14} />
            </Button>
          ) : best ? (
            <>
              {candidates.length > 1 ? (
                <Select
                  variant="secondary"
                  className="w-full"
                  placeholder={best ? `${best.source_name} — ${best.item_title}` : t("steamCatalog.grid.source")}
                  aria-label={t("steamCatalog.grid.chooseSource", { name: item.name })}
                  selectionMode="single"
                  value={selectKey ?? sourceCandidateKey(best)}
                  onChange={(key) => {
                    onPickChange(item.name, key != null ? String(key) : sourceCandidateKey(best));
                  }}>
                  <Select.Trigger
                    className={cn(
                      "w-full min-w-0 overflow-hidden",
                      consoleMode ? "h-12 min-h-12 rounded-xl text-base" : "h-8 min-h-8 rounded-medium text-xs"
                    )}>
                    <Select.Value
                      className={cn(
                        "min-w-0 flex-1 truncate text-left",
                        consoleMode ? "text-base font-semibold" : "text-xs font-medium"
                      )}
                    />
                    <Select.Indicator className="shrink-0" />
                  </Select.Trigger>
                  <Select.Popover className={consoleMode ? "min-w-[var(--trigger-width)] p-2 text-base" : undefined}>
                    <ListBox className={consoleMode ? "max-h-[520px] gap-1 px-1 py-2" : undefined}>
                      {candidates.map((c) => (
                        <ListBox.Item
                          key={sourceCandidateKey(c)}
                          id={sourceCandidateKey(c)}
                          textValue={`${c.source_name} ${c.item_title}`}
                          className={consoleMode ? CONSOLE_SOURCE_ITEM_CLASS : undefined}>
                          {c.source_name} — {c.item_title}
                          <ListBox.ItemIndicator />
                        </ListBox.Item>
                      ))}
                    </ListBox>
                  </Select.Popover>
                </Select>
              ) : null}
              <Button
                size={consoleMode ? "md" : "sm"}
                variant="primary"
                className={cn(
                  "w-full font-semibold tracking-wide shadow-sm shadow-primary/20 transition-all duration-150 hover:shadow-md hover:shadow-primary/30 hover:brightness-110 active:scale-[0.98]",
                  consoleMode ? "h-11 text-base rounded-xl" : "h-8 text-xs rounded-medium"
                )}
                onPress={() => onInstall(item.name)}>
                {t("steamCatalog.grid.install")}
              </Button>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center py-2">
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
