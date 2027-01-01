//! Resolución de enlaces de hosters gratuitos

mod akirabox;
mod buzzheavier;
mod datanodes;
mod filekeeper;
mod fuckingfast;
mod gofile;
mod html_utils;
mod interactive_fallback;
mod mediafire;
mod onefichier;
mod pixeldrain;
mod rootz;
mod vikingfile;

pub mod error;

use std::borrow::Cow;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use reqwest::Client;
use tauri::AppHandle;

use crate::network::{get_hoster_download_client, DownloadProfile, ProfilePreset};

pub use error::HosterError;

/// Hosters que siempre requieren verificación interactiva cuando el POST/GET rápido falla,
/// evitando quemar ~60-90s en Scrapling antes de abrir la ventana visible de verificación manual.
fn requires_direct_interactive_fallback(uri: &str) -> bool {
    let Ok(parsed) = reqwest::Url::parse(uri) else {
        return false;
    };
    let host = normalized_host(&parsed);
    host == "datanodes.to" || host.ends_with(".datanodes.to")
}

/// Hosters cuyo resolver interno ya invoca a Scrapling cuando recibe `app: Some(...)`.
/// Evita ejecutar Scrapling una segunda vez en el fallback genérico si el resolver ya falló.
fn hoster_runs_scrapling_internally(uri: &str) -> bool {
    let Ok(parsed) = reqwest::Url::parse(uri) else {
        return false;
    };
    let host = normalized_host(&parsed);
    host.contains("gofile.io")
        || host.contains("1fichier.com")
        || host.contains("akirabox.com")
        || host.contains("akirabox.to")
        || host.contains("filekeeper.net")
        || host.contains("rootz.so")
        || buzzheavier::is_supported_domain(uri)
        || vikingfile::is_vikingfile_url(uri)
}

/// Tiempo durante el cual un hoster donde Scrapling falló salta directo a la ventana interactiva.
const SCRAPLING_FAILURE_COOLDOWN: Duration = Duration::from_secs(30 * 60);

static SCRAPLING_COOLDOWN: OnceLock<Mutex<HashMap<String, Instant>>> = OnceLock::new();

fn cooldown_key_for_uri(uri: &str) -> Option<String> {
    let parsed = reqwest::Url::parse(uri).ok()?;
    let host = parsed.host_str()?;
    let root = interactive_fallback::extract_registrable_domain(host);
    (!root.is_empty()).then_some(root)
}

fn is_scrapling_in_cooldown(uri: &str) -> bool {
    let Some(key) = cooldown_key_for_uri(uri) else {
        return false;
    };
    let map = SCRAPLING_COOLDOWN.get_or_init(|| Mutex::new(HashMap::new()));
    let Ok(mut guard) = map.lock() else {
        return false;
    };
    match guard.get(&key) {
        Some(&failed_at) if failed_at.elapsed() < SCRAPLING_FAILURE_COOLDOWN => true,
        Some(_) => {
            guard.remove(&key);
            false
        }
        None => false,
    }
}

fn record_scrapling_failure(uri: &str) {
    let Some(key) = cooldown_key_for_uri(uri) else {
        return;
    };
    let map = SCRAPLING_COOLDOWN.get_or_init(|| Mutex::new(HashMap::new()));
    if let Ok(mut guard) = map.lock() {
        guard.insert(key, Instant::now());
    }
}

fn clear_scrapling_cooldown(uri: &str) {
    let Some(key) = cooldown_key_for_uri(uri) else {
        return;
    };
    let map = SCRAPLING_COOLDOWN.get_or_init(|| Mutex::new(HashMap::new()));
    if let Ok(mut guard) = map.lock() {
        guard.remove(&key);
    }
}

/// Resultado de resolver una URI: URL efectiva y perfil para el GET de descarga.
pub struct ResolvedDownload<'a> {
    pub url: Cow<'a, str>,
    pub download_profile: DownloadProfile,
    /// Nombre de archivo sugerido por el hoster (extensión correcta).
    pub file_name_hint: Option<String>,
}

