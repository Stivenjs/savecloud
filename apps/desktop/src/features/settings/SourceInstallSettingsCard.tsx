import { useState } from "react";
import { Button, Card, Chip, InputGroup, ProgressBar, Spinner, Switch, TextField, Tooltip } from "@heroui/react";
import { useTranslation } from "react-i18next";
import {
  FileJson,
  FileDown,
  FolderOpen,
  Trash2,
  Download,
  Globe,
  Files,
  FolderInput,
  Save,
  RefreshCw,
  Plus,
  Power,
  Archive,
  ShieldCheck,
  CheckCircle2,
  Sparkles,
} from "lucide-react";
import type { RemoteSourceConfig, SourceCatalogSummary, VerifiedSourcesStatus } from "@services/tauri/sources.service";
import { formatSourcesSyncSubtitle, getSourceDisplayName } from "@utils/format";
import { useSourcesDownloadsStore } from "@store/SourcesDownloadsStore";

type Props = {
  sourceUrl: string;
  defaultDownloadDir: string;
  sourcesBusy: boolean;
  sources: SourceCatalogSummary[];
  remoteSourceUrl: string;
  remoteSources: RemoteSourceConfig[];
  verifiedSourcesStatus?: VerifiedSourcesStatus | null;
  deletingSourceIds: Set<string>;
  deletingRemoteSourceIds: Set<string>;
  exportingSourceIds?: Set<string>;
  exportingAllSources?: boolean;
  onSourceUrlChange: (value: string) => void;
  onRemoteSourceUrlChange: (value: string) => void;
  onDefaultDownloadDirChange: (value: string) => void;
  onImportUrl: () => void;
  onImportFile: () => void;
  onImportBatch: () => void;
  onExportAllSources?: () => void;
  onExportSource?: (sourceId: string, sourceName: string) => void;
  onRegisterRemoteSource: () => void;
  onToggleRemoteSourceEnabled: (sourceId: string, enabled: boolean) => void;
  onDeleteRemoteSource: (sourceId: string) => void;
  onInstallVerifiedSources?: () => void;
  onSyncRemoteSources: () => void;
  onPickFolder: () => void;
  onSaveDefaultDir: () => void;
  onDeleteSource: (sourceId: string) => void;
  autoExtractDownloads: boolean;
  onAutoExtractDownloadsChange: (value: boolean) => void;
};

