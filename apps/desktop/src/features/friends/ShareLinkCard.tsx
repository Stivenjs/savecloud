import { Button, Card, CloseButton, InputGroup, Label, Spinner, TextField } from "@heroui/react";
import { Link2 } from "lucide-react";
import { useTranslation, Trans } from "react-i18next";

interface ShareLinkCardProps {
  shareLinkInput: string;
  onShareLinkChange: (value: string) => void;
  onImportPress: () => void;
  loading: boolean;
  disabled: boolean;
}

export function ShareLinkCard({
  shareLinkInput,
  onShareLinkChange,
  onImportPress,
  loading,
  disabled,
}: ShareLinkCardProps) {
  const { t } = useTranslation();

  return (
    <Card className="border border-primary-200/50 bg-primary-50/30 dark:border-primary-500/20 dark:bg-primary-500/5">
      <Card.Content className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Link2 size={20} className="text-primary" />
          <h2 className="text-base font-semibold text-foreground">{t("friends.shareLinkCard.title")}</h2>
        </div>
        <p className="text-sm text-default-600">
          <Trans i18nKey="friends.shareLinkCard.desc">
            Si alguien te envió un <strong>link para compartir</strong> (desde el menú ⋮ del juego → &quot;Compartir por
            link&quot;), pégalo aquí. Verás qué archivos se copiarán y podrás confirmar antes de importar a tu nube.
          </Trans>
        </p>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <TextField value={shareLinkInput} onChange={onShareLinkChange} className="sm:max-w-md">
            <Label>{t("friends.shareLinkCard.label")}</Label>
            <InputGroup variant="secondary">
              <InputGroup.Input
                placeholder={t("friends.shareLinkCard.placeholder")}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    onImportPress();
                  }
                }}
              />
              {shareLinkInput ? (
                <InputGroup.Suffix>
                  <CloseButton onPress={() => onShareLinkChange("")} />
                </InputGroup.Suffix>
              ) : null}
            </InputGroup>
          </TextField>
          <Button
            variant="secondary"
            className="bg-accent/15 text-accent"
            onPress={onImportPress}
            isPending={loading}
            isDisabled={disabled}>
            {loading ? <Spinner size="sm" color="current" /> : null}
            {t("friends.shareLinkCard.button")}
          </Button>
        </div>
      </Card.Content>
    </Card>
  );
}
