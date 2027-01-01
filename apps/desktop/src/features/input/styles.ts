import { InputMode } from "@features/input/types";

/**
 * Retorna las clases de Tailwind para el foco del Gamepad.
 * @param isFocused - Si el elemento está enfocado actualmente en el store
 * @param mode - El modo de input actual ("gamepad" | "mouse")
 * @param baseClasses - (Opcional) Clases extra que el componente ya tenga
 */
export function getGamepadFocusClass(isFocused: boolean, mode: InputMode, baseClasses: string = "") {
  const focusClasses =
    isFocused && mode === "gamepad"
      ? "ring-[3px] ring-foreground ring-offset-[3px] ring-offset-background scale-[1.025] z-20 sc-overlay-elevated transform-gpu will-change-transform [backface-visibility:hidden]"
      : "transform-gpu [backface-visibility:hidden]";

  return `${baseClasses} transition-[transform,box-shadow,outline-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${focusClasses}`.trim();
}
