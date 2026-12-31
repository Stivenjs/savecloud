import { convertFileSrc, isTauri } from "@tauri-apps/api/core";

/** Normaliza ruta Windows para `convertFileSrc` (barra invertida → `/`). */
function normalizeLocalPath(p: string): string {
  return p.replace(/\\/g, "/");
}

/**
 * Resuelve URL remota, data URL o ruta local de disco para `<img>` / `<video>`.
 * Las rutas locales requieren Tauri con `assetProtocol` habilitado en `tauri.conf.json`.
 */
export function resolveProfileAsset(src: string | undefined | null, allowLocalPath = true): string | null {
  if (!src?.trim()) return null;
  let s = src.trim();
  if (s.startsWith("nice-avatar://")) return null;
  if (s.startsWith("http://") || s.startsWith("https://") || s.startsWith("blob:")) {
    return s;
  }
  if (s.startsWith("data:")) {
    // Solo permitir data URLs de imagen para evitar payloads HTML/script.
    const compact = s.replace(/[\r\n\s]+/g, "");
    return /^data:image\/(?:png|jpeg|jpg|gif|webp|bmp|svg\+xml);/i.test(compact) ? compact : null;
  }
  if (!allowLocalPath || !isTauri()) {
    return null;
  }
  if (s.startsWith("\\\\") || s.startsWith("//")) {
    return null;
  }
  try {
    return convertFileSrc(normalizeLocalPath(s));
  } catch {
    return null;
  }
}

/** Heurística para usar `<video>` en lugar de `<img>`. */
export function isProfileVideoSource(raw: string | undefined | null): boolean {
  if (!raw?.trim()) return false;
  const s = raw.trim().toLowerCase();
  if (s.startsWith("data:image/")) return false;
  return /\.(mp4|webm|mov|m4v|ogg)(\?|#|$)/.test(s);
}
