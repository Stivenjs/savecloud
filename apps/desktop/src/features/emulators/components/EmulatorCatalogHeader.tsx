import { Chip, CloseButton, InputGroup, TextField } from "@heroui/react";
import { Gamepad2, Search } from "lucide-react";
import { useTranslation } from "react-i18next";

interface EmulatorCatalogHeaderProps {
  emulatorCount: number;
  installedCount: number;
  isLoading: boolean;
  search: string;
  onSearchChange: (value: string) => void;
}

/** Encabezado, contador de estado y filtro textual del catálogo. */
export function EmulatorCatalogHeader({
  emulatorCount,
  installedCount,
  isLoading,
  search,
  onSearchChange,
}: EmulatorCatalogHeaderProps) {
  const { t } = useTranslation();

  return (
    <>
      <header className="flex flex-col gap-4 border-b border-default-200/70 pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-default-100/15">
        <div className="max-w-2xl">
          <p className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.17em] text-primary">
            <Gamepad2 size={14} />
            {t("settings.emulators.marketplaceEyebrow")}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("settings.emulators.marketplaceTitle")}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-default-500">
            {t("settings.emulators.marketplaceSubtitle")}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-xs text-default-500">
          <Chip size="sm" variant="soft" color="accent" className="h-6">
            {t("settings.emulators.catalogCount", { count: emulatorCount })}
          </Chip>
          {!isLoading && (
            <span className="font-mono tabular-nums">
              {t("settings.emulators.installedCount", { count: installedCount })}
            </span>
          )}
        </div>
      </header>

      <div className="max-w-xl px-0.5">
        <TextField
          value={search}
          onChange={onSearchChange}
          aria-label={t("settings.emulators.searchPlaceholder")}
          className="w-full">
          <InputGroup
            variant="secondary"
            className="h-10 w-full border border-default-200/70 bg-default-50/50 shadow-none ring-inset dark:border-default-100/15">
            <InputGroup.Prefix>
              <Search size={15} className="text-default-400" />
            </InputGroup.Prefix>
            <InputGroup.Input placeholder={t("settings.emulators.searchPlaceholder")} className="text-sm" />
            {search ? (
              <InputGroup.Suffix>
                <CloseButton onPress={() => onSearchChange("")} />
              </InputGroup.Suffix>
            ) : null}
          </InputGroup>
        </TextField>
      </div>
    </>
  );
}
