import { Books, ClockCounterClockwise, GameController, GearSix, Info, MonitorPlay, Users } from "@phosphor-icons/react";
import type { NavItem } from "@components/layout";

export const NAV_ITEMS: NavItem[] = [
  { id: "/", label: "Biblioteca", icon: <GameController size={19} weight="light" /> },
  { id: "/remote-play", label: "Remote Play", icon: <MonitorPlay size={19} weight="light" /> },
  { id: "/catalog", label: "Catálogo", icon: <Books size={19} weight="light" /> },
  { id: "/friends", label: "Social", icon: <Users size={19} weight="light" /> },
  { id: "/history", label: "Actividad", icon: <ClockCounterClockwise size={19} weight="light" /> },
  { id: "/settings", label: "Ajustes", icon: <GearSix size={19} weight="light" /> },
  { id: "/about", label: "Información", icon: <Info size={19} weight="light" /> },
];
