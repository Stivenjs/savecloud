import { useCallback, useEffect, useState, startTransition } from "react";
import { Button, Modal, Spinner } from "@heroui/react";
import { open } from "@tauri-apps/plugin-dialog";
import { CloudDownload, FolderOpen, ScanSearch } from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatGameDisplayName } from "@utils/gameImage";
import { toastError, toastSuccess } from "@utils/toast";

interface RestoreFromCloudWizardModalProps {
  gameId: string;
  isOpen: boolean;
  onClose: () => void;
  onLinkFolder: (folderPath: string) => Promise<void>;
  onRequestScanAssist: () => void;
  onDownloadNow: () => void;
}

export function RestoreFromCloudWizardModal({
  gameId,
  isOpen,
  onClose,
  onLinkFolder,
  onRequestScanAssist,
  onDownloadNow,
}: RestoreFromCloudWizardModalProps) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<"pick" | "linked">("pick");
  const [linking, setLinking] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPhase("pick");
      setLinking(false);
    }
  }, [isOpen, gameId]);

  const handleBrowseAndLink = useCallback(async () => {
    setLinking(true);
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: t("library.restoreWizard.pickFolderTitle"),
      });
      if (typeof selected !== "string" || !selected.trim()) {
        return;
      }
      await onLinkFolder(selected);
      toastSuccess(
        t("library.restoreWizard.linkedTitle"),
        t("library.restoreWizard.linkedDesc", { gameName: formatGameDisplayName(gameId) })
      );
      setPhase("linked");
    } catch (e) {
      toastError(
        t("library.restoreWizard.linkErrorTitle"),
        e instanceof Error ? e.message : typeof e === "string" ? e : t("library.restoreWizard.unknownError")
      );
    } finally {
      setLinking(false);
    }
  }, [gameId, onLinkFolder, t]);

  return (
    <Modal.Backdrop
      isOpen={isOpen}
      onOpenChange={(openState) => {
        if (!openState) {
          onClose();
        }
      }}
      variant="blur">
      <Modal.Container placement="center" size="lg" scroll="inside">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header className="flex flex-col gap-1 border-b border-default-200 pb-4">
            <Modal.Heading className="flex items-center gap-2 font-semibold text-foreground">
              <CloudDownload size={22} className="text-primary shrink-0" aria-hidden />
              {t("library.restoreWizard.title")}
            </Modal.Heading>
            <p className="text-xs font-normal text-default-500">{t("library.restoreWizard.subtitle")}</p>
          </Modal.Header>

          <Modal.Body className="gap-5 py-5">
            <div className="rounded-xl border border-default-200 bg-default-50/50 px-4 py-3 dark:border-default-100/15 dark:bg-default-100/10">
              <p className="text-sm font-medium text-foreground">{formatGameDisplayName(gameId)}</p>
              <code className="mt-2 block truncate rounded bg-default-200/60 px-1.5 py-0.5 font-mono text-[11px] text-default-600">
                {gameId}
              </code>
            </div>

            {phase === "pick" ? (
              <div className="flex flex-col gap-4">
                <Button variant="primary" onPress={() => void handleBrowseAndLink()} isDisabled={linking}>
                  {linking ? <Spinner color="current" size="sm" /> : <FolderOpen size={18} className="shrink-0" />}
                  {t("library.restoreWizard.pickFolderButton")}
                </Button>
                <div className="flex items-start gap-2 rounded-lg border border-dashed border-default-300 px-3 py-2.5 dark:border-default-100/25">
                  <ScanSearch size={18} className="mt-0.5 shrink-0 text-default-400" aria-hidden />
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-medium text-default-700 dark:text-default-300">
                      {t("library.restoreWizard.dontKnowFolder")}
                    </p>
                    <p className="text-[11px] leading-relaxed text-default-500">
                      {t("library.restoreWizard.scanHelp")}
                    </p>
                    <Button
                      size="sm"
                      variant="tertiary"
                      className="mt-1 h-8 cursor-pointer text-default-700"
                      isDisabled={linking}
                      onPress={() => {
                        onRequestScanAssist();
                      }}>
                      {t("library.restoreWizard.scanAssistButton")}
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3 rounded-xl border border-success-500/40 bg-success-50/30 px-4 py-3 dark:border-success-700/35 dark:bg-success-900/15">
                <p className="text-sm font-medium text-foreground">{t("library.restoreWizard.linkedSuccessTitle")}</p>
                <p className="text-xs text-default-600 dark:text-default-400">
                  {t("library.restoreWizard.linkedSuccessDesc")}
                </p>
                <Button
                  variant="primary"
                  className="cursor-pointer"
                  onPress={() => {
                    startTransition(() => {
                      onDownloadNow();
                    });
                  }}>
                  <CloudDownload size={18} />
                  {t("library.restoreWizard.downloadNow")}
                </Button>
              </div>
            )}
          </Modal.Body>

          <Modal.Footer className="border-t border-default-200">
            <Button variant="tertiary" className="cursor-pointer" onPress={onClose}>
              {phase === "linked" ? t("common.close") : t("common.cancel")}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
