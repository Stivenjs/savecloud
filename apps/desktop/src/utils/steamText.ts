import type { SteamAppDetailsResult } from "@services/tauri";

/** Por debajo de esto, la API suele devolver una línea vacía o marketing mínimo: usamos extracto del HTML. */
const SHORT_DESC_MIN_CHARS = 80;
const EXCERPT_MAX_CHARS = 520;

const ALLOWED_STEAM_HTML_TAGS = new Set([
  "p",
  "br",
  "b",
  "strong",
  "i",
  "em",
  "u",
  "ul",
  "ol",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "span",
  "div",
  "a",
  "img",
  "blockquote",
  "code",
  "pre",
  "hr",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
]);

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * Sanitiza el HTML devuelto por Steam con una lista blanca estricta de etiquetas y atributos,
 * eliminando scripts, manejadores `on*`, URLs `javascript:` y elementos peligrosos.
 */
export function stripScriptTags(html?: string): string {
  if (!html) return "";
  if (typeof DOMParser === "undefined") {
    return html.replace(/<[^>]+>/g, " ").trim();
  }
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const sanitizeNode = (node: Node) => {
      for (const child of Array.from(node.childNodes)) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          const el = child as Element;
          const tag = el.tagName.toLowerCase();
          if (!ALLOWED_STEAM_HTML_TAGS.has(tag)) {
            if (
              tag === "script" ||
              tag === "style" ||
              tag === "iframe" ||
              tag === "object" ||
              tag === "embed" ||
              tag === "svg" ||
              tag === "math"
            ) {
              el.remove();
            } else {
              // Conservar texto seguro de nodos desconocidos sin sus etiquetas ni atributos
              sanitizeNode(el);
              while (el.firstChild) {
                node.insertBefore(el.firstChild, el);
              }
              el.remove();
            }
            continue;
          }

          for (const attr of Array.from(el.attributes)) {
            const name = attr.name.toLowerCase();
            if (name.startsWith("on") || name === "style" || name === "srcdoc") {
              el.removeAttribute(attr.name);
              continue;
            }
            if (tag === "a" && name === "href") {
              if (!isSafeHttpUrl(attr.value)) {
                el.removeAttribute(attr.name);
              } else {
                el.setAttribute("rel", "noopener noreferrer");
                el.setAttribute("target", "_blank");
              }
              continue;
            }
            if (tag === "img" && name === "src") {
              if (!isSafeHttpUrl(attr.value)) {
                el.removeAttribute(attr.name);
              }
              continue;
            }
            if (name !== "alt" && name !== "title" && name !== "class" && name !== "colspan" && name !== "rowspan") {
              el.removeAttribute(attr.name);
            }
          }

          sanitizeNode(el);
        } else if (child.nodeType === Node.COMMENT_NODE) {
          child.remove();
        }
      }
    };

    sanitizeNode(doc.body);
    return doc.body.innerHTML;
  } catch {
    return html.replace(/<[^>]+>/g, " ").trim();
  }
}

function steamPlainTextFromHtml(html: string): string {
  if (!html?.trim()) return "";
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    return (doc.body.textContent ?? "").replace(/\s+/g, " ").trim();
  } catch {
    return html
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
}

function steamExcerptFromDetailed(html: string, maxLen = EXCERPT_MAX_CHARS): string {
  const t = steamPlainTextFromHtml(html);
  if (!t) return "";
  if (t.length <= maxLen) return t;
  const slice = t.slice(0, maxLen);
  const last = slice.lastIndexOf(" ");
  return (last > 120 ? slice.slice(0, last) : slice) + "…";
}

export interface SteamSummaryBlurb {
  text: string;
  subtitle: string;
}

/**
 * Texto para la pestaña Resumen: prioriza la descripción corta si es sustancial;
 * si no, combina o sustituye por un extracto legible de la descripción HTML.
 */
export function resolveSteamSummaryBlurb(details: SteamAppDetailsResult): SteamSummaryBlurb | null {
  const short = details.shortDescription?.trim() ?? "";
  const longHtml = details.detailedDescription?.trim() ?? "";

  if (short.length >= SHORT_DESC_MIN_CHARS) {
    return { text: short, subtitle: "Texto de la ficha en Steam" };
  }

  const excerpt = longHtml ? steamExcerptFromDetailed(longHtml) : "";

  if (short.length > 0 && excerpt) {
    const s = short.toLowerCase();
    const excerptLower = excerpt.toLowerCase();
    if (excerptLower.startsWith(s) || excerptLower.includes(s.slice(0, Math.min(24, s.length)))) {
      return {
        text: excerpt,
        subtitle: "Extracto de la descripción completa (la sinopsis corta es muy breve)",
      };
    }
    return {
      text: `${short}\n\n${excerpt}`,
      subtitle: "Sinopsis corta y extracto de la descripción completa",
    };
  }

  if (excerpt) {
    return {
      text: excerpt,
      subtitle: "Fragmento de la descripción completa (sin sinopsis corta en la tienda)",
    };
  }

  if (short.length > 0) {
    return { text: short, subtitle: "Texto de la ficha en Steam" };
  }

  return null;
}
