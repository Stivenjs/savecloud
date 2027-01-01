import { useState } from "react";
import { Button, Checkbox, Dropdown, Input, Popover, Spinner, Tooltip } from "@heroui/react";
import {
  DotsThree,
  DownloadSimple,
  FilmStrip,
  FolderSimplePlus,
  GameController,
  Graph,
  Play,
  Plus,
  Star,
} from "@phosphor-icons/react";
import type { ConfiguredGame } from "@app-types/config";
import type { GameActionsMenuModelProps } from "@features/games/game-actions";
import { GameActionsDropdownMenu } from "@features/games/game-actions";
import type { AmbientColorPalette } from "@hooks/useAmbientColor";
import { isGameFavorite, useLibraryOrganizationStore } from "@store/LibraryOrganizationStore";
import { useTranslation } from "react-i18next";

export type GameDetailActionsProps = Omit<GameActionsMenuModelProps, "surface"> & {
  /** Lanza el archivo configurado en el drawer (Ejecución). Deshabilitado si no hay ruta. */
  onPlay?: (game: ConfiguredGame) => void;
  /** Permite instalar el juego si no está instalado o proviene del catálogo. */
  onInstall?: () => void;
  /** Indica si la app está en proceso de lanzar el juego (esperando respuesta del backend/SO). */
  isStartingPlay?: boolean;
  /** Abre el mapa visual del juego. */
  onOpenGraph?: (game: ConfiguredGame) => void;
  /** Color ambiental extraído del arte del juego para el botón principal Jugar/Instalar. */
  ambientColor?: AmbientColorPalette | null;
};

