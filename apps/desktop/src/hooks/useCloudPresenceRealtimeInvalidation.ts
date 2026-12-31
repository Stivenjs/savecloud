import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { listen } from "@tauri-apps/api/event";

interface CloudIncomingMessage {
  type: "FRIEND_PLAYING" | "PRESENCE_UPDATE" | "ERROR" | "STREAM_SIGNAL";
}

export function useCloudPresenceRealtimeInvalidation(enabled = true) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    let unlistenIncoming: (() => void) | undefined;

    const setupListener = async () => {
      try {
        const unlisten = await listen<CloudIncomingMessage>("cloud-ws-incoming", (event) => {
          if (event.payload?.type === "FRIEND_PLAYING" || event.payload?.type === "PRESENCE_UPDATE") {
            queryClient.invalidateQueries({ queryKey: ["cloud-presence"] });
          }
        });
        if (cancelled) {
          unlisten();
          return;
        }
        unlistenIncoming = unlisten;
      } catch {}
    };

    void setupListener();

    return () => {
      cancelled = true;
      unlistenIncoming?.();
    };
  }, [enabled, queryClient]);
}
