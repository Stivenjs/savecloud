//! Interceptación de red nativa en WebView2 (`WebResourceRequested`) con Brave Adblock.
//!
//! En Windows engancha `ICoreWebView2::add_WebResourceRequested` para cancelar
//! anuncios, trackers y scripts publicitarios de terceros antes de que se descarguen.
//! En plataformas no-Windows actúa como no-op seguro.

use std::sync::Arc;

use adblock::engine::Engine;
use tauri::WebviewWindow;

use super::policy::HosterNavigationPolicy;

/// Registra el bloqueador de red de Brave Adblock en la instancia WebView2 de la ventana.
#[cfg(target_os = "windows")]
pub fn attach_network_adblocker(
    window: &WebviewWindow,
    nav_policy: Arc<HosterNavigationPolicy>,
    engine: Arc<Engine>,
    source_url: String,
) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2Profile3, ICoreWebView2_13, COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_NONE,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FONT,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_MEDIA,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_SCRIPT, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_STYLESHEET,
        COREWEBVIEW2_WEB_RESOURCE_CONTEXT_XML_HTTP_REQUEST,
    };
    use webview2_com::{take_pwstr, WebResourceRequestedEventHandler};
    use windows_core::{w, Interface, PWSTR};

    use super::adblock_engine::should_block_network_request;

    fn map_resource_context(ctx: COREWEBVIEW2_WEB_RESOURCE_CONTEXT) -> &'static str {
        if ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT {
            "document"
        } else if ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_STYLESHEET {
            "stylesheet"
        } else if ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE {
            "image"
        } else if ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_MEDIA {
            "media"
        } else if ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FONT {
            "font"
        } else if ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_SCRIPT {
            "script"
        } else if ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_XML_HTTP_REQUEST {
            "xhr"
        } else {
            "other"
        }
    }

    let _ = window.with_webview(move |webview| unsafe {
        let controller = webview.controller();
        let Ok(core) = controller.CoreWebView2() else {
            return;
        };
        let env = webview.environment();

        // Desactivar Tracking Prevention en el perfil InPrivate aislado de esta ventana
        // para que WebView2 no bloquee el storage de widgets de verificación embebidos
        // (p. ej. challenges.cloudflare.com). El bloqueo real de trackers/anuncios corre
        // en Brave Adblock (EasyList + EasyPrivacy) a nivel de red.
        if let Ok(core13) = core.cast::<ICoreWebView2_13>() {
            if let Ok(profile) = core13.Profile() {
                if let Ok(profile3) = profile.cast::<ICoreWebView2Profile3>() {
                    if let Err(err) = profile3.SetPreferredTrackingPreventionLevel(
                        COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_NONE,
                    ) {
                        log::warn!(
                            "[adblock] No se pudo desactivar Tracking Prevention en WebView2: {}",
                            err
                        );
                    }
                }
            }
        }

        let _ = core.AddWebResourceRequestedFilter(w!("*"), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);

        let handler = WebResourceRequestedEventHandler::create(Box::new(move |_sender, args| {
            let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                let Some(args) = args else {
                    return;
                };

                let mut ctx = COREWEBVIEW2_WEB_RESOURCE_CONTEXT::default();
                if args.ResourceContext(&mut ctx).is_err() {
                    return;
                }

                // El documento principal se controla mediante `.on_navigation`.
                if ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT {
                    return;
                }

                let Ok(request) = args.Request() else {
                    return;
                };

                let mut uri_ptr = PWSTR::null();
                if request.Uri(&mut uri_ptr).is_err() {
                    return;
                }
                let req_url = take_pwstr(uri_ptr);
                if req_url.is_empty() || !req_url.starts_with("http") {
                    return;
                }

                let res_type = map_resource_context(ctx);
                let parsed_req_url = tauri::Url::parse(&req_url).ok();

                // Evitar evaluar 130k reglas de EasyList en el hilo UI de WebView2 para
                // recursos estáticos first-party del propio hoster (CSS/fuentes/imágenes).
                if matches!(res_type, "stylesheet" | "font" | "image" | "media")
                    && parsed_req_url
                        .as_ref()
                        .is_some_and(|u| nav_policy.is_first_party_host(u))
                {
                    return;
                }

                let blocked_by_brave =
                    should_block_network_request(&engine, &req_url, &source_url, res_type);

                // Defensa adicional: para scripts de terceros fuera de los dominios permitidos
                // del hoster, verificación humana o CDNs JS confiables, bloquear aunque usen
                // dominios rotativos no listados aún en EasyList.
                let blocked_third_party_script = res_type == "script"
                    && parsed_req_url
                        .as_ref()
                        .is_some_and(|u| !nav_policy.is_script_allowed(u));

                if blocked_by_brave || blocked_third_party_script {
                    log::debug!(
                        "[adblock] Bloqueado ({}, brave={}, 3p_script={}): {}",
                        res_type,
                        blocked_by_brave,
                        blocked_third_party_script,
                        req_url
                    );
                    if let Ok(resp) = env.CreateWebResourceResponse(
                        None,
                        403,
                        w!("Blocked by SaveCloud AdBlock"),
                        w!("Content-Type: text/plain"),
                    ) {
                        let _ = args.SetResponse(&resp);
                    }
                }
            }));

            Ok(())
        }));

        let mut token = 0i64;
        let _ = core.add_WebResourceRequested(&handler, &mut token);
    });
}

#[cfg(not(target_os = "windows"))]
pub fn attach_network_adblocker(
    _window: &WebviewWindow,
    _nav_policy: Arc<HosterNavigationPolicy>,
    _engine: Arc<Engine>,
    _source_url: String,
) {
    // En plataformas no-Windows el filtrado depende de `.on_navigation`, `.on_new_window` y `scripts.rs`.
}
