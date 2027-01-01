import { memo, useEffect, useMemo, useState } from "react";
import { Avatar, Button, Tooltip } from "@heroui/react";
import { useTranslation } from "react-i18next";
import { useTheme } from "@components/theme/ThemeProvider";
import {
  Books,
  ClockCounterClockwise,
  GameController,
  GearSix,
  MonitorPlay,
  Moon,
  Sun,
  Users,
} from "@phosphor-icons/react";
import { ProfileAvatarVisual } from "@features/profile/ProfileAvatarVisual";
import { resolveProfileAsset } from "@utils/profileMedia";
import { NotificationCenter } from "@components/layout/NotificationCenter";
import { CloudMembersLauncher } from "@features/friends/CloudMembersLauncher";
import { openOrFocusSettingsWindow } from "@/windows/settingsWindow";
import type { ConnectionStatus } from "@hooks/useLastSyncInfo";

export interface XboxSidebarProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  userId?: string | null;
  profileAvatar?: string | null;
  profileFrame?: string | null;
  hasSyncConfig?: boolean;
  connectionStatus?: ConnectionStatus;
  onOpenProfile: () => void;
  onIntentOpenProfile?: () => void;
}

interface XboxNavItem {
  id: string;
  translationKey: string;
  fallbackLabel: string;
  icon: React.ReactNode;
}

const XBOX_NAV_ITEMS: XboxNavItem[] = [
  {
    id: "/",
    translationKey: "nav.library",
    fallbackLabel: "Biblioteca",
    icon: <GameController size={22} weight="light" />,
  },
  {
    id: "/catalog",
    translationKey: "nav.catalog",
    fallbackLabel: "Catálogo",
    icon: <Books size={22} weight="light" />,
  },
  {
    id: "/remote-play",
    translationKey: "nav.remotePlay",
    fallbackLabel: "Remote Play",
    icon: <MonitorPlay size={22} weight="light" />,
  },
  {
    id: "/friends",
    translationKey: "nav.social",
    fallbackLabel: "Social",
    icon: <Users size={22} weight="light" />,
  },
  {
    id: "/history",
    translationKey: "nav.activity",
    fallbackLabel: "Actividad",
    icon: <ClockCounterClockwise size={22} weight="light" />,
  },
];

