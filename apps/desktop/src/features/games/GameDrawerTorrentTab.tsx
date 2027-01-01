import { useState } from "react";
import { Button, Chip, Description, Input, InputGroup, Label, Spinner, TextField } from "@heroui/react";
import { open } from "@tauri-apps/plugin-dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CloudUpload, Download, FileUp, FolderOpen, Link, Magnet, RefreshCw, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  listCloudTorrents,
  uploadTorrentToCloud,
  downloadTorrentFromCloud,
  deleteCloudTorrent,
  startTorrentDownload,
  startTorrentFileDownload,
} from "@services/tauri";
import { formatBytes } from "@utils/format";
import { getUnknownErrorMessage } from "@utils/errorMessage";
import type { GameFormState } from "@/hooks/useGameForm";

interface TorrentTabProps {
  form: GameFormState;
  setField: <K extends keyof GameFormState>(key: K, value: GameFormState[K]) => void;
  setError: (error: string | null) => void;
  gameId: string;
  savePath: string;
  mode: "add" | "edit";
  /** Si false, no se consultan ni muestran torrents en la nube (p. ej. sin sync). */
  cloudEnabled?: boolean;
}

export function GameDrawerTorrentTab({
  form,
  setField,
  setError,
  gameId,
  savePath,
  mode,
  cloudEnabled = true,
}: TorrentTabProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [localTorrentPath, setLocalTorrentPath] = useState("");
  const [uploading, setUploading] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [startingMagnet, setStartingMagnet] = useState(false);
  const [startingFile, setStartingFile] = useState(false);
  const [torrentDownloadPath, setTorrentDownloadPath] = useState("");

  const effectiveGameId = gameId.trim();
  const effectiveSavePath = savePath.trim();
  const effectiveDownloadPath = torrentDownloadPath.trim() || effectiveSavePath;

  const {
    data: cloudTorrents = [],
    isLoading: loadingCloud,
    refetch: refetchCloud,
  } = useQuery({
    queryKey: ["cloud-torrents", effectiveGameId],
    queryFn: () => listCloudTorrents(effectiveGameId),
    enabled: mode === "edit" && !!effectiveGameId && cloudEnabled,
  });

  const handleSelectTorrentFile = async () => {
    try {
      const selected = await open({
        directory: false,
        multiple: false,
        title: t("library.gameDrawerTorrent.selectTorrentTitle"),
        filters: [{ name: t("library.gameDrawerTorrent.torrentFilter"), extensions: ["torrent"] }],
      });
      if (selected && typeof selected === "string") {
        setLocalTorrentPath(selected);
      }
    } catch (e) {
      setError(getUnknownErrorMessage(e));
    }
  };

  const handleSelectDownloadPath = async () => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: t("library.gameDrawerTorrent.selectDownloadFolderTitle"),
      });
      if (selected && typeof selected === "string") {
        setTorrentDownloadPath(selected);
      }
    } catch (e) {
      setError(getUnknownErrorMessage(e));
    }
  };

  const handleUploadToCloud = async () => {
    if (!localTorrentPath || !effectiveGameId) return;
    setUploading(true);
    setError(null);
    try {
      await uploadTorrentToCloud(effectiveGameId, localTorrentPath);
      setLocalTorrentPath("");
      await queryClient.invalidateQueries({ queryKey: ["cloud-torrents", effectiveGameId] });
    } catch (e) {
      setError(getUnknownErrorMessage(e));
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadFromCloud = async (torrentKey: string) => {
    if (!effectiveDownloadPath) {
      setError(t("library.gameDrawerTorrent.configurePathFirst"));
      return;
    }
    setDownloadingKey(torrentKey);
    setError(null);
    try {
      await downloadTorrentFromCloud(effectiveGameId, torrentKey, effectiveDownloadPath);
    } catch (e) {
      setError(getUnknownErrorMessage(e));
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDeleteFromCloud = async (torrentKey: string) => {
    setDeletingKey(torrentKey);
    setError(null);
    try {
      await deleteCloudTorrent(effectiveGameId, torrentKey);
      await queryClient.invalidateQueries({ queryKey: ["cloud-torrents", effectiveGameId] });
    } catch (e) {
      setError(getUnknownErrorMessage(e));
    } finally {
      setDeletingKey(null);
    }
  };

  const handleStartMagnet = async () => {
    if (!form.magnetLink.trim() || !effectiveDownloadPath) return;
    setStartingMagnet(true);
    setError(null);
    try {
      await startTorrentDownload(form.magnetLink.trim(), effectiveDownloadPath);
    } catch (e) {
      setError(getUnknownErrorMessage(e));
    } finally {
      setStartingMagnet(false);
    }
  };

  const handleStartFile = async () => {
    if (!localTorrentPath || !effectiveDownloadPath) return;
    setStartingFile(true);
    setError(null);
    try {
      await startTorrentFileDownload(localTorrentPath, effectiveDownloadPath);
    } catch (e) {
      setError(getUnknownErrorMessage(e));
    } finally {
      setStartingFile(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="space-y-2">
        <p className="text-xs font-medium text-default-500 flex items-center gap-1.5">
          <FolderOpen size={14} className="text-default-400" />
          {t("library.gameDrawerTorrent.downloadPathTitle")}
        </p>
        <div className="flex gap-2">
          <TextField value={torrentDownloadPath} isReadOnly className="flex-1">
            <Label>{t("library.gameDrawerTorrent.downloadFolderLabel")}</Label>
            <Input
              placeholder={effectiveSavePath || t("library.gameDrawerTorrent.downloadFolderPlaceholder")}
              variant="secondary"
              className="cursor-pointer"
              onClick={handleSelectDownloadPath}
            />
            {!torrentDownloadPath && effectiveSavePath && (
              <Description>{t("library.gameDrawerTorrent.defaultSavePathHint")}</Description>
            )}
          </TextField>
          <Button
            isIconOnly
            variant="tertiary"
            aria-label={t("library.gameDrawerTorrent.selectFolder")}
            onPress={handleSelectDownloadPath}>
            <FolderOpen size={18} />
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-default-500 flex items-center gap-1.5">
          <Magnet size={14} className="text-default-400" />
          {t("library.gameDrawerTorrent.magnetLinkTitle")}
        </p>
        <TextField value={form.magnetLink} onChange={(v) => setField("magnetLink", v)}>
          <Label>{t("library.gameDrawerTorrent.magnetLinkLabel")}</Label>
          <InputGroup variant="secondary">
            <InputGroup.Prefix>
              <Link size={16} className="text-default-400" />
            </InputGroup.Prefix>
            <InputGroup.Input placeholder={t("library.gameDrawerTorrent.magnetLinkPlaceholder")} />
          </InputGroup>
        </TextField>
        {form.magnetLink.trim() && effectiveDownloadPath && (
          <Button size="sm" variant="secondary" onPress={handleStartMagnet} isPending={startingMagnet}>
            {startingMagnet ? <Spinner size="sm" color="current" /> : <Download size={14} />}
            {t("library.gameDrawerTorrent.startMagnetDownload")}
          </Button>
        )}
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-default-500 flex items-center gap-1.5">
          <FileUp size={14} className="text-default-400" />
          {t("library.gameDrawerTorrent.localTorrentTitle")}
        </p>
        <div className="flex gap-2">
          <TextField
            value={localTorrentPath ? (localTorrentPath.split(/[\\/]/).pop() ?? "") : ""}
            isReadOnly
            className="flex-1">
            <Label>{t("library.gameDrawerTorrent.torrentFileLabel")}</Label>
            <Input
              placeholder={t("library.gameDrawerTorrent.torrentFilePlaceholder")}
              variant="secondary"
              className="cursor-pointer"
              onClick={handleSelectTorrentFile}
            />
          </TextField>
          <Button
            isIconOnly
            variant="tertiary"
            aria-label={t("library.gameDrawerTorrent.selectTorrent")}
            onPress={handleSelectTorrentFile}>
            <FileUp size={18} />
          </Button>
        </div>
        {localTorrentPath && (
          <div className="flex gap-2">
            {effectiveDownloadPath && (
              <Button size="sm" variant="secondary" onPress={handleStartFile} isPending={startingFile}>
                {startingFile ? <Spinner size="sm" color="current" /> : <Download size={14} />}
                {t("library.gameDrawerTorrent.downloadContent")}
              </Button>
            )}
            {effectiveGameId && (
              <Button size="sm" variant="secondary" onPress={handleUploadToCloud} isPending={uploading}>
                {uploading ? <Spinner size="sm" color="current" /> : <CloudUpload size={14} />}
                {t("library.gameDrawerTorrent.uploadToCloud")}
              </Button>
            )}
            {localTorrentPath && (
              <Button
                isIconOnly
                size="sm"
                variant="danger-soft"
                aria-label={t("library.gameDrawerTorrent.clearSelection")}
                onPress={() => setLocalTorrentPath("")}>
                <Trash2 size={14} />
              </Button>
            )}
          </div>
        )}
      </div>

      {mode === "edit" && effectiveGameId && cloudEnabled && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-default-500 flex items-center gap-1.5">
              <CloudUpload size={14} className="text-default-400" />
              {t("library.gameDrawerTorrent.cloudTorrentsTitle")}
            </p>
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label={t("library.gameDrawerTorrent.refresh")}
              onPress={() => refetchCloud()}>
              <RefreshCw size={14} />
            </Button>
          </div>

          {loadingCloud ? (
            <div className="flex items-center gap-2 py-2">
              <Spinner size="sm" />
              <span className="text-xs text-default-400">{t("library.gameDrawerTorrent.loading")}</span>
            </div>
          ) : cloudTorrents.length === 0 ? (
            <p className="text-xs text-default-400 py-2">{t("library.gameDrawerTorrent.noCloudTorrents")}</p>
          ) : (
            <div className="space-y-1.5">
              {cloudTorrents.map((torrent) => (
                <div
                  key={torrent.key}
                  className="flex items-center justify-between gap-2 rounded-lg border border-default-200 bg-default-50 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-foreground">{torrent.filename}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      {torrent.size != null && (
                        <Chip size="sm" variant="soft" className="h-4 text-[10px]">
                          {formatBytes(torrent.size)}
                        </Chip>
                      )}
                      <span className="text-[10px] text-default-400">
                        {new Date(torrent.lastModified).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      onPress={() => handleDownloadFromCloud(torrent.key)}
                      isPending={downloadingKey === torrent.key}
                      isDisabled={!effectiveDownloadPath}>
                      {downloadingKey === torrent.key ? <Spinner size="sm" color="current" /> : <Download size={14} />}
                      {t("library.gameDrawerTorrent.download")}
                    </Button>
                    <Button
                      isIconOnly
                      size="sm"
                      variant="danger-soft"
                      aria-label={t("library.gameDrawerTorrent.deleteCloudTorrent")}
                      onPress={() => handleDeleteFromCloud(torrent.key)}
                      isPending={deletingKey === torrent.key}>
                      {deletingKey === torrent.key ? <Spinner size="sm" color="current" /> : <Trash2 size={14} />}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {!effectiveDownloadPath && (
        <p className="text-[11px] text-warning">{t("library.gameDrawerTorrent.needDownloadPath")}</p>
      )}
    </div>
  );
}
