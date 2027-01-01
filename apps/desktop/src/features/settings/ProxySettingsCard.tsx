import { useState } from "react";
import { Button, Card, InputGroup, Spinner, TextField } from "@heroui/react";
import { Globe, Save, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";

interface ProxySettingsCardProps {
  proxyUrl: string;
  onProxyUrlChange: (value: string) => void;
  onSave: () => void | Promise<void>;
  busy?: boolean;
}

export function ProxySettingsCard({ proxyUrl, onProxyUrlChange, onSave, busy = false }: ProxySettingsCardProps) {
  const { t } = useTranslation();
  const [localBusy, setLocalBusy] = useState(false);

  const handleSave = async () => {
    setLocalBusy(true);
    try {
      await onSave();
    } finally {
      setLocalBusy(false);
    }
  };

  const handleClear = () => {
    onProxyUrlChange("");
  };

  const isSaveDisabled = localBusy || busy;

  return (
    <Card className="shadow-sm">
      <Card.Content className="gap-5 p-5">
        {/* Header */}
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
            <Globe size={18} className="text-primary" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-default-900">{t("settings.proxy.title")}</h3>
            <p className="mt-0.5 text-xs leading-relaxed text-default-500">{t("settings.proxy.desc")}</p>
          </div>
        </div>

        {/* Divider */}
        <div className="h-px bg-default-100" />

        {/* Proxy URL input */}
        <div className="space-y-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-default-600">{t("settings.proxy.label")}</span>
            <TextField
              value={proxyUrl}
              onChange={onProxyUrlChange}
              isDisabled={isSaveDisabled}
              aria-label={t("settings.proxy.label")}>
              <InputGroup className="h-9">
                <InputGroup.Prefix>
                  <Globe size={13} className="shrink-0 text-default-400" />
                </InputGroup.Prefix>
                <InputGroup.Input placeholder={t("settings.proxy.placeholder")} className="text-xs" />
              </InputGroup>
            </TextField>
            <span className="text-[10px] text-default-400">{t("settings.proxy.helpText")}</span>
          </div>

          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              isPending={isSaveDisabled}
              onPress={handleSave}
              className="h-8 text-xs font-medium">
              {isSaveDisabled ? <Spinner size="sm" color="current" /> : <Save size={13} />}
              {t("settings.proxy.saveButton")}
            </Button>
            {proxyUrl && (
              <Button
                size="sm"
                variant="danger-soft"
                isDisabled={isSaveDisabled}
                onPress={handleClear}
                className="h-8 text-xs font-medium">
                <Trash2 size={13} />
                {t("settings.proxy.clearButton")}
              </Button>
            )}
          </div>
        </div>
      </Card.Content>
    </Card>
  );
}
