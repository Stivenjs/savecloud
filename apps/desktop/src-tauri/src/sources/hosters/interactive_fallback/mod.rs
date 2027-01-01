//! Fallback interactivo mediante ventana Webview visible de Tauri v2.
//!
//! Cuando la resolución automática de un hoster falla (por ejemplo, por
//! verificación humana o cambios en el flujo web), abre una ventana compacta
//! protegida por el motor oficial de Brave Adblock (`adblock-rust` + EasyList/EasyPrivacy)
//! conectado a WebView2 `WebResourceRequested`, bloqueando anuncios y popups
//! antes de que se descarguen y capturando la URL directa final vía `on_download`.

mod adblock_engine;
mod policy;
mod scripts;
mod titlebar;
mod webview2_blocker;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::webview::{DownloadEvent, NewWindowResponse};
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tokio::sync::oneshot;
use uuid::Uuid;

use self::adblock_engine::{get_or_init_engine, should_block_network_request};
pub(super) use self::policy::extract_registrable_domain;
use self::policy::{
    extract_file_name_hint, is_private_or_local_url, validate_captured_http_url,
    HosterNavigationPolicy,
};
use self::scripts::build_webview_hardening_script;
use self::titlebar::{build_titlebar_script, handle_titlebar_action, parse_titlebar_action};
use self::webview2_blocker::attach_network_adblocker;
use super::error::HosterError;
use crate::sources::commands::fetch::CrawlerEventCallback;

/// Tiempo máximo que permanece abierta la ventana de verificación manual (5 minutos).
const MANUAL_VERIFICATION_TIMEOUT: Duration = Duration::from_secs(300);

/// Intervalo de sondeo para detectar cancelaciones desde el panel de descargas.
const CANCEL_POLL_INTERVAL: Duration = Duration::from_millis(250);

/// Resultado capturado cuando el usuario inicia la descarga en la ventana visible.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InteractiveDownloadCapture {
    pub url: String,
    pub file_name_hint: Option<String>,
}

/// Guardia RAII que cierra la ventana temporal si el futuro se cancela o finaliza.
struct WindowCloseGuard {
    app: AppHandle,
    label: String,
}

impl Drop for WindowCloseGuard {
    fn drop(&mut self) {
        if let Some(window) = self.app.get_webview_window(&self.label) {
            let _ = window.close();
        }
    }
}

fn is_cancelled(cancel_flag: &Option<Arc<AtomicBool>>) -> bool {
    cancel_flag
        .as_ref()
        .is_some_and(|flag| flag.load(Ordering::Relaxed))
}

type CaptureSender = Arc<Mutex<Option<oneshot::Sender<Result<InteractiveDownloadCapture, HosterError>>>>>;

fn send_once(sender: &CaptureSender, result: Result<InteractiveDownloadCapture, HosterError>) {
    if let Ok(mut guard) = sender.lock() {
        if let Some(tx) = guard.take() {
            let _ = tx.send(result);
        }
    }
}

async fn await_capture_or_cancel(
    rx: oneshot::Receiver<Result<InteractiveDownloadCapture, HosterError>>,
    cancel_flag: Option<Arc<AtomicBool>>,
) -> Result<InteractiveDownloadCapture, HosterError> {
    let timeout = tokio::time::sleep(MANUAL_VERIFICATION_TIMEOUT);
    tokio::pin!(timeout);

    let cancel_watcher = async {
        loop {
            if is_cancelled(&cancel_flag) {
                return;
            }
            tokio::time::sleep(CANCEL_POLL_INTERVAL).await;
        }
    };

    tokio::select! {
        res = rx => match res {
            Ok(capture_result) => capture_result,
            Err(_) => Err(HosterError::ResolutionFailed(
                "La ventana de verificación manual se cerró inesperadamente.".into(),
            )),
        },
        _ = cancel_watcher => Err(HosterError::ResolutionFailed(
            "Descarga cancelada por el usuario.".into(),
        )),
        _ = &mut timeout => Err(HosterError::ResolutionFailed(
            "Tiempo de espera agotado esperando la verificación manual (5 min).".into(),
        )),
    }
}

