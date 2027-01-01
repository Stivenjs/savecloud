import { useCallback, useEffect, useMemo, useRef } from "react";
import { Dropdown, Header, Label, Separator } from "@heroui/react";
import { useTranslation } from "react-i18next";
import {
  Archive,
  CloudDownload,
  CloudUpload,
  ExternalLink,
  Film,
  FolderOpen,
  Link2,
  Magnet,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { GameActionsMenuModelProps } from "@features/games/game-actions/gameActionMenuModel";
import {
  getFolderMenuLabel,
  getGameActionsDisabledKeys,
  isGameActionItemHidden,
  runGameAction,
} from "@features/games/game-actions/gameActionMenuModel";

const sectionClassName = "mb-0.5 last:mb-0";
const headerClassName = "text-[10px] font-bold uppercase tracking-wider text-default-400 pl-1 mb-1";
const dividerClassName = "my-1 bg-default-100/70";

export function GameActionsDropdownMenu(props: GameActionsMenuModelProps) {
  const { t } = useTranslation();
  const { game } = props;
  const propsRef = useRef(props);
  useEffect(() => {
    propsRef.current = props;
  });

  const handleAction = useCallback(
    async (key: React.Key) => {
      await runGameAction(String(key), game, propsRef.current);
    },
    [game]
  );

  const disabledKeys = useMemo(
    () => getGameActionsDisabledKeys(props),
    [props.isDownloading, props.isSyncing, props.isFullBackupUploading, props.isGameRunning, props.isUploadingClip]
  );

  const folderLabel = getFolderMenuLabel(props.surface);

  const showEdit = !isGameActionItemHidden("edit", props);
  const showFolder = !isGameActionItemHidden("folder", props);
  const showRefreshSteam = !isGameActionItemHidden("refreshDetails", props);
  const showSource = !isGameActionItemHidden("source", props);

  const showRecover = !isGameActionItemHidden("recoverFromCloud", props);
  const showSync = !isGameActionItemHidden("sync", props);
  const showFullBackup = !isGameActionItemHidden("fullBackup", props);

  const showShare = !isGameActionItemHidden("share", props);
  const showTorrent = !isGameActionItemHidden("torrent", props);

  const showUploadClip = !isGameActionItemHidden("uploadClip", props);
  const showClips = !isGameActionItemHidden("clips", props);

  const showRemove = !isGameActionItemHidden("remove", props);

  const hasGeneralItems = showEdit || showFolder || showRefreshSteam || showSource;
  const hasSavesItems = showRecover || showSync || showFullBackup;
  const hasShareItems = showShare || showTorrent;
  const hasClipsItems = showUploadClip || showClips;
  const hasDangerItems = showRemove;

  return (
    <Dropdown.Menu
      aria-label={t("library.actionsMenu.ariaLabel", { gameId: game.id })}
      className="min-w-62 p-1.5"
      onAction={handleAction}
      disabledKeys={disabledKeys}>
      {hasGeneralItems ? (
        <>
          <Dropdown.Section aria-label="General" className={sectionClassName}>
            {showEdit ? (
              <Dropdown.Item id="edit" textValue={t("library.actionsMenu.edit")}>
                <Pencil size={15} />
                <Label>{t("library.actionsMenu.edit")}</Label>
              </Dropdown.Item>
            ) : null}

            {showFolder ? (
              <Dropdown.Item id="folder" textValue={folderLabel}>
                <FolderOpen size={15} />
                <Label>{folderLabel}</Label>
              </Dropdown.Item>
            ) : null}

            {showRefreshSteam ? (
              <Dropdown.Item id="refreshDetails" textValue={t("library.actionsMenu.refreshSteam")}>
                <RefreshCw size={15} />
                <Label>{t("library.actionsMenu.refreshSteam")}</Label>
              </Dropdown.Item>
            ) : null}

            {showSource ? (
              <Dropdown.Item id="source" textValue={t("library.actionsMenu.openSourceUrl")} className="text-primary">
                <ExternalLink size={15} className="text-primary" />
                <Label>{t("library.actionsMenu.openSourceUrl")}</Label>
              </Dropdown.Item>
            ) : null}
          </Dropdown.Section>
          {(hasSavesItems || hasShareItems || hasClipsItems || hasDangerItems) && (
            <Separator className={dividerClassName} />
          )}
        </>
      ) : null}

      {hasSavesItems ? (
        <>
          <Dropdown.Section className={sectionClassName}>
            <Header className={headerClassName}>{t("library.actionsMenu.sections.saves", "Guardados")}</Header>
            {showRecover ? (
              <Dropdown.Item id="recoverFromCloud" textValue={t("library.actionsMenu.recoverSaves")}>
                {props.isDownloading || props.isSyncing || props.isFullBackupUploading ? (
                  <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                ) : (
                  <CloudDownload size={15} />
                )}
                <Label>{t("library.actionsMenu.recoverSaves")}</Label>
              </Dropdown.Item>
            ) : null}

            {showSync ? (
              <Dropdown.Item id="sync" textValue={t("library.actionsMenu.uploadToCloud")}>
                <CloudUpload size={15} />
                <Label>{t("library.actionsMenu.uploadToCloud")}</Label>
              </Dropdown.Item>
            ) : null}

            {showFullBackup ? (
              <Dropdown.Item
                id="fullBackup"
                textValue={
                  props.isUploadTooLarge
                    ? t("library.actionsMenu.packageUploadRequired")
                    : t("library.actionsMenu.packageUpload")
                }
                className={props.isUploadTooLarge ? "text-warning" : ""}>
                {props.isFullBackupUploading ? (
                  <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                ) : (
                  <Archive size={15} />
                )}
                <Label>
                  {props.isUploadTooLarge
                    ? t("library.actionsMenu.packageUploadRequired")
                    : t("library.actionsMenu.packageUpload")}
                </Label>
              </Dropdown.Item>
            ) : null}
          </Dropdown.Section>
          {(hasShareItems || hasClipsItems || hasDangerItems) && <Separator className={dividerClassName} />}
        </>
      ) : null}

      {hasShareItems ? (
        <>
          <Dropdown.Section className={sectionClassName}>
            <Header className={headerClassName}>{t("library.actionsMenu.sections.share", "Compartir")}</Header>
            {showShare ? (
              <Dropdown.Item id="share" textValue={t("library.actionsMenu.shareLink")}>
                <Link2 size={15} />
                <Label>{t("library.actionsMenu.shareLink")}</Label>
              </Dropdown.Item>
            ) : null}

            {showTorrent ? (
              <Dropdown.Item id="torrent" textValue={t("library.actionsMenu.torrent")}>
                <Magnet size={15} />
                <Label>{t("library.actionsMenu.torrent")}</Label>
              </Dropdown.Item>
            ) : null}
          </Dropdown.Section>
          {(hasClipsItems || hasDangerItems) && <Separator className={dividerClassName} />}
        </>
      ) : null}

      {hasClipsItems ? (
        <>
          <Dropdown.Section className={sectionClassName}>
            <Header className={headerClassName}>{t("library.actionsMenu.sections.clips", "Clips")}</Header>
            {showUploadClip ? (
              <Dropdown.Item id="uploadClip" textValue={t("library.actionsMenu.uploadClip")}>
                {props.isUploadingClip ? (
                  <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                ) : (
                  <Film size={15} />
                )}
                <Label>{t("library.actionsMenu.uploadClip")}</Label>
              </Dropdown.Item>
            ) : null}

            {showClips ? (
              <Dropdown.Item id="clips" textValue={t("library.actionsMenu.viewClips")}>
                <Film size={15} />
                <Label>{t("library.actionsMenu.viewClips")}</Label>
              </Dropdown.Item>
            ) : null}
          </Dropdown.Section>
          {hasDangerItems && <Separator className={dividerClassName} />}
        </>
      ) : null}

      {hasDangerItems ? (
        <Dropdown.Section aria-label="Danger" className={sectionClassName}>
          {showRemove ? (
            <Dropdown.Item id="remove" textValue={t("library.actionsMenu.remove")} variant="danger">
              <Trash2 size={15} />
              <Label>{t("library.actionsMenu.remove")}</Label>
            </Dropdown.Item>
          ) : null}
        </Dropdown.Section>
      ) : null}
    </Dropdown.Menu>
  );
}