fn is_signed_cdn_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    lower.contains("cloudflarestorage.com")
        || lower.contains("alcyone.so")
        || lower.contains(".r2.cloudflarestorage.com")
}

fn normalized_host(url: &reqwest::Url) -> String {
    url.host_str()
        .unwrap_or("")
        .trim_start_matches("www.")
        .to_ascii_lowercase()
}

/// Resuelve la URL directa y el perfil de descarga usando el cliente compartido con cookie jar.
#[allow(dead_code)]
pub async fn resolve_download_url<'a>(
    app: Option<&AppHandle>,
    uri: &'a str,
    cancel_flag: Option<std::sync::Arc<std::sync::atomic::AtomicBool>>,
) -> Result<ResolvedDownload<'a>, HosterError> {
    let client = get_hoster_download_client();
    resolve_download_url_with_client(app, &client, uri, cancel_flag).await
}

/// Igual que [`resolve_download_url`] pero con un cliente explícito (misma sesión resolve + download).
pub async fn resolve_download_url_with_client<'a>(
    app: Option<&AppHandle>,
    client: &Client,
    uri: &'a str,
    cancel_flag: Option<std::sync::Arc<std::sync::atomic::AtomicBool>>,
) -> Result<ResolvedDownload<'a>, HosterError> {
    resolve_download_url_with_client_and_progress(app, client, uri, cancel_flag, None).await
}

/// Resuelve la URL de descarga emitiendo eventos de progreso detallados durante la resolución con Scrapling.
pub async fn resolve_download_url_with_client_and_progress<'a>(
    app: Option<&AppHandle>,
    client: &Client,
    uri: &'a str,
    cancel_flag: Option<std::sync::Arc<std::sync::atomic::AtomicBool>>,
    on_event: Option<crate::sources::commands::fetch::CrawlerEventCallback>,
) -> Result<ResolvedDownload<'a>, HosterError> {
    match resolve_hoster_url_internal(app, client, uri, cancel_flag.clone(), on_event.clone()).await
    {
        Ok(res) => Ok(res),
        Err(e) => {
            let user_cancelled = cancel_flag
                .as_ref()
                .is_some_and(|f| f.load(std::sync::atomic::Ordering::Relaxed));
            if user_cancelled {
                return Err(e);
            }

            if let Some(app) = app {
                let mut scrapling_cancelled = false;
                if requires_direct_interactive_fallback(uri) {
                    log::info!(
                        "Hoster {} requiere verificación interactiva tras fallo directo ({:?}). Abriendo ventana interactiva sin esperar a Scrapling.",
                        uri,
                        e
                    );
                } else if hoster_runs_scrapling_internally(uri) {
                    let err_text = e.to_string();
                    scrapling_cancelled = err_text.contains("stopped_by_user");
                    if !scrapling_cancelled {
                        record_scrapling_failure(uri);
                        log::info!(
                            "El resolver de {} ya intentó Scrapling internamente y falló ({:?}). Pasando directo a ventana interactiva sin repetir Scrapling.",
                            uri,
                            e
                        );
                    }
                } else if is_scrapling_in_cooldown(uri) {
                    log::info!(
                        "Scrapling en cooldown para {} (falló recientemente). Saltando directo a ventana interactiva.",
                        uri
                    );
                } else {
                    log::info!(
                        "Hoster resolution failed: {:?}. Attempting Scrapling fallback for: {}",
                        e,
                        uri
                    );
                    match crate::sources::commands::fetch::run_scrapling_fetch_with_progress(
                        app,
                        uri,
                        cancel_flag.clone(),
                        on_event.clone(),
                    ) {
                        Ok(stdout) => {
                            let trimmed = stdout.trim();
                            if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
                                clear_scrapling_cooldown(uri);
                                log::info!(
                                    "Scrapling successfully resolved download URL: {}",
                                    trimmed
                                );
                                return Ok(ResolvedDownload {
                                    url: Cow::Owned(trimmed.to_string()),
                                    download_profile: ProfilePreset::Passthrough.build(),
                                    file_name_hint: None,
                                });
                            }
                            record_scrapling_failure(uri);
                        }
                        Err(scrapling_err) => {
                            log::error!("Scrapling resolution failed: {}", scrapling_err);
                            scrapling_cancelled = scrapling_err.contains("stopped_by_user");
                            if !scrapling_cancelled {
                                record_scrapling_failure(uri);
                            }
                        }
                    }
                }

                let cancelled_after_scrapling = scrapling_cancelled
                    || cancel_flag
                        .as_ref()
                        .is_some_and(|f| f.load(std::sync::atomic::Ordering::Relaxed));

                if !cancelled_after_scrapling {
                    log::info!(
                        "Automatic resolution failed for {}. Opening interactive Webview fallback...",
                        uri
                    );
                    match interactive_fallback::resolve_via_interactive_webview(
                        app,
                        uri,
                        cancel_flag,
                        on_event,
                    )
                    .await
                    {
                        Ok(capture) => {
                            log::info!(
                                "Interactive Webview resolved download URL: {}",
                                capture.url
                            );
                            return Ok(ResolvedDownload {
                                url: Cow::Owned(capture.url),
                                download_profile: ProfilePreset::Passthrough.build(),
                                file_name_hint: capture.file_name_hint,
                            });
                        }
                        Err(manual_err) => {
                            log::warn!("Interactive Webview fallback failed: {:?}", manual_err);
                            return Err(manual_err);
                        }
                    }
                }
            }
            Err(e)
        }
    }
}

