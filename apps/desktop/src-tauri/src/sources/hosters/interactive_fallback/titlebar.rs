//! Barra de título personalizada de SaveCloud para la ventana Webview externa.
//!
//! Usa un Shadow DOM cerrado (`mode: "closed"`) con el mismo diseño Neutral Carbon
//! de `TitleBar.tsx` (`h-10`, controles Windows/macOS y arrastre nativo) y controla
//! la ventana mediante un esquema interno con token por sesión (`savecloud-win://`),
//! sin exponer APIs IPC de Tauri a sitios externos.

use tauri::{Url, WebviewWindow};

const TITLEBAR_SCHEME: &str = "savecloud-win";

/// Acciones de ventana disparadas desde la barra de título inyectada.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TitleBarAction {
    Drag,
    Minimize,
    ToggleMaximize,
    Close,
}

/// Parsea una URL interna `savecloud-win://<token>/<action>` validando el token de sesión.
pub fn parse_titlebar_action(url: &Url, expected_token: &str) -> Option<TitleBarAction> {
    if url.scheme() != TITLEBAR_SCHEME {
        return None;
    }
    if url.host_str()? != expected_token {
        return None;
    }
    match url.path().trim_matches('/') {
        "drag" => Some(TitleBarAction::Drag),
        "minimize" => Some(TitleBarAction::Minimize),
        "toggle-maximize" => Some(TitleBarAction::ToggleMaximize),
        "close" => Some(TitleBarAction::Close),
        _ => None,
    }
}

/// Ejecuta la acción nativa correspondiente sobre la ventana Tauri.
pub fn handle_titlebar_action(window: &WebviewWindow, action: TitleBarAction) {
    match action {
        TitleBarAction::Drag => {
            let _ = window.start_dragging();
        }
        TitleBarAction::Minimize => {
            let _ = window.minimize();
        }
        TitleBarAction::ToggleMaximize => {
            if window.is_maximized().unwrap_or(false) {
                let _ = window.unmaximize();
            } else {
                let _ = window.maximize();
            }
        }
        TitleBarAction::Close => {
            let _ = window.close();
        }
    }
}

