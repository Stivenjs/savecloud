import { useCallback, useMemo, useState } from "react";
import { Button, Card, Skeleton, Spinner } from "@heroui/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowsClockwise, HardDrive, Warning } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { CONFIG_QUERY_KEY } from "@hooks/useConfig";
import { LIBRARY_QUERY_KEY } from "@hooks/useLibrary";
import {
  cleanupAppCache,
  cleanupGameBackups,
  getStorageOverview,
  type StorageDriveInfo,
  type StorageGameItem,
} from "@services/tauri";
import { formatBytes } from "@utils/format";
import { getUnknownErrorMessage } from "@utils/errorMessage";
import { toastError, toastInfo, toastSuccess } from "@utils/toast";
import { MoveGameModal, STORAGE_OVERVIEW_QUERY_KEY } from "./MoveGameModal";
import { StorageDriveBar } from "./StorageDriveBar";
import { StorageGameRow } from "./StorageGameRow";

type StorageSortKey = "size" | "name" | "backups";

const ALL_DRIVES_KEY = "__all__" as const;

export function StorageManagerSection() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const [selectedDriveKey, setSelectedDriveKey] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<StorageSortKey>("size");
  const [movingGame, setMovingGame] = useState<StorageGameItem | null>(null);
  const [cleaningGameId, setCleaningGameId] = useState<string | null>(null);

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: STORAGE_OVERVIEW_QUERY_KEY,
    queryFn: getStorageOverview,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  const invalidateStorageAndLibrary = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: STORAGE_OVERVIEW_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: CONFIG_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: LIBRARY_QUERY_KEY }),
    ]);
  }, [queryClient]);

  const cleanupCacheMutation = useMutation({
    mutationFn: cleanupAppCache,
    onSuccess: async (freedBytes) => {
      await invalidateStorageAndLibrary();
      if (freedBytes > 0) {
        toastSuccess(
          t("storage.toast.cacheCleanedTitle"),
          t("storage.toast.cacheCleanedDesc", { size: formatBytes(freedBytes) })
        );
      } else {
        toastInfo(t("storage.toast.cacheAlreadyCleanTitle"));
      }
    },
    onError: (err) => {
      toastError(t("storage.toast.cacheCleanErrorTitle"), getUnknownErrorMessage(err));
    },
  });

  const cleanupBackupsMutation = useMutation({
    mutationFn: ({ gameId }: { gameId: string; displayName: string }) => cleanupGameBackups(gameId, 1),
    onMutate: ({ gameId }) => {
      setCleaningGameId(gameId);
    },
    onSuccess: async (result, { displayName }) => {
      await invalidateStorageAndLibrary();
      if (result.removedCount > 0) {
        toastSuccess(
          t("storage.toast.backupsCleanedTitle"),
          t("storage.toast.backupsCleanedDesc", {
            game: displayName,
            count: result.removedCount,
            size: formatBytes(result.freedBytes),
          })
        );
      } else {
        toastInfo(t("storage.toast.noBackupsRemovedTitle"));
      }
    },
    onError: (err) => {
      toastError(t("storage.toast.backupsCleanErrorTitle"), getUnknownErrorMessage(err));
    },
    onSettled: () => {
      setCleaningGameId(null);
    },
  });

  const drives = useMemo(() => data?.drives ?? [], [data?.drives]);
  const games = useMemo(() => data?.games ?? [], [data?.games]);

  const activeDriveKey = useMemo(() => {
    if (selectedDriveKey === ALL_DRIVES_KEY) return ALL_DRIVES_KEY;
    if (selectedDriveKey && drives.some((d) => d.mountPoint === selectedDriveKey)) {
      return selectedDriveKey;
    }
    return drives[0]?.mountPoint ?? ALL_DRIVES_KEY;
  }, [drives, selectedDriveKey]);

  const activeDrive: StorageDriveInfo | null = useMemo(() => {
    if (drives.length === 0) return null;
    if (activeDriveKey === ALL_DRIVES_KEY) {
      return drives.reduce<StorageDriveInfo>(
        (acc, drive) => ({
          mountPoint: ALL_DRIVES_KEY,
          name: t("storage.drive.allDrives"),
          totalSpace: acc.totalSpace + drive.totalSpace,
          availableSpace: acc.availableSpace + drive.availableSpace,
          usedSpace: acc.usedSpace + drive.usedSpace,
          gamesSpace: acc.gamesSpace + drive.gamesSpace,
          backupsSpace: acc.backupsSpace + drive.backupsSpace,
          otherSpace: acc.otherSpace + drive.otherSpace,
          isRemovable: false,
          gameCount: acc.gameCount + drive.gameCount,
        }),
        {
          mountPoint: ALL_DRIVES_KEY,
          name: t("storage.drive.allDrives"),
          totalSpace: 0,
          availableSpace: 0,
          usedSpace: 0,
          gamesSpace: 0,
          backupsSpace: 0,
          otherSpace: 0,
          isRemovable: false,
          gameCount: 0,
        }
      );
    }
    return drives.find((d) => d.mountPoint === activeDriveKey) ?? drives[0] ?? null;
  }, [activeDriveKey, drives, t]);

  const filteredAndSortedGames = useMemo(() => {
    const filtered =
      activeDriveKey === ALL_DRIVES_KEY
        ? games
        : games.filter((g) => g.mountPoint?.toLowerCase() === activeDriveKey.toLowerCase());

    return [...filtered].sort((a, b) => {
      switch (sortKey) {
        case "name":
          return a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" });
        case "backups":
          return b.backupsSizeBytes - a.backupsSizeBytes || b.installSizeBytes - a.installSizeBytes;
        case "size":
        default:
          return b.installSizeBytes - a.installSizeBytes || a.displayName.localeCompare(b.displayName);
      }
    });
  }, [activeDriveKey, games, sortKey]);

  const handleMoveGame = useCallback((game: StorageGameItem) => {
    setMovingGame(game);
  }, []);

  const handleCleanupBackups = useCallback(
    (game: StorageGameItem) => {
      cleanupBackupsMutation.mutate({ gameId: game.gameId, displayName: game.displayName });
    },
    [cleanupBackupsMutation]
  );

  const handleCleanupCache = useCallback(() => {
    cleanupCacheMutation.mutate();
  }, [cleanupCacheMutation]);

  const handleCloseMoveModal = useCallback(() => {
    setMovingGame(null);
  }, []);

  if (isLoading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-48 rounded-md" />
            <Skeleton className="h-3.5 w-72 rounded-md" />
          </div>
          <Skeleton className="h-8 w-24 rounded-lg" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-28 rounded-xl" />
          <Skeleton className="h-9 w-28 rounded-xl" />
        </div>
        <Card className="bg-content1 sc-elevated">
          <Card.Content className="gap-4 p-5">
            <Skeleton className="h-10 w-64 rounded-xl" />
            <Skeleton className="h-3.5 w-full rounded-full" />
            <div className="flex gap-4">
              <Skeleton className="h-3 w-24 rounded" />
              <Skeleton className="h-3 w-24 rounded" />
              <Skeleton className="h-3 w-24 rounded" />
            </div>
          </Card.Content>
        </Card>
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="rounded-xl bg-content1 sc-elevated p-6 text-center space-y-3">
        <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-danger/12 text-danger">
          <Warning size={22} weight="light" />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-medium text-foreground">{t("storage.error.title")}</p>
          <p className="text-xs text-default-500">{getUnknownErrorMessage(error)}</p>
        </div>
        <Button size="sm" variant="secondary" onPress={() => void refetch()}>
          <ArrowsClockwise size={15} weight="light" />
          <span>{t("storage.actions.retry")}</span>
        </Button>
      </div>
    );
  }

  const canMoveToAnotherDrive = drives.length > 1;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">{t("storage.title")}</h2>
          <p className="mt-0.5 text-xs text-default-500">{t("storage.subtitle")}</p>
        </div>

        <Button size="sm" variant="tertiary" isPending={isFetching} onPress={() => void refetch()}>
          {isFetching ? <Spinner size="sm" color="current" /> : <ArrowsClockwise size={15} weight="light" />}
          <span>{t("storage.actions.refresh")}</span>
        </Button>
      </div>

      {/* Drive Selector Tabs */}
      {drives.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label={t("storage.drive.selectorAria")}>
          {drives.map((drive) => {
            const selected = activeDriveKey === drive.mountPoint;
            const shortLabel = drive.name?.trim() ? `${drive.name} (${drive.mountPoint})` : drive.mountPoint;
            return (
              <button
                key={drive.mountPoint}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setSelectedDriveKey(drive.mountPoint)}
                className={[
                  "flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors duration-150",
                  selected
                    ? "bg-primary text-primary-foreground"
                    : "bg-content2 text-default-600 hover:bg-content3 hover:text-foreground",
                ].join(" ")}>
                <HardDrive size={15} weight="light" className="shrink-0" />
                <span className="truncate max-w-44">{shortLabel}</span>
                <span
                  className={[
                    "rounded-md px-1.5 py-0.5 text-[10px] tabular-nums",
                    selected ? "bg-primary-foreground/15 text-primary-foreground" : "bg-content3/70 text-default-500",
                  ].join(" ")}>
                  {formatBytes(drive.availableSpace)}
                </span>
              </button>
            );
          })}

          {drives.length > 1 ? (
            <button
              type="button"
              role="tab"
              aria-selected={activeDriveKey === ALL_DRIVES_KEY}
              onClick={() => setSelectedDriveKey(ALL_DRIVES_KEY)}
              className={[
                "flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors duration-150",
                activeDriveKey === ALL_DRIVES_KEY
                  ? "bg-primary text-primary-foreground"
                  : "bg-content2 text-default-600 hover:bg-content3 hover:text-foreground",
              ].join(" ")}>
              <span>{t("storage.drive.allDrives")}</span>
              <span
                className={[
                  "rounded-md px-1.5 py-0.5 text-[10px] tabular-nums",
                  activeDriveKey === ALL_DRIVES_KEY
                    ? "bg-primary-foreground/15 text-primary-foreground"
                    : "bg-content3/70 text-default-500",
                ].join(" ")}>
                {games.length}
              </span>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Selected Drive Storage Bar */}
      {activeDrive ? (
        <StorageDriveBar
          drive={activeDrive}
          cacheBytes={data.cacheBytes}
          isCleaningCache={cleanupCacheMutation.isPending}
          onCleanupCache={handleCleanupCache}
        />
      ) : null}

      {/* Games List Container */}
      <div className="rounded-xl bg-content1 sc-elevated p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-foreground">{t("storage.gamesList.title")}</h3>
            <span className="rounded-full bg-content2 px-2 py-0.5 text-[11px] font-medium text-default-500 tabular-nums">
              {filteredAndSortedGames.length}
            </span>
          </div>

          <div className="flex items-center gap-1 rounded-xl bg-content2 p-1">
            {(["size", "name", "backups"] as const).map((key) => {
              const active = sortKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSortKey(key)}
                  className={[
                    "cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-colors duration-150",
                    active ? "bg-primary text-primary-foreground" : "text-default-500 hover:text-foreground",
                  ].join(" ")}>
                  {t(`storage.sort.${key}`)}
                </button>
              );
            })}
          </div>
        </div>

        {filteredAndSortedGames.length === 0 ? (
          <div className="rounded-xl bg-content2/50 py-10 text-center space-y-1">
            <p className="text-sm font-medium text-default-600">{t("storage.gamesList.emptyTitle")}</p>
            <p className="text-xs text-default-400">{t("storage.gamesList.emptySubtitle")}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {filteredAndSortedGames.map((game) => (
              <StorageGameRow
                key={game.gameId}
                game={game}
                isCleaningBackups={cleaningGameId === game.gameId}
                canMoveToAnotherDrive={canMoveToAnotherDrive}
                onMove={handleMoveGame}
                onCleanupBackups={handleCleanupBackups}
              />
            ))}
          </div>
        )}
      </div>

      {/* Move Game Modal */}
      <MoveGameModal game={movingGame} drives={drives} onClose={handleCloseMoveModal} />
    </div>
  );
}
