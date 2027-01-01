import { Button, Modal, Spinner } from "@heroui/react";
import { useTranslation } from "react-i18next";

interface ResetSteamCatalogModalProps {
  isOpen: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

export function ResetSteamCatalogModal({ isOpen, busy, onCancel, onConfirm }: ResetSteamCatalogModalProps) {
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
            <Modal.Heading>{t("settings.resetSteamCatalogModal.title")}</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="gap-3">
            <p className="text-sm text-default-500">{t("settings.resetSteamCatalogModal.desc1")}</p>
            <p className="text-sm text-default-500">{t("settings.resetSteamCatalogModal.desc2")}</p>
            <p className="text-sm text-warning-500">{t("settings.resetSteamCatalogModal.warning")}</p>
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
              {t("settings.resetSteamCatalogModal.confirm")}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
