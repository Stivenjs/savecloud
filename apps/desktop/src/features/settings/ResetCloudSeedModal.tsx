import { Button, Modal, Spinner } from "@heroui/react";
import { AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";

interface ResetCloudSeedModalProps {
  isOpen: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

export function ResetCloudSeedModal({ isOpen, busy, onCancel, onConfirm }: ResetCloudSeedModalProps) {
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
            <Modal.Heading className="flex items-center gap-2 text-warning-600">
              <AlertTriangle size={20} />
              {t("settings.resetCloudSeedModal.title")}
            </Modal.Heading>
          </Modal.Header>
          <Modal.Body className="gap-3">
            <p className="text-sm text-default-600">{t("settings.resetCloudSeedModal.desc")}</p>
            <p className="text-sm text-warning-600">
              <strong>{t("steamCatalog.installModal.note")}:</strong> {t("settings.resetCloudSeedModal.warning")}
            </p>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="tertiary" onPress={onCancel} isDisabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="primary"
              className="bg-warning text-warning-foreground"
              onPress={onConfirm}
              isPending={busy}>
              {busy && <Spinner size="sm" color="current" />}
              {t("settings.resetCloudSeedModal.confirm")}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
