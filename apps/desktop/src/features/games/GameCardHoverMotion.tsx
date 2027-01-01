import type { ReactNode } from "react";

export interface GameCardHoverMotionProps {
  children: ReactNode;
  className?: string;
  disableMotion?: boolean;
}

export function GameCardHoverMotion({
  children,
  className = "rounded-2xl",
  disableMotion = false,
}: GameCardHoverMotionProps) {
  if (disableMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <div className={`${className} group`}>
      {/* Solo transform: el lift y feedback táctil van por GPU */}
      <div className="relative rounded-xl transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-1 group-active:scale-[0.985] group-active:translate-y-0 motion-reduce:transition-none motion-reduce:group-hover:translate-y-0 transform-gpu">
        {/* Sombra teñida + borde interior pre-pintados: solo cambia opacidad, cero repaints */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-xl opacity-0 shadow-[0_18px_36px_-12px_oklch(0.05_0_0/0.55)] ring-1 ring-white/10 transition-opacity duration-200 group-hover:opacity-100 motion-reduce:transition-none transform-gpu"
        />
        {children}
      </div>
    </div>
  );
}
