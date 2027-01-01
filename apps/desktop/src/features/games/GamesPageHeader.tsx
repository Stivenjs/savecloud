import { useState, type ReactNode } from "react";
import { Button, Description, Dropdown, Label, Separator, Spinner, Tooltip } from "@heroui/react";
import { useTranslation } from "react-i18next";
import {
  ChevronDown,
  CloudDownload,
  CloudUpload,
  Library as LibraryIcon,
  Network as NetworkIcon,
  Plus,
  RefreshCw,
  ScanLine,
  Search,
  Trash2,
  Zap,
} from "lucide-react";
import { useNavigable } from "@features/input/useNavigable";
import { useNavigationStore } from "@features/input/store";
import { getGamepadFocusClass } from "@features/input/styles";

interface GamesPageHeaderProps {
  hasSyncConfig: boolean;
  gamesCount: number;
  syncing: string | "all" | null;
  downloading: string | "all" | null;
  onScanPress: () => void;
  onAddPress: () => void;
  onDownloadAllPress: () => void;
  onSyncAllPress: () => void;
  onRefreshPress: () => void;
  onSaveGraphPress: () => void;
  onTrashPress?: () => void;
  isRefreshing?: boolean;
  density?: "comfortable" | "compact" | "unified";
  /** Mapa general se muestra fuera del header (p. ej. icono mundo en rail BP). */
  omitMapGraph?: boolean;
  /** Contenido extra al final del grupo (ej. estadísticas BP). */
  trailingSlot?: ReactNode;
}

