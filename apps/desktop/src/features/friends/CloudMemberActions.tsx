import { useMemo, useState } from "react";
import { Button, Dropdown, Label, Spinner } from "@heroui/react";
import { Eye, LogOut, Trash2, MoreVertical, RotateCcw } from "lucide-react";
import type { CloudMembership } from "@services/tauri/invites.service";
import { useTranslation } from "react-i18next";

interface CloudMemberActionsProps {
  userId: string;
  membership: CloudMembership;
  isHost: boolean;
  isLoading: boolean;
  onViewProfile: (userId: string) => void;
  onRequestRemoveMember?: (userId: string) => void;
  onRequestLeaveMembership?: (hostId: string) => void;
  onRemoveMember?: (userId: string) => Promise<void>;
  onCancelMemberDeletion?: (userId: string) => Promise<void>;
  onLeaveMembership?: (hostId: string) => Promise<void>;
}

export function CloudMemberActions({
  userId,
  membership,
  isHost,
  isLoading,
  onViewProfile,
  onRequestRemoveMember,
  onRequestLeaveMembership,
  onRemoveMember,
  onCancelMemberDeletion,
  onLeaveMembership,
}: CloudMemberActionsProps) {
  const { t } = useTranslation();
  const [isActionLoading, setIsActionLoading] = useState(false);

  const actions = useMemo(() => {
    const items: Array<{ key: string; label: string; icon: React.ReactNode; color?: string; action: () => void }> = [
      {
        key: "view",
        label: t("friends.cloudMembers.viewProfile"),
        icon: <Eye className="h-4 w-4" />,
        action: () => onViewProfile(userId),
      },
    ];

    if (isHost && onCancelMemberDeletion && membership.scheduledDeletionAt) {
      items.push({
        key: "cancel-deletion",
        label: t("friends.cloudMembers.cancelDeletion"),
        icon: <RotateCcw className="h-4 w-4" />,
        color: "primary",
        action: () => {
          void (async () => {
            setIsActionLoading(true);
            try {
              await onCancelMemberDeletion(userId);
            } finally {
              setIsActionLoading(false);
            }
          })();
        },
      });
    } else if (isHost && onRemoveMember && !membership.scheduledDeletionAt) {
      items.push({
        key: "remove",
        label: t("friends.cloudMembers.removeMember"),
        icon: <Trash2 className="h-4 w-4" />,
        color: "danger",
        action: () => {
          if (onRequestRemoveMember) {
            onRequestRemoveMember(userId);
            return;
          }

          void (async () => {
            setIsActionLoading(true);
            try {
              await onRemoveMember(userId);
            } finally {
              setIsActionLoading(false);
            }
          })();
        },
      });
    } else if (!isHost && onLeaveMembership && userId === membership.hostUserId) {
      items.push({
        key: "leave",
        label: t("friends.cloudMembers.leaveMembership"),
        icon: <LogOut className="h-4 w-4" />,
        color: "warning",
        action: () => {
          if (onRequestLeaveMembership) {
            onRequestLeaveMembership(membership.hostUserId);
            return;
          }

          void (async () => {
            setIsActionLoading(true);
            try {
              await onLeaveMembership(membership.hostUserId);
            } finally {
              setIsActionLoading(false);
            }
          })();
        },
      });
    }

    return items;
  }, [
    isHost,
    userId,
    onViewProfile,
    onRequestRemoveMember,
    onRequestLeaveMembership,
    onRemoveMember,
    onCancelMemberDeletion,
    onLeaveMembership,
    membership.hostUserId,
    membership.scheduledDeletionAt,
    t,
  ]);

  return (
    <Dropdown>
      <Button
        isIconOnly
        size="sm"
        variant="ghost"
        isPending={isActionLoading}
        isDisabled={isLoading || isActionLoading}>
        {isActionLoading ? <Spinner size="sm" color="current" /> : <MoreVertical className="h-4 w-4" />}
      </Button>
      <Dropdown.Popover>
        <Dropdown.Menu
          onAction={(key) => {
            const found = actions.find((a) => a.key === String(key));
            found?.action();
          }}
          aria-label={t("friends.cloudMembers.actionsAria")}>
          {actions.map((action) => (
            <Dropdown.Item
              key={action.key}
              id={action.key}
              textValue={action.label}
              variant={action.color === "danger" ? "danger" : "default"}>
              {action.icon}
              <Label>{action.label}</Label>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