async fn resolve_hoster_url_internal<'a>(
    app: Option<&AppHandle>,
    client: &Client,
    uri: &'a str,
    cancel_flag: Option<std::sync::Arc<std::sync::atomic::AtomicBool>>,
    on_event: Option<crate::sources::commands::fetch::CrawlerEventCallback>,
) -> Result<ResolvedDownload<'a>, HosterError> {
    let parsed = reqwest::Url::parse(uri).map_err(|_| HosterError::InvalidUrl(uri.to_string()))?;
    let host = normalized_host(&parsed);

    if host.contains("gofile.io") {
        let (url, account_token) =
            gofile::resolve(app, client, uri, cancel_flag.clone(), on_event.clone()).await?;
        return Ok(ResolvedDownload {
            url: Cow::Owned(url),
            download_profile: ProfilePreset::GofileDownload { account_token }.build(),
            file_name_hint: None,
        });
    }

    if host.contains("1fichier.com") {
        let (url, page_url) =
            onefichier::resolve(app, client, uri, cancel_flag.clone(), on_event.clone()).await?;
        return Ok(ResolvedDownload {
            url: Cow::Owned(url),
            download_profile: ProfilePreset::BrowserSameOrigin { referer: page_url }.build(),
            file_name_hint: None,
        });
    }

    if host.contains("akirabox.com") || host.contains("akirabox.to") {
        let (url, page_url) =
            akirabox::resolve(app, client, uri, cancel_flag.clone(), on_event.clone()).await?;
        return Ok(ResolvedDownload {
            url: Cow::Owned(url),
            download_profile: ProfilePreset::BrowserSameOrigin {
                referer: if page_url.contains("akirabox.to") {
                    "https://akirabox.to/downloads".to_string()
                } else {
                    page_url
                },
            }
            .build(),
            file_name_hint: None,
        });
    }

    if host.contains("filekeeper.net") {
        let (url, page_url) =
            filekeeper::resolve(app, client, uri, cancel_flag.clone(), on_event.clone()).await?;
        let download_profile = if is_signed_cdn_url(&url)
            || !normalized_host(
                &reqwest::Url::parse(&url).map_err(|_| HosterError::InvalidUrl(url.clone()))?,
            )
            .contains("filekeeper.net")
        {
            ProfilePreset::Passthrough.build()
        } else {
            ProfilePreset::BrowserSameOrigin { referer: page_url }.build()
        };
        return Ok(ResolvedDownload {
            url: Cow::Owned(url),
            download_profile,
            file_name_hint: None,
        });
    }

    if host.contains("mediafire.com") {
        let (url, referer) = mediafire::resolve(client, uri).await?;
        return Ok(ResolvedDownload {
            url: Cow::Owned(url),
            download_profile: ProfilePreset::BrowserSameOrigin { referer }.build(),
            file_name_hint: None,
        });
    }

    if host.contains("pixeldrain.com") {
        let (url, referer) = pixeldrain::resolve(client, uri).await?;
        return Ok(ResolvedDownload {
            url: Cow::Owned(url),
            download_profile: ProfilePreset::BrowserSameOrigin { referer }.build(),
            file_name_hint: None,
        });
    }

    if host.contains("datanodes.to") {
        let url = datanodes::resolve(client, uri).await?;
        return Ok(ResolvedDownload {
            url: Cow::Owned(url),
            download_profile: ProfilePreset::DatanodesDownload.build(),
            file_name_hint: None,
        });
    }

    if buzzheavier::is_supported_domain(uri) {
        let (url, page_url) =
            buzzheavier::resolve(app, client, uri, cancel_flag.clone(), on_event.clone()).await?;
        return Ok(ResolvedDownload {
            url: Cow::Owned(url),
            download_profile: ProfilePreset::Downloader { referer: page_url }.build(),
            file_name_hint: None,
        });
    }

    if fuckingfast::is_supported_domain(uri) {
        let (url, page_url) = fuckingfast::resolve(client, uri).await?;
        return Ok(ResolvedDownload {
            url: Cow::Owned(url),
            download_profile: ProfilePreset::Downloader { referer: page_url }.build(),
            file_name_hint: None,
        });
    }

    if vikingfile::is_vikingfile_url(uri) {
        let (url, referer, name_hint) =
            vikingfile::resolve(app, client, uri, cancel_flag.clone(), on_event.clone()).await?;
        return Ok(ResolvedDownload {
            url: Cow::Owned(url),
            download_profile: ProfilePreset::Downloader { referer }.build(),
            file_name_hint: name_hint,
        });
    }

    if host.contains("rootz.so") {
        let (url, referer, file_name_hint) =
            rootz::resolve(app, client, uri, cancel_flag.clone(), on_event.clone()).await?;
        let download_profile = if is_signed_cdn_url(&url) {
            ProfilePreset::Passthrough.build()
        } else {
            ProfilePreset::BrowserSameOrigin { referer }.build()
        };
        return Ok(ResolvedDownload {
            url: Cow::Owned(url),
            download_profile,
            file_name_hint,
        });
    }

    Ok(ResolvedDownload {
        url: Cow::Borrowed(uri),
        download_profile: ProfilePreset::Passthrough.build(),
        file_name_hint: None,
    })
}

