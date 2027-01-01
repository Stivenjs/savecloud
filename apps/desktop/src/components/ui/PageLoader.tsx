import { Spinner } from "@heroui/react";
import { useTranslation } from "react-i18next";

export function PageLoader() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-[80vh] flex-col items-center justify-center gap-2">
      <Spinner size="lg" color="accent" />
      <span className="text-sm text-default-500">{t("common.loading")}</span>
    </div>
  );
}
