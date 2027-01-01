import { Button, Skeleton, Spinner } from "@heroui/react";
import { AlertTriangle, CheckCircle2, CloudOff, RefreshCw } from "lucide-react";
import { useSteamSeedFreshness } from "@features/steam-catalog/hooks/useSteamSeedFreshness";
import { useTranslation } from "react-i18next";

function messageForStatus(
  status: string,
  error: string | null,
  t: (key: string) => string
): { text: string; tone: "success" | "warning" | "neutral" | "danger" } {
  switch (status) {
    case "up_to_date":
      return {
        text: t("steamCatalog.freshness.upToDate"),
        tone: "success",
      };
    case "stale":
      return {
        text: t("steamCatalog.freshness.stale"),
        tone: "warning",
      };
    case "no_local_import":
      return {
        text: t("steamCatalog.freshness.noLocalImport"),
        tone: "warning",
      };
    case "no_cloud_batches":
      return {
        text: t("steamCatalog.freshness.noCloudBatches"),
        tone: "neutral",
      };
    case "unknown":
    default:
      return {
        text: error?.trim() || t("steamCatalog.freshness.unknown"),
        tone: "danger",
      };
  }
}

/** Fondos y texto con contraste WCAG-friendly en claro y oscuro (evitar warning-100 sobre warning-950/25). */
const toneClass: Record<"success" | "warning" | "neutral" | "danger", string> = {
  success: "bg-content1 text-foreground sc-elevated",
  warning: "bg-warning/10 text-foreground sc-elevated",
  neutral: "bg-content2 text-foreground sc-elevated",
  danger: "bg-danger/10 text-foreground sc-elevated",
};

const toneBar: Record<"success" | "warning" | "neutral" | "danger", string> = {
  success: "border-l-4 border-l-success",
  warning: "border-l-4 border-l-warning",
  neutral: "border-l-4 border-l-default-400",
  danger: "border-l-4 border-l-danger",
};

const iconClass: Record<"success" | "warning" | "neutral" | "danger", string> = {
  success: "text-success",
  warning: "text-warning",
  neutral: "text-default-500",
  danger: "text-danger",
};

export function SteamSeedFreshnessBanner() {
  const { t } = useTranslation();
  const { data, isLoading, isFetching, refetch } = useSteamSeedFreshness();

  if (isLoading) {
    return <Skeleton className="h-14 w-full max-w-3xl rounded-medium" />;
  }

  if (!data) {
    return null;
  }

  const { text, tone } = messageForStatus(data.status, data.error, t);
  const Icon =
    data.status === "up_to_date" ? CheckCircle2 : data.status === "no_cloud_batches" ? CloudOff : AlertTriangle;

  return (
    <div
      className={`
      flex max-w-3xl flex-wrap items-start gap-3 
      rounded-medium px-4 py-3 text-sm leading-relaxed shadow-sm
      ${toneClass[tone]} ${toneBar[tone]}
      transition-all duration-300
        `}>
      <Icon className={`mt-0.5 size-5 shrink-0 ${iconClass[tone]}`} aria-hidden strokeWidth={2} />
      <p className="min-w-0 flex-1 font-medium text-[13px] leading-relaxed">{text}</p>
      <Button
        size="sm"
        variant={tone === "danger" ? "danger-soft" : "tertiary"}
        className={`shrink-0 font-semibold ${
          tone === "warning"
            ? "bg-warning/15 text-warning-700 dark:text-warning"
            : tone === "success"
              ? "bg-success/15 text-success-700 dark:text-success"
              : ""
        }`}
        isPending={isFetching}
        onPress={() => void refetch()}>
        {isFetching ? <Spinner size="sm" color="current" /> : <RefreshCw size={14} strokeWidth={2.25} />}
        {t("steamCatalog.freshness.retry")}
      </Button>
    </div>
  );
}