#[cfg(test)]
mod tests {
    use super::gofile::generate_website_token_at;
    use super::{hoster_runs_scrapling_internally, requires_direct_interactive_fallback};

    #[test]
    fn gofile_token_slotted() {
        let a = generate_website_token_at("tok", 5, "5d4f7g8sd45fsd");
        let b = generate_website_token_at("tok", 5, "5d4f7g8sd45fsd");
        assert_eq!(a, b);
        let c = generate_website_token_at("tok", 6, "5d4f7g8sd45fsd");
        assert_ne!(a, c);
    }

    #[test]
    fn datanodes_skips_scrapling_and_opens_interactive_fallback_directly() {
        assert!(requires_direct_interactive_fallback("https://datanodes.to/aep433smy891"));
        assert!(requires_direct_interactive_fallback("https://www.datanodes.to/download?f=123"));
        assert!(!requires_direct_interactive_fallback("https://mediafire.com/file/abc"));
    }

    #[test]
    fn internal_scrapling_hosters_are_detected_to_avoid_duplicate_runs() {
        assert!(hoster_runs_scrapling_internally("https://akirabox.com/Z9dzBKqQlGk1/file"));
        assert!(hoster_runs_scrapling_internally("https://gofile.io/d/AbCdEf"));
        assert!(hoster_runs_scrapling_internally("https://1fichier.com/?abc123"));
        assert!(!hoster_runs_scrapling_internally("https://www.mediafire.com/file/abc"));
    }
}
