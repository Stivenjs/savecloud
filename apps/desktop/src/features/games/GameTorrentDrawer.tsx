import { Button, Drawer } from "@heroui/react";
import { Download } from "lucide-react";
import type { ConfiguredGame } from "@app-types/config";
import { useGameForm } from "@/hooks/useGameForm";
import { GameDrawerTorrentTab } from "@/features/games/GameDrawerTorrentTab";

interface GameTorrentDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  game: ConfiguredGame | null;
  /** Si false, no se consultan torrents en la nube (sin cuenta sync). */
  cloudEnabled?: boolean;
}

export function GameTorrentDrawer({ isOpen, onClose, game, cloudEnabled = true }: GameTorrentDrawerProps) {
  const { form, setField, resetForm, error, setError } = useGameForm({
    isOpen,
    mode: "edit",
    game,
  });

  const handleClose = () => {
    resetForm();
    onClose();
  };

  return (
    <Drawer.Backdrop isOpen={isOpen} onOpenChange={(open) => !open && handleClose()} variant="blur">
      <Drawer.Content placement="right">
        <Drawer.Dialog className="sm:max-w-lg">
          <Drawer.CloseTrigger />
          <Drawer.Header className="flex flex-col gap-1">
            <Drawer.Heading className="flex items-center gap-2 text-lg font-semibold">
              <Download size={20} aria-hidden />
              Torrent
            </Drawer.Heading>
            {game && <p className="truncate text-xs text-default-400">{game.id}</p>}
          </Drawer.Header>

          <Drawer.Body className="px-4">
            {game && (
              <GameDrawerTorrentTab
                form={form}
                setField={setField}
                setError={setError}
                gameId={form.gameId}
                savePath={form.paths[0] ?? ""}
                mode="edit"
                cloudEnabled={cloudEnabled}
              />
            )}
            {error && (
              <div className="mt-3 rounded-lg border border-danger/30 bg-danger/5 px-3 py-2">
                <p className="text-xs text-danger">{error}</p>
              </div>
            )}
          </Drawer.Body>

          <Drawer.Footer>
            <Button variant="tertiary" onPress={handleClose}>
              Cerrar
            </Button>
          </Drawer.Footer>
        </Drawer.Dialog>
      </Drawer.Content>
    </Drawer.Backdrop>
  );
}