/// Abre una ventana Webview visible en Tauri protegida por Brave Adblock para que
/// el usuario complete la verificación manualmente y devuelve la URL directa capturada.
pub async fn resolve_via_interactive_webview(
    app: &AppHandle,
    target_url: &str,
    cancel_flag: Option<Arc<AtomicBool>>,
    on_event: Option<CrawlerEventCallback>,
) -> Result<InteractiveDownloadCapture, HosterError> {
    if is_cancelled(&cancel_flag) {
        return Err(HosterError::ResolutionFailed(
            "Descarga cancelada por el usuario.".into(),
        ));
    }

    let parsed_url = Url::parse(target_url)
        .map_err(|_| HosterError::InvalidUrl(target_url.to_string()))?;
    if !matches!(parsed_url.scheme(), "http" | "https") || is_private_or_local_url(&parsed_url) {
        return Err(HosterError::InvalidUrl(target_url.to_string()));
    }

    if let Some(ref cb) = on_event {
        cb("crawler:manual_verification");
    }

    let engine = get_or_init_engine().await;
    let nav_policy = Arc::new(HosterNavigationPolicy::for_target_url(&parsed_url));
    let hardening_script = build_webview_hardening_script(nav_policy.allowed_root_domains());

    let label = format!("hoster-manual-{}", Uuid::new_v4().simple());
    let titlebar_token = Uuid::new_v4().simple().to_string();
    let host_label = parsed_url.host_str().unwrap_or("Hoster").to_string();
    let window_title = format!("SaveCloud — Completar descarga ({host_label})");
    let titlebar_script = build_titlebar_script(&host_label, &titlebar_token);

    let (tx, rx) = oneshot::channel::<Result<InteractiveDownloadCapture, HosterError>>();
    let sender: CaptureSender = Arc::new(Mutex::new(Some(tx)));

    let download_sender = Arc::clone(&sender);
    let close_sender = Arc::clone(&sender);
    let nav_policy_for_new_win = Arc::clone(&nav_policy);
    let nav_policy_for_nav = Arc::clone(&nav_policy);
    let nav_policy_for_dl = Arc::clone(&nav_policy);
    let engine_for_new_win = Arc::clone(&engine);
    let engine_for_nav = Arc::clone(&engine);
    let source_url_for_new_win = parsed_url.to_string();
    let source_url_for_nav = parsed_url.to_string();
    let app_for_new_win = app.clone();
    let label_for_new_win = label.clone();
    let app_for_nav = app.clone();
    let label_for_nav = label.clone();

    let blank_url = Url::parse("about:blank")
        .map_err(|_| HosterError::ResolutionFailed("Error interno creando about:blank".into()))?;

    // Crear primero sobre `about:blank` sin decoraciones nativas para usar la TitleBar
    // Neutral Carbon de SaveCloud, aislar cookies/storage en modo incógnito y enganchar
    // `WebResourceRequested` (Brave Adblock) ANTES de navegar al hoster.
    let window = WebviewWindowBuilder::new(app, &label, WebviewUrl::External(blank_url))
        .title(window_title)
        .decorations(false)
        .incognito(true)
        .inner_size(1024.0, 760.0)
        .min_inner_size(800.0, 620.0)
        .resizable(true)
        .center()
        .focused(true)
        .initialization_script(&hardening_script)
        .initialization_script(&titlebar_script)
        .on_new_window(move |url, _features| {
            // Si el hoster abre el enlace de descarga o el siguiente paso en nueva pestaña
            // (p. ej. target="_blank" o window.open hacia el mismo hoster/CDN permitido),
            // redirigir en la misma ventana para que `on_download` lo capture sin abrir popups.
            let blocked_by_adblock = should_block_network_request(
                &engine_for_new_win,
                url.as_str(),
                &source_url_for_new_win,
                "document",
            );
            if matches!(url.scheme(), "http" | "https")
                && !blocked_by_adblock
                && nav_policy_for_new_win.is_navigation_allowed(&url)
            {
                log::info!(
                    "[interactive_fallback] Enlace permitido en nueva ventana redirigido a la ventana actual: {}",
                    url
                );
                if let Some(w) = app_for_new_win.get_webview_window(&label_for_new_win) {
                    let _ = w.navigate(url);
                }
            } else {
                log::info!("[interactive_fallback] Popup bloqueado: {}", url);
            }
            NewWindowResponse::Deny
        })
        .on_navigation(move |nav_url| {
            if let Some(action) = parse_titlebar_action(nav_url, &titlebar_token) {
                if let Some(w) = app_for_nav.get_webview_window(&label_for_nav) {
                    handle_titlebar_action(&w, action);
                }
                return false;
            }
            let blocked_by_adblock = should_block_network_request(
                &engine_for_nav,
                nav_url.as_str(),
                &source_url_for_nav,
                "document",
            );
            let allowed = !blocked_by_adblock && nav_policy_for_nav.is_navigation_allowed(nav_url);
            if !allowed {
                log::info!(
                    "[interactive_fallback] Navegación externa bloqueada: {}",
                    nav_url
                );
            }
            allowed
        })
        .on_download(move |webview, event| {
            if let DownloadEvent::Requested { url, destination } = event {
                let file_name_hint = extract_file_name_hint(destination);

                if !nav_policy_for_dl.is_safe_download_capture(&url, file_name_hint.as_deref()) {
                    log::warn!(
                        "[interactive_fallback] Descarga sospechosa bloqueada: url={} hint={:?}",
                        url,
                        file_name_hint
                    );
                    return false;
                }

                if let Some(direct_url) = validate_captured_http_url(&url) {
                    log::info!(
                        "[interactive_fallback] Capturada descarga manual: url={} hint={:?}",
                        direct_url,
                        file_name_hint
                    );
                    send_once(
                        &download_sender,
                        Ok(InteractiveDownloadCapture {
                            url: direct_url,
                            file_name_hint,
                        }),
                    );
                    let _ = webview.window().close();
                    return false;
                }

                log::warn!(
                    "[interactive_fallback] Descarga ignorada por esquema no HTTP(S): url={} hint={:?}",
                    url,
                    file_name_hint
                );
            }
            false
        })
        .build()
        .map_err(|e| {
            HosterError::ResolutionFailed(format!(
                "No se pudo abrir la ventana de verificación manual: {e}"
            ))
        })?;

    attach_network_adblocker(
        &window,
        Arc::clone(&nav_policy),
        engine,
        parsed_url.to_string(),
    );

    window.navigate(parsed_url).map_err(|e| {
        HosterError::ResolutionFailed(format!(
            "No se pudo navegar al enlace del hoster en la ventana manual: {e}"
        ))
    })?;

    window.on_window_event(move |event| {
        if matches!(event, WindowEvent::Destroyed) {
            send_once(
                &close_sender,
                Err(HosterError::ResolutionFailed(
                    "Verificación manual cancelada: se cerró la ventana antes de iniciar la descarga."
                        .into(),
                )),
            );
        }
    });

    let _close_guard = WindowCloseGuard {
        app: app.clone(),
        label,
    };

    await_capture_or_cancel(rx, cancel_flag).await
}
