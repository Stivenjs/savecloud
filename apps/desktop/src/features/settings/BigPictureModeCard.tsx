import { Button, Card, Label, ListBox, Select, Spinner } from "@heroui/react";
import { Monitor } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useBigPictureMode } from "@/hooks/useBigPictureMode";

export function BigPictureModeCard() {
  const { t } = useTranslation();
  const { isDesktop, loading, saving, toggleBusy, startupMode, bigPictureActive, changeStartupMode, toggleNow } =
    useBigPictureMode();

  if (!isDesktop) {
    return null;
  }

  return (
    <Card>
      <Card.Content className="gap-4">
        <div className="flex items-start gap-3">
          <Monitor size={20} className="mt-0.5 shrink-0 text-default-500" />
          <div className="min-w-0 flex-1 space-y-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">{t("settings.bigPicture.title")}</h2>
              <p className="mt-0.5 text-sm text-default-500">{t("settings.bigPicture.desc")}</p>
              <p className="mt-1 text-xs text-default-400">{t("settings.bigPicture.helpText")}</p>
            </div>

            <Select
              value={startupMode}
              onChange={(key) => {
                const k = key != null ? String(key) : "";
                if (k === "normal" || k === "big_picture") void changeStartupMode(k);
              }}
              isDisabled={loading || saving}
              className="max-w-md"
              aria-label={t("settings.bigPicture.title")}>
              <Label>{t("settings.bigPicture.label")}</Label>
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox>
                  <ListBox.Item id="normal" textValue={t("settings.bigPicture.normalWindow")}>
                    {t("settings.bigPicture.normalWindow")}
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                  <ListBox.Item id="big_picture" textValue={t("settings.bigPicture.consoleWindow")}>
                    {t("settings.bigPicture.consoleWindow")}
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                </ListBox>
              </Select.Popover>
            </Select>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                isPending={toggleBusy}
                onPress={() => void toggleNow()}
                aria-label={
                  bigPictureActive ? t("settings.bigPicture.backToNormal") : t("settings.bigPicture.enterNow")
                }>
                {toggleBusy && <Spinner size="sm" color="current" />}
                {bigPictureActive ? t("settings.bigPicture.backToNormal") : t("settings.bigPicture.enterNow")}
              </Button>
            </div>
          </div>
        </div>
      </Card.Content>
    </Card>
  );
}
