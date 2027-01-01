import { useCallback, useTransition } from "react";
import { Card, ListBox, Select } from "@heroui/react";
import { Languages } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { CONFIG_QUERY_KEY, useConfig } from "@hooks/useConfig";
import { setLanguage } from "@services/tauri";
import { toastError, toastSuccess } from "@utils/toast";

export function LanguageSettingsCard() {
  const { t, i18n } = useTranslation();
  const { config, loading, refetch } = useConfig();
  const qc = useQueryClient();
  const [pending, startTransition] = useTransition();

  const currentLanguage = config?.language || "";

  const onChange = useCallback(
    (key: string) => {
      const value = key === "auto" ? null : key;
      startTransition(async () => {
        try {
          await setLanguage(value);
          void qc.invalidateQueries({ queryKey: CONFIG_QUERY_KEY });
          await refetch();

          if (value) {
            await i18n.changeLanguage(value);
          } else {
            const { locale } = await import("@tauri-apps/plugin-os");
            const sysLocale = await locale();
            if (sysLocale) {
              const lang = sysLocale.split("-")[0].toLowerCase();
              await i18n.changeLanguage(lang === "en" || lang === "es" ? lang : "es");
            }
          }
          toastSuccess(t("common.success"));
        } catch (e) {
          toastError((e instanceof Error ? e.message : String(e)) || "Error al cambiar el idioma");
        }
      });
    },
    [qc, refetch, i18n, t]
  );

  const selectedKey = currentLanguage || "auto";

  return (
    <Card>
      <Card.Content className="gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Languages size={20} className="mt-0.5 shrink-0 text-default-500" />
            <div>
              <h2 className="text-base font-semibold text-foreground">{t("settings.language.title")}</h2>
              <p className="mt-0.5 text-sm text-default-500">{t("settings.language.subtitle")}</p>
            </div>
          </div>
          <Select
            aria-label={t("settings.language.title")}
            value={selectedKey}
            isDisabled={loading || pending}
            onChange={(key) => {
              if (key != null) onChange(String(key));
            }}
            className="w-full sm:max-w-[200px]">
            <Select.Trigger>
              <Select.Value />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover>
              <ListBox>
                <ListBox.Item id="auto" textValue={t("settings.language.auto")}>
                  {t("settings.language.auto")}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
                <ListBox.Item id="es" textValue={t("settings.language.es")}>
                  {t("settings.language.es")}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
                <ListBox.Item id="en" textValue={t("settings.language.en")}>
                  {t("settings.language.en")}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              </ListBox>
            </Select.Popover>
          </Select>
        </div>
      </Card.Content>
    </Card>
  );
}
