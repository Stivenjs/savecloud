import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { initHls, isHlsUrl } from "@utils/hls";
import type { HlsType } from "@utils/hls";
import { Button, Popover, Spinner } from "@heroui/react";
import {
  CalendarBlank,
  CaretLeft,
  CaretRight,
  Clock,
  CloudArrowUp,
  CloudCheck,
  CornersOut,
  GameController,
  HardDrive,
  Image as ImageIcon,
  Play,
  SpeakerHigh,
  SpeakerSlash,
  Users,
} from "@phosphor-icons/react";
import type { ConfiguredGame } from "@app-types/config";
import { launchGame, type GameStats } from "@services/tauri";
import type { CloudPresenceItem } from "@services/tauri/invites.service";
import { GameVideoModal } from "@features/games/GameVideoModal";
import { useLowPerformanceMode } from "@hooks/useLowPerformanceMode";
import { formatGameDisplayName } from "@utils/gameImage";
import { formatBytes, formatPlaytime, formatRelativeDate } from "@utils/format";
import { useAppVisibility } from "@hooks/useAppVisibility";
import { toastError } from "@utils/toast";
import { useTranslation } from "react-i18next";

const HOVER_OPEN_DELAY_MS = 380;
const HOVER_CLOSE_DELAY_MS = 140;
const CAROUSEL_INTERVAL_MS = 2800;
const VIDEO_INIT_DELAY_MS = 600;
const MAX_CAROUSEL_IMAGES = 6;

export interface GameCardHoverCardProps {
  game: ConfiguredGame;
  /** Contenido que activa el hovercard (la tarjeta del juego). */
  children: ReactNode;
  /** URLs de medios para el carrusel (portada, capturas, thumbnails de vídeos). */
  mediaUrls: string[];
  /** URL del vídeo (HLS .m3u8, DASH .mpd o webm) del juego si existe. */
  videoUrl?: string | null;
  /** Géneros del juego. */
  genres?: string[];
  /** Nombre en tienda Steam (opcional). */
  storeName?: string | null;
  /** Estadísticas para mostrar en el hovercard (tiempo de juego, guardados, etc.). */
  stats?: GameStats | null;
  /** Tipo de tarjeta: biblioteca o catálogo. */
  variant?: "library" | "catalog";
  /** Si el menú contextual de acciones está abierto, inhibe el hovercard */
  isContextMenuOpen?: boolean;
  /** Modo bajo rendimiento opcional para evitar useQuery repetido en cada tarjeta */
  isLowPerf?: boolean;
  /** Acción rápida para sincronizar guardados desde el hovercard */
  onSync?: (game: ConfiguredGame) => void;
  /** Si el juego se está sincronizando actualmente */
  isSyncing?: boolean;
  /** Si el juego está corriendo actualmente */
  isGameRunning?: boolean;
  /** Si tiene cambios locales sin subir */
  isUnsynced?: boolean;
  /** Si el tamaño excede el límite de subida rápida */
  isUploadTooLarge?: boolean;
}

/**
 * HoverCard cinematográfico y limpio:
 * - Sin bordes delgados externos (acabado fluido y oscuro).
 * - Carrusel acelerado por GPU sin desfase de diapositivas al llegar al final.
 * - Sin librerías pesadas (cero Framer Motion, cero Swiper).
 */
