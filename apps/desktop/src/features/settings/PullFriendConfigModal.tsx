import { Button, InputGroup, Label, Modal, Spinner, TextField } from "@heroui/react";
import { User } from "lucide-react";
import { useTranslation } from "react-i18next";

interface PullFriendConfigModalProps {
  isOpen: boolean;
  userId: string;
  pulling: boolean;
  onChangeUserId: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void | Promise<void>;
}

export function PullFriendConfigModal({
  isOpen,
  userId,
  pulling,
  onChangeUserId,
  onClose,
  onSubmit,
}: PullFriendConfigModalProps) {
  const { t } = useTranslation();

  return (
    <Modal.Backdrop isOpen={isOpen} onOpenChange={(open) => !open && onClose()} variant="blur" isDismissable={!pulling}>
      <Modal.Container placement="center" size="md">
        <Modal.Dialog>
          {!pulling && <Modal.CloseTrigger />}
          <Modal.Header className="flex flex-col gap-1">
            <Modal.Heading>{t("settings.pullFriendConfigModal.title")}</Modal.Heading>
          </Modal.Header>
          <Modal.Body className="gap-3">
            <p
              className="text-sm text-default-500"
              dangerouslySetInnerHTML={{ __html: t("settings.pullFriendConfigModal.desc") }}
            />
            <p
              className="text-xs text-warning"
              dangerouslySetInnerHTML={{ __html: t("settings.pullFriendConfigModal.warning") }}
            />
            <TextField value={userId} onChange={onChangeUserId} isDisabled={pulling} className="mt-2">
              <Label>{t("settings.pullFriendConfigModal.userLabel")}</Label>
              <InputGroup>
                <InputGroup.Prefix>
                  <User size={16} className="text-default-400" />
                </InputGroup.Prefix>
                <InputGroup.Input placeholder={t("settings.pullFriendConfigModal.userPlaceholder")} />
              </InputGroup>
            </TextField>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="tertiary" onPress={onClose} isDisabled={pulling}>
              {t("common.cancel")}
            </Button>
            <Button variant="primary" onPress={onSubmit} isPending={pulling} isDisabled={!userId.trim()}>
              {pulling && <Spinner size="sm" color="current" />}
              {t("settings.pullFriendConfigModal.confirm")}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
