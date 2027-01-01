import { Accordion, Button, Chip, Modal, ScrollShadow, Separator, Table } from "@heroui/react";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState, useRef } from "react";
import { Trash2 } from "lucide-react";
import { getPluginLogs, PluginLogEntry } from "@/services/tauri/config.service";
import { useTranslation } from "react-i18next";

interface PluginLogsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function cleanMessage(message: string): string {
  return message.replace(/^[^:]+:\d+(:\d+)?:\s*/, "");
}

function MessageWithAccordion({ entry }: { entry: PluginLogEntry }) {
  const message = entry.level === "error" ? cleanMessage(entry.message) : entry.message;
  const isLong = message.length > 80;

  if (!isLong) {
    return (
      <span
        className={`break-all ${
          entry.level === "error" ? "text-danger-600 dark:text-danger-400" : "text-default-700 dark:text-default-300"
        }`}>
        {message}
      </span>
    );
  }

  const preview = message.slice(0, 80) + "…";

  return (
    <Accordion className="p-0">
      <Accordion.Item id="msg" className="p-0">
        <Accordion.Heading className="p-0">
          <Accordion.Trigger aria-label="Ver mensaje completo" className="p-0 gap-1 font-mono text-xs">
            <span
              className={`break-all ${
                entry.level === "error"
                  ? "text-danger-600 dark:text-danger-400"
                  : "text-default-700 dark:text-default-300"
              }`}>
              {preview}
            </span>
            <Accordion.Indicator />
          </Accordion.Trigger>
        </Accordion.Heading>
        <Accordion.Panel>
          <Accordion.Body className="pt-1 pb-0">
            <span
              className={`break-all whitespace-pre-wrap ${
                entry.level === "error"
                  ? "text-danger-600 dark:text-danger-400"
                  : "text-default-700 dark:text-default-300"
              }`}>
              {message}
            </span>
          </Accordion.Body>
        </Accordion.Panel>
      </Accordion.Item>
    </Accordion>
  );
}

export function PluginLogsModal({ isOpen, onClose }: PluginLogsModalProps) {
  const { t } = useTranslation();
  const [logs, setLogs] = useState<PluginLogEntry[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    getPluginLogs()
      .then((entries) => {
        if (!cancelled) setLogs(entries);
      })
      .catch(console.error);

    const unlisten = listen<PluginLogEntry>("plugin_log", (event) => {
      if (!cancelled) {
        setLogs((prev) => [...prev, event.payload]);
      }
    });

    return () => {
      cancelled = true;
      void unlisten.then((f) => f());
    };
  }, [isOpen]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  const handleClear = () => setLogs([]);

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={(open) => !open && onClose()} variant="blur">
      <Modal.Container placement="center" size="lg" scroll="inside">
        <Modal.Dialog className="max-h-[80vh] sm:max-w-3xl">
          <Modal.CloseTrigger />
          <Modal.Header className="flex flex-row items-center justify-between pb-3 pr-10">
            <div className="flex items-center gap-2">
              <Modal.Heading className="text-base font-semibold">{t("settings.sdk.modal.title")}</Modal.Heading>
              {logs.length > 0 && (
                <Chip size="sm" variant="soft" color="default" className="justify-center px-2">
                  {logs.length}
                </Chip>
              )}
            </div>
          </Modal.Header>

          <Separator />

          <Modal.Body className="p-0">
            {logs.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-16 text-default-400">
                <span className="text-sm">{t("settings.sdk.modal.emptyTitle")}</span>
                <span className="text-xs text-default-300">{t("settings.sdk.modal.emptyDesc")}</span>
              </div>
            ) : (
              <ScrollShadow className="max-h-[480px] min-h-40">
                <Table variant="secondary" className="w-full">
                  <Table.ScrollContainer>
                    <Table.Content aria-label={t("settings.sdk.modal.table.ariaLabel")}>
                      <Table.Header>
                        <Table.Column className="w-[76px] text-xs font-medium">
                          {t("settings.sdk.modal.table.time")}
                        </Table.Column>
                        <Table.Column className="w-[72px] text-xs font-medium">
                          {t("settings.sdk.modal.table.level")}
                        </Table.Column>
                        <Table.Column isRowHeader className="w-[120px] text-xs font-medium">
                          {t("settings.sdk.modal.table.plugin")}
                        </Table.Column>
                        <Table.Column className="text-xs font-medium">
                          {t("settings.sdk.modal.table.message")}
                        </Table.Column>
                      </Table.Header>
                      <Table.Body>
                        {logs.map((entry, i) => (
                          <Table.Row
                            key={i}
                            id={String(i)}
                            className={entry.level === "error" ? "bg-danger-50/40 dark:bg-danger-900/10" : ""}>
                            <Table.Cell className="font-mono text-xs py-2 align-middle text-default-400 whitespace-nowrap">
                              {entry.timestamp}
                            </Table.Cell>
                            <Table.Cell className="font-mono text-xs py-2 align-middle">
                              <Chip
                                size="sm"
                                variant="soft"
                                color={entry.level === "error" ? "danger" : "success"}
                                className="h-5 justify-center px-2 text-[10px] font-medium">
                                {entry.level}
                              </Chip>
                            </Table.Cell>
                            <Table.Cell className="font-mono text-xs py-2 align-middle text-primary-400 whitespace-nowrap">
                              {entry.plugin}
                            </Table.Cell>
                            <Table.Cell className="font-mono text-xs py-2 align-middle">
                              <MessageWithAccordion entry={entry} />
                            </Table.Cell>
                          </Table.Row>
                        ))}
                      </Table.Body>
                    </Table.Content>
                  </Table.ScrollContainer>
                </Table>
                <div ref={bottomRef} />
              </ScrollShadow>
            )}
          </Modal.Body>

          <Separator />

          <Modal.Footer className="flex items-center justify-between pt-3">
            <Button size="sm" variant="danger-soft" onPress={handleClear} isDisabled={logs.length === 0}>
              <Trash2 size={14} />
              {t("settings.sdk.modal.clear")}
            </Button>
            <Button size="sm" variant="tertiary" onPress={onClose}>
              {t("settings.sdk.modal.close")}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