export function GameCardHoverCard({
  game,
  children,
  mediaUrls,
  videoUrl,
  genres = [],
  storeName,
  stats,
  variant = "library",
  isContextMenuOpen = false,
  isLowPerf: isLowPerfProp,
  onSync,
  isSyncing = false,
  isGameRunning = false,
  isUnsynced = false,
  isUploadTooLarge = false,
}: GameCardHoverCardProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const hookLowPerf = useLowPerformanceMode();
  const isLowPerf = isLowPerfProp ?? hookLowPerf;
  const { isVisible } = useAppVisibility();

  const [showHovercard, setShowHovercard] = useState(false);
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isVideoMode, setIsVideoMode] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [showVideoModal, setShowVideoModal] = useState(false);
  const [failedUrls, setFailedUrls] = useState<Set<string>>(new Set());
  const [isMediaHovered, setIsMediaHovered] = useState(false);
  const [isLaunching, setIsLaunching] = useState(false);

  const hoverOpenRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverCloseRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const videoInitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isHoveringRef = useRef(false);
  const hlsRef = useRef<HlsType | null>(null);
  const wasPlayingRef = useRef(false);

  const hasVideo = Boolean(videoUrl?.trim());
  const useHls = hasVideo && videoUrl != null && isHlsUrl(videoUrl);

  const carouselUrls = useMemo(() => {
    const unique = Array.from(new Set(mediaUrls.filter((url) => !failedUrls.has(url) && Boolean(url?.trim()))));
    return unique.slice(0, MAX_CAROUSEL_IMAGES);
  }, [mediaUrls, failedUrls]);

  const hasCarousel = carouselUrls.length > 1;

  useEffect(() => {
    if (currentSlide >= carouselUrls.length && carouselUrls.length > 0) {
      setCurrentSlide(0);
    }
  }, [carouselUrls.length, currentSlide]);

  // Rotación automática GPU: se desactiva por completo mientras el usuario interactúa o posa el cursor en la galería
  useEffect(() => {
    if (!showHovercard || isVideoMode || !hasCarousel || isLowPerf || isMediaHovered) return;

    const interval = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % carouselUrls.length);
    }, CAROUSEL_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [showHovercard, isVideoMode, hasCarousel, isLowPerf, isMediaHovered, currentSlide, carouselUrls.length]);

  /** Destruye la instancia HLS activa de forma segura */
  const destroyHls = useCallback(() => {
    hlsRef.current?.destroy();
    hlsRef.current = null;
  }, []);

  /** Pausa el video y destruye HLS */
  const stopVideo = useCallback(() => {
    videoRef.current?.pause();
    destroyHls();
    wasPlayingRef.current = false;
  }, [destroyHls]);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || !showHovercard || !isVideoMode) return;

    if (!isVisible) {
      wasPlayingRef.current = !videoEl.paused;
      if (wasPlayingRef.current) {
        videoEl.pause();
      }
    } else {
      if (wasPlayingRef.current) {
        videoEl.play().catch(() => {});
      }
    }
  }, [isVisible, showHovercard, isVideoMode]);

  useEffect(() => {
    if (!showHovercard) {
      setIsVideoMode(false);
      setIsMuted(true);
      setIsMediaHovered(false);
      setCurrentSlide(0);
      stopVideo();

      if (videoInitTimeoutRef.current) {
        clearTimeout(videoInitTimeoutRef.current);
        videoInitTimeoutRef.current = null;
      }
    }
  }, [showHovercard, stopVideo]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = isMuted;
  }, [isMuted]);
  useEffect(() => {
    if (!isVideoMode || !hasVideo || !videoUrl || !useHls) return;

    const videoEl = videoRef.current;
    if (!videoEl) return;

    let isMounted = true;

    videoInitTimeoutRef.current = setTimeout(async () => {
      if (!isMounted) return;

      const hlsInstance = await initHls({
        videoEl,
        videoUrl,
        onError: (data) => {
          if (data.fatal && isMounted) {
            hlsRef.current = null;
          }
        },
      });

      if (!isMounted) {
        hlsInstance?.destroy();
        return;
      }

      if (hlsInstance) {
        hlsRef.current?.destroy();
        hlsRef.current = hlsInstance;
      } else if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
        videoEl.src = videoUrl;
      }
    }, VIDEO_INIT_DELAY_MS);

    return () => {
      isMounted = false;

      if (videoInitTimeoutRef.current) {
        clearTimeout(videoInitTimeoutRef.current);
        videoInitTimeoutRef.current = null;
      }

      destroyHls();
    };
  }, [isVideoMode, hasVideo, videoUrl, useHls, destroyHls]);

  const toggleVideoMode = useCallback(() => {
    if (isVideoMode) {
      stopVideo();
      setIsVideoMode(false);
    } else {
      setIsVideoMode(true);
      requestAnimationFrame(() => {
        videoRef.current?.play().catch(() => {});
      });
    }
  }, [isVideoMode, stopVideo]);

  const reportImageError = useCallback((url: string) => {
    setFailedUrls((prev) => new Set(prev).add(url));
  }, []);

  useEffect(() => {
    if (isContextMenuOpen) {
      isHoveringRef.current = false;
      if (hoverOpenRef.current) {
        clearTimeout(hoverOpenRef.current);
        hoverOpenRef.current = null;
      }
      if (showHovercard) {
        setShowHovercard(false);
      }
    }
  }, [isContextMenuOpen, showHovercard]);

  const openHovercard = useCallback(() => {
    if (isContextMenuOpen) return;
    isHoveringRef.current = true;

    if (hoverCloseRef.current) {
      clearTimeout(hoverCloseRef.current);
      hoverCloseRef.current = null;
    }

    if (hoverOpenRef.current) return;

    hoverOpenRef.current = setTimeout(() => {
      if (!isHoveringRef.current) return;
      hoverOpenRef.current = null;
      setShowHovercard(true);
    }, HOVER_OPEN_DELAY_MS);
  }, [isContextMenuOpen]);

  const closeHovercard = useCallback(() => {
    isHoveringRef.current = false;

    if (hoverOpenRef.current) {
      clearTimeout(hoverOpenRef.current);
      hoverOpenRef.current = null;
    }

    if (hoverCloseRef.current) return;

    hoverCloseRef.current = setTimeout(() => {
      hoverCloseRef.current = null;
      setShowHovercard(false);
    }, HOVER_CLOSE_DELAY_MS);
  }, []);

  const prevSlide = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      setCurrentSlide((prev) => (prev - 1 + carouselUrls.length) % carouselUrls.length);
    },
    [carouselUrls.length]
  );

  const nextSlide = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      setCurrentSlide((prev) => (prev + 1) % carouselUrls.length);
    },
    [carouselUrls.length]
  );

  const displayName =
    variant === "catalog" ? storeName?.trim() || formatGameDisplayName(game.id) : formatGameDisplayName(game.id);

  const isCatalog = variant === "catalog";

  const friendsPlaying = useMemo(() => {
    if (!showHovercard) return [] as string[];
    const entries = queryClient.getQueriesData<CloudPresenceItem[]>({ queryKey: ["cloud-presence"] });
    const list = entries.find(([, data]) => Array.isArray(data) && data.length > 0)?.[1] ?? [];
    if (list.length === 0) return [];
    const targetId = game.id.trim().toLowerCase();
    const targetName = displayName.trim().toLowerCase();
    const matched = new Set<string>();
    for (const item of list) {
      if (item.status !== "playing") continue;
      const gId = item.gameId?.trim().toLowerCase() ?? "";
      const gName = item.gameName?.trim().toLowerCase() ?? "";
      if ((gId && gId === targetId) || (gName && (gName === targetName || gName === targetId))) {
        if (item.userId?.trim()) matched.add(item.userId.trim());
      }
    }
    return Array.from(matched);
  }, [showHovercard, queryClient, game.id, displayName]);

  const canQuickPlay = !isCatalog && Boolean(game.launchExecutablePath?.trim());
  const canQuickSync = !isCatalog && Boolean(onSync) && !isUploadTooLarge;

  const handleQuickPlay = useCallback(async () => {
    if (isLaunching || isGameRunning) return;
    setIsLaunching(true);
    try {
      await launchGame(game.id);
      setShowHovercard(false);
    } catch (e) {
      toastError(t("library.toast.cannotPlay"), e instanceof Error ? e.message : t("library.toast.unexpectedError"));
    } finally {
      setIsLaunching(false);
    }
  }, [game.id, isGameRunning, isLaunching, t]);

  return (
    <>
      <Popover isOpen={showHovercard}>
        <Popover.Trigger>
          <div className="outline-none" onMouseEnter={openHovercard} onMouseLeave={closeHovercard}>
            {children}
          </div>
        </Popover.Trigger>

        <Popover.Content
          placement="right top"
          offset={14}
          isNonModal={true}
          className="p-0 overflow-visible border-0 shadow-none bg-transparent">
          <Popover.Dialog className="p-0 outline-none" onMouseEnter={openHovercard} onMouseLeave={closeHovercard}>
            {showHovercard ? (
              /* Tarjeta limpia Neutral Carbon con elevación teñida y soporte claro/oscuro */
              <div className="relative w-86 max-w-86 overflow-hidden rounded-2xl bg-content1 sc-overlay-elevated transform-gpu animate-in fade-in-0 zoom-in-95 duration-150 ease-out">
                {/* Cabecera Cinemática de Medios con pausa en hover para control manual */}
                <div
                  className="group/media relative h-45 w-full overflow-hidden bg-content2"
                  onMouseEnter={() => setIsMediaHovered(true)}
                  onMouseLeave={() => setIsMediaHovered(false)}>
                  {/* Carrusel acelerado por GPU (crossfade de opacidad pura) */}
                  {carouselUrls.length > 0 && !(isVideoMode && hasVideo) ? (
                    <div className="absolute inset-0 z-0">
                      {carouselUrls.map((url, idx) => {
                        const isActive = idx === currentSlide;
                        return (
                          <div
                            key={url}
                            className={`absolute inset-0 h-full w-full transform-gpu transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                              isActive
                                ? "opacity-100 scale-100 z-1 pointer-events-auto"
                                : "opacity-0 scale-[1.03] z-0 pointer-events-none"
                            }`}
                            style={{ willChange: "transform, opacity" }}>
                            <img
                              src={url}
                              alt={displayName}
                              className="h-full w-full object-cover object-center select-none"
                              loading="lazy"
                              onError={() => reportImageError(url)}
                            />
                          </div>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* Fallback sin imagen */}
                  {carouselUrls.length === 0 && !(isVideoMode && hasVideo) ? (
                    <div className="flex h-full w-full items-center justify-center bg-content2 text-default-400">
                      <ImageIcon size={36} weight="light" />
                    </div>
                  ) : null}

                  {/* Reproductor de Vídeo */}
                  {isVideoMode && hasVideo ? (
                    <video
                      ref={videoRef}
                      src={useHls ? undefined : videoUrl!}
                      className="absolute inset-0 z-10 h-full w-full object-cover object-center bg-black transform-gpu"
                      muted
                      loop
                      playsInline
                      preload="metadata"
                      style={{ willChange: "transform" }}
                    />
                  ) : null}

                  {/* Viñeta de degradado inferior para fundir suavemente con la info */}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-24 bg-linear-to-t from-content1 via-content1/65 to-transparent" />
                  {/* Viñeta superior para contraste de controles */}
                  <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-14 bg-linear-to-b from-black/55 via-black/15 to-transparent" />

                  {/* Flechas de navegación manual en hover */}
                  {hasCarousel && !isVideoMode && (
                    <>
                      <button
                        type="button"
                        onClick={prevSlide}
                        aria-label="Anterior"
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-white/85 backdrop-blur-md opacity-0 group-hover/media:opacity-100 transition-all duration-150 hover:bg-black/75 hover:text-white active:scale-90 transform-gpu cursor-pointer">
                        <CaretLeft size={15} weight="bold" />
                      </button>
                      <button
                        type="button"
                        onClick={nextSlide}
                        aria-label="Siguiente"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-white/85 backdrop-blur-md opacity-0 group-hover/media:opacity-100 transition-all duration-150 hover:bg-black/75 hover:text-white active:scale-90 transform-gpu cursor-pointer">
                        <CaretRight size={15} weight="bold" />
                      </button>
                    </>
                  )}

                  {/* Indicadores de diapositivas tipo píldoras cinemáticas */}
                  {hasCarousel && !isVideoMode && (
                    <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/45 backdrop-blur-md">
                      {carouselUrls.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCurrentSlide(idx);
                          }}
                          aria-label={`Slide ${idx + 1}`}
                          className={`h-1.5 rounded-full transition-all duration-200 transform-gpu cursor-pointer ${
                            idx === currentSlide ? "w-4 bg-white" : "w-1.5 bg-white/35 hover:bg-white/60"
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  {/* Botón flotante de vídeo / Controles de reproducción */}
                  {hasVideo && (
                    <div className="absolute right-2.5 top-2.5 z-30 flex items-center gap-1.5">
                      {isVideoMode ? (
                        <div className="flex items-center gap-1 rounded-full bg-black/65 p-1 backdrop-blur-xl shadow-lg">
                          <button
                            type="button"
                            onClick={() => setShowVideoModal(true)}
                            aria-label="Ver vídeo en grande"
                            className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-200 hover:text-white hover:bg-white/10 transition-colors active:scale-90 transform-gpu cursor-pointer">
                            <CornersOut size={14} weight="light" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsMuted((m) => !m)}
                            aria-label={isMuted ? "Activar sonido" : "Silenciar"}
                            className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-200 hover:text-white hover:bg-white/10 transition-colors active:scale-90 transform-gpu cursor-pointer">
                            {isMuted ? (
                              <SpeakerSlash size={14} weight="light" />
                            ) : (
                              <SpeakerHigh size={14} weight="light" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={toggleVideoMode}
                            aria-label="Volver a imágenes"
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors active:scale-90 transform-gpu cursor-pointer">
                            <ImageIcon size={14} weight="light" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={toggleVideoMode}
                          className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-xl text-white text-[11px] font-semibold tracking-tight transition-all duration-150 active:scale-95 transform-gpu cursor-pointer">
                          <Play size={11} weight="fill" />
                          <span>Trailer</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Contenedor de Información del Juego */}
                <div className="relative z-20 px-4 pb-3.5 pt-1">
                  {/* Fila Superior: Badges e Indicadores */}
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    {game.editionLabel ? (
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9.5px] font-bold uppercase tracking-wider bg-content2 text-foreground">
                        <span className="h-1.5 w-1.5 rounded-full bg-success" />
                        {game.editionLabel}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-semibold tracking-wider text-default-500 bg-content2">
                        {isCatalog ? "Catálogo" : "Biblioteca"}
                      </span>
                    )}

                    <div className="flex items-center gap-1.5 text-default-400 text-[10px]">
                      {game.steamAppId && (
                        <span className="font-mono text-[9px] text-default-400 font-medium">ID: {game.steamAppId}</span>
                      )}
                      {!isCatalog && (
                        <div className="flex items-center gap-1 text-success" title="Sincronizado con SaveCloud">
                          <CloudCheck size={14} weight="light" />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Título y Subtítulo */}
                  <div className="mb-2.5">
                    <h3
                      className="text-[13.5px] font-bold text-foreground tracking-tight leading-snug line-clamp-1"
                      title={displayName}>
                      {displayName}
                    </h3>
                    {isCatalog && storeName && storeName.trim() !== displayName && (
                      <p className="text-[10.5px] text-default-500 line-clamp-1 font-medium mt-0.5">{storeName}</p>
                    )}
                  </div>

                  {/* Amigos jugando este título (si hay presencia activa) */}
                  {friendsPlaying.length > 0 && (
                    <div className="mb-2.5 flex items-center gap-2 rounded-xl bg-success/10 px-2.5 py-1.5 text-[11px] font-medium text-success">
                      <span className="relative flex size-1.5 shrink-0">
                        <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
                        <span className="relative inline-flex size-1.5 rounded-full bg-success" />
                      </span>
                      <Users size={13} weight="light" className="shrink-0" />
                      <span className="truncate">
                        {friendsPlaying.length === 1
                          ? `${friendsPlaying[0]} está jugando`
                          : `${friendsPlaying.length} amigos jugando`}
                      </span>
                    </div>
                  )}

                  {/* Métricas y Estadísticas (si están disponibles en la biblioteca) */}
                  {!isCatalog && stats && (
                    <div className="grid grid-cols-3 gap-1.5 p-2.5 rounded-xl bg-content2 mb-2.5">
                      <div className="flex flex-col min-w-0">
                        <span className="text-[8.5px] font-semibold uppercase tracking-wider text-default-400 flex items-center gap-1">
                          <Clock size={10} weight="light" className="text-default-500 shrink-0" />
                          {t("library.gameCardStats.played", "Jugado")}
                        </span>
                        <span className="text-[10.5px] font-bold font-mono tabular-nums text-foreground truncate mt-0.5">
                          {formatPlaytime(stats.playtimeSeconds)}
                        </span>
                      </div>

                      <div className="flex flex-col min-w-0 border-l border-divider pl-1.5">
                        <span className="text-[8.5px] font-semibold uppercase tracking-wider text-default-400 flex items-center gap-1">
                          <HardDrive size={10} weight="light" className="text-default-500 shrink-0" />
                          {t("library.gameCardStats.saved", "Guardado")}
                        </span>
                        <span className="text-[10.5px] font-bold font-mono tabular-nums text-foreground truncate mt-0.5">
                          {formatBytes(stats.localSizeBytes)}
                        </span>
                      </div>

                      <div className="flex flex-col min-w-0 border-l border-divider pl-1.5">
                        <span className="text-[8.5px] font-semibold uppercase tracking-wider text-default-400 flex items-center gap-1">
                          <CalendarBlank size={10} weight="light" className="text-default-500 shrink-0" />
                          {t("library.gameCardStats.lastTime", "Última vez")}
                        </span>
                        <span
                          className="text-[10px] font-semibold text-default-600 truncate mt-0.5"
                          title={formatRelativeDate(stats.localLastModified)}>
                          {formatRelativeDate(stats.localLastModified)}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Géneros / Etiquetas */}
                  {genres.length > 0 && (
                    <div className="flex flex-wrap gap-1 mb-1">
                      {genres.slice(0, 4).map((genre, i) => (
                        <span
                          key={`${genre}-${i}`}
                          className="text-[9.5px] font-medium px-2 py-0.5 rounded-md bg-content2 text-default-600 truncate tracking-wide">
                          {genre}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Acciones rápidas en biblioteca (Jugar / Sincronizar) o micro-footer */}
                  {canQuickPlay || canQuickSync ? (
                    <div className="pt-2.5 mt-2 border-t border-divider flex items-center gap-2">
                      {canQuickPlay ? (
                        <Button
                          size="sm"
                          variant={isGameRunning ? "secondary" : "primary"}
                          isPending={isLaunching}
                          isDisabled={isLaunching || isGameRunning}
                          onPress={() => void handleQuickPlay()}
                          className="h-8 flex-1 text-xs font-semibold">
                          {isLaunching ? (
                            <Spinner size="sm" color="current" />
                          ) : isGameRunning ? (
                            <GameController size={14} weight="light" />
                          ) : (
                            <Play size={13} weight="fill" />
                          )}
                          {isGameRunning ? t("library.running", "Jugando") : t("library.launch", "Jugar")}
                        </Button>
                      ) : null}
                      {canQuickSync ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          isPending={isSyncing}
                          isDisabled={isSyncing || isGameRunning}
                          onPress={() => {
                            onSync?.(game);
                            setShowHovercard(false);
                          }}
                          className={`h-8 text-xs font-semibold bg-content2 hover:bg-content3 ${
                            canQuickPlay ? "px-3" : "flex-1"
                          } ${isUnsynced ? "text-warning" : "text-foreground"}`}>
                          {isSyncing ? (
                            <Spinner size="sm" color="current" />
                          ) : (
                            <CloudArrowUp size={14} weight="light" />
                          )}
                          <span>{t("library.sync", "Sincronizar")}</span>
                        </Button>
                      ) : null}
                    </div>
                  ) : (
                    <div className="pt-2 mt-2 border-t border-divider flex items-center justify-between text-[9.5px] text-default-400 font-medium">
                      <div className="flex items-center gap-1.5 truncate">
                        <GameController size={13} weight="light" className="text-default-400 shrink-0" />
                        <span className="truncate">{isCatalog ? "Ver en catálogo" : "Guardados sincronizados"}</span>
                      </div>

                      <span className="text-default-400 text-[8.5px] font-mono shrink-0">
                        {isCatalog ? "SAVECLOUD" : "CLOUD ACTIVE"}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </Popover.Dialog>
        </Popover.Content>
      </Popover>

      {hasVideo && videoUrl && (
        <GameVideoModal isOpen={showVideoModal} onClose={() => setShowVideoModal(false)} videoUrl={videoUrl} />
      )}
    </>
  );
}
