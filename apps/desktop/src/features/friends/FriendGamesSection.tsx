import { addTransitionType, startTransition, useCallback, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useLowPerformanceMode } from "@hooks/useLowPerformanceMode";
import { Button, Card, Spinner } from "@heroui/react";
import { Download, Settings2, UserPlus } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ConfiguredGame } from "@app-types/config";
import { GameCard } from "@features/games/GameCard";
import { formatSize } from "@utils/format";
import { formatGameDisplayName, findConfiguredGame } from "@utils/gameImage";
import type { FriendGameSummary } from "@hooks/useFriendsPage";
import { PublicProfileHero } from "@features/profile/PublicProfileHero";
import { STEAM_CATALOG_GAME_ID_PREFIX } from "@utils/steamCatalogGameId";
import { PresenceStatusChip } from "@features/friends/PresenceStatusChip";
import { PlayingStatusBadge } from "@features/games/PlayingStatusBadge";
import { useResolvedSteamAppIds } from "@hooks/useResolvedSteamAppIds";
import { useGameMediaBatch, getIsResolvingIds } from "@hooks/useGameMedia";
import { useGamesCardOrientation } from "@hooks/useGamesViewPreferences";

interface FriendProfileBannerProps {
  userIdDisplay: string;
  gameCount: number;
  onAddGamesPress: () => void;
  presenceStatus?: "offline" | "online" | "playing";
  presenceGameId?: string | null;
  presenceGameName?: string | null;
  presenceImageUrl?: string | null;
  presenceSteamAppId?: string | null;
  fallbackStartedAt?: number | null;
}

