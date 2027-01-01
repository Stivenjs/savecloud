import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Chip, InputGroup, Label, Separator, Skeleton, Spinner, Tabs, TextField } from "@heroui/react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Check,
  Clock,
  Cloud,
  Copy,
  LogOut,
  Mail,
  Plus,
  RefreshCcw,
  RotateCcw,
  Trash2,
  UserRound,
  Eye,
  X,
} from "lucide-react";
import type { CloudInvite, CloudMembership, CloudPresenceItem } from "@services/tauri/invites.service";
import type { Config } from "@app-types/config";
import { listCloudPresence } from "@services/tauri/invites.service";
import { PresenceStatusChip } from "@features/friends/PresenceStatusChip";
import { PlayingGameThumbnail } from "@features/games/PlayingGameThumbnail";
import { useGameSessionDuration } from "@store/GameSessionStore";
import { getFriendsConfigs } from "@services/tauri";
import { ProfileAvatar } from "@features/profile";
import { findConfiguredGame } from "@utils/gameImage";
import { useCloudPresenceRealtimeInvalidation } from "@hooks/useCloudPresenceRealtimeInvalidation";
import { useProfileSession } from "@hooks/useProfileSession";
import {
  CloudMembershipActionConfirmModal,
  type CloudMembershipActionType,
} from "@features/friends/CloudMembershipActionConfirmModal";

