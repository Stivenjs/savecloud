import { Button, InputGroup, ListBox, Select, TextField, Tooltip } from "@heroui/react";
import { ArrowUpDown, Infinity as InfinityIcon, ListOrdered, Search, X } from "lucide-react";
import { STEAM_CATALOG_SEARCH_MIN } from "@/constants/constants";
import { useTranslation } from "react-i18next";

export type CatalogSortOption = "trending" | "title_asc" | "title_desc" | "newest";
export type CatalogPaginationMode = "infinite" | "paginated";

type SteamCatalogToolbarProps = {
  searchTerm: string;
  onSearchTermChange: (value: string) => void;
  sortOption: CatalogSortOption;
  onSortOptionChange: (option: CatalogSortOption) => void;
  paginationMode?: CatalogPaginationMode;
  onPaginationModeChange?: (mode: CatalogPaginationMode) => void;
};

export function SteamCatalogToolbar({
  searchTerm,
  onSearchTermChange,
  sortOption,
  onSortOptionChange,
  paginationMode = "infinite",
  onPaginationModeChange,
}: SteamCatalogToolbarProps) {
  const { t } = useTranslation();

  const sortOptions: { key: CatalogSortOption; label: string }[] = [
    { key: "trending", label: t("steamCatalog.sort.trending") },
    { key: "title_asc", label: t("steamCatalog.sort.titleAsc") },
    { key: "title_desc", label: t("steamCatalog.sort.titleDesc") },
    { key: "newest", label: t("steamCatalog.sort.newest") },
  ];

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="flex-1 min-w-0">
        <TextField
          aria-label={t("steamCatalog.searchAriaLabel")}
          value={searchTerm}
          onChange={onSearchTermChange}
          className="w-full">
          <InputGroup
            variant="secondary"
            className="h-11 shadow-sm transition-all duration-200 hover:border-default-400 focus-within:border-primary focus-within:shadow-md focus-within:shadow-primary/10">
            <InputGroup.Prefix>
              <Search size={18} className="text-default-400 transition-colors group-focus-within:text-primary" />
            </InputGroup.Prefix>
            <InputGroup.Input
              placeholder={t("steamCatalog.searchPlaceholder", { min: STEAM_CATALOG_SEARCH_MIN })}
              className="text-sm"
            />
            {searchTerm ? (
              <InputGroup.Suffix>
                <button
                  type="button"
                  onClick={() => onSearchTermChange("")}
                  aria-label={t("common.clear", "Limpiar")}
                  className="flex items-center justify-center rounded-full p-1 text-default-400 transition-colors hover:text-foreground">
                  <X size={15} />
                </button>
              </InputGroup.Suffix>
            ) : null}
          </InputGroup>
        </TextField>
      </div>

      <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
        <div className="min-w-0 flex-1 sm:w-60 sm:flex-none">
          <Select
            aria-label={t("steamCatalog.sort.label")}
            value={sortOption}
            onChange={(key) => {
              if (key) {
                onSortOptionChange(key as CatalogSortOption);
              }
            }}
            variant="secondary"
            className="w-full">
            <Select.Trigger className="h-11 gap-2 overflow-hidden shadow-sm transition-all duration-200 hover:border-default-400">
              <ArrowUpDown size={16} className="shrink-0 text-default-400" />
              <Select.Value className="min-w-0 flex-1 truncate text-left text-sm font-medium" />
              <Select.Indicator className="shrink-0" />
            </Select.Trigger>
            <Select.Popover>
              <ListBox>
                {sortOptions.map((opt) => (
                  <ListBox.Item key={opt.key} id={opt.key} textValue={opt.label}>
                    {opt.label}
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                ))}
              </ListBox>
            </Select.Popover>
          </Select>
        </div>

        {onPaginationModeChange && (
          <div className="flex items-center gap-1 rounded-xl border border-default-200/70 bg-default-100/30 p-1 dark:border-default-100/15 dark:bg-default-50/10 shrink-0">
            <Tooltip>
              <Tooltip.Trigger>
                <Button
                  isIconOnly
                  size="sm"
                  variant={paginationMode === "infinite" ? "primary" : "ghost"}
                  onPress={() => onPaginationModeChange("infinite")}
                  className="size-9 rounded-lg">
                  <InfinityIcon size={18} />
                </Button>
              </Tooltip.Trigger>
              <Tooltip.Content>{t("steamCatalog.modeInfinite", "Scroll infinito")}</Tooltip.Content>
            </Tooltip>
            <Tooltip>
              <Tooltip.Trigger>
                <Button
                  isIconOnly
                  size="sm"
                  variant={paginationMode === "paginated" ? "primary" : "ghost"}
                  onPress={() => onPaginationModeChange("paginated")}
                  className="size-9 rounded-lg">
                  <ListOrdered size={18} />
                </Button>
              </Tooltip.Trigger>
              <Tooltip.Content>{t("steamCatalog.modePaginated", "Páginas numeradas")}</Tooltip.Content>
            </Tooltip>
          </div>
        )}
      </div>
    </div>
  );
}
