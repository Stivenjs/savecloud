import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Button, CloseButton, InputGroup, Spinner, TextField, Tooltip } from "@heroui/react";
import { Cloud, RefreshCcw, Search, SquareArrowOutUpRight, X } from "lucide-react";
import { useTranslation } from "react-i18next";

interface CloudMembersHeaderProps {
  isRefreshing: boolean;
  onRefresh: () => Promise<void>;
  onClose: () => void;
  searchValue: string;
  onSearchChange: (value: string) => void;
  onDetachToWindow?: () => void;
  showCloseButton?: boolean;
}

export function CloudMembersHeader({
  isRefreshing,
  onRefresh,
  onClose,
  searchValue,
  onSearchChange,
  onDetachToWindow,
  showCloseButton = true,
}: CloudMembersHeaderProps) {
  const { t } = useTranslation();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isSearchOpen) return;
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, [isSearchOpen]);

  const handleToggleSearch = () => {
    setIsSearchOpen((value) => {
      const next = !value;
      if (!next) {
        inputRef.current?.blur();
      }
      return next;
    });
  };

  return (
    <div className="flex w-full flex-col gap-2 border-b border-default-200/80 px-3 py-2.5">
      {/* Fila principal: icon + title + actions */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-default-100/75 text-default-700">
            <Cloud size={16} />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">{t("friends.cloudMembers.title")}</p>
            <p className="text-[10px] text-default-500">{t("friends.cloudMembers.subtitle")}</p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Tooltip>
            <Tooltip.Trigger>
              <Button isIconOnly size="sm" variant="ghost" onPress={handleToggleSearch}>
                <Search className="h-4 w-4" />
              </Button>
            </Tooltip.Trigger>
            <Tooltip.Content placement="bottom">
              {isSearchOpen ? t("friends.cloudMembers.hideSearch") : t("friends.cloudMembers.search")}
            </Tooltip.Content>
          </Tooltip>
          <Tooltip>
            <Tooltip.Trigger>
              <Button
                isIconOnly
                size="sm"
                variant="ghost"
                isPending={isRefreshing}
                isDisabled={isRefreshing}
                onPress={async () => await onRefresh()}>
                {isRefreshing ? <Spinner size="sm" color="current" /> : <RefreshCcw className="h-4 w-4" />}
              </Button>
            </Tooltip.Trigger>
            <Tooltip.Content placement="bottom">{t("friends.cloudMembers.refresh")}</Tooltip.Content>
          </Tooltip>
          {onDetachToWindow ? (
            <Tooltip>
              <Tooltip.Trigger>
                <Button isIconOnly size="sm" variant="ghost" onPress={onDetachToWindow}>
                  <SquareArrowOutUpRight className="h-4 w-4" />
                </Button>
              </Tooltip.Trigger>
              <Tooltip.Content placement="bottom">{t("friends.cloudMembers.detach")}</Tooltip.Content>
            </Tooltip>
          ) : null}
          {showCloseButton ? (
            <Button
              isIconOnly
              size="sm"
              variant="danger-soft"
              aria-label={t("friends.cloudMembers.close")}
              onPress={onClose}>
              <X className="h-4 w-4" />
            </Button>
          ) : null}
        </div>
      </div>

      <motion.div
        layout
        initial={false}
        animate={{
          height: isSearchOpen ? 44 : 0,
          opacity: isSearchOpen ? 1 : 0,
          y: isSearchOpen ? 0 : -4,
        }}
        transition={{ type: "spring", stiffness: 320, damping: 30 }}
        className="origin-top overflow-hidden">
        <div className="p-1">
          <TextField
            value={searchValue}
            onChange={onSearchChange}
            aria-label={t("friends.cloudMembers.searchPlaceholder")}
            style={{ pointerEvents: isSearchOpen ? "auto" : "none" }}>
            <InputGroup className="h-8 rounded-lg">
              <InputGroup.Prefix>
                <Search className="h-4 w-4 text-default-400" />
              </InputGroup.Prefix>
              <InputGroup.Input
                ref={inputRef}
                placeholder={t("friends.cloudMembers.searchPlaceholder")}
                className="text-sm"
              />
              {searchValue ? (
                <InputGroup.Suffix>
                  <CloseButton onPress={() => onSearchChange("")} />
                </InputGroup.Suffix>
              ) : null}
            </InputGroup>
          </TextField>
        </div>
      </motion.div>
    </div>
  );
}
