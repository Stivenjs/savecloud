import { Button, Modal, Spinner } from "@heroui/react";
import { LogOut, TriangleAlert, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";

export type CloudMembershipActionType = "remove-member" | "leave-membership";

interface CloudMembershipActionConfirmModalProps {
  isOpen: boolean;
  actionType: CloudMembershipActionType;
  userId: string;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  isLoading?: boolean;
}

export function CloudMembershipActionConfirmModal({
  isOpen,
  actionType,
  userId,
  onClose,
  onConfirm,
  isLoading = false,
}: CloudMembershipActionConfirmModalProps) {
  const { t } = useTranslation();

  const ACTION_COPY: Record<
    CloudMembershipActionType,
    { title: string; body: string; confirmLabel: string; color: "danger" | "warning"; icon: React.ReactNode }
  > = {
    "remove-member": {
      title: t("friends.cloudMembershipAction.removeMember.title"),
      body: t("friends.cloudMembershipAction.removeMember.body"),
      confirmLabel: t("friends.cloudMembershipAction.removeMember.confirmLabel"),
      color: "danger",
      icon: <Trash2 className="h-5 w-5" />,
    },
    "leave-membership": {
      title: t("friends.cloudMembershipAction.leaveMembership.title"),
      body: t("friends.cloudMembershipAction.leaveMembership.body"),
      confirmLabel: t("friends.cloudMembershipAction.leaveMembership.confirmLabel"),
      color: "warning",
      icon: <LogOut className="h-5 w-5" />,
    },
  };

  const copy = ACTION_COPY[actionType];

  const handleConfirm = async () => {
    await onConfirm();
    onClose();
  };

  return (
    <Modal.Backdrop
      isOpen={isOpen}
      onOpenChange={(open) => !open && onClose()}
      variant="opaque"
      isDismissable={false}
      className="z-[10000]">
      <Modal.Container placement="center" size="md">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <Modal.Header className="flex flex-row items-center gap-2">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-default-100 text-default-700">
              {copy.icon}
            </span>
            <div>
              <Modal.Heading className="text-base font-semibold text-foreground">{copy.title}</Modal.Heading>
              <p className="text-[11px] text-default-500">{t("friends.cloudMembershipAction.irreversible")}</p>
            </div>
          </Modal.Header>

          <Modal.Body className="gap-3">
            <div className="rounded-xl border border-default-200 bg-default-50/70 px-3 py-3 text-sm text-default-600">
              <div className="mb-2 flex items-center gap-2 text-warning-600">
                <TriangleAlert className="h-4 w-4" />
                <span className="text-xs font-semibold uppercase tracking-wide">
                  {t("friends.cloudMembershipAction.confirmationRequired")}
                </span>
              </div>
              <p>{copy.body}</p>
              <p className="mt-3 text-xs text-default-500">
                {t("friends.cloudMembershipAction.userAffected", { userId })}
              </p>
            </div>
          </Modal.Body>

          <Modal.Footer>
            <Button variant="secondary" onPress={onClose} isDisabled={isLoading}>
              {t("common.cancel")}
            </Button>
            <Button
              variant={copy.color === "danger" ? "danger" : "primary"}
              className={copy.color === "warning" ? "bg-warning text-warning-foreground" : undefined}
              onPress={handleConfirm}
              isPending={isLoading}>
              {isLoading ? <Spinner size="sm" color="current" /> : null}
              {copy.confirmLabel}
            </Button>
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
