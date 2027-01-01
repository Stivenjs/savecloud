import { useEffect, useState } from "react";
import { Button, Input, InputGroup, Label, Modal, Spinner, TextArea, TextField } from "@heroui/react";
import { FolderOpen, Sparkles } from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { useTranslation } from "react-i18next";
import type { ConfiguredGame } from "@app-types/config";
import { addGame } from "@services/tauri";
import { formatGameDisplayName } from "@utils/gameImage";
import { PlayingGameThumbnail } from "@features/games/PlayingGameThumbnail";
import { toastError, toastSuccess } from "@utils/toast";

interface FriendGameTemplateModalProps {
  isOpen: boolean;
  game: ConfiguredGame | null;
  onClose: () => void;
  onCreated?: () => void;
}

export function FriendGameTemplateModal({ isOpen, game, onClose, onCreated }: FriendGameTemplateModalProps) {
  const { t } = useTranslation();
  const [gameId, setGameId] = useState("");
  const [path, setPath] = useState("");
  const [editionLabel, setEditionLabel] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [steamAppId, setSteamAppId] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (game && isOpen) {
      setGameId(game.id);
      setPath("");
      setEditionLabel(game.editionLabel ?? "");
      setSourceUrl(game.sourceUrl ?? "");
      setSteamAppId(game.steamAppId ?? "");
    }
  }, [game, isOpen]);

  const displayName = game ? formatGameDisplayName(game.id) : "";

  const handleBrowsePath = async () => {
    try {
      const result = await open({
        directory: true,
        multiple: false,
        title: t("friends.templateModal.browseTitle"),
      });
      if (typeof result === "string") {
        setPath(result);
      }
    } catch (e) {
      // Error silencioso; si falla el diálogo, el usuario siempre puede escribir la ruta.
    }
  };

  const handleSubmit = async () => {
    const trimmedId = gameId.trim();
    const trimmedPath = path.trim();
    if (!trimmedId || !trimmedPath) {
      toastError(t("friends.templateModal.errorMissing"), t("friends.templateModal.errorMissingDesc"));
      return;
    }
    setSaving(true);
    try {
      await addGame(trimmedId, [trimmedPath], editionLabel, sourceUrl, steamAppId);
      toastSuccess(t("friends.templateModal.successTitle"), t("friends.templateModal.successDesc", { id: trimmedId }));
      onCreated?.();
      onClose();
    } catch (e) {
      toastError(
        t("friends.templateModal.errorCreate"),
        e instanceof Error ? e.message : t("friends.templateModal.errorCreateDesc")
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal.Backdrop
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      variant="blur">
      <Modal.Container placement="center" size="lg">
        <Modal.Dialog className="overflow-hidden p-0">
          <Modal.CloseTrigger />
          {/* Header Hero con carátula del juego */}
          {game ? (
            <div className="relative border-b border-default-200/60 bg-default-100/40 p-4 dark:bg-default-50/5">
              <div className="flex items-center gap-3.5">
                <PlayingGameThumbnail
                  gameId={game.id}
                  gameName={displayName}
                  imageUrl={game.imageUrl}
                  steamAppId={game.steamAppId}
                  size="lg"
                  className="h-13 w-22 shrink-0 rounded-lg shadow-md"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex size-6 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <Sparkles size={14} />
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                      {t("friends.templateModal.title")}
                    </span>
                  </div>
                  <h2 className="mt-0.5 truncate text-lg font-bold text-foreground">{displayName}</h2>
                  {game.id.toLowerCase() !== displayName.toLowerCase() && (
                    <p className="truncate font-mono text-[11px] text-default-400">{game.id}</p>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          <Modal.Body className="gap-3.5 px-6 pt-4">
            {game ? (
              <>
                <p className="text-xs text-default-500">{t("friends.templateModal.desc")}</p>
                <TextField value={gameId} onChange={setGameId}>
                  <Label>{t("friends.templateModal.gameIdLabel")}</Label>
                  <Input variant="secondary" placeholder={t("friends.templateModal.placeholder")} />
                </TextField>
                <TextField value={path} onChange={setPath}>
                  <Label>{t("friends.templateModal.pathLabel")}</Label>
                  <InputGroup variant="secondary">
                    <InputGroup.Input placeholder={t("friends.templateModal.pathPlaceholder")} />
                    <InputGroup.Suffix>
                      <button
                        type="button"
                        onClick={handleBrowsePath}
                        className="flex items-center justify-center text-default-400 hover:text-default-700"
                        aria-label={t("friends.templateModal.pathLabel")}>
                        <FolderOpen size={16} />
                      </button>
                    </InputGroup.Suffix>
                  </InputGroup>
                </TextField>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <TextField value={editionLabel} onChange={setEditionLabel}>
                    <Label>{t("friends.templateModal.editionLabel")}</Label>
                    <Input variant="secondary" placeholder={t("friends.templateModal.editionPlaceholder")} />
                  </TextField>
                  <TextField value={steamAppId} onChange={setSteamAppId}>
                    <Label>{t("friends.templateModal.steamAppIdLabel")}</Label>
                    <Input variant="secondary" placeholder={t("friends.templateModal.steamPlaceholder")} />
                  </TextField>
                </div>
                <TextField value={sourceUrl} onChange={setSourceUrl} type="url">
                  <Label>{t("friends.templateModal.sourceUrlLabel")}</Label>
                  <Input variant="secondary" placeholder={t("friends.templateModal.sourcePlaceholder")} />
                </TextField>
                <TextField
                  isReadOnly
                  value={
                    `${t("friends.templateModal.friendGamePrefix")}: ${game.id}\n` +
                    `${t("friends.templateModal.friendPathsPrefix")}: ${game.paths.join(", ")}`
                  }>
                  <Label>{t("friends.templateModal.summaryLabel")}</Label>
                  <TextArea variant="secondary" rows={2} className="text-xs" />
                </TextField>
              </>
            ) : (
              <p className="text-sm text-default-500">{t("friends.templateModal.noGameSelected")}</p>
            )}
          </Modal.Body>
          <Modal.Footer className="px-6 pb-4">
            <Button variant="secondary" onPress={onClose}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="primary"
              onPress={handleSubmit}
              isPending={saving}
              isDisabled={!game}
              className="font-semibold shadow-sm">
              {saving ? <Spinner size="sm" color="current" /> : null}
              {t("friends.templateModal.createButton")}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
