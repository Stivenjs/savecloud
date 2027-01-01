import { memo, useMemo } from "react";
import { Pagination, Button } from "@heroui/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";

type SteamCatalogPaginationProps = {
  totalPages: number;
  page: number;
  onChange: (page: number) => void;
  isDisabled?: boolean;
  consoleMode?: boolean;
};

type PaginationToken = number | "ellipsis-left" | "ellipsis-right";

function buildPaginationRange(
  currentPage: number,
  totalPages: number,
  siblings = 1,
  boundaries = 1
): PaginationToken[] {
  const totalNumbers = siblings * 2 + 3 + boundaries * 2;
  if (totalNumbers >= totalPages) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const leftSiblingIndex = Math.max(currentPage - siblings, boundaries + 1);
  const rightSiblingIndex = Math.min(currentPage + siblings, totalPages - boundaries);

  const showLeftDots = leftSiblingIndex > boundaries + 2;
  const showRightDots = rightSiblingIndex < totalPages - boundaries - 1;

  const items: PaginationToken[] = [];

  for (let i = 1; i <= boundaries; i++) {
    items.push(i);
  }

  if (showLeftDots) {
    items.push("ellipsis-left");
  } else {
    for (let i = boundaries + 1; i < leftSiblingIndex; i++) {
      items.push(i);
    }
  }

  for (let i = leftSiblingIndex; i <= rightSiblingIndex; i++) {
    items.push(i);
  }

  if (showRightDots) {
    items.push("ellipsis-right");
  } else {
    for (let i = rightSiblingIndex + 1; i <= totalPages - boundaries; i++) {
      items.push(i);
    }
  }

  for (let i = totalPages - boundaries + 1; i <= totalPages; i++) {
    items.push(i);
  }

  return items;
}

export const SteamCatalogPagination = memo(function SteamCatalogPagination({
  totalPages,
  page,
  onChange,
  isDisabled,
  consoleMode = false,
}: SteamCatalogPaginationProps) {
  const { t } = useTranslation();
  const pageTokens = useMemo(() => buildPaginationRange(page, totalPages, 1, 1), [page, totalPages]);

  if (totalPages <= 1) {
    return null;
  }

  if (consoleMode) {
    return (
      <nav
        className="flex items-center justify-center gap-6 pt-8 pb-4"
        aria-label={t("steamCatalog.pagination.ariaLabel")}>
        <Button
          size="lg"
          variant="tertiary"
          isDisabled={page <= 1 || isDisabled}
          className="h-12 px-6 text-base font-semibold rounded-xl bg-default-100/30 text-white hover:bg-default-100/50"
          onPress={() => onChange(page - 1)}>
          <ChevronLeft size={20} />
          {t("steamCatalog.pagination.previous")}
        </Button>
        <span className="text-lg font-bold text-default-400 min-w-36 text-center tabular-nums">
          {t("steamCatalog.pageXofY", { page, total: totalPages })}
        </span>
        <Button
          size="lg"
          variant="tertiary"
          isDisabled={page >= totalPages || isDisabled}
          className="h-12 px-6 text-base font-semibold rounded-xl bg-default-100/30 text-white hover:bg-default-100/50"
          onPress={() => onChange(page + 1)}>
          {t("steamCatalog.pagination.next")}
          <ChevronRight size={20} />
        </Button>
      </nav>
    );
  }

  return (
    <div className="flex justify-center pt-6 pb-2">
      <Pagination aria-label={t("steamCatalog.pagination.ariaLabel")} size="sm" className="sg-catalog-pagination">
        <Pagination.Content className="sg-catalog-pagination__wrapper">
          <Pagination.Item>
            <Pagination.Previous
              isDisabled={page <= 1 || isDisabled}
              onPress={() => onChange(Math.max(1, page - 1))}
              className="sg-catalog-pagination__nav">
              <Pagination.PreviousIcon />
            </Pagination.Previous>
          </Pagination.Item>

          {pageTokens.map((token) =>
            typeof token === "number" ? (
              <Pagination.Item key={token}>
                <Pagination.Link
                  isActive={token === page}
                  isDisabled={isDisabled}
                  onPress={() => onChange(token)}
                  className={token === page ? "sg-catalog-pagination__active" : "sg-catalog-pagination__item"}>
                  {token}
                </Pagination.Link>
              </Pagination.Item>
            ) : (
              <Pagination.Item key={token}>
                <Pagination.Ellipsis />
              </Pagination.Item>
            )
          )}

          <Pagination.Item>
            <Pagination.Next
              isDisabled={page >= totalPages || isDisabled}
              onPress={() => onChange(Math.min(totalPages, page + 1))}
              className="sg-catalog-pagination__nav">
              <Pagination.NextIcon />
            </Pagination.Next>
          </Pagination.Item>
        </Pagination.Content>
      </Pagination>
    </div>
  );
});