export function GamesPageHeader({
  hasSyncConfig,
  gamesCount,
  syncing,
  downloading,
  onScanPress,
  onAddPress,
  onDownloadAllPress,
  onSyncAllPress,
  onRefreshPress,
  onSaveGraphPress,
  onTrashPress,
  isRefreshing = false,
  density = "comfortable",
  omitMapGraph = false,
  trailingSlot,
}: GamesPageHeaderProps) {
  const { t } = useTranslation();
  const isOperationRunning = !!syncing || !!downloading;

  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isUnifiedMenuOpen, setIsUnifiedMenuOpen] = useState(false);
  const { pushLayer, popLayer } = useNavigationStore();

  const handleDropdownChange = (isOpen: boolean) => {
    setIsDropdownOpen(isOpen);
    if (isOpen) {
      pushLayer("header-dropdown", "drop-download-all");
    } else {
      popLayer();
    }
  };

  const handleUnifiedMenuChange = (isOpen: boolean) => {
    setIsUnifiedMenuOpen(isOpen);
    if (isOpen) {
      pushLayer("header-unified-menu", "unified-scan");
    } else {
      popLayer();
    }
  };

  const navScan = useNavigable({ id: "btn-scan", onPress: onScanPress });
  const navAdd = useNavigable({ id: "btn-add", onPress: onAddPress });
  const navRefresh = useNavigable({ id: "btn-refresh", onPress: onRefreshPress });
  const navGraph = useNavigable({ id: "btn-save-graph", onPress: onSaveGraphPress });

  const navDropdownTrigger = useNavigable({
    id: "btn-dropdown",
    onPress: () => handleDropdownChange(!isDropdownOpen),
  });

  const navDlAll = useNavigable({
    id: "drop-download-all",
    layerId: "header-dropdown",
    onPress: () => {
      onDownloadAllPress();
      handleDropdownChange(false);
    },
  });

  const navUpAll = useNavigable({
    id: "drop-upload-all",
    layerId: "header-dropdown",
    onPress: () => {
      onSyncAllPress();
      handleDropdownChange(false);
    },
  });

  const navUnifiedTrigger = useNavigable({
    id: "btn-unified-actions",
    onPress: () => handleUnifiedMenuChange(!isUnifiedMenuOpen),
  });

  const navUnifiedScan = useNavigable({
    id: "unified-scan",
    layerId: "header-unified-menu",
    onPress: () => {
      onScanPress();
      handleUnifiedMenuChange(false);
    },
  });

  const navUnifiedGraph = useNavigable({
    id: "unified-graph",
    layerId: "header-unified-menu",
    onPress: () => {
      onSaveGraphPress();
      handleUnifiedMenuChange(false);
    },
  });

  const navUnifiedAdd = useNavigable({
    id: "unified-add",
    layerId: "header-unified-menu",
    onPress: () => {
      onAddPress();
      handleUnifiedMenuChange(false);
    },
  });

  const navUnifiedDlAll = useNavigable({
    id: "unified-dl-all",
    layerId: "header-unified-menu",
    onPress: () => {
      onDownloadAllPress();
      handleUnifiedMenuChange(false);
    },
  });

  const navUnifiedUpAll = useNavigable({
    id: "unified-up-all",
    layerId: "header-unified-menu",
    onPress: () => {
      onSyncAllPress();
      handleUnifiedMenuChange(false);
    },
  });

  const navUnifiedRefresh = useNavigable({
    id: "unified-refresh",
    layerId: "header-unified-menu",
    onPress: () => {
      if (!isRefreshing) onRefreshPress();
    },
  });

  if (density === "unified") {
    const syncDisabled = !gamesCount || isOperationRunning;
    const disabledKeys: string[] = [];
    if (syncDisabled) {
      disabledKeys.push("download-all", "upload-all");
    }
    if (isRefreshing) {
      disabledKeys.push("refresh");
    }

    return (
      <div className="flex min-w-0 flex-nowrap items-center gap-1.5">
        <Dropdown isOpen={isUnifiedMenuOpen} onOpenChange={handleUnifiedMenuChange}>
          <Button
            variant="tertiary"
            aria-label={t("library.header.management")}
            aria-haspopup="menu"
            aria-expanded={isUnifiedMenuOpen}
            aria-busy={isRefreshing}
            className={`h-10 min-h-10 gap-2 rounded-lg border border-default-200/55 bg-default-100/40 px-4 font-semibold tracking-tight shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] backdrop-blur-sm dark:border-white/8 dark:bg-default-50/10 ${getGamepadFocusClass(
              navUnifiedTrigger.isFocused,
              navUnifiedTrigger.inputMode
            )}`}
            {...navUnifiedTrigger.navProps}>
            <LibraryIcon className="text-default-600" size={19} aria-hidden />
            <span className="hidden font-semibold text-foreground sm:inline">{t("library.header.management")}</span>
            {isRefreshing ? (
              <Spinner size="sm" color="current" aria-label={t("library.header.updating")} />
            ) : (
              <ChevronDown size={17} aria-hidden />
            )}
          </Button>

          <Dropdown.Popover placement="bottom end">
            <Dropdown.Menu
              aria-label={t("library.header.management")}
              className="min-w-[16.5rem]"
              disabledKeys={disabledKeys}
              onAction={(key) => {
                const k = String(key);
                if (k === "scan") {
                  onScanPress();
                  handleUnifiedMenuChange(false);
                } else if (k === "graph") {
                  onSaveGraphPress();
                  handleUnifiedMenuChange(false);
                } else if (k === "add") {
                  onAddPress();
                  handleUnifiedMenuChange(false);
                } else if (k === "download-all") {
                  if (syncDisabled) return;
                  onDownloadAllPress();
                  handleUnifiedMenuChange(false);
                } else if (k === "upload-all") {
                  if (syncDisabled) return;
                  onSyncAllPress();
                  handleUnifiedMenuChange(false);
                } else if (k === "trash") {
                  onTrashPress?.();
                  handleUnifiedMenuChange(false);
                } else if (k === "refresh") {
                  if (!isRefreshing) onRefreshPress();
                }
              }}>
              <Dropdown.Item
                id="scan"
                textValue={t("library.header.scan")}
                className={
                  navUnifiedScan.isFocused && navUnifiedScan.inputMode === "gamepad"
                    ? "bg-default-100 text-primary"
                    : ""
                }
                {...navUnifiedScan.navProps}>
                <ScanLine size={16} />
                <Label>{t("library.header.scan")}</Label>
              </Dropdown.Item>

              {!omitMapGraph ? (
                <Dropdown.Item
                  id="graph"
                  textValue={t("library.header.map")}
                  className={
                    navUnifiedGraph.isFocused && navUnifiedGraph.inputMode === "gamepad"
                      ? "bg-default-100 text-primary"
                      : ""
                  }
                  {...navUnifiedGraph.navProps}>
                  <NetworkIcon size={16} />
                  <Label>{t("library.header.map")}</Label>
                </Dropdown.Item>
              ) : null}

              <Dropdown.Item
                id="add"
                textValue={t("library.header.add")}
                className={`text-primary ${navUnifiedAdd.isFocused && navUnifiedAdd.inputMode === "gamepad" ? "bg-default-100" : ""}`}
                {...navUnifiedAdd.navProps}>
                <Plus size={16} />
                <Label>{t("library.header.add")}</Label>
              </Dropdown.Item>

              <Separator className="my-1" />

              {hasSyncConfig ? (
                <>
                  <Dropdown.Item
                    id="download-all"
                    textValue={t("library.header.downloadAllLabel")}
                    className={
                      navUnifiedDlAll.isFocused && navUnifiedDlAll.inputMode === "gamepad"
                        ? "bg-default-100 text-primary"
                        : ""
                    }
                    {...navUnifiedDlAll.navProps}>
                    {downloading === "all" ? <Spinner size="sm" color="current" /> : <CloudDownload size={16} />}
                    <div className="flex flex-col">
                      <Label>{t("library.header.downloadAllLabel")}</Label>
                      <Description>{t("library.header.downloadAllDesc")}</Description>
                    </div>
                  </Dropdown.Item>
                  <Dropdown.Item
                    id="upload-all"
                    textValue={t("library.header.syncAllLabel")}
                    className={
                      navUnifiedUpAll.isFocused && navUnifiedUpAll.inputMode === "gamepad"
                        ? "bg-default-100 text-primary"
                        : ""
                    }
                    {...navUnifiedUpAll.navProps}>
                    {syncing === "all" ? <Spinner size="sm" color="current" /> : <CloudUpload size={16} />}
                    <div className="flex flex-col">
                      <Label>{t("library.header.syncAllLabel")}</Label>
                      <Description>{t("library.header.syncAllDesc")}</Description>
                    </div>
                  </Dropdown.Item>
                  <Separator className="my-1" />
                  {onTrashPress ? (
                    <Dropdown.Item id="trash" textValue={t("library.trashModal.title")}>
                      <Trash2 size={16} />
                      <Label>{t("library.trashModal.title")}</Label>
                    </Dropdown.Item>
                  ) : null}
                </>
              ) : null}

              <Dropdown.Item
                id="refresh"
                textValue={isRefreshing ? t("library.header.updating") : t("library.header.refresh")}
                className={
                  navUnifiedRefresh.isFocused && navUnifiedRefresh.inputMode === "gamepad"
                    ? "bg-default-100 text-primary"
                    : ""
                }
                {...navUnifiedRefresh.navProps}>
                {isRefreshing ? <Spinner size="sm" color="current" /> : <RefreshCw size={16} />}
                <Label>{isRefreshing ? t("library.header.updating") : t("library.header.refresh")}</Label>
              </Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>

        {trailingSlot}
      </div>
    );
  }

  if (density === "compact") {
    const syncDisabled = !gamesCount || isOperationRunning;
    return (
      <div className="flex flex-nowrap items-center gap-1.5">
        <Tooltip delay={400}>
          <Tooltip.Trigger>
            <Button
              isIconOnly
              size="sm"
              variant="tertiary"
              aria-label={t("library.header.scanTooltip")}
              onPress={onScanPress}
              className={`h-10 min-w-10 shrink-0 rounded-md ${getGamepadFocusClass(navScan.isFocused, navScan.inputMode)}`}
              {...navScan.navProps}>
              <ScanLine size={19} aria-hidden />
            </Button>
          </Tooltip.Trigger>
          <Tooltip.Content placement="bottom">{t("library.header.scanTooltip")}</Tooltip.Content>
        </Tooltip>

        {!omitMapGraph ? (
          <Tooltip delay={400}>
            <Tooltip.Trigger>
              <Button
                isIconOnly
                size="sm"
                variant="tertiary"
                aria-label={t("library.header.mapTooltip")}
                onPress={onSaveGraphPress}
                className={`h-10 min-w-10 shrink-0 rounded-md ${getGamepadFocusClass(navGraph.isFocused, navGraph.inputMode)}`}
                {...navGraph.navProps}>
                <NetworkIcon size={19} aria-hidden />
              </Button>
            </Tooltip.Trigger>
            <Tooltip.Content placement="bottom">{t("library.header.mapTooltip")}</Tooltip.Content>
          </Tooltip>
        ) : null}

        <Tooltip delay={400}>
          <Tooltip.Trigger>
            <Button
              isIconOnly
              size="sm"
              variant="primary"
              aria-label={t("library.addGame")}
              onPress={onAddPress}
              className={`h-10 min-w-10 shrink-0 rounded-md ${getGamepadFocusClass(navAdd.isFocused, navAdd.inputMode)}`}
              {...navAdd.navProps}>
              <Plus size={19} aria-hidden />
            </Button>
          </Tooltip.Trigger>
          <Tooltip.Content placement="bottom">{t("library.header.add")}</Tooltip.Content>
        </Tooltip>

        {hasSyncConfig ? (
          <Dropdown isOpen={isDropdownOpen} onOpenChange={handleDropdownChange}>
            <Button
              isIconOnly
              size="sm"
              variant="outline"
              aria-label={t("library.syncAll")}
              isDisabled={syncDisabled}
              className={`h-10 min-w-10 shrink-0 gap-0 rounded-md border-default-400/65 ${getGamepadFocusClass(
                navDropdownTrigger.isFocused,
                navDropdownTrigger.inputMode
              )}`}
              {...navDropdownTrigger.navProps}>
              <Zap size={18} className="text-yellow-400" aria-hidden />
            </Button>
            <Dropdown.Popover placement="bottom end">
              <Dropdown.Menu
                aria-label={t("library.syncAll")}
                disabledKeys={syncDisabled ? ["download-all", "upload-all"] : []}
                onAction={(key) => {
                  const k = String(key);
                  if (k === "download-all") {
                    onDownloadAllPress();
                    handleDropdownChange(false);
                  } else if (k === "upload-all") {
                    onSyncAllPress();
                    handleDropdownChange(false);
                  }
                }}>
                <Dropdown.Item
                  id="download-all"
                  textValue={t("library.header.downloadAllLabel")}
                  className={
                    navDlAll.isFocused && navDlAll.inputMode === "gamepad" ? "bg-default-100 text-primary" : ""
                  }
                  {...navDlAll.navProps}>
                  {downloading === "all" ? <Spinner size="sm" color="current" /> : <CloudDownload size={16} />}
                  <Label>{t("library.header.downloadAllLabel")}</Label>
                </Dropdown.Item>
                <Dropdown.Item
                  id="upload-all"
                  textValue={t("library.header.syncAllLabel")}
                  className={
                    navUpAll.isFocused && navUpAll.inputMode === "gamepad" ? "bg-default-100 text-primary" : ""
                  }
                  {...navUpAll.navProps}>
                  {syncing === "all" ? <Spinner size="sm" color="current" /> : <CloudUpload size={16} />}
                  <Label>{t("library.header.syncAllLabel")}</Label>
                </Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
        ) : null}

        {hasSyncConfig && onTrashPress && (
          <Tooltip delay={400}>
            <Tooltip.Trigger>
              <Button
                isIconOnly
                variant="tertiary"
                size="sm"
                aria-label={t("library.trashModal.title")}
                onPress={onTrashPress}
                className="h-10 min-w-10 shrink-0 rounded-md text-default-600 hover:text-warning">
                <Trash2 size={18} />
              </Button>
            </Tooltip.Trigger>
            <Tooltip.Content placement="bottom">{t("library.trashModal.title")}</Tooltip.Content>
          </Tooltip>
        )}

        <Tooltip delay={400}>
          <Tooltip.Trigger>
            <Button
              isIconOnly
              variant="ghost"
              size="sm"
              aria-label={t("library.header.refresh")}
              onPress={onRefreshPress}
              isPending={isRefreshing}
              isDisabled={isRefreshing}
              className={`h-10 min-w-10 shrink-0 rounded-md ${getGamepadFocusClass(navRefresh.isFocused, navRefresh.inputMode)}`}
              {...navRefresh.navProps}>
              {isRefreshing ? <Spinner size="sm" color="current" /> : <RefreshCw size={18} aria-hidden />}
            </Button>
          </Tooltip.Trigger>
          <Tooltip.Content placement="bottom">
            {isRefreshing ? t("library.header.updating") : t("library.header.refresh")}
          </Tooltip.Content>
        </Tooltip>

        {trailingSlot}
      </div>
    );
  }

  const syncDisabled = !gamesCount || isOperationRunning;

  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        {/* Buscar juegos instalados */}
        <Button
          variant="tertiary"
          onPress={onScanPress}
          className={`h-10 min-w-37.5 ${getGamepadFocusClass(navScan.isFocused, navScan.inputMode)}`}
          {...navScan.navProps}>
          <Search size={18} />
          {t("library.header.scan")}
        </Button>

        {!omitMapGraph ? (
          <>
            <Button
              variant="tertiary"
              onPress={onSaveGraphPress}
              className={`h-10 min-w-37.5 ${getGamepadFocusClass(navGraph.isFocused, navGraph.inputMode)}`}
              {...navGraph.navProps}>
              <NetworkIcon size={18} />
              {t("library.header.map")}
            </Button>
          </>
        ) : null}
        <Button
          variant="primary"
          onPress={onAddPress}
          className={`h-10 min-w-37.5 font-semibold ${getGamepadFocusClass(navAdd.isFocused, navAdd.inputMode)}`}
          {...navAdd.navProps}>
          <Plus size={18} />
          {t("library.header.add")}
        </Button>

        {/* Acciones rápidas */}
        {hasSyncConfig && (
          <Dropdown isOpen={isDropdownOpen} onOpenChange={handleDropdownChange}>
            <Button
              variant="outline"
              isDisabled={syncDisabled}
              className={`h-10 min-w-40 ${getGamepadFocusClass(
                navDropdownTrigger.isFocused,
                navDropdownTrigger.inputMode
              )}`}
              {...navDropdownTrigger.navProps}>
              <Zap size={18} className="mr-1 text-yellow-400" />
              {t("library.syncAll")}
              <ChevronDown size={16} />
            </Button>

            <Dropdown.Popover placement="bottom end">
              <Dropdown.Menu
                aria-label={t("library.syncAll")}
                disabledKeys={syncDisabled ? ["download-all", "upload-all"] : []}
                onAction={(key) => {
                  const k = String(key);
                  if (k === "download-all") {
                    onDownloadAllPress();
                    handleDropdownChange(false);
                  } else if (k === "upload-all") {
                    onSyncAllPress();
                    handleDropdownChange(false);
                  }
                }}>
                <Dropdown.Item
                  id="download-all"
                  textValue={t("library.header.downloadAllLabel")}
                  className={
                    navDlAll.isFocused && navDlAll.inputMode === "gamepad" ? "bg-default-100 text-primary" : ""
                  }
                  {...navDlAll.navProps}>
                  {downloading === "all" ? <Spinner size="sm" color="current" /> : <CloudDownload size={16} />}
                  <Label>{t("library.header.downloadAllLabel")}</Label>
                </Dropdown.Item>

                <Dropdown.Item
                  id="upload-all"
                  textValue={t("library.header.syncAllLabel")}
                  className={
                    navUpAll.isFocused && navUpAll.inputMode === "gamepad" ? "bg-default-100 text-primary" : ""
                  }
                  {...navUpAll.navProps}>
                  {syncing === "all" ? <Spinner size="sm" color="current" /> : <CloudUpload size={16} />}
                  <Label>{t("library.header.syncAllLabel")}</Label>
                </Dropdown.Item>
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
        )}

        {hasSyncConfig && onTrashPress && (
          <Tooltip delay={400}>
            <Tooltip.Trigger>
              <Button
                variant="ghost"
                isIconOnly
                onPress={onTrashPress}
                aria-label={t("library.trashModal.title")}
                className="h-10 min-w-10 text-default-600 hover:text-warning">
                <Trash2 size={18} />
              </Button>
            </Tooltip.Trigger>
            <Tooltip.Content placement="bottom">{t("library.trashModal.title")}</Tooltip.Content>
          </Tooltip>
        )}

        <Button
          variant="ghost"
          onPress={onRefreshPress}
          isPending={isRefreshing}
          isDisabled={isRefreshing}
          className={`h-10 min-w-30 ${getGamepadFocusClass(navRefresh.isFocused, navRefresh.inputMode)}`}
          {...navRefresh.navProps}>
          {isRefreshing ? <Spinner size="sm" color="current" /> : <RefreshCw size={18} />}
          {t("library.header.refresh")}
        </Button>

        {trailingSlot}
      </div>
    </div>
  );
}
