import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useTheme } from "@components/theme/ThemeProvider";
import { Button } from "@heroui/react";
import { GameController, Moon, Sun } from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";

export interface NavItem {
  id: string;
  label: string;
  icon?: ReactNode;
}

interface SidebarProps {
  items: NavItem[];
  activeId: string;
  onSelect: (id: string) => void;
}

export function Sidebar({ items, activeId, onSelect }: SidebarProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const { t } = useTranslation();

  useEffect(() => setMounted(true), []);

  const isDark = resolvedTheme === "dark";

  const getNavLabel = (id: string, defaultLabel: string) => {
    switch (id) {
      case "/":
        return t("nav.library");
      case "/remote-play":
        return t("nav.remotePlay");
      case "/catalog":
        return t("nav.catalog");
      case "/friends":
        return t("nav.social");
      case "/history":
        return t("nav.activity");
      case "/settings":
        return t("nav.settings");
      case "/about":
        return t("nav.about");
      default:
        return defaultLabel;
    }
  };

  return (
    <aside className="flex w-56 flex-col bg-content1 sc-elevated">
      <div className="flex items-center justify-between px-4 py-5">
        <div className="flex items-center gap-3">
          <GameController size={24} weight="light" className="text-primary" aria-hidden />
          <span className="font-semibold text-foreground">SaveCloud</span>
        </div>
        {mounted && (
          <Button
            isIconOnly
            variant="ghost"
            size="sm"
            className="rounded-md text-primary"
            aria-label={isDark ? t("common.theme.light") : t("common.theme.dark")}
            onPress={() => setTheme(isDark ? "light" : "dark")}>
            {isDark ? <Sun size={19} weight="light" /> : <Moon size={19} weight="light" />}
          </Button>
        )}
      </div>
      <nav className="flex flex-col gap-0.5 p-2">
        {items.map((item) => (
          <Button
            key={item.id}
            variant={activeId === item.id ? "tertiary" : "ghost"}
            className={`justify-start ${activeId === item.id ? "bg-primary/15 text-primary" : ""}`}
            onPress={() => onSelect(item.id)}>
            {item.icon}
            {getNavLabel(item.id, item.label)}
          </Button>
        ))}
      </nav>
    </aside>
  );
}
