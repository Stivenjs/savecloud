import { Modal } from "@heroui/react";
import { CloudMembersPanel } from "@features/friends/CloudMembersPanel";

interface CloudMembersModalProps {
  isOpen: boolean;
  onClose: () => void;
  onViewProfile: (userId: string) => void;
  onRemoveMember?: (userId: string) => Promise<void>;
  onCancelMemberDeletion?: (userId: string) => Promise<void>;
  onLeaveMembership?: (hostId: string) => Promise<void>;
  onDetachToWindow?: () => void;
}

export function CloudMembersModal({
  isOpen,
  onClose,
  onViewProfile,
  onRemoveMember,
  onCancelMemberDeletion,
  onLeaveMembership,
  onDetachToWindow,
}: CloudMembersModalProps) {
  return (
    <Modal.Backdrop
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      variant="blur"
      isDismissable
      className="z-[9999]">
      <Modal.Container placement="center">
        <Modal.Dialog className="flex h-[min(82dvh,760px)] w-[min(86vw,340px)] flex-col overflow-hidden rounded-[18px] border border-default-200/80 bg-background/85 p-0 shadow-2xl backdrop-blur-md">
          <CloudMembersPanel
            isOpen={isOpen}
            onClose={onClose}
            onViewProfile={onViewProfile}
            onRemoveMember={onRemoveMember}
            onCancelMemberDeletion={onCancelMemberDeletion}
            onLeaveMembership={onLeaveMembership}
            onDetachToWindow={onDetachToWindow}
          />
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
