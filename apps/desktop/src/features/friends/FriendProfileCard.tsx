import { Button, Card, CloseButton, InputGroup, Label, Spinner, TextField } from "@heroui/react";
import { Users } from "lucide-react";
import { useTranslation } from "react-i18next";

interface FriendProfileCardProps {
  friendIdInput: string;
  onFriendIdChange: (value: string) => void;
  onLoadPress: () => void;
  loading: boolean;
  error: string | null;
}

export function FriendProfileCard({
  friendIdInput,
  onFriendIdChange,
  onLoadPress,
  loading,
  error,
}: FriendProfileCardProps) {
  const { t } = useTranslation();

  return (
    <Card className="border-0 bg-content1 sc-elevated">
      <Card.Content className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Users size={20} className="text-default-500" />
          <h2 className="text-base font-semibold text-foreground">{t("friends.tabs.searchUser")}</h2>
        </div>
        <p className="text-sm text-default-600">{t("friends.profileCard.desc")}</p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <TextField value={friendIdInput} onChange={onFriendIdChange} className="sm:max-w-xs">
            <Label>{t("friends.profileCard.label")}</Label>
            <InputGroup variant="secondary">
              <InputGroup.Input
                placeholder={t("friends.profileCard.placeholder")}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    onLoadPress();
                  }
                }}
              />
              {friendIdInput ? (
                <InputGroup.Suffix>
                  <CloseButton onPress={() => onFriendIdChange("")} />
                </InputGroup.Suffix>
              ) : null}
            </InputGroup>
          </TextField>
          <Button variant="primary" onPress={onLoadPress} isPending={loading}>
            {loading ? <Spinner size="sm" color="current" /> : <Users size={18} />}
            {t("friends.profileCard.loadButton")}
          </Button>
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
      </Card.Content>
    </Card>
  );
}