export function GameDetailActions({
  game,
  isGameRunning,
  isStartingPlay,
  isUploadTooLarge,
  isSyncing,
  isDownloading,
  isFullBackupUploading,
  onPlay,
  onInstall,
  onOpenGraph,
  ambientColor,
  ...menuProps
}: GameDetailActionsProps) {
  const { t } = useTranslation();
  const isFavorited = useLibraryOrganizationStore((s) => isGameFavorite(s.favoriteIds, game.id));
  const toggleFavorite = useLibraryOrganizationStore((s) => s.toggleFavorite);
  const collections = useLibraryOrganizationStore((s) => s.collections);
  const toggleGameInCollection = useLibraryOrganizationStore((s) => s.toggleGameInCollection);
  const createCollection = useLibraryOrganizationStore((s) => s.createCollection);
  const [newCollectionName, setNewCollectionName] = useState("");
  const normalizedGameId = game.id.trim().toLowerCase();
  const canPlay = Boolean(game.launchExecutablePath?.trim());
  const playDisabled = !canPlay || Boolean(isGameRunning) || Boolean(isStartingPlay);
  const playTitle = !canPlay
    ? t("library.gameDetailActions.configureExecutable")
    : isGameRunning
      ? t("library.gameDetailActions.gameRunning")
      : undefined;

  const getPlayButtonContent = () => {
    if (!canPlay && onInstall) {
      return {
        label: t("library.detail.install", "Instalar"),
        icon: <DownloadSimple size={20} weight="light" />,
        isLoading: false,
        variant: "primary" as const,
        extraClassName: "",
        isInstall: true,
      };
    }
    if (isStartingPlay) {
      return {
        label: t("library.starting"),
        icon: undefined,
        isLoading: true,
        variant: "primary" as const,
        extraClassName: "",
        isInstall: false,
      };
    }
    if (isGameRunning) {
      return {
        label: t("library.running"),
        icon: <GameController size={20} weight="light" />,
        isLoading: false,
        variant: "secondary" as const,
        extraClassName: "bg-success/15 text-success",
        isInstall: false,
      };
    }
    return {
      label: t("library.launch"),
      icon: <Play size={18} weight="fill" />,
      isLoading: false,
      variant: "primary" as const,
      extraClassName: "",
      isInstall: false,
    };
  };

  const playConfig = getPlayButtonContent();

  const hasActions = Boolean(
    menuProps.onEdit ||
    menuProps.onRemove ||
    menuProps.onOpenFolder ||
    menuProps.onRecoverFromCloud ||
    menuProps.onSync ||
    menuProps.onFullBackupUpload ||
    menuProps.onShare ||
    menuProps.onUploadClip ||
    menuProps.onOpenClips ||
    onOpenGraph
  );

  const showPrimaryButton = Boolean(onPlay || (onInstall && !canPlay));

  if (!showPrimaryButton && !hasActions) {
    return null;
  }

  return (
    <div className="flex items-center gap-2">
      {showPrimaryButton && (
        <Button
          variant={playConfig.variant}
          size="lg"
          isPending={playConfig.isLoading}
          isDisabled={playConfig.isInstall ? false : playDisabled}
          aria-label={playConfig.isInstall ? undefined : playTitle}
          style={
            ambientColor && playConfig.variant === "primary"
              ? {
                  backgroundColor: ambientColor.hex,
                  color: ambientColor.foreground,
                }
              : undefined
          }
          className={`h-11 min-w-32 gap-2 px-6 text-sm font-semibold transition-all duration-200 hover:brightness-110 active:scale-[0.97] ${playConfig.extraClassName}`}
          onPress={() => (playConfig.isInstall ? onInstall?.() : onPlay?.(game))}>
          {playConfig.isLoading ? <Spinner size="sm" color="current" /> : playConfig.icon}
          {playConfig.label}
        </Button>
      )}

      <div className="flex items-center gap-1">
        {!playConfig.isInstall && (
          <>
            <Tooltip delay={400} closeDelay={0}>
              <Tooltip.Trigger>
                <Button
                  variant="ghost"
                  isIconOnly
                  size="sm"
                  aria-label={isFavorited ? "Quitar de favoritos" : "Marcar como favorito"}
                  className={
                    isFavorited ? "text-amber-400 hover:text-amber-300" : "text-default-500 hover:text-foreground"
                  }
                  onPress={() => toggleFavorite(game.id)}>
                  <Star size={19} weight={isFavorited ? "fill" : "light"} />
                </Button>
              </Tooltip.Trigger>
              <Tooltip.Content>{isFavorited ? "Quitar de favoritos" : "Añadir a favoritos"}</Tooltip.Content>
            </Tooltip>

            <Popover>
              <Button
                variant="ghost"
                isIconOnly
                size="sm"
                aria-label="Colecciones"
                className="text-default-500 hover:text-foreground">
                <FolderSimplePlus size={19} weight="light" />
              </Button>
              <Popover.Content placement="bottom end" className="w-60 p-0">
                <Popover.Dialog className="flex flex-col gap-2 p-3 outline-none">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-default-400">Colecciones</p>
                  <div className="flex max-h-44 flex-col gap-1 overflow-y-auto">
                    {collections.map((col) => {
                      const inCol = col.gameIds.includes(normalizedGameId);
                      return (
                        <Checkbox
                          key={col.id}
                          isSelected={inCol}
                          onChange={() => toggleGameInCollection(col.id, game.id)}
                          className="w-full rounded-lg px-1.5 py-1 hover:bg-content2">
                          <Checkbox.Content className="flex w-full items-center gap-2 text-xs font-medium">
                            <Checkbox.Control className="shrink-0">
                              <Checkbox.Indicator />
                            </Checkbox.Control>
                            <span className="truncate">{col.name}</span>
                          </Checkbox.Content>
                        </Checkbox>
                      );
                    })}
                  </div>
                  <form
                    className="flex items-center gap-1.5 border-t border-divider pt-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const created = createCollection(newCollectionName);
                      if (created) {
                        toggleGameInCollection(created.id, game.id);
                        setNewCollectionName("");
                      }
                    }}>
                    <Input
                      value={newCollectionName}
                      onChange={(e) => setNewCollectionName(e.target.value)}
                      placeholder="Nueva colección..."
                      aria-label="Nueva colección"
                      className="h-7 flex-1 text-xs"
                    />
                    <Button
                      type="submit"
                      isIconOnly
                      size="sm"
                      variant="secondary"
                      isDisabled={!newCollectionName.trim()}
                      aria-label="Crear colección"
                      className="h-7 w-7 min-w-0 shrink-0">
                      <Plus size={14} weight="light" />
                    </Button>
                  </form>
                </Popover.Dialog>
              </Popover.Content>
            </Popover>
          </>
        )}

        {menuProps.onOpenClips && (
          <Tooltip delay={400} closeDelay={0}>
            <Tooltip.Trigger>
              <Button
                variant="ghost"
                isIconOnly
                size="sm"
                className="text-default-500 hover:text-foreground"
                onPress={() => menuProps.onOpenClips?.(game)}>
                <FilmStrip size={19} weight="light" />
              </Button>
            </Tooltip.Trigger>
            <Tooltip.Content>{t("library.clips")}</Tooltip.Content>
          </Tooltip>
        )}

        {onOpenGraph && (
          <Tooltip delay={400} closeDelay={0}>
            <Tooltip.Trigger>
              <Button
                variant="ghost"
                isIconOnly
                size="sm"
                className="text-default-500 hover:text-foreground"
                onPress={() => onOpenGraph(game)}>
                <Graph size={19} weight="light" />
              </Button>
            </Tooltip.Trigger>
            <Tooltip.Content>{t("library.viewMap")}</Tooltip.Content>
          </Tooltip>
        )}

        {/* Solo mostramos el Dropdown si hay acciones válidas */}
        {hasActions && (
          <Dropdown>
            <Button variant="ghost" isIconOnly size="sm" className="text-default-500 hover:text-foreground">
              <DotsThree size={20} weight="bold" />
            </Button>
            <Dropdown.Popover placement="bottom end">
              <GameActionsDropdownMenu
                surface="detail"
                game={game}
                isGameRunning={isGameRunning}
                isUploadTooLarge={isUploadTooLarge}
                isSyncing={isSyncing}
                isDownloading={isDownloading}
                isFullBackupUploading={isFullBackupUploading}
                {...menuProps}
              />
            </Dropdown.Popover>
          </Dropdown>
        )}
      </div>
    </div>
  );
}
