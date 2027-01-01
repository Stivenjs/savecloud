import { Button, Modal, Spinner } from "@heroui/react";
import { useTranslation } from "react-i18next";

interface RestoreConfigModalProps {
  isOpen: boolean;
  restoring: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

export function RestoreConfigModal({ isOpen, restoring, onCancel, onConfirm }: RestoreConfigModalProps) {
  const { t } = useTranslation();

  return (
    <Modal.Backdrop
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      variant="blur">
      <Modal.Container placement="center" size="md">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading>{t("settings.restoreConfigModal.title")}</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="gap-3">
            <p className="text-sm text-default-500">{t("settings.restoreConfigModal.desc1")}</p>
            <p className="text-sm text-default-500">{t("settings.restoreConfigModal.desc2")}</p>
            <p className="text-sm font-mono text-default-600">
              SaveCloud/config-backups/config-YYYY-MM-DD_HH-MM-SS.json
            </p>
            <p className="text-sm text-warning-500">{t("settings.restoreConfigModal.warning")}</p>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="tertiary" onPress={onCancel} isDisabled={restoring}>
              {t("common.cancel")}
            </Button>
            <Button variant="secondary" onPress={onConfirm} isPending={restoring}>
              {restoring && <Spinner size="sm" color="current" />}
              {t("settings.restoreConfigModal.confirm")}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
