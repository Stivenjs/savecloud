//! Scripts cosméticos mínimos inyectados en la Webview de verificación manual.
//!
//! El bloqueo principal de scripts y popups se realiza a nivel de red en
//! `webview2_blocker.rs` (Brave Adblock) y `.on_new_window` (Tauri).
//! Aquí evitamos modificar `window.open` para no romper botones legítimos del
//! hoster (como "Continuar →" en DataNodes) y solo ocultamos iframes de terceros.

/// Construye el script cosmético con la lista blanca de dominios permitidos
/// serializada de forma segura mediante JSON.
pub fn build_webview_hardening_script(allowed_root_domains: &[String]) -> String {
    let serialized_domains =
        serde_json::to_string(allowed_root_domains).unwrap_or_else(|_| "[]".to_string());

    format!(
        r#"(() => {{
  if (window.top !== window.self) return;

  const ALLOWED_ROOTS = {serialized_domains};

  const isAllowedIframeUrl = (rawSrc) => {{
    if (!rawSrc || rawSrc === "about:blank") return true;
    try {{
      const parsed = new URL(rawSrc, window.location.href);
      const host = parsed.hostname.toLowerCase();
      if (!host) return true;
      return ALLOWED_ROOTS.some((root) => host === root || host.endsWith("." + root));
    }} catch (_) {{
      return false;
    }}
  }};

  const sanitizeIframe = (node) => {{
    if (!node || node.tagName !== "IFRAME") return;
    const src = node.getAttribute("src") || "";
    if (!isAllowedIframeUrl(src)) {{
      node.style.setProperty("display", "none", "important");
      node.style.setProperty("pointer-events", "none", "important");
      node.setAttribute("aria-hidden", "true");
    }}
  }};

  const scanRoot = (root) => {{
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll("iframe").forEach(sanitizeIframe);
  }};

  const startObserver = () => {{
    scanRoot(document);
    if (!document.documentElement) return;
    const observer = new MutationObserver((mutations) => {{
      for (const m of mutations) {{
        for (const node of m.addedNodes) {{
          if (node.nodeType !== 1) continue;
          if (node.tagName === "IFRAME") {{
            sanitizeIframe(node);
          }} else if (node.querySelectorAll) {{
            node.querySelectorAll("iframe").forEach(sanitizeIframe);
          }}
        }}
      }}
    }});
    observer.observe(document.documentElement, {{ childList: true, subtree: true }});
  }};

  if (document.readyState === "loading") {{
    document.addEventListener("DOMContentLoaded", startObserver, {{ once: true }});
  }} else {{
    startObserver();
  }}
}})();"#
    )
}
