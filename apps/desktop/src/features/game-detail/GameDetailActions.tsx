import { Button, Dropdown, Spinner, Tooltip } from "@heroui/react";
import { DotsThree, DownloadSimple, FilmStrip, GameController, Graph, Play } from "@phosphor-icons/react";
import type { ConfiguredGame } from "@app-types/config";
import type { GameActionsMenuModelProps } from "@features/games/game-actions";
import { GameActionsDropdownMenu } from "@features/games/game-actions";
import type { AmbientColorPalette } from "@hooks/useAmbientColor";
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
