import { useEffect, lazy, Suspense } from "react";
import { listen } from "@tauri-apps/api/event";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { HashRouter, useNavigate } from "react-router-dom";
import { AppLayout, TransferOverlayRouter } from "@components/layout";
import { AppRoutes } from "@router/AppRoutes";
import { NAV_ITEMS } from "@components/navigation/navItems";
import { UnsyncedSavesModalWithProgress } from "@features/games";
import { useAppInitialization } from "@hooks/useAppInitialization";
import { useLibrary } from "@hooks/useLibrary";
import type { ConfiguredGame } from "@app-types/config";
import {
  SAVECLOUD_OPEN_RESTORE_FROM_CLOUD_EVENT,
  type SavecloudOpenRestoreFromCloudPayload,
} from "@/constants/savecloudCrossWindow";
import { useShellUiStore } from "@store/ShellUiStore";
import { useStreamingMetricsStore } from "@store/StreamingMetricsStore";
import { StreamingOverlay } from "@components/streaming/StreamingOverlay";

function AppContent({ hideTitleBar }: { hideTitleBar: boolean }) {
  const navigate = useNavigate();
  const { games } = useLibrary();

  const handleMenuGameClick = (game: ConfiguredGame) => {
    navigate(`/games/${game.id}`);
  };

  useEffect(() => {
    const pOpenFriends = listen("open-friends-page", () => {
      navigate("/friends");
    });

    const pOpenRoute = listen<{ route: string }>("open-main-route", (event) => {
      const route = event.payload?.route?.trim();
      if (!route) return;
      navigate(route);
    });

    const pRestoreFromCloud = listen<SavecloudOpenRestoreFromCloudPayload>(
      SAVECLOUD_OPEN_RESTORE_FROM_CLOUD_EVENT,
      (event) => {
        const gameId = event.payload?.gameId?.trim();
        if (!gameId) return;
        navigate("/");
        useShellUiStore.getState().requestOpenRestoreFromCloud(gameId);
        void WebviewWindow.getByLabel("main").then((w) => {
          void w?.setFocus().catch(() => {});
        });
      }
    );

    return () => {
      void pOpenFriends.then((fn) => fn());
      void pOpenRoute.then((fn) => fn());
      void pRestoreFromCloud.then((fn) => fn());
    };
  }, [navigate]);

  return (
    <AppLayout navItems={NAV_ITEMS} games={games} onMenuGameClick={handleMenuGameClick} hideTitleBar={hideTitleBar}>
      <AppRoutes />
    </AppLayout>
  );
}

interface AppRuntimeProps {
  hideTitleBar?: boolean;
}

const StreamingDryRunMetricsModalLazy = lazy(() =>
  import("@features/streaming/StreamingDryRunMetricsModal").then((m) => ({ default: m.StreamingDryRunMetricsModal }))
);

export function AppRuntime({ hideTitleBar = false }: AppRuntimeProps) {
  useAppInitialization();
  const isStreamingMetricsOpen = useStreamingMetricsStore((s) => s.isModalOpen);

  return (
    <>
      <UnsyncedSavesModalWithProgress />
      <StreamingOverlay />
      {isStreamingMetricsOpen && (
        <Suspense fallback={null}>
          <StreamingDryRunMetricsModalLazy />
        </Suspense>
      )}

      <HashRouter>
        <AppContent hideTitleBar={hideTitleBar} />
      </HashRouter>

      <TransferOverlayRouter />
    </>
  );
}