function FriendPresenceSubtitle({
  userId,
  roleLabel,
  presence,
  friendConfig,
}: {
  userId: string;
  roleLabel: string;
  presence?: CloudPresenceItem;
  friendConfig?: Config | null;
}) {
  const isPlaying = presence?.status === "playing" && Boolean(presence?.gameName || presence?.gameId);
  const { formattedDuration, sessionSeconds } = useGameSessionDuration({
    gameId: presence?.gameId,
    userId,
    fallbackStartedAt: presence?.lastSeenAt,
    isRunning: isPlaying,
  });

  return (
    <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
      <p className="text-[10px] text-default-400">{roleLabel}</p>
      {isPlaying && (
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[10px] text-default-400">·</span>
          <PlayingGameThumbnail
            gameId={presence?.gameId}
            gameName={presence?.gameName}
            imageUrl={
              findConfiguredGame(friendConfig?.games ?? [], presence?.gameId)?.imageUrl ??
              findConfiguredGame(friendConfig?.games ?? [], presence?.gameName)?.imageUrl
            }
            size="xs"
          />
          <span className="truncate text-[10px] font-medium text-emerald-500 dark:text-emerald-400">
            {presence?.gameName || presence?.gameId}
          </span>
          {sessionSeconds > 0 && (
            <span className="inline-flex items-center gap-0.5 text-[9.5px] text-default-400">
              <Clock size={9} className="text-emerald-400" />
              <span>{formattedDuration}</span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function SectionCard({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-default-100 bg-default-50/40 overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-default-100">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-default-100 text-default-600">
            {icon}
          </span>
          <p className="text-sm font-semibold text-foreground">{title}</p>
        </div>
        {action}
      </div>
      <div className="px-4 py-4">{children}</div>
    </div>
  );
}

function EmptyState({ message, icon }: { message: string; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center py-6 gap-2 text-center">
      <div className="h-10 w-10 rounded-full bg-default-100 flex items-center justify-center">
        {icon ?? <Mail className="h-5 w-5 text-default-400" />}
      </div>
      <p className="text-sm text-default-500">{message}</p>
    </div>
  );
}

interface FriendsInvitesTabProps {
  inviteeUserIdInput: string;
  setInviteeUserIdInput: (value: string) => void;
  inviteTokenInput: string;
  setInviteTokenInput: (value: string) => void;
  inviteBusy: boolean;
  pendingInvites: CloudInvite[];
  hostMemberships: CloudMembership[];
  memberMemberships: CloudMembership[];
  refreshInvitesState: () => void | Promise<void>;
  handleCreateInvite: () => void | Promise<void>;
  handleAcceptInviteByToken: () => void | Promise<void>;
  handleRespondInvite: (inviteId: string, action: "accept" | "reject") => void | Promise<void>;
  handleLeaveMembership: (hostUserId: string) => void | Promise<void>;
  handleRemoveMember: (memberUserId: string) => void | Promise<void>;
  onCancelMemberDeletion?: (memberUserId: string) => void | Promise<void>;
  handleUseHostCloud: (hostUserId: string | null) => void | Promise<void>;
  activeCloudHostUserId: string | null;
  lastCreatedInviteToken: string | null;
  handleCopyLastToken: () => void | Promise<void>;
  invitesStatsLoading: boolean;
  /** Carga el perfil (miembro o anfitrión) en la pestaña Buscar por usuario. */
  onViewCloudPeerProfile: (userId: string) => void;
  /** Opcional: Configuración local para comparar URLs de WebSocket descifradas. */
  ourConfig?: any;
}

export function FriendsInvitesTab({
  inviteeUserIdInput,
  setInviteeUserIdInput,
  inviteTokenInput,
  setInviteTokenInput,
  inviteBusy,
  pendingInvites,
  hostMemberships,
  memberMemberships,
  refreshInvitesState,
  handleCreateInvite,
  handleAcceptInviteByToken,
  handleRespondInvite,
  handleLeaveMembership,
  handleRemoveMember,
  onCancelMemberDeletion,
  handleUseHostCloud,
  activeCloudHostUserId,
  lastCreatedInviteToken,
  handleCopyLastToken,
  invitesStatsLoading,
  onViewCloudPeerProfile,
  ourConfig,
}: FriendsInvitesTabProps) {
  const { t } = useTranslation();
  const { activeProfile } = useProfileSession();
  const [view, setView] = useState<"requests" | "cloud">("requests");
  const [pendingCloudAction, setPendingCloudAction] = useState<{
    type: CloudMembershipActionType;
    userId: string;
  } | null>(null);
  useCloudPresenceRealtimeInvalidation();

  const { data: cloudPresence = [], isLoading: cloudPresenceLoading } = useQuery({
    queryKey: ["cloud-presence", activeProfile?.id ?? "no-profile"],
    queryFn: listCloudPresence,
    refetchInterval: 30_000,
  });

  const presenceByUser = useMemo(() => new Map(cloudPresence.map((item) => [item.userId, item])), [cloudPresence]);

  const getPresence = (userId: string) => presenceByUser.get(userId);

  const localUserId = (ourConfig?.userId || "").trim();

  const ownMemberMemberships = useMemo(() => {
    return memberMemberships.filter((m) => m.memberUserId === localUserId);
  }, [memberMemberships, localUserId]);

  const peerUserIds = useMemo(() => {
    const uniqueIds = new Set<string>();

    for (const m of memberMemberships) {
      if (m.active) {
        uniqueIds.add(m.hostUserId);
        uniqueIds.add(m.memberUserId);
      }
    }
    for (const m of hostMemberships) {
      if (m.active) {
        uniqueIds.add(m.memberUserId);
      }
    }
    for (const invite of pendingInvites) {
      uniqueIds.add(invite.hostUserId);
    }

    if (localUserId) {
      uniqueIds.delete(localUserId);
    }

    return Array.from(uniqueIds).sort();
  }, [hostMemberships, memberMemberships, pendingInvites, localUserId]);

  const { data: friendConfigByUser = new Map<string, Config | null>() } = useQuery({
    queryKey: ["cloud-members-profiles", activeProfile?.id ?? "no-profile", peerUserIds],
    enabled: peerUserIds.length > 0,
    queryFn: async () => {
      try {
        const configsMap = await getFriendsConfigs(peerUserIds);
        return new Map<string, Config | null>(peerUserIds.map((userId) => [userId, configsMap[userId] ?? null]));
      } catch {
        return new Map<string, Config | null>(peerUserIds.map((userId) => [userId, null]));
      }
    },
  });

  const handleConfirmCloudAction = async () => {
    if (!pendingCloudAction) return;

    if (pendingCloudAction.type === "remove-member") {
      await handleRemoveMember(pendingCloudAction.userId);
    } else {
      await handleLeaveMembership(pendingCloudAction.userId);
    }

    setPendingCloudAction(null);
  };

  const handleCancelDeletion = async (memberUserId: string) => {
    if (!onCancelMemberDeletion) return;
    await onCancelMemberDeletion(memberUserId);
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-sm text-default-500">{t("friends.invitesTab.subtitle")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {invitesStatsLoading ? (
          <>
            <Skeleton className="h-7 w-38 rounded-full" />
            <Skeleton className="h-7 w-44 rounded-full" />
            <Skeleton className="h-7 w-46 rounded-full" />
          </>
        ) : (
          <>
            <Chip size="sm" variant="soft" color="accent">
              {t("friends.invitesTab.statsPending", { count: pendingInvites.length })}
            </Chip>
            <Chip size="sm" variant="soft" color="default">
              {t("friends.invitesTab.statsShared", { count: ownMemberMemberships.length })}
            </Chip>
            <Chip size="sm" variant="soft" color="warning">
              {t("friends.invitesTab.statsMembers", { count: hostMemberships.length })}
            </Chip>
          </>
        )}
      </div>

      <Tabs
        selectedKey={view}
        onSelectionChange={(key) => setView((String(key) as "requests" | "cloud") || "requests")}
        variant="secondary">
        <Tabs.ListContainer>
          <Tabs.List aria-label={t("friends.invitesTab.requestsTab")}>
            <Tabs.Tab id="requests">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4" />
                <span>{t("friends.invitesTab.requestsTab")}</span>
              </div>
              <Tabs.Indicator />
            </Tabs.Tab>
            <Tabs.Tab id="cloud">
              <div className="flex items-center gap-2">
                <Cloud className="h-4 w-4" />
                <span>{t("friends.invitesTab.sharedCloudTab")}</span>
              </div>
              <Tabs.Indicator />
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.ListContainer>

        <Tabs.Panel id="requests" className="pt-4">
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <SectionCard title={t("friends.invitesTab.sendInviteTitle")} icon={<Plus className="h-4 w-4" />}>
                <div className="space-y-3 md:max-w-md">
                  <TextField value={inviteeUserIdInput} onChange={setInviteeUserIdInput}>
                    <Label>{t("friends.invitesTab.inviteeInputLabel")}</Label>
                    <InputGroup variant="secondary">
                      <InputGroup.Prefix>
                        <UserRound className="h-3.5 w-3.5 shrink-0 text-default-400" />
                      </InputGroup.Prefix>
                      <InputGroup.Input placeholder={t("friends.profileCard.placeholder")} />
                    </InputGroup>
                  </TextField>
                  <p className="text-xs text-default-500">{t("friends.invitesTab.inviteeInputHelp")}</p>
                  <Button
                    variant="primary"
                    isPending={inviteBusy}
                    onPress={handleCreateInvite}
                    className="w-full"
                    size="sm">
                    {inviteBusy ? <Spinner size="sm" color="current" /> : null}
                    {t("friends.invitesTab.createInviteButton")}
                  </Button>

                  {lastCreatedInviteToken && (
                    <>
                      <Separator />
                      <div className="space-y-1.5">
                        <p className="text-xs font-medium text-default-500 uppercase tracking-wide">
                          {t("friends.invitesTab.inviteTokenLabel")}
                        </p>
                        <div className="rounded-xl bg-default-100 border border-default-200 p-3">
                          <p className="font-mono text-xs break-all text-foreground leading-relaxed">
                            {lastCreatedInviteToken}
                          </p>
                        </div>
                        <p className="text-xs text-default-500">{t("friends.invitesTab.inviteTokenHelp")}</p>
                        <Button
                          size="sm"
                          variant="secondary"
                          className="w-full"
                          onPress={() => void handleCopyLastToken()}>
                          <Copy className="h-3.5 w-3.5" />
                          {t("friends.invitesTab.copyLinkButton")}
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </SectionCard>

              <SectionCard title={t("friends.invitesTab.acceptInviteTitle")} icon={<Check className="h-4 w-4" />}>
                <div className="space-y-3 md:max-w-md">
                  <TextField value={inviteTokenInput} onChange={setInviteTokenInput}>
                    <Label>{t("friends.invitesTab.tokenInputLabel")}</Label>
                    <InputGroup variant="secondary">
                      <InputGroup.Prefix>
                        <Mail className="h-3.5 w-3.5 shrink-0 text-default-400" />
                      </InputGroup.Prefix>
                      <InputGroup.Input placeholder={t("friends.invitesTab.tokenInputPlaceholder")} />
                    </InputGroup>
                  </TextField>
                  <p className="text-xs text-default-500">{t("friends.invitesTab.tokenInputHelp")}</p>
                  <Button
                    variant="primary"
                    isPending={inviteBusy}
                    isDisabled={!inviteTokenInput.trim() || inviteBusy}
                    onPress={handleAcceptInviteByToken}
                    className="w-full"
                    size="sm">
                    {inviteBusy ? <Spinner size="sm" color="current" /> : <Check className="h-3.5 w-3.5" />}
                    {t("friends.invitesTab.acceptButton")}
                  </Button>
                </div>
              </SectionCard>
            </div>

            <SectionCard
              title={t("friends.invitesTab.pendingInvitesTitle")}
              icon={<Mail className="h-4 w-4" />}
              action={
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="ghost" onPress={() => void refreshInvitesState()}>
                    <RefreshCcw className="h-3.5 w-3.5" />
                    {t("friends.invitesTab.refreshButton")}
                  </Button>
                </div>
              }>
              <p className="mb-3 text-xs text-default-500">{t("friends.invitesTab.refreshHelp")}</p>
              {pendingInvites.length === 0 ? (
                <EmptyState
                  message={t("friends.invitesTab.noPendingInvites")}
                  icon={<Mail className="h-5 w-5 text-default-400" />}
                />
              ) : (
                <div className="space-y-2">
                  {pendingInvites.map((invite) => (
                    <div
                      key={invite.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-default-200 bg-default-50 p-3">
                      <div className="flex items-center gap-3">
                        <ProfileAvatar
                          rawAvatar={
                            friendConfigByUser.get(invite.hostUserId)?.shareVisualProfileWithHosts
                              ? friendConfigByUser.get(invite.hostUserId)?.profileAvatar
                              : null
                          }
                          userId={invite.hostUserId}
                          size="sm"
                        />
                        <div>
                          <p className="text-sm font-medium">{invite.hostUserId}</p>
                          <p className="text-xs text-default-400">
                            {t("friends.invitesTab.expiresAt", { date: new Date(invite.expiresAt).toLocaleString() })}
                          </p>
                        </div>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="secondary"
                          className="bg-success/15 text-success"
                          onPress={() => void handleRespondInvite(invite.id, "accept")}>
                          <Check className="h-3.5 w-3.5" />
                          {t("friends.invitesTab.acceptBtn")}
                        </Button>
                        <Button
                          size="sm"
                          variant="danger-soft"
                          onPress={() => void handleRespondInvite(invite.id, "reject")}>
                          <X className="h-3.5 w-3.5" />
                          {t("friends.invitesTab.rejectBtn")}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>
        </Tabs.Panel>

        <Tabs.Panel id="cloud" className="pt-4">
          <div className="grid gap-4 md:grid-cols-2">
            <SectionCard title={t("friends.invitesTab.activeCloudTitle")} icon={<Cloud className="h-4 w-4" />}>
              <div className="space-y-3">
                <p className="text-xs text-default-500">{t("friends.invitesTab.activeCloudHelp")}</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant={activeCloudHostUserId ? "secondary" : "primary"}
                    onPress={() => void handleUseHostCloud(null)}>
                    <Cloud className="h-3.5 w-3.5" />
                    {t("friends.invitesTab.myCloud")}
                  </Button>
                  {ownMemberMemberships.map((m) => (
                    <Button
                      key={`active-${m.hostUserId}`}
                      size="sm"
                      variant={activeCloudHostUserId === m.hostUserId ? "primary" : "secondary"}
                      onPress={() => void handleUseHostCloud(m.hostUserId)}>
                      {m.hostUserId}
                    </Button>
                  ))}
                </div>

                <Separator />

                <div>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wide text-default-500">
                    {t("friends.invitesTab.cloudsAsMember")}
                  </p>
                  {ownMemberMemberships.length === 0 ? (
                    <EmptyState
                      message={t("friends.invitesTab.noSharedClouds")}
                      icon={<Cloud className="h-5 w-5 text-default-400" />}
                    />
                  ) : (
                    <div className="space-y-2">
                      {ownMemberMemberships.map((m) => (
                        <div
                          key={`${m.hostUserId}-${m.memberUserId}`}
                          className="flex flex-col gap-2 rounded-lg border border-default-200 bg-default-50 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 items-center gap-2">
                            <ProfileAvatar
                              rawAvatar={
                                friendConfigByUser.get(m.hostUserId)?.shareVisualProfileWithHosts
                                  ? friendConfigByUser.get(m.hostUserId)?.profileAvatar
                                  : null
                              }
                              userId={m.hostUserId}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium">{m.hostUserId}</p>
                              <FriendPresenceSubtitle
                                userId={m.hostUserId}
                                roleLabel={t("friends.invitesTab.host")}
                                presence={getPresence(m.hostUserId)}
                                friendConfig={friendConfigByUser.get(m.hostUserId)}
                              />
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-wrap justify-end gap-2">
                            <PresenceStatusChip
                              loading={cloudPresenceLoading}
                              status={getPresence(m.hostUserId)?.status}
                            />
                            {m.wsUrl && ourConfig?.cloudHostWsBaseUrls?.[m.hostUserId] !== m.wsUrl ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                className="bg-warning/15 text-warning"
                                onPress={() => void handleUseHostCloud(m.hostUserId)}>
                                <RefreshCcw className="h-3.5 w-3.5" />
                                {t("friends.invitesTab.syncConnection")}
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              variant="secondary"
                              className="bg-accent/15 text-accent"
                              onPress={() => onViewCloudPeerProfile(m.hostUserId)}>
                              <Eye className="h-3.5 w-3.5" />
                              {t("friends.invitesTab.viewProfile")}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-warning"
                              onPress={() => setPendingCloudAction({ type: "leave-membership", userId: m.hostUserId })}>
                              <LogOut className="h-3.5 w-3.5" />
                              {t("friends.invitesTab.leave")}
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </SectionCard>

            <SectionCard title={t("friends.invitesTab.membersInCloudTitle")} icon={<UserRound className="h-4 w-4" />}>
              <div className="space-y-3">
                <p className="text-xs text-default-500">{t("friends.invitesTab.membersInCloudHelp")}</p>
                {hostMemberships.length === 0 ? (
                  <EmptyState
                    message={t("friends.invitesTab.noMembersActive")}
                    icon={<UserRound className="h-5 w-5 text-default-400" />}
                  />
                ) : (
                  <div className="space-y-2">
                    {hostMemberships.map((m) => {
                      const isPendingDeletion = !m.active && Boolean(m.scheduledDeletionAt);
                      return (
                        <div
                          key={`${m.hostUserId}-${m.memberUserId}`}
                          className={`flex flex-col gap-2 rounded-lg border px-3 py-2 sm:flex-row sm:items-center sm:justify-between ${
                            isPendingDeletion ? "border-warning/40 bg-warning/5" : "border-default-200 bg-default-50"
                          }`}>
                          <div className="flex min-w-0 items-center gap-2">
                            <ProfileAvatar
                              rawAvatar={
                                friendConfigByUser.get(m.memberUserId)?.shareVisualProfileWithHosts
                                  ? friendConfigByUser.get(m.memberUserId)?.profileAvatar
                                  : null
                              }
                              userId={m.memberUserId}
                              size="sm"
                              className={isPendingDeletion ? "opacity-50" : undefined}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p
                                  className={`truncate text-xs font-medium ${isPendingDeletion ? "text-default-400" : ""}`}>
                                  {m.memberUserId}
                                </p>
                                {isPendingDeletion && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-warning">
                                    <AlertTriangle className="h-2.5 w-2.5" />
                                    {t("friends.cloudMembers.pendingDeletion")}
                                  </span>
                                )}
                              </div>
                              {isPendingDeletion && m.scheduledDeletionAt ? (
                                <p className="text-[10px] text-warning/70">
                                  {t("friends.cloudMembers.deletionScheduledAt", {
                                    date: new Date(m.scheduledDeletionAt).toLocaleDateString(),
                                  })}
                                </p>
                              ) : (
                                <FriendPresenceSubtitle
                                  userId={m.memberUserId}
                                  roleLabel={t("friends.invitesTab.member")}
                                  presence={getPresence(m.memberUserId)}
                                  friendConfig={friendConfigByUser.get(m.memberUserId)}
                                />
                              )}
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-wrap justify-end gap-2">
                            {!isPendingDeletion && (
                              <PresenceStatusChip
                                loading={cloudPresenceLoading}
                                status={getPresence(m.memberUserId)?.status}
                              />
                            )}
                            <Button
                              size="sm"
                              variant="secondary"
                              className="bg-accent/15 text-accent"
                              onPress={() => onViewCloudPeerProfile(m.memberUserId)}>
                              <Eye className="h-3.5 w-3.5" />
                              {t("friends.invitesTab.viewProfile")}
                            </Button>
                            {isPendingDeletion && onCancelMemberDeletion ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                className="bg-warning/15 text-warning"
                                isPending={inviteBusy}
                                onPress={() => void handleCancelDeletion(m.memberUserId)}>
                                {inviteBusy ? (
                                  <Spinner size="sm" color="current" />
                                ) : (
                                  <RotateCcw className="h-3.5 w-3.5" />
                                )}
                                {t("friends.cloudMembers.cancelDeletion")}
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="danger-soft"
                                isDisabled={isPendingDeletion}
                                onPress={() =>
                                  setPendingCloudAction({ type: "remove-member", userId: m.memberUserId })
                                }>
                                <Trash2 className="h-3.5 w-3.5" />
                                {t("friends.invitesTab.delete")}
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </SectionCard>
          </div>
        </Tabs.Panel>
      </Tabs>

      <CloudMembershipActionConfirmModal
        isOpen={pendingCloudAction !== null}
        actionType={pendingCloudAction?.type ?? "remove-member"}
        userId={pendingCloudAction?.userId ?? ""}
        onClose={() => setPendingCloudAction(null)}
        onConfirm={handleConfirmCloudAction}
        isLoading={inviteBusy}
      />
    </div>
  );
}

export function InvitesTabTitle({ pendingCount, statsLoading }: { pendingCount: number; statsLoading?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-2">
      <Mail className="h-4 w-4" />
      <span>{t("friends.invitesTab.requestsTab")}</span>
      {statsLoading ? (
        <Skeleton className="h-5 w-6 rounded-md" />
      ) : pendingCount > 0 ? (
        <Chip size="sm" color="accent" variant="primary" className="h-4 min-w-4 px-1 text-[10px]">
          {pendingCount}
        </Chip>
      ) : null}
    </div>
  );
}