/// Construye el script de inicialización que monta la TitleBar Neutral Carbon de SaveCloud
/// en un Shadow DOM cerrado para aislarla completamente del CSS del hoster.
pub fn build_titlebar_script(host_label: &str, token: &str) -> String {
    let serialized_host =
        serde_json::to_string(host_label).unwrap_or_else(|_| "\"Hoster\"".to_string());
    let serialized_token = serde_json::to_string(token).unwrap_or_else(|_| "\"\"".to_string());
    let is_macos = cfg!(target_os = "macos");

    format!(
        r#"(() => {{
  if (window.top !== window.self) return;

  const HOST_LABEL = {serialized_host};
  const TOKEN = {serialized_token};
  const IS_MAC = {is_macos};
  const BAR_HEIGHT = 40;

  const sendAction = (action) => {{
    try {{
      window.location.assign("{TITLEBAR_SCHEME}://" + TOKEN + "/" + action);
    }} catch (_) {{}}
  }};

  const mountTitleBar = () => {{
    if (!document.documentElement || document.getElementById("savecloud-titlebar-root")) return;

    // Empujar el contenido de la página hacia abajo para que la barra no tape el header del hoster.
    if (!document.getElementById("savecloud-titlebar-offset-style")) {{
      const offsetStyle = document.createElement("style");
      offsetStyle.id = "savecloud-titlebar-offset-style";
      offsetStyle.textContent = `
        html {{
          padding-top: ${{BAR_HEIGHT}}px !important;
          box-sizing: border-box !important;
        }}
      `;
      (document.head || document.documentElement).appendChild(offsetStyle);
    }}

    const host = document.createElement("div");
    host.id = "savecloud-titlebar-root";
    host.style.cssText = [
      "position: fixed",
      "top: 0",
      "left: 0",
      "right: 0",
      "height: " + BAR_HEIGHT + "px",
      "z-index: 2147483647",
      "pointer-events: auto",
    ].join(" !important;") + " !important;";

    const shadow = host.attachShadow({{ mode: "closed" }});

    const style = document.createElement("style");
    style.textContent = `
      * {{ box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif; }}
      .bar {{
        height: ${{BAR_HEIGHT}}px;
        width: 100%;
        background: #0d0d0d;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        color: rgba(255, 255, 255, 0.85);
        display: flex;
        align-items: center;
        justify-content: space-between;
        user-select: none;
        -webkit-user-select: none;
      }}
      .drag {{
        flex: 1;
        height: 100%;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 0 14px;
        cursor: default;
        min-width: 0;
      }}
      .brand {{
        font-size: 13px;
        font-weight: 600;
        color: rgba(255, 255, 255, 0.9);
        letter-spacing: -0.01em;
        white-space: nowrap;
      }}
      .sep {{
        color: rgba(255, 255, 255, 0.25);
        font-size: 12px;
      }}
      .host {{
        font-size: 12px;
        font-weight: 500;
        color: rgba(255, 255, 255, 0.55);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }}
      .shield {{
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 7px;
        border-radius: 999px;
        background: rgba(45, 212, 191, 0.12);
        color: #5eead4;
        font-size: 10px;
        font-weight: 600;
        letter-spacing: 0.02em;
        flex-shrink: 0;
      }}
      .win-controls {{
        display: flex;
        align-items: center;
        height: 100%;
        flex-shrink: 0;
      }}
      .win-btn {{
        width: 46px;
        height: 100%;
        border: 0;
        background: transparent;
        color: rgba(255, 255, 255, 0.78);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: background-color 120ms ease, color 120ms ease;
      }}
      .win-btn:hover {{
        background: rgba(255, 255, 255, 0.1);
        color: #ffffff;
      }}
      .win-btn.close:hover {{
        background: #ef4444;
        color: #ffffff;
      }}
      .mac-controls {{
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 0 14px;
        height: 100%;
      }}
      .mac-dot {{
        width: 12px;
        height: 12px;
        border-radius: 999px;
        border: 0;
        cursor: pointer;
      }}
      .mac-dot.close {{ background: #ff5f57; }}
      .mac-dot.min {{ background: #febc2e; }}
      .mac-dot.max {{ background: #28c840; }}
    `;

    const bar = document.createElement("div");
    bar.className = "bar";

    const drag = document.createElement("div");
    drag.className = "drag";
    drag.innerHTML = `
      <span class="brand">SaveCloud</span>
      <span class="sep">·</span>
      <span class="host"></span>
      <span class="shield" title="Brave AdBlock activo">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
        Shield
      </span>
    `;
    const hostSpan = drag.querySelector(".host");
    if (hostSpan) hostSpan.textContent = HOST_LABEL;

    drag.addEventListener("mousedown", (e) => {{
      if (e.button === 0) {{
        e.preventDefault();
        sendAction("drag");
      }}
    }});
    drag.addEventListener("dblclick", (e) => {{
      e.preventDefault();
      sendAction("toggle-maximize");
    }});

    if (IS_MAC) {{
      const mac = document.createElement("div");
      mac.className = "mac-controls";

      const btnClose = document.createElement("button");
      btnClose.className = "mac-dot close";
      btnClose.title = "Cerrar";
      btnClose.addEventListener("click", () => sendAction("close"));

      const btnMin = document.createElement("button");
      btnMin.className = "mac-dot min";
      btnMin.title = "Minimizar";
      btnMin.addEventListener("click", () => sendAction("minimize"));

      const btnMax = document.createElement("button");
      btnMax.className = "mac-dot max";
      btnMax.title = "Maximizar";
      btnMax.addEventListener("click", () => sendAction("toggle-maximize"));

      mac.append(btnClose, btnMin, btnMax);
      bar.append(mac, drag);
    }} else {{
      const controls = document.createElement("div");
      controls.className = "win-controls";

      const btnMin = document.createElement("button");
      btnMin.className = "win-btn";
      btnMin.title = "Minimizar";
      btnMin.innerHTML = `<svg width="11" height="11" viewBox="0 0 12 12" fill="currentColor"><rect y="5" width="12" height="1.5"/></svg>`;
      btnMin.addEventListener("click", () => sendAction("minimize"));

      const btnMax = document.createElement("button");
      btnMax.className = "win-btn";
      btnMax.title = "Maximizar";
      btnMax.innerHTML = `<svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1.5" y="1.5" width="9" height="9"/></svg>`;
      btnMax.addEventListener("click", () => sendAction("toggle-maximize"));

      const btnClose = document.createElement("button");
      btnClose.className = "win-btn close";
      btnClose.title = "Cerrar";
      btnClose.innerHTML = `<svg width="11" height="11" viewBox="0 0 12 12" stroke="currentColor" stroke-width="1.5"><path d="M1.5 1.5l9 9M10.5 1.5l-9 9"/></svg>`;
      btnClose.addEventListener("click", () => sendAction("close"));

      controls.append(btnMin, btnMax, btnClose);
      bar.append(drag, controls);
    }}

    shadow.append(style, bar);
    document.documentElement.appendChild(host);
  }};

  if (document.readyState === "loading") {{
    document.addEventListener("DOMContentLoaded", mountTitleBar, {{ once: true }});
  }} else {{
    mountTitleBar();
  }}
}})();"#
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_titlebar_action_validates_token_and_maps_actions() {
        let drag = Url::parse("savecloud-win://tok123/drag").ok();
        assert_eq!(
            drag.as_ref().and_then(|u| parse_titlebar_action(u, "tok123")),
            Some(TitleBarAction::Drag)
        );

        let wrong_token = Url::parse("savecloud-win://evil/close").ok();
        assert_eq!(
            wrong_token
                .as_ref()
                .and_then(|u| parse_titlebar_action(u, "tok123")),
            None
        );

        let close = Url::parse("savecloud-win://tok123/close").ok();
        assert_eq!(
            close
                .as_ref()
                .and_then(|u| parse_titlebar_action(u, "tok123")),
            Some(TitleBarAction::Close)
        );
    }
}
