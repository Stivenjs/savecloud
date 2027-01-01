import { Button, Card, Spinner } from "@heroui/react";
import { Bell } from "lucide-react";
import { useTranslation } from "react-i18next";

interface NotificationsCardProps {
  testingNotification: boolean;
  onTestNotification: () => void | Promise<void>;
}

export function NotificationsCard({ testingNotification, onTestNotification }: NotificationsCardProps) {
  const { t } = useTranslation();

  return (
    <Card>
      <Card.Content className="gap-4">
        <div className="flex items-center gap-2">
          <Bell size={20} className="text-default-500" />
          <h2 className="text-base font-semibold text-foreground">{t("settings.notifications.title")}</h2>
        </div>
        <p className="text-sm text-default-500">{t("settings.notifications.subtitle")}</p>
        <Button size="sm" variant="tertiary" onPress={onTestNotification} isPending={testingNotification}>
          {testingNotification && <Spinner size="sm" color="current" />}
          {t("settings.notifications.testButton")}
        </Button>
      </Card.Content>
    </Card>
  );
}