export function SourceInstallSettingsCard(props: Props) {
  const { t } = useTranslation();
  const [hoveredSourceId, setHoveredSourceId] = useState<string | null>(null);
  const sourcesSyncProgress = useSourcesDownloadsStore((s) => s.syncProgress);

  const totalDownloads = props.sources.reduce((acc, s) => acc + s.downloadsCount, 0);

  return (
    <Card className="shadow-sm">
      <Card.Content className="gap-5 p-5">
        {/* Header */}
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
            <Download size={18} className="text-primary" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-default-900">{t("settings.sourceInstall.title")}</h3>
            <p className="mt-0.5 text-xs leading-relaxed text-default-500">{t("settings.sourceInstall.subtitle")}</p>
          </div>
          {props.sources.length > 0 && (
            <div className="flex shrink-0 flex-col items-end gap-1">
              <Chip size="sm" variant="soft" color="accent" className="h-5 text-[10px]">
                {t("settings.sourceInstall.sourcesStats", { count: props.sources.length })}
              </Chip>
              <span className="text-[10px] text-default-400">
                {t("settings.sourceInstall.gamesStats", { count: totalDownloads })}
              </span>
            </div>
          )}
        </div>

        {/* Divider */}
        <div className="h-px bg-default-100" />

        {/* Verified Sources */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-primary" />
              <span className="text-xs font-semibold text-default-800">
                {t("settings.sourceInstall.verifiedSourcesTitle")}
              </span>
            </div>
            {props.verifiedSourcesStatus ? (
              <Chip
                size="sm"
                variant="soft"
                color={props.verifiedSourcesStatus.allInstalled ? "success" : "accent"}
                className="h-5 text-[10px]">
                {props.verifiedSourcesStatus.allInstalled ? (
                  <CheckCircle2 size={12} className="ml-1" />
                ) : (
                  <Sparkles size={12} className="ml-1" />
                )}
                {props.verifiedSourcesStatus.allInstalled
                  ? t("settings.sourceInstall.verifiedSourcesAllInstalled")
                  : t("settings.sourceInstall.verifiedSourcesInstalledCount", {
                      installed: props.verifiedSourcesStatus.installed,
                      total: props.verifiedSourcesStatus.total,
                    })}
              </Chip>
            ) : null}
          </div>

          <div className="rounded-xl border border-default-200 bg-default-50/80 p-3.5 space-y-3">
            <p className="text-xs text-default-500 leading-relaxed">
              {t("settings.sourceInstall.verifiedSourcesSubtitle")}
            </p>

            <div className="flex flex-wrap gap-1.5">
              {[
                "FitGirl",
                "SteamRip",
                "DODI",
                "GOG",
                "OnlineFix",
                "Xatab",
                "Kazumi",
                "SteamGG",
                "RexaGames",
                "0xEMPRESS",
                "AtopGames",
              ].map((name) => (
                <Chip
                  key={name}
                  size="sm"
                  variant="soft"
                  className="h-5 border border-default-200/60 bg-default-100/70 text-[10px] text-default-700">
                  {name}
                </Chip>
              ))}
            </div>

            <div className="pt-1 flex items-center justify-between gap-3">
              <Button
                size="sm"
                variant={props.verifiedSourcesStatus?.allInstalled ? "secondary" : "primary"}
                isPending={props.sourcesBusy}
                onPress={props.onInstallVerifiedSources}
                className="h-8 text-xs font-medium px-4">
                {props.sourcesBusy ? <Spinner size="sm" color="current" /> : <ShieldCheck size={14} />}
                {props.verifiedSourcesStatus?.allInstalled
                  ? t("settings.sourceInstall.reinstallVerifiedSourcesButton")
                  : t("settings.sourceInstall.installVerifiedSourcesButton")}
              </Button>
            </div>
          </div>
        </div>

        {/* Divider */}
        <div className="h-px bg-default-100" />

        {/* Import from file buttons */}
        <div className="space-y-3">
          <div className="flex items-center gap-1.5">
            <FileJson size={13} className="text-default-500" />
            <span className="text-xs font-medium text-default-600">{t("settings.sourceInstall.importFilesTitle")}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="tertiary"
              isPending={props.sourcesBusy}
              onPress={props.onImportFile}
              className="h-8 text-xs">
              {props.sourcesBusy ? <Spinner size="sm" color="current" /> : <FileJson size={13} />}
              {t("settings.sourceInstall.importFileButton")}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              isPending={props.sourcesBusy}
              onPress={props.onImportBatch}
              className="h-8 text-xs">
              {props.sourcesBusy ? <Spinner size="sm" color="current" /> : <Files size={13} />}
              {t("settings.sourceInstall.importBatchButton")}
            </Button>
          </div>
        </div>

        {/* Remote sources */}
        <div className="space-y-3">
          <div className="flex items-center gap-1.5">
            <RefreshCw size={13} className="text-default-500" />
            <span className="text-xs font-medium text-default-600">
              {t("settings.sourceInstall.remoteSourcesTitle")}
            </span>
            {props.remoteSources.length > 0 && (
              <Chip size="sm" variant="soft" color="accent" className="h-5 text-[10px]">
                {props.remoteSources.length}
              </Chip>
            )}
          </div>
          <div className="flex gap-2">
            <TextField
              value={props.remoteSourceUrl}
              onChange={props.onRemoteSourceUrlChange}
              isDisabled={props.sourcesBusy}
              aria-label={t("settings.sourceInstall.remoteSourcesTitle")}
              className="flex-1">
              <InputGroup className="h-9">
                <InputGroup.Prefix>
                  <Plus size={13} className="shrink-0 text-default-400" />
                </InputGroup.Prefix>
                <InputGroup.Input placeholder="https://example.com/catalog.json" className="text-xs" />
              </InputGroup>
            </TextField>
            <Button
              size="sm"
              variant="secondary"
              isPending={props.sourcesBusy}
              isDisabled={!props.remoteSourceUrl.trim()}
              onPress={props.onRegisterRemoteSource}
              className="h-9 shrink-0 px-4 text-xs font-medium">
              {props.sourcesBusy && <Spinner size="sm" color="current" />}
              {t("settings.sourceInstall.addButton")}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              isPending={props.sourcesBusy}
              onPress={props.onSyncRemoteSources}
              className="h-9 shrink-0 px-4 text-xs font-medium">
              {props.sourcesBusy ? <Spinner size="sm" color="current" /> : <RefreshCw size={13} />}
              {t("settings.sourceInstall.syncAllButton")}
            </Button>
          </div>

          {(sourcesSyncProgress?.inProgress || props.sourcesBusy) && (
            <div className="rounded-xl border border-default-200 bg-default-50/80 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <Spinner size="sm" color="accent" />
                  <span className="font-semibold text-default-800">
                    {t("sources.sync.title", { defaultValue: "Sincronizando fuentes" })}
                  </span>
                </div>
                {sourcesSyncProgress && sourcesSyncProgress.totalSources > 0 ? (
                  <Chip size="sm" variant="soft" color="accent" className="h-5 text-[10px] font-medium tabular-nums">
                    {sourcesSyncProgress.currentIndex} / {sourcesSyncProgress.totalSources} (
                    {Math.round((sourcesSyncProgress.currentIndex / sourcesSyncProgress.totalSources) * 100)}%)
                  </Chip>
                ) : (
                  <Chip size="sm" variant="soft" color="default" className="h-5 text-[10px] font-medium">
                    {t("sources.sync.starting", { defaultValue: "Iniciando…" })}
                  </Chip>
                )}
              </div>
              <ProgressBar
                size="sm"
                isIndeterminate={!sourcesSyncProgress || sourcesSyncProgress.totalSources === 0}
                value={
                  sourcesSyncProgress && sourcesSyncProgress.totalSources > 0
                    ? (sourcesSyncProgress.currentIndex / sourcesSyncProgress.totalSources) * 100
                    : 0
                }
                color="accent"
                aria-label={t("sources.sync.title", { defaultValue: "Sincronizando fuentes" })}>
                <ProgressBar.Track className="h-1.5 bg-default-200/60">
                  <ProgressBar.Fill className="bg-primary" />
                </ProgressBar.Track>
              </ProgressBar>
              <div className="flex items-center justify-between gap-2 text-xs">
                <p
                  key={
                    sourcesSyncProgress ? `${sourcesSyncProgress.sourceName}-${sourcesSyncProgress.stage}` : "starting"
                  }
                  className="animate-text-swap truncate text-default-500">
                  {sourcesSyncProgress
                    ? formatSourcesSyncSubtitle(sourcesSyncProgress, t)
                    : t("sources.sync.starting", { defaultValue: "Iniciando sincronización…" })}
                </p>
                {sourcesSyncProgress?.itemsCount != null && (
                  <span className="shrink-0 text-[11px] font-medium text-primary tabular-nums">
                    +{sourcesSyncProgress.itemsCount.toLocaleString()}{" "}
                    {t("sources.sync.gamesLabel", { defaultValue: "juegos" })}
                  </span>
                )}
              </div>
            </div>
          )}

          {props.remoteSources.length > 0 ? (
            <div className="overflow-hidden rounded-xl border border-default-200 bg-default-50">
              <div className="max-h-56 divide-y divide-default-100 overflow-y-auto">
                {props.remoteSources.map((source) => {
                  const isDeleting = props.deletingRemoteSourceIds.has(source.id);
                  const hasError = !!source.sync.syncError;

                  return (
                    <div key={source.id} className="flex items-center gap-3 px-3 py-2.5">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-default-200 text-default-500">
                        <Globe size={13} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-default-800">{source.url}</p>
                        <p
                          className={`mt-0.5 truncate text-[10px] ${hasError ? "text-danger-500" : "text-default-400"}`}>
                          {hasError
                            ? source.sync.syncError
                            : source.enabled
                              ? t("settings.sourceInstall.active")
                              : t("settings.sourceInstall.paused")}
                        </p>
                      </div>

                      <Button
                        isIconOnly
                        size="sm"
                        variant="ghost"
                        isDisabled={props.sourcesBusy || isDeleting}
                        onPress={() => props.onToggleRemoteSourceEnabled(source.id, !source.enabled)}
                        className={`h-7 w-7 min-w-0 shrink-0 ${source.enabled ? "text-success" : "text-default-500"}`}
                        aria-label={
                          source.enabled
                            ? t("settings.sourceInstall.pauseRemoteAria")
                            : t("settings.sourceInstall.activateRemoteAria")
                        }>
                        <Power size={13} />
                      </Button>

                      <Tooltip delay={300}>
                        <Tooltip.Trigger>
                          <Button
                            isIconOnly
                            size="sm"
                            variant="danger-soft"
                            isPending={isDeleting}
                            isDisabled={props.sourcesBusy || isDeleting}
                            onPress={() => props.onDeleteRemoteSource(source.id)}
                            className="h-7 w-7 min-w-0 shrink-0"
                            aria-label={t("settings.sourceInstall.deleteRemoteTooltip")}>
                            {isDeleting ? <Spinner size="sm" color="current" /> : <Trash2 size={13} />}
                          </Button>
                        </Tooltip.Trigger>
                        <Tooltip.Content placement="left">
                          {isDeleting
                            ? t("settings.sourceInstall.deleting")
                            : t("settings.sourceInstall.deleteRemoteTooltip")}
                        </Tooltip.Content>
                      </Tooltip>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-default-200 px-3 py-4 text-center text-[11px] text-default-400">
              {t("settings.sourceInstall.noRemoteSources")}
            </div>
          )}
        </div>

        {/* Sources List */}
        {props.sources.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <FolderInput size={13} className="text-default-500" />
                <span className="text-xs font-medium text-default-600">
                  {t("settings.sourceInstall.importedCatalogsTitle")}
                </span>
              </div>
              {props.onExportAllSources && (
                <Button
                  size="sm"
                  variant="secondary"
                  isPending={props.exportingAllSources}
                  isDisabled={props.sourcesBusy || props.exportingAllSources || props.sources.length === 0}
                  onPress={props.onExportAllSources}
                  className="h-7 text-[11px] px-2.5 font-medium">
                  {props.exportingAllSources ? <Spinner size="sm" color="current" /> : <FileDown size={13} />}
                  {props.exportingAllSources
                    ? t("settings.sourceInstall.exporting")
                    : t("settings.sourceInstall.exportAllButton")}
                </Button>
              )}
            </div>
            <div className="overflow-hidden rounded-xl border border-default-200 bg-default-50">
              <div className="max-h-52 divide-y divide-default-100 overflow-y-auto">
                {props.sources.map((source) => {
                  const isDeleting = props.deletingSourceIds.has(source.id);
                  const isExporting = props.exportingSourceIds?.has(source.id) ?? false;
                  const isHovered = hoveredSourceId === source.id;
                  const isFromFile = source.sourceUrl?.startsWith("file://");
                  const displayUrl = source.sourceUrl
                    ? isFromFile
                      ? getSourceDisplayName(source.sourceUrl)
                      : source.sourceUrl
                    : null;

                  return (
                    <div
                      key={source.id}
                      className="group flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-default-100"
                      onMouseEnter={() => setHoveredSourceId(source.id)}
                      onMouseLeave={() => setHoveredSourceId(null)}>
                      {/* Source icon */}
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-default-200 text-default-500">
                        {isFromFile ? <FileJson size={13} /> : <Globe size={13} />}
                      </div>

                      {/* Source info */}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-default-800">{source.name}</p>
                        {displayUrl && (
                          <Tooltip delay={500}>
                            <Tooltip.Trigger>
                              <p className="mt-0.5 truncate text-[10px] text-default-400 cursor-default">
                                {displayUrl}
                              </p>
                            </Tooltip.Trigger>
                            <Tooltip.Content placement="bottom">{displayUrl}</Tooltip.Content>
                          </Tooltip>
                        )}
                      </div>

                      {/* Downloads count badge */}
                      <Chip
                        size="sm"
                        variant="soft"
                        className={`h-5 shrink-0 text-[10px] transition-opacity ${
                          isHovered && !isDeleting && !isExporting ? "opacity-0" : "opacity-100"
                        }`}>
                        {source.downloadsCount.toLocaleString()}
                      </Chip>

                      {/* Action buttons */}
                      <div
                        className={`flex items-center gap-1 shrink-0 transition-all ${
                          isHovered || isDeleting || isExporting ? "opacity-100 scale-100" : "opacity-0 scale-90"
                        }`}>
                        {/* Export single source button */}
                        {props.onExportSource && (
                          <Tooltip delay={300}>
                            <Tooltip.Trigger>
                              <Button
                                isIconOnly
                                size="sm"
                                variant="ghost"
                                isPending={isExporting}
                                isDisabled={isDeleting || isExporting || props.sourcesBusy}
                                onPress={() => props.onExportSource?.(source.id, source.name)}
                                className="h-7 w-7 min-w-0 shrink-0 text-default-500 hover:text-default-800"
                                aria-label={`${t("settings.sourceInstall.exportSourceTooltip")} ${source.name}`}>
                                {isExporting ? <Spinner size="sm" color="current" /> : <FileDown size={13} />}
                              </Button>
                            </Tooltip.Trigger>
                            <Tooltip.Content placement="left">
                              {isExporting
                                ? t("settings.sourceInstall.exporting")
                                : t("settings.sourceInstall.exportSourceTooltip")}
                            </Tooltip.Content>
                          </Tooltip>
                        )}

                        {/* Delete button */}
                        <Tooltip delay={300}>
                          <Tooltip.Trigger>
                            <Button
                              isIconOnly
                              size="sm"
                              variant="danger-soft"
                              isPending={isDeleting}
                              isDisabled={isDeleting || isExporting || props.sourcesBusy}
                              onPress={() => props.onDeleteSource(source.id)}
                              className="h-7 w-7 min-w-0 shrink-0"
                              aria-label={`${t("settings.sourceInstall.deleteSourceTooltip")} ${source.name}`}>
                              {isDeleting ? <Spinner size="sm" color="current" /> : <Trash2 size={13} />}
                            </Button>
                          </Tooltip.Trigger>
                          <Tooltip.Content placement="left">
                            {isDeleting
                              ? t("settings.sourceInstall.deleting")
                              : t("settings.sourceInstall.deleteSourceTooltip")}
                          </Tooltip.Content>
                        </Tooltip>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Empty state */}
        {props.sources.length === 0 && (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-default-200 py-6 text-center">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-default-100">
              <FileJson size={16} className="text-default-400" />
            </div>
            <div>
              <p className="text-xs font-medium text-default-500">{t("settings.sourceInstall.noImportedCatalogs")}</p>
              <p className="mt-0.5 text-[11px] text-default-400">{t("settings.sourceInstall.importJsonHelp")}</p>
            </div>
          </div>
        )}

        {/* Divider */}
        <div className="h-px bg-default-100" />

        {/* Default download directory */}
        <div className="space-y-3">
          <div className="flex items-center gap-1.5">
            <FolderOpen size={13} className="text-default-500" />
            <span className="text-xs font-medium text-default-600">{t("settings.sourceInstall.defaultDestTitle")}</span>
          </div>
          <TextField
            value={props.defaultDownloadDir}
            onChange={props.onDefaultDownloadDirChange}
            aria-label={t("settings.sourceInstall.defaultDestTitle")}>
            <InputGroup className="h-9">
              <InputGroup.Prefix>
                <FolderOpen size={13} className="shrink-0 text-default-400" />
              </InputGroup.Prefix>
              <InputGroup.Input placeholder="D:/Games/Downloads" className="text-xs" />
            </InputGroup>
          </TextField>
          <div className="flex gap-2">
            <Button size="sm" variant="tertiary" onPress={props.onPickFolder} className="h-8 text-xs">
              <FolderOpen size={13} />
              {t("settings.sourceInstall.pickFolderButton")}
            </Button>
            <Button size="sm" variant="secondary" onPress={props.onSaveDefaultDir} className="h-8 text-xs">
              <Save size={13} />
              {t("settings.sourceInstall.savePathButton")}
            </Button>
          </div>
        </div>

        {/* Divider */}
        <div className="h-px bg-default-100" />

        {/* Auto Extraction */}
        <div className="space-y-3">
          <div className="flex items-center gap-1.5">
            <Archive size={13} className="text-default-500" />
            <span className="text-xs font-medium text-default-600">{t("settings.sourceInstall.autoExtractTitle")}</span>
          </div>
          <div className="flex items-center justify-between gap-4 rounded-xl border border-default-200 bg-default-50 p-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-default-800">{t("settings.sourceInstall.autoExtractLabel")}</p>
              <p className="mt-0.5 text-[10px] leading-relaxed text-default-550">
                {t("settings.sourceInstall.autoExtractHelp")}
              </p>
            </div>
            <Switch
              size="sm"
              isSelected={props.autoExtractDownloads}
              onChange={props.onAutoExtractDownloadsChange}
              aria-label={t("settings.sourceInstall.autoExtractLabel")}>
              <Switch.Content>
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
              </Switch.Content>
            </Switch>
          </div>
        </div>
      </Card.Content>
    </Card>
  );
}
