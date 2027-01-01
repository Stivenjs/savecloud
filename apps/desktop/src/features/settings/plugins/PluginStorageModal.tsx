import { Button, Chip, InputGroup, Modal, ScrollShadow, Spinner, Table, TextField } from "@heroui/react";
import { Database, Search, Trash2, RefreshCw, Copy, Check, X } from "lucide-react";
import { type PluginInfo, type PluginStorageEntry } from "@services/tauri";
import { useTranslation } from "react-i18next";
import { usePluginStorage } from "./usePluginStorage";

interface PluginStorageModalProps {
  plugin: PluginInfo | null;
  isOpen: boolean;
  onClose: () => void;
}

export function PluginStorageModal({ plugin, isOpen, onClose }: PluginStorageModalProps) {
  const { t } = useTranslation();
  const {
    entries,
    filteredEntries,
    isLoading,
    filter,
    setFilter,
    copiedKey,
    isConfirmingClear,
    setIsConfirmingClear,
    isClearingPending,
    refetch,
    handleCopy,
    formatDate,
    handleClearStorage,
  } = usePluginStorage(plugin, isOpen);

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={(open) => !open && onClose()} variant="blur">
      <Modal.Container placement="center" size="lg" scroll="inside">
        <Modal.Dialog className="sm:max-w-2xl sc-overlay-elevated">
          <Modal.CloseTrigger />
          <Modal.Header className="flex flex-col gap-1 pb-3 pr-10">
            <div className="flex items-center gap-2">
              <Database size={18} className="text-primary" />
              <Modal.Heading className="text-base font-semibold">
                {t("settings.plugins.storage.title", { name: plugin?.name || "" })}
              </Modal.Heading>
              <Chip size="sm" variant="soft" color="accent">
                {t("settings.plugins.storage.keysCount", { count: entries.length })}
              </Chip>
            </div>
            <p className="text-xs text-default-400 font-normal">
              {t("settings.plugins.storage.subtitle", { id: plugin?.id || "" })}
            </p>
          </Modal.Header>

          <Modal.Body className="flex flex-col gap-4 pt-1">
            <div className="flex items-center gap-2 px-0.5 pt-0.5">
              <TextField
                value={filter}
                onChange={setFilter}
                aria-label={t("settings.plugins.storage.searchPlaceholder")}
                className="flex-1">
                <InputGroup variant="secondary" className="w-full ring-inset">
                  <InputGroup.Prefix>
                    <Search size={14} className="text-default-400" />
                  </InputGroup.Prefix>
                  <InputGroup.Input placeholder={t("settings.plugins.storage.searchPlaceholder")} />
                  {filter ? (
                    <InputGroup.Suffix>
                      <button
                        type="button"
                        onClick={() => setFilter("")}
                        className="rounded p-0.5 text-default-400 hover:text-foreground"
                        aria-label="Clear">
                        <X size={14} />
                      </button>
                    </InputGroup.Suffix>
                  ) : null}
                </InputGroup>
              </TextField>
              <Button
                isIconOnly
                size="sm"
                variant="tertiary"
                onPress={() => refetch()}
                isPending={isLoading}
                aria-label={t("common.reload")}>
                {isLoading ? <Spinner size="sm" color="current" /> : <RefreshCw size={14} />}
              </Button>
            </div>

            <ScrollShadow className="max-h-90 min-h-40">
              {isLoading ? (
                <div className="flex h-36 items-center justify-center text-xs text-default-400">
                  {t("common.loading")}
                </div>
              ) : filteredEntries.length === 0 ? (
                <div className="flex flex-col h-36 items-center justify-center gap-1.5 text-center text-default-400">
                  <Database size={24} className="opacity-40" />
                  <p className="text-xs font-medium">
                    {filter ? t("settings.plugins.storage.noFilterMatch") : t("settings.plugins.storage.empty")}
                  </p>
                </div>
              ) : (
                <Table variant="secondary" className="w-full text-xs">
                  <Table.ScrollContainer>
                    <Table.Content aria-label="Claves de almacenamiento del plugin">
                      <Table.Header>
                        <Table.Column isRowHeader className="w-1/3">
                          {t("settings.plugins.storage.colKey")}
                        </Table.Column>
                        <Table.Column className="w-1/2">{t("settings.plugins.storage.colValue")}</Table.Column>
                        <Table.Column className="w-1/6 text-right">
                          {t("settings.plugins.storage.colDate")}
                        </Table.Column>
                      </Table.Header>
                      <Table.Body>
                        {filteredEntries.map((item: PluginStorageEntry) => (
                          <Table.Row key={item.key} id={item.key} className="border-b border-default-200/30">
                            <Table.Cell className="font-mono font-medium text-foreground">{item.key}</Table.Cell>
                            <Table.Cell>
                              <div className="flex items-center justify-between gap-1 group">
                                <span className="font-mono text-default-600 truncate max-w-55" title={item.value}>
                                  {item.value}
                                </span>
                                <Button
                                  isIconOnly
                                  size="sm"
                                  variant="ghost"
                                  className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
                                  onPress={() => handleCopy(item.value, item.key)}
                                  aria-label={t("common.copy", "Copiar")}>
                                  {copiedKey === item.key ? (
                                    <Check size={12} className="text-success" />
                                  ) : (
                                    <Copy size={12} className="text-default-400" />
                                  )}
                                </Button>
                              </div>
                            </Table.Cell>
                            <Table.Cell className="text-right text-[10px] text-default-400 whitespace-nowrap">
                              {formatDate(item.updatedAt)}
                            </Table.Cell>
                          </Table.Row>
                        ))}
                      </Table.Body>
                    </Table.Content>
                  </Table.ScrollContainer>
                </Table>
              )}
            </ScrollShadow>
          </Modal.Body>

          <Modal.Footer className="justify-between">
            <div>
              {entries.length > 0 && !isConfirmingClear ? (
                <Button size="sm" variant="danger-soft" onPress={() => setIsConfirmingClear(true)}>
                  <Trash2 size={14} />
                  {t("settings.plugins.storage.clearBtn")}
                </Button>
              ) : isConfirmingClear ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-danger font-medium">
                    {t("settings.plugins.storage.confirmClearPrompt")}
                  </span>
                  <Button size="sm" variant="danger" isPending={isClearingPending} onPress={handleClearStorage}>
                    {isClearingPending && <Spinner size="sm" color="current" />}
                    {t("common.confirm")}
                  </Button>
                  <Button size="sm" variant="ghost" onPress={() => setIsConfirmingClear(false)}>
                    {t("common.cancel")}
                  </Button>
                </div>
              ) : null}
            </div>

            <Button size="sm" variant="tertiary" onPress={onClose}>
              {t("common.close")}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
