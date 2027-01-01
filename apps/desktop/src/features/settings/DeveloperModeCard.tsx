import { Button, Card, Spinner, Switch } from "@heroui/react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Code2, PanelRightClose, PanelRightOpen } from "lucide-react";
import { useState } from "react";
import { closeWebviewDevtools, openWebviewDevtools } from "@services/tauri/system.service";
import { toastError } from "@utils/toast";
import { useTranslation } from "react-i18next";

interface DeveloperModeCardProps {
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void | Promise<void>;
}

export function DeveloperModeCard({ enabled, onEnabledChange }: DeveloperModeCardProps) {
  const { t } = useTranslation();
  const [devtoolsBusy, setDevtoolsBusy] = useState<"open" | "close" | null>(null);

  const devtoolsActionsUnlocked = import.meta.env.DEV || enabled;

  const runDevtools = async (kind: "open" | "close") => {
    if (!isTauri()) return;
    setDevtoolsBusy(kind);
    const label = getCurrentWebviewWindow().label;
    try {
      if (kind === "open") {
        await openWebviewDevtools(label);
      } else {
        await closeWebviewDevtools(label);
      }
    } catch (e) {
      toastError(
        kind === "open" ? t("settings.developer.errorOpen") : t("settings.developer.errorClose"),
        e instanceof Error ? e.message : String(e)
      );
    } finally {
      setDevtoolsBusy(null);
    }
  };

  return (
    <Card className="bg-default-50">
      <Card.Content className="gap-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <Code2 size={20} className="mt-0.5 shrink-0 text-default-500" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-foreground">{t("settings.developer.title")}</h2>
              <p className="mt-1 text-sm text-default-500">{t("settings.developer.desc")}</p>
              {import.meta.env.DEV ? (
                <p className="mt-2 text-[11px] leading-snug text-default-400">{t("settings.developer.viteInfo")}</p>
              ) : null}
            </div>
          </div>
          <Switch
            className="shrink-0"
            isSelected={enabled}
            onChange={onEnabledChange}
            aria-label={t("settings.developer.title")}>
            <Switch.Content>
              <Switch.Control>
                <Switch.Thumb />
              </Switch.Control>
            </Switch.Content>
          </Switch>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-default-200/70 pt-3 dark:border-default-100/15">
          <Button
            size="sm"
            variant="secondary"
            isDisabled={!devtoolsActionsUnlocked}
            isPending={devtoolsBusy === "open"}
            onPress={() => void runDevtools("open")}>
            {devtoolsBusy === "open" ? <Spinner size="sm" color="current" /> : <PanelRightOpen size={16} />}
            {t("settings.developer.openDevTools")}
          </Button>
          <Button
            size="sm"
            variant="tertiary"
            isDisabled={!devtoolsActionsUnlocked}
            isPending={devtoolsBusy === "close"}
            onPress={() => void runDevtools("close")}>
            {devtoolsBusy === "close" ? <Spinner size="sm" color="current" /> : <PanelRightClose size={16} />}
            {t("settings.developer.closeDevTools")}
          </Button>
          {!devtoolsActionsUnlocked ? (
            <p className="w-full text-[11px] text-default-400">{t("settings.developer.lockedInfo")}</p>
          ) : null}
        </div>
      </Card.Content>
    </Card>
  );
}