export const XboxSidebar = memo(function XboxSidebar({
  currentPath,
  onNavigate,
  userId,
  profileAvatar,
  profileFrame,
  hasSyncConfig,
  connectionStatus,
  onOpenProfile,
  onIntentOpenProfile,
}: XboxSidebarProps) {
  const { t } = useTranslation();
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const isConfigured = !!userId?.trim();

  const frameSrc = useMemo(() => resolveProfileAsset(profileFrame ?? undefined), [profileFrame]);

  const activeNavId = useMemo(() => {
    if (currentPath === "/" || currentPath.startsWith("/games/")) {
      if (currentPath.startsWith("/games/steam-catalog")) return "/catalog";
      return "/";
    }
    return currentPath;
  }, [currentPath]);

  const [optimisticNavId, setOptimisticNavId] = useState<string>(activeNavId);

  useEffect(() => {
    setOptimisticNavId(activeNavId);
  }, [activeNavId]);

  const effectiveActiveId = optimisticNavId;

  const activeIndex = useMemo(() => {
    return XBOX_NAV_ITEMS.findIndex((item) => item.id === effectiveActiveId);
  }, [effectiveActiveId]);

  const handleNavItemClick = (id: string) => {
    setOptimisticNavId(id);
    onNavigate(id);
  };

  return (
    <aside
      style={{ viewTransitionName: "none" }}
      className="fixed left-0 top-0 bottom-0 w-17 z-40 flex flex-col justify-between items-center py-3.5 px-2 bg-content1/80 dark:bg-content1/85 backdrop-blur-2xl select-none sc-elevated transform-gpu"
      aria-label="Barra de navegación principal">
      {/* Sección superior: Avatar y Perfil de Usuario */}
      <div className="flex flex-col items-center gap-4 w-full">
        <Tooltip delay={150} closeDelay={0}>
          <Tooltip.Trigger>
            <button
              type="button"
              onClick={onOpenProfile}
              onPointerEnter={() => onIntentOpenProfile?.()}
              onFocus={() => onIntentOpenProfile?.()}
              className="group relative size-11 rounded-2xl flex items-center justify-center transition-all duration-300 hover:scale-105 cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
              aria-label={t("profile.openProfile", "Abrir Perfil")}>
              <div className="relative size-10 rounded-xl overflow-hidden bg-content2 shadow-inner transition-opacity group-hover:opacity-90">
                {profileAvatar ? (
                  <ProfileAvatarVisual rawAvatar={profileAvatar} alt="avatar" className="size-full object-cover" />
                ) : (
                  <Avatar
                    size="sm"
                    className="size-full min-h-10 min-w-10 rounded-xl bg-primary/15 text-primary font-bold">
                    <Avatar.Fallback>{userId ? userId.slice(0, 2).toUpperCase() : ""}</Avatar.Fallback>
                  </Avatar>
                )}
              </div>

              {frameSrc ? (
                <img
                  src={frameSrc}
                  alt=""
                  className="pointer-events-none absolute inset-0 z-10 size-full object-contain opacity-[0.95]"
                />
              ) : null}

              {/* Punto indicador de estado circular */}
              {hasSyncConfig && (
                <span
                  className={`absolute -bottom-0.5 -right-0.5 z-20 size-3 rounded-full ring-2 ring-background ${
                    connectionStatus === "connected"
                      ? "bg-emerald-500 shadow-xs"
                      : connectionStatus === "connecting" || connectionStatus === "retrying"
                        ? "bg-amber-500 animate-pulse"
                        : connectionStatus === "error"
                          ? "bg-rose-500"
                          : "bg-default-400"
                  }`}
                  aria-hidden="true"
                />
              )}
            </button>
          </Tooltip.Trigger>
          <Tooltip.Content placement="right">
            {isConfigured ? (
              <div className="flex flex-col gap-0.5 py-0.5">
                <span className="font-semibold text-foreground">{userId}</span>
                <span className="text-[11px] text-default-400">
                  {connectionStatus === "connected"
                    ? t("common.connection.online", "En línea")
                    : connectionStatus === "connecting"
                      ? t("common.connection.connecting", "Conectando...")
                      : connectionStatus === "error"
                        ? t("common.connection.offline", "Sin conexión")
                        : t("profile.openProfile", "Ver Perfil")}
                </span>
              </div>
            ) : (
              t("library.userBadge.notConfigured", "Configurar Perfil")
            )}
          </Tooltip.Content>
        </Tooltip>

        <div className="w-8 h-px bg-default-200/50 dark:bg-default-100/15" />

        {/* Navegación principal con indicador acelerado por GPU / Compositor CSS */}
        <nav className="relative flex flex-col items-center gap-2 w-full" aria-label="Enlaces principales">
          {/* Cápsula de fondo animada (GPU Compositor) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 size-11 rounded-2xl bg-default-200/80 dark:bg-default-100/25 shadow-xs transform-gpu will-change-transform transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]"
            style={{
              transform: activeIndex >= 0 ? `translate3d(0, ${activeIndex * 52}px, 0)` : "translate3d(0, 0, 0)",
              opacity: activeIndex >= 0 ? 1 : 0,
            }}
          />

          {/* Indicador de barra vertical izquierda (GPU Compositor) */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -left-2 top-2.5 h-6 w-1 rounded-r-full bg-primary transform-gpu will-change-transform transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]"
            style={{
              transform: activeIndex >= 0 ? `translate3d(0, ${activeIndex * 52}px, 0)` : "translate3d(0, 0, 0)",
              opacity: activeIndex >= 0 ? 1 : 0,
            }}
          />

          {XBOX_NAV_ITEMS.map((item) => {
            const isActive = effectiveActiveId === item.id;
            const label = t(item.translationKey, item.fallbackLabel);

            return (
              <Tooltip key={item.id} delay={150} closeDelay={0}>
                <Tooltip.Trigger>
                  <button
                    type="button"
                    onClick={() => handleNavItemClick(item.id)}
                    className={`group relative size-11 rounded-2xl flex items-center justify-center cursor-pointer transition-colors duration-150 ${
                      isActive
                        ? "text-primary dark:text-primary-400 font-semibold"
                        : "text-default-400 hover:text-foreground hover:bg-default-100/60 dark:hover:bg-default-100/10"
                    }`}
                    aria-label={label}
                    aria-current={isActive ? "page" : undefined}>
                    <div className="relative z-10 transition-transform duration-150 group-hover:scale-110 group-active:scale-95">
                      {item.icon}
                    </div>
                  </button>
                </Tooltip.Trigger>
                <Tooltip.Content placement="right">{label}</Tooltip.Content>
              </Tooltip>
            );
          })}
        </nav>
      </div>

      {/* Sección inferior: Notificaciones, Amigos, Ajustes y Tema */}
      <div className="flex flex-col items-center gap-2 w-full pt-2">
        <div className="w-8 h-px bg-default-200/50 dark:bg-default-100/15 mb-1" />

        <Tooltip delay={150} closeDelay={0}>
          <Tooltip.Trigger>
            <div className="flex items-center justify-center cursor-pointer">
              <CloudMembersLauncher />
            </div>
          </Tooltip.Trigger>
          <Tooltip.Content placement="right">{t("nav.socialMembers", "Miembros Cloud")}</Tooltip.Content>
        </Tooltip>

        <Tooltip delay={150} closeDelay={0}>
          <Tooltip.Trigger>
            <div className="flex items-center justify-center cursor-pointer">
              <NotificationCenter placement="right bottom" />
            </div>
          </Tooltip.Trigger>
          <Tooltip.Content placement="right">{t("notifications.title", "Notificaciones")}</Tooltip.Content>
        </Tooltip>

        <Tooltip delay={150} closeDelay={0}>
          <Tooltip.Trigger>
            <Button
              isIconOnly
              variant="ghost"
              size="sm"
              className="h-9 w-9 min-w-0 rounded-full text-default-400 hover:text-foreground hover:bg-default-100/50 transition-colors cursor-pointer"
              aria-label={t("nav.settings", "Ajustes")}
              onPress={() => void openOrFocusSettingsWindow()}>
              <GearSix size={20} weight="light" />
            </Button>
          </Tooltip.Trigger>
          <Tooltip.Content placement="right">{t("nav.settings", "Ajustes")}</Tooltip.Content>
        </Tooltip>

        <Tooltip delay={150} closeDelay={0}>
          <Tooltip.Trigger>
            <Button
              isIconOnly
              variant="ghost"
              size="sm"
              className="h-9 w-9 min-w-0 rounded-full text-default-400 hover:text-foreground hover:bg-default-100/50 transition-colors cursor-pointer"
              aria-label={isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
              onPress={() => setTheme(isDark ? "light" : "dark")}>
              {isDark ? <Sun size={20} weight="light" /> : <Moon size={20} weight="light" />}
            </Button>
          </Tooltip.Trigger>
          <Tooltip.Content placement="right">
            {isDark ? t("common.theme.light", "Modo Claro") : t("common.theme.dark", "Modo Oscuro")}
          </Tooltip.Content>
        </Tooltip>
      </div>
    </aside>
  );
});

XboxSidebar.displayName = "XboxSidebar";
