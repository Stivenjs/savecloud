//! Motor oficial de Brave Adblock (`adblock-rust`) con EasyList y EasyPrivacy.
//!
//! Descarga y cachea EasyList + EasyPrivacy en disco (`%APPDATA%/SaveCloud/data/cache/`)
//! con un TTL de 7 días, combinándolas con reglas base integradas para garantizar
//! bloqueo inmediato incluso sin caché previa o sin conexión a los mirrors de listas.

use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, SystemTime};

use adblock::engine::Engine;
use adblock::request::Request;
use tokio::sync::OnceCell;

use super::policy::host_matches_root;

/// Listas oficiales de filtros compatibles con Adblock Plus / Brave Shields.
const FILTER_LIST_URLS: &[&str] = &[
    "https://easylist.to/easylist/easylist.txt",
    "https://easylist.to/easylist/easyprivacy.txt",
];

const CACHE_FILE_NAME: &str = "brave_adblock_lists.txt";
const CACHE_TTL: Duration = Duration::from_secs(7 * 24 * 60 * 60);
const LIST_FETCH_TIMEOUT: Duration = Duration::from_secs(8);
const MAX_FILTER_LIST_BYTES: usize = 10 * 1024 * 1024; // 10 MB por lista (protección DoS)

/// Reglas base integradas para redes de popunders, banners falsos de VPN y malware en hosters.
const BASELINE_RULES: &str = r#"
||doubleclick.net^
||googlesyndication.com^
||googleadservices.com^
||popads.net^
||popcash.net^
||propellerads.com^
||exoclick.com^
||hilltopads.net^
||adsterra.com^
||monetag.com^
||clickadu.com^
||adcash.com^
||acscdn.com^
||trafficjunky.com^
||juicyads.com^
||tsyndicate.com^
||realsrv.com^
||magsrv.com^
||highperformanceformat.com^
||profitablegate.com^
||effectivegatecpm.com^
||topcreativeformat.com^
||adskeeper.com^
||mgid.com^
||taboola.com^
||outbrain.com^
||onclickalgo.com^
||alwingulla.com^
||otieu.com^
||i4k4ifly.store^
||whos.amung.us^
||histats.com^
"#;

/// Dominios de verificación humana que nunca deben bloquearse por el motor adblock.
const NEVER_BLOCK_HOSTS: &[&str] = &[
    "challenges.cloudflare.com",
    "cloudflare.com",
    "hcaptcha.com",
    "recaptcha.net",
];

static ENGINE_CELL: OnceCell<Arc<Engine>> = OnceCell::const_new();
static FALLBACK_ENGINE: OnceLock<Arc<Engine>> = OnceLock::new();

fn cache_file_path() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("SaveCloud")
        .join("data")
        .join("cache")
        .join(CACHE_FILE_NAME)
}

fn is_cache_fresh(path: &Path) -> bool {
    let Ok(meta) = std::fs::metadata(path) else {
        return false;
    };
    let Ok(modified) = meta.modified() else {
        return false;
    };
    let Ok(elapsed) = SystemTime::now().duration_since(modified) else {
        return false;
    };
    elapsed < CACHE_TTL && meta.len() > 1024
}

async fn download_filter_lists() -> Option<String> {
    let client = reqwest::Client::builder()
        .timeout(LIST_FETCH_TIMEOUT)
        .user_agent("SaveCloud-Desktop/1.0")
        .build()
        .ok()?;

    let mut combined = String::with_capacity(2 * 1024 * 1024);
    let mut fetched_any = false;

    for &url in FILTER_LIST_URLS {
        match client.get(url).send().await {
            Ok(resp) if resp.status().is_success() => {
                if resp
                    .content_length()
                    .is_some_and(|len| len as usize > MAX_FILTER_LIST_BYTES)
                {
                    log::warn!("[adblock] Lista excede límite de tamaño: {}", url);
                    continue;
                }
                if let Ok(text) = resp.text().await {
                    if text.len() > 1024 && text.len() <= MAX_FILTER_LIST_BYTES {
                        combined.push_str(&text);
                        combined.push('\n');
                        fetched_any = true;
                        log::info!("[adblock] Descargada lista de filtros: {} ({} bytes)", url, text.len());
                    }
                }
            }
            Ok(resp) => {
                log::warn!("[adblock] Error HTTP {} descargando {}", resp.status(), url);
            }
            Err(e) => {
                log::warn!("[adblock] No se pudo descargar {}: {}", url, e);
            }
        }
    }

    fetched_any.then_some(combined)
}

fn build_engine_from_rules(extra_rules: Option<&str>) -> Arc<Engine> {
    let mut combined = String::with_capacity(
        BASELINE_RULES.len() + extra_rules.map_or(0, str::len) + 2,
    );
    combined.push_str(BASELINE_RULES);
    if let Some(rules) = extra_rules {
        combined.push('\n');
        combined.push_str(rules);
    }

    Arc::new(Engine::new_with_list_text(combined))
}

/// Obtiene o inicializa de forma asíncrona el motor global de Brave Adblock con EasyList + EasyPrivacy.
pub async fn get_or_init_engine() -> Arc<Engine> {
    ENGINE_CELL
        .get_or_init(|| async {
            let path = cache_file_path();
            let cached_rules = if is_cache_fresh(&path) {
                tokio::fs::read_to_string(&path).await.ok()
            } else {
                match download_filter_lists().await {
                    Some(downloaded) => {
                        if let Some(parent) = path.parent() {
                            let _ = tokio::fs::create_dir_all(parent).await;
                        }
                        let _ = tokio::fs::write(&path, &downloaded).await;
                        Some(downloaded)
                    }
                    None => tokio::fs::read_to_string(&path).await.ok(),
                }
            };

            // Compilar el motor en un hilo bloqueante para no frenar el runtime Tokio.
            tokio::task::spawn_blocking(move || build_engine_from_rules(cached_rules.as_deref()))
                .await
                .unwrap_or_else(|_| {
                    Arc::clone(
                        FALLBACK_ENGINE
                            .get_or_init(|| build_engine_from_rules(None)),
                    )
                })
        })
        .await
        .clone()
}

/// Evalúa si una petición de red debe ser bloqueada por el motor Brave Adblock.
pub fn should_block_network_request(
    engine: &Engine,
    request_url: &str,
    source_url: &str,
    resource_type: &str,
) -> bool {
    if let Ok(parsed) = tauri::Url::parse(request_url) {
        if let Some(host) = parsed.host_str() {
            let lower = host.to_ascii_lowercase();
            if NEVER_BLOCK_HOSTS
                .iter()
                .any(|&safe| host_matches_root(&lower, safe))
            {
                return false;
            }
        }
    }

    let Ok(req) = Request::new(request_url, source_url, resource_type, "GET") else {
        return false;
    };

    engine.check_network_request(&req).should_block()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn baseline_engine_blocks_known_ad_script_and_allows_cloudflare() {
        let engine = build_engine_from_rules(None);

        assert!(should_block_network_request(
            &engine,
            "https://cdn.popads.net/pop.js",
            "https://datanodes.to/ozoek8861fxx",
            "script"
        ));

        assert!(!should_block_network_request(
            &engine,
            "https://challenges.cloudflare.com/turnstile/v0/api.js",
            "https://datanodes.to/ozoek8861fxx",
            "script"
        ));
    }
}