function FriendProfileBanner({
  userIdDisplay,
  gameCount,
  onAddGamesPress,
  presenceStatus,
  presenceGameId,
  presenceGameName,
  presenceImageUrl,
  presenceSteamAppId,
  fallbackStartedAt,
}: FriendProfileBannerProps) {
  const { t } = useTranslation();

  return (
    <Card className="border border-primary-200/50 bg-primary-50/30 dark:border-primary-500/20 dark:bg-primary-500/10">
      <Card.Content className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary-600 dark:text-primary-400">
            {t("friends.gamesSection.profileLoaded")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-mono text-sm text-foreground">{userIdDisplay}</p>
            {presenceStatus !== "playing" && <PresenceStatusChip status={presenceStatus} />}
          </div>
          <p className="text-xs text-default-500">{t("friends.gamesSection.gamesInProfile", { count: gameCount })}</p>
          {presenceStatus === "playing" && (presenceGameName || presenceGameId) ? (
            <div className="pt-1">
              <PlayingStatusBadge
                gameId={presenceGameId}
                gameName={presenceGameName}
                imageUrl={presenceImageUrl}
                steamAppId={presenceSteamAppId}
                fallbackStartedAt={fallbackStartedAt}
                userId={userIdDisplay}
                variant="inline"
                size="sm"
              />
            </div>
          ) : null}
        </div>
        <Button variant="outline" className="border-accent/40 text-accent" onPress={onAddGamesPress}>
          <UserPlus size={18} />
          {t("friends.gamesSection.actions.addGames")}
        </Button>
      </Card.Content>
    </Card>
  );
}

export interface FriendVisualProfileProps {
  readonly profileBackground?: string;
  readonly profileAvatar?: string;
  readonly profileFrame?: string;
  readonly totalPlaytimeSeconds: number;
}

interface FriendGamesSectionProps {
  userIdDisplay: string;
  /** Cuando el miembro comparte perfil con anfitriones y el viewer es el host, muestra hero rico. */
  friendVisualProfile?: FriendVisualProfileProps | null;
  summaries: FriendGameSummary[];
  presenceStatus?: "offline" | "online" | "playing";
  presenceGameId?: string | null;
  presenceGameName?: string | null;
  fallbackStartedAt?: number | null;
  copyingGameId: string | null;
  onAddGamesPress: () => void;
  onCopySaves: (gameId: string) => void;
  onUseAsTemplate: (game: ConfiguredGame) => void;
}

export function FriendGamesSection({
  userIdDisplay,
  friendVisualProfile,
  summaries,
  presenceStatus,
  presenceGameId,
  presenceGameName,
  fallbackStartedAt,
  copyingGameId,
  onAddGamesPress,
  onCopySaves,
  onUseAsTemplate,
}: FriendGamesSectionProps) {
  const { t } = useTranslation();
  const isLowPerf = useLowPerformanceMode();
  const navigate = useNavigate();
  const location = useLocation();

  const friendGames = useMemo(() => summaries.map((s) => s.game), [summaries]);
  const resolvedSteamAppIds = useResolvedSteamAppIds(friendGames);
  const isResolvingIds = getIsResolvingIds(friendGames, resolvedSteamAppIds);
  const { mediaBySteamAppId } = useGameMediaBatch({
    games: friendGames,
    resolvedSteamAppIds,
    isResolvingIds,
  });

  const activePlayingSummary = useMemo(() => {
    if (presenceStatus !== "playing") return null;
    const matched =
      findConfiguredGame(friendGames, presenceGameId) || findConfiguredGame(friendGames, presenceGameName);
    if (!matched) return null;
    return summaries.find((s) => s.game.id === matched.id) ?? null;
  }, [summaries, friendGames, presenceStatus, presenceGameId, presenceGameName]);

  const activeGameId = presenceGameId || activePlayingSummary?.game.id || null;
  const activeGameName =
    presenceGameName || (activePlayingSummary ? formatGameDisplayName(activePlayingSummary.game.id) : null);
  const activeImageUrl = activePlayingSummary?.game.imageUrl || null;
  const activeSteamAppId =
    activePlayingSummary?.game.steamAppId ||
    (activePlayingSummary ? resolvedSteamAppIds[activePlayingSummary.game.id] : null) ||
    null;

  const [openActionsGameId, setOpenActionsGameId] = useState<string | null>(null);

  const handleActionsMenuOpenChange = useCallback((open: boolean, gameId: string) => {
    setOpenActionsGameId(open ? gameId : null);
  }, []);

  const handleCardNavigate = useCallback(
    (game: ConfiguredGame) => {
      const targetId = game.steamAppId ? `${STEAM_CATALOG_GAME_ID_PREFIX}${game.steamAppId}` : game.id;

      if (isLowPerf) {
        navigate(`/games/${targetId}`, {
          state: { resolvedSteamAppId: game.steamAppId, from: `${location.pathname}${location.search}` },
        });
        return;
      }
      startTransition(() => {
        addTransitionType("game-detail");
        navigate(`/games/${targetId}`, {
          state: { resolvedSteamAppId: game.steamAppId, from: `${location.pathname}${location.search}` },
        });
      });
    },
    [navigate, location, isLowPerf]
  );

  const profileHeader =
    friendVisualProfile != null ? (
      <div className="space-y-3">
        <PublicProfileHero
          displayName={userIdDisplay}
          profileBackground={friendVisualProfile.profileBackground}
          profileAvatar={friendVisualProfile.profileAvatar}
          profileFrame={friendVisualProfile.profileFrame}
          totalPlaytimeSeconds={friendVisualProfile.totalPlaytimeSeconds}
          gamesCount={summaries.length}
          statusContent={
            <div className="flex flex-wrap items-center justify-end gap-2">
              {presenceStatus !== "playing" && <PresenceStatusChip status={presenceStatus} />}
              {presenceStatus === "playing" && (activeGameName || activeGameId) ? (
                <PlayingStatusBadge
                  gameId={activeGameId}
                  gameName={activeGameName}
                  imageUrl={activeImageUrl}
                  steamAppId={activeSteamAppId}
                  fallbackStartedAt={fallbackStartedAt}
                  userId={userIdDisplay}
                  variant="inline"
                  size="sm"
                />
              ) : null}
            </div>
          }
        />
        <div className="flex justify-end">
          <Button variant="outline" className="border-accent/40 text-accent" onPress={onAddGamesPress}>
            <UserPlus size={18} />
            {t("friends.gamesSection.actions.addGames")}
          </Button>
        </div>
      </div>
    ) : (
      <FriendProfileBanner
        userIdDisplay={userIdDisplay}
        gameCount={summaries.length}
        presenceStatus={presenceStatus}
        presenceGameId={activeGameId}
        presenceGameName={activeGameName}
        presenceImageUrl={activeImageUrl}
        presenceSteamAppId={activeSteamAppId}
        fallbackStartedAt={fallbackStartedAt}
        onAddGamesPress={onAddGamesPress}
      />
    );

  if (summaries.length === 0) {
    return (
      <div className="space-y-4">
        {profileHeader}
        <Card>
          <Card.Content className="flex flex-col items-center gap-3 py-10 text-center">
            <p className="text-default-500">{t("friends.gamesSection.noGames")}</p>
          </Card.Content>
        </Card>
      </div>
    );
  }

  const cardOrientation = useGamesCardOrientation();
  const isHorizontal = cardOrientation === "horizontal";

  return (
    <div className="space-y-4">
      {profileHeader}
      <div
        className={
          isHorizontal
            ? "grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4"
            : "grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-4"
        }>
        {summaries.map(({ game, fileCount, totalSize }) => {
          const hasSaves = fileCount > 0;
          const isCopying = copyingGameId === game.id;
          return (
            <div key={game.id} className="space-y-1">
              <GameCard
                game={game}
                orientation={cardOrientation}
                resolvedSteamAppId={resolvedSteamAppIds[game.id] ?? game.steamAppId}
                isLoading={isResolvingIds}
                mediaBySteamAppId={mediaBySteamAppId ?? null}
                mediaFromBatch
                actionsMenuOpen={openActionsGameId === game.id}
                onActionsMenuOpenChange={handleActionsMenuOpenChange}
                onCardNavigate={handleCardNavigate}
              />
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-default-500">
                    {t("friends.gamesSection.inCloudFriend")}{" "}
                    {hasSaves
                      ? t("friends.gamesSection.filesStats", { count: fileCount, size: formatSize(totalSize) })
                      : t("friends.gamesSection.noSaves")}
                  </p>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="bg-accent/15 text-accent"
                    isDisabled={!hasSaves || !!copyingGameId}
                    isPending={isCopying}
                    onPress={() => onCopySaves(game.id)}>
                    {isCopying ? <Spinner size="sm" color="current" /> : <Download size={14} />}
                    {t("friends.gamesSection.actions.copySaves")}
                  </Button>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button size="sm" variant="ghost" onPress={() => onUseAsTemplate(game)}>
                    <Settings2 size={14} />
                    {t("friends.gamesSection.actions.useTemplate")}
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
