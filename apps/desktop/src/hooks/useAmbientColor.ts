import { useEffect, useState } from "react";
import { useLowPerformanceMode } from "@hooks/useLowPerformanceMode";

export interface AmbientColorPalette {
  /** Canal RGB listo para usar en `rgba(${rgb}, 0.22)` */
  rgb: string;
  /** Hex calculado para depuración o estilos puntuales */
  hex: string;
}

const colorCache = new Map<string, AmbientColorPalette | null>();

function rgbToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [r, g, b]
      .map((v) =>
        Math.max(0, Math.min(255, Math.round(v)))
          .toString(16)
          .padStart(2, "0")
      )
      .join("")
  );
}

/**
 * Extrae el color ambiental dominante de una imagen usando un canvas 24×24 en memoria.
 * Prioriza píxeles con saturación moderada y luminosidad equilibrada para evitar negros/blancos lavados.
 */
function sampleDominantColor(imageUrl: string): Promise<AmbientColorPalette | null> {
  if (colorCache.has(imageUrl)) {
    return Promise.resolve(colorCache.get(imageUrl) ?? null);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";

    const finalize = (result: AmbientColorPalette | null) => {
      colorCache.set(imageUrl, result);
      resolve(result);
    };

    img.onerror = () => finalize(null);
    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          finalize(null);
          return;
        }

        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let weightedR = 0;
        let weightedG = 0;
        let weightedB = 0;
        let totalWeight = 0;

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 180) continue;

          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = (max + min) / 510; // 0..1
          const sat = max === 0 ? 0 : (max - min) / max;

          // Descartar extremos muy oscuros o muy blancos
          if (lum < 0.1 || lum > 0.9) continue;

          // Peso que favorece colores ricos sin sobre-saturar
          const lumScore = 1 - Math.abs(lum - 0.52) * 1.4;
          const satScore = 0.25 + sat * 1.8;
          const weight = Math.max(0.05, lumScore * satScore);

          weightedR += r * weight;
          weightedG += g * weight;
          weightedB += b * weight;
          totalWeight += weight;
        }

        if (totalWeight <= 0) {
          finalize(null);
          return;
        }

        let r = weightedR / totalWeight;
        let g = weightedG / totalWeight;
        let b = weightedB / totalWeight;

        // Suavizar ligeramente para que el resplandor ambiental nunca sea chillón
        const avg = (r + g + b) / 3;
        const desat = 0.82;
        r = avg + (r - avg) * desat;
        g = avg + (g - avg) * desat;
        b = avg + (b - avg) * desat;

        // Mantener un mínimo de luminosidad visible sobre fondos oscuros
        const maxC = Math.max(r, g, b, 1);
        if (maxC < 110) {
          const boost = 110 / maxC;
          r = Math.min(255, r * boost);
          g = Math.min(255, g * boost);
          b = Math.min(255, b * boost);
        }

        const rr = Math.round(r);
        const gg = Math.round(g);
        const bb = Math.round(b);
        finalize({
          rgb: `${rr}, ${gg}, ${bb}`,
          hex: rgbToHex(rr, gg, bb),
        });
      } catch {
        // Canvas tainted (CORS sin cabecera) → degradado elegante sin color extraído
        finalize(null);
      }
    };

    img.src = imageUrl;
  });
}

/**
 * Hook que devuelve el color ambiental extraído de la primera URL de portada/hero disponible.
 * Se desactiva automáticamente en modo bajo rendimiento.
 */
export function useAmbientColor(imageUrls: readonly (string | null | undefined)[]): AmbientColorPalette | null {
  const lowPerf = useLowPerformanceMode();
  const primaryUrl = imageUrls.find((u): u is string => Boolean(u?.trim()))?.trim() ?? null;
  const [palette, setPalette] = useState<AmbientColorPalette | null>(() =>
    primaryUrl ? (colorCache.get(primaryUrl) ?? null) : null
  );

  useEffect(() => {
    if (lowPerf || !primaryUrl) {
      setPalette(null);
      return;
    }

    if (colorCache.has(primaryUrl)) {
      setPalette(colorCache.get(primaryUrl) ?? null);
      return;
    }

    let cancelled = false;
    void sampleDominantColor(primaryUrl).then((result) => {
      if (!cancelled) setPalette(result);
    });

    return () => {
      cancelled = true;
    };
  }, [lowPerf, primaryUrl]);

  return palette;
}
