//! Políticas de seguridad y validación para el fallback interactivo en Webview.
//!
//! Mantiene funciones puras y testeables para:
//! - Lista blanca de navegación basada en el dominio del hoster + CDNs/mirrors seguros.
//! - Bloqueo de dominios publicitarios conocidos.
//! - Filtro de descargas peligrosas / adware (extensiones ejecutables de scripts o instaladores trampa).

use std::net::IpAddr;
use std::path::Path;

use tauri::Url;

/// Dominios conocidos de redes de anuncios / popunders bloqueados siempre.
const BLOCKED_AD_DOMAINS: &[&str] = &[
    "doubleclick.net",
    "googlesyndication.com",
    "googleadservices.com",
    "popads.net",
    "popcash.net",
    "propellerads.com",
    "exoclick.com",
    "hilltopads.net",
    "adsterra.com",
    "monetag.com",
    "clickadu.com",
    "adcash.com",
    "acscdn.com",
    "trafficjunky.com",
    "juicyads.com",
    "tsyndicate.com",
    "realsrv.com",
    "magsrv.com",
    "highperformanceformat.com",
    "profitablegate.com",
    "effectivegatecpm.com",
    "topcreativeformat.com",
    "adskeeper.com",
    "mgid.com",
    "taboola.com",
    "outbrain.com",
    "bet365.",
    "1xbet.",
    "i4k4ifly.store",
];

/// Infraestructura legítima compartida (verificación humana y CDNs de descarga directa).
const SAFE_SHARED_ROOT_DOMAINS: &[&str] = &[
    "cloudflare.com",
    "cloudflarestorage.com",
    "hcaptcha.com",
    "recaptcha.net",
    "gstatic.com",
    "alcyone.so",
    "dlproxy.uk",
    "dlproxy.net",
    "b-cdn.net",
    "r2.dev",
    "backblazeb2.com",
    "wasabisys.com",
];

/// CDNs de librerías JS públicas permitidas para etiquetas `<script>` de terceros
/// (sin permitir navegación top-level hacia ellos; Brave Adblock sigue filtrando trackers).
const SAFE_THIRD_PARTY_SCRIPT_ROOTS: &[&str] = &[
    "jsdelivr.net",
    "unpkg.com",
    "jquery.com",
    "googleapis.com",
    "gstatic.com",
    "cloudflareinsights.com",
];

/// Grupos de mirrors legítimos conocidos de hosters soportados.
const HOSTER_MIRROR_GROUPS: &[&[&str]] = &[
    &["vikingfile.com", "vik1ngf1le.online", "vik1ngfile.site"],
    &["akirabox.to", "akirabox.com"],
    &["1fichier.com", "dlink.1fichier.com"],
];

/// Extensiones de archivos de juego/comprimidos legítimos permitidos incluso en nodos CDN con otro dominio.
const SAFE_ARCHIVE_EXTENSIONS: &[&str] = &[
    ".zip", ".rar", ".7z", ".tar", ".gz", ".xz", ".zst", ".iso", ".bin", ".nsp", ".xci", ".pkg",
    ".rom", ".chd",
];

/// Extensiones de scripts/instaladores frecuentemente usados por anuncios maliciosos o adware.
const DANGEROUS_DOWNLOAD_EXTENSIONS: &[&str] = &[
    ".msi", ".bat", ".cmd", ".vbs", ".vbe", ".ps1", ".scr", ".hta", ".lnk", ".wsf", ".wsh", ".js",
    ".jse", ".reg", ".pif", ".com", ".cpl", ".inf", ".jar", ".apk", ".dmg",
];

/// Subcadenas típicas de nombres de falsos descargadores / adware de anuncios.
const SUSPICIOUS_ADWARE_FILENAME_TOKENS: &[&str] = &[
    "operagx",
    "downloadmanager",
    "downloader_setup",
    "setup_downloader",
    "installmanager",
    "driverupdater",
    "pcbooster",
    "browser_setup",
];

/// Política de navegación y captura construida para una sesión específica de hoster.
#[derive(Debug, Clone)]
pub struct HosterNavigationPolicy {
    allowed_root_domains: Vec<String>,
}

impl HosterNavigationPolicy {
    /// Crea una política basada en la URL inicial del hoster.
    pub fn for_target_url(target_url: &Url) -> Self {
        let mut allowed = Vec::new();

        if let Some(host) = target_url.host_str() {
            let root = extract_registrable_domain(host);
            if !root.is_empty() {
                allowed.push(root.clone());
                for group in HOSTER_MIRROR_GROUPS {
                    if group.iter().any(|&m| m == root) {
                        for &mirror in *group {
                            if !allowed.iter().any(|d| d == mirror) {
                                allowed.push(mirror.to_string());
                            }
                        }
                    }
                }
            }
        }

        for &shared in SAFE_SHARED_ROOT_DOMAINS {
            if !allowed.iter().any(|d| d == shared) {
                allowed.push(shared.to_string());
            }
        }

        Self {
            allowed_root_domains: allowed,
        }
    }

    /// Dominios raíz permitidos para la página actual (usado también por el script anti-iframes).
    pub fn allowed_root_domains(&self) -> &[String] {
        &self.allowed_root_domains
    }

    /// Determina si una URL de `<script>` está permitida (mismo hoster, verificación humana o CDN JS confiable).
    pub fn is_script_allowed(&self, url: &Url) -> bool {
        if !matches!(url.scheme(), "http" | "https") {
            return false;
        }
        if is_private_or_local_url(url) || is_blocked_ad_url(url) {
            return false;
        }
        let Some(host) = url.host_str() else {
            return false;
        };
        let lower_host = host.to_ascii_lowercase();
        if self
            .allowed_root_domains
            .iter()
            .any(|root| host_matches_root(&lower_host, root))
        {
            return true;
        }
        SAFE_THIRD_PARTY_SCRIPT_ROOTS
            .iter()
            .any(|root| host_matches_root(&lower_host, root))
    }

    /// Comprueba si la URL pertenece al propio dominio del hoster (primer elemento de la lista blanca).
    pub fn is_first_party_host(&self, url: &Url) -> bool {
        let Some(primary_root) = self.allowed_root_domains.first() else {
            return false;
        };
        let Some(host) = url.host_str() else {
            return false;
        };
        host_matches_root(&host.to_ascii_lowercase(), primary_root)
    }

    /// Determina si se permite una navegación de marco principal dentro de la Webview.
    pub fn is_navigation_allowed(&self, url: &Url) -> bool {
        if url.scheme() == "about" {
            return true;
        }
        if !matches!(url.scheme(), "http" | "https") {
            return false;
        }
        if is_private_or_local_url(url) || is_blocked_ad_url(url) {
            return false;
        }

        let Some(host) = url.host_str() else {
            return false;
        };
        let lower_host = host.to_ascii_lowercase();

        if lower_host.contains("dlproxy") {
            return true;
        }

        if self
            .allowed_root_domains
            .iter()
            .any(|root| host_matches_root(&lower_host, root))
        {
            return true;
        }

        // Permitir redirección final directa a un archivo comprimido/imagen en un nodo CDN del hoster,
        // o a un endpoint firmado de descarga CDN (`/download/...`, `/uploads/users/...`) que
        // entregue el nombre real vía `Content-Disposition` (p. ej. nodos rotativos como `dl.gsledge.xyz`),
        // siempre que no tenga extensión peligrosa ni pertenezca a un dominio publicitario/privado.
        let lower_path = url.path().to_ascii_lowercase();
        if DANGEROUS_DOWNLOAD_EXTENSIONS
            .iter()
            .any(|ext| lower_path.ends_with(ext))
        {
            return false;
        }
        if SAFE_ARCHIVE_EXTENSIONS
            .iter()
            .any(|ext| lower_path.ends_with(ext))
        {
            return true;
        }

        let is_signed_cdn_download_path =
            (lower_path.starts_with("/download/") && lower_path.len() > "/download/".len() + 8)
                || lower_path.starts_with("/uploads/users/");
        is_signed_cdn_download_path
    }

    /// Valida que la descarga capturada en `on_download` sea segura y no adware/malware de un anuncio.
    pub fn is_safe_download_capture(&self, url: &Url, file_name_hint: Option<&str>) -> bool {
        if !matches!(url.scheme(), "http" | "https") {
            return false;
        }
        if is_private_or_local_url(url) || is_blocked_ad_url(url) {
            return false;
        }

        let candidate_name = file_name_hint
            .map(|s| s.to_ascii_lowercase())
            .or_else(|| {
                url.path_segments()
                    .and_then(|mut s| s.next_back())
                    .map(|s| s.to_ascii_lowercase())
            })
            .unwrap_or_default();

        if !candidate_name.is_empty() {
            if DANGEROUS_DOWNLOAD_EXTENSIONS
                .iter()
                .any(|ext| candidate_name.ends_with(ext))
            {
                return false;
            }
            if SUSPICIOUS_ADWARE_FILENAME_TOKENS
                .iter()
                .any(|tok| candidate_name.contains(tok))
            {
                return false;
            }
        }

        true
    }
}

/// Extrae el dominio raíz registrable aproximado (eTLD+1) en minúsculas.
pub fn extract_registrable_domain(host: &str) -> String {
    let clean = host.trim().trim_end_matches('.').to_ascii_lowercase();
    let parts: Vec<&str> = clean.split('.').filter(|p| !p.is_empty()).collect();
    if parts.len() <= 2 {
        return parts.join(".");
    }
    let last = parts[parts.len() - 1];
    let second_last = parts[parts.len() - 2];
    if last.len() == 2 && matches!(second_last, "co" | "com" | "net" | "org" | "gov" | "edu") {
        parts[parts.len() - 3..].join(".")
    } else {
        parts[parts.len() - 2..].join(".")
    }
}

/// Comprueba si `lower_host` coincide exactamente con `root` o es un subdominio suyo (sin asignaciones en heap).
pub(crate) fn host_matches_root(lower_host: &str, root: &str) -> bool {
    if lower_host == root {
        return true;
    }
    lower_host.len() > root.len()
        && lower_host.ends_with(root)
        && lower_host.as_bytes()[lower_host.len() - root.len() - 1] == b'.'
}

/// Rechaza hosts locales, loopback, redes privadas RFC1918/ULA y metadatos cloud (anti-SSRF).
pub fn is_private_or_local_url(url: &Url) -> bool {
    let Some(host) = url.host_str() else {
        return true;
    };
    let clean = host
        .trim_start_matches('[')
        .trim_end_matches(']')
        .trim_end_matches('.')
        .to_ascii_lowercase();

    if clean.is_empty()
        || clean == "localhost"
        || clean.ends_with(".localhost")
        || clean.ends_with(".local")
        || clean.ends_with(".internal")
    {
        return true;
    }

    if let Ok(ip) = clean.parse::<IpAddr>() {
        return match ip {
            IpAddr::V4(v4) => {
                v4.is_loopback()
                    || v4.is_private()
                    || v4.is_link_local()
                    || v4.is_unspecified()
                    || v4.is_broadcast()
                    || v4.is_multicast()
            }
            IpAddr::V6(v6) => {
                v6.is_loopback()
                    || v6.is_unspecified()
                    || v6.is_multicast()
                    || (v6.segments()[0] & 0xfe00) == 0xfc00
                    || (v6.segments()[0] & 0xffc0) == 0xfe80
            }
        };
    }

    false
}

/// Devuelve `true` si la URL pertenece a una red de anuncios bloqueada.
pub fn is_blocked_ad_url(url: &Url) -> bool {
    let Some(host) = url.host_str() else {
        return false;
    };
    let lower = host.to_ascii_lowercase();
    BLOCKED_AD_DOMAINS.iter().any(|domain| lower.contains(domain))
}

/// Extrae un nombre de archivo sugerido seguro (sin traversal ni nombres reservados de Windows).
pub fn extract_file_name_hint(destination: &Path) -> Option<String> {
    let raw = destination.file_name()?.to_str()?.trim();
    if raw.is_empty()
        || raw == "."
        || raw == ".."
        || raw.contains('/')
        || raw.contains('\\')
        || raw.chars().any(|c| c.is_control())
    {
        return None;
    }
    let stem_upper = raw
        .split('.')
        .next()
        .unwrap_or("")
        .to_ascii_uppercase();
    if matches!(
        stem_upper.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    ) {
        return None;
    }
    Some(raw.to_string())
}

/// Valida que la URL capturada sea HTTP/HTTPS antes de entregarla al descargador.
pub fn validate_captured_http_url(url: &Url) -> Option<String> {
    match url.scheme() {
        "http" | "https" => Some(url.to_string()),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn allowlist_permits_hoster_subdomains_and_cloudflare_but_blocks_unknown_domains() {
        let target = Url::parse("https://datanodes.to/ozoek8861fxx").ok();
        let policy = HosterNavigationPolicy::for_target_url(target.as_ref().unwrap_or_else(|| unreachable!()));

        let same_host = Url::parse("https://cdn1.datanodes.to/download?f=123").ok();
        assert!(same_host.as_ref().is_some_and(|u| policy.is_navigation_allowed(u)));

        let turnstile = Url::parse("https://challenges.cloudflare.com/cdn-cgi/challenge").ok();
        assert!(turnstile.as_ref().is_some_and(|u| policy.is_navigation_allowed(u)));

        let rotating_ad = Url::parse("https://random-ad-99123.xyz/fake-download").ok();
        assert!(!rotating_ad.as_ref().is_some_and(|u| policy.is_navigation_allowed(u)));
    }

    #[test]
    fn allowlist_permits_known_vikingfile_mirrors() {
        let target = Url::parse("https://vikingfile.com/f/3bphtJ4dyo").ok();
        let policy = HosterNavigationPolicy::for_target_url(target.as_ref().unwrap_or_else(|| unreachable!()));

        let mirror = Url::parse("https://vik1ngf1le.online/f/3bphtJ4dyo").ok();
        assert!(mirror.as_ref().is_some_and(|u| policy.is_navigation_allowed(u)));
    }

    #[test]
    fn safe_download_capture_rejects_adware_and_script_extensions() {
        let target = Url::parse("https://datanodes.to/abc").ok();
        let policy = HosterNavigationPolicy::for_target_url(target.as_ref().unwrap_or_else(|| unreachable!()));

        let game_rar = Url::parse("https://node5.datanodes.to/d/GamePack.rar").ok();
        assert!(game_rar
            .as_ref()
            .is_some_and(|u| policy.is_safe_download_capture(u, Some("GamePack.rar"))));

        let fake_msi = Url::parse("https://node5.datanodes.to/d/Installer.msi").ok();
        assert!(!fake_msi
            .as_ref()
            .is_some_and(|u| policy.is_safe_download_capture(u, Some("Installer.msi"))));

        let adware_exe = Url::parse("https://cdn.example.com/OperaGXSetup.exe").ok();
        assert!(!adware_exe
            .as_ref()
            .is_some_and(|u| policy.is_safe_download_capture(u, Some("OperaGXSetup.exe"))));
    }

    #[test]
    fn extract_file_name_hint_handles_valid_and_empty_paths() {
        assert_eq!(
            extract_file_name_hint(&PathBuf::from("C:/Downloads/GameSetup.rar")),
            Some("GameSetup.rar".to_string())
        );
        assert_eq!(extract_file_name_hint(&PathBuf::from("")), None);
    }

    #[test]
    fn validate_captured_http_url_accepts_https_and_rejects_blob() {
        let valid = Url::parse("https://cdn.example.com/files/game.zip").ok();
        assert_eq!(
            valid.as_ref().and_then(validate_captured_http_url),
            Some("https://cdn.example.com/files/game.zip".to_string())
        );

        let invalid = Url::parse("blob:https://example.com/1234").ok();
        assert_eq!(invalid.as_ref().and_then(validate_captured_http_url), None);
    }

    #[test]
    fn ssrf_and_reserved_filenames_are_rejected() {
        let target = Url::parse("https://datanodes.to/abc").ok();
        let policy = HosterNavigationPolicy::for_target_url(target.as_ref().unwrap_or_else(|| unreachable!()));

        let local_zip = Url::parse("http://127.0.0.1:58555/game.zip").ok();
        assert!(!local_zip.as_ref().is_some_and(|u| policy.is_navigation_allowed(u)));
        assert!(!local_zip
            .as_ref()
            .is_some_and(|u| policy.is_safe_download_capture(u, Some("game.zip"))));

        let metadata = Url::parse("http://169.254.169.254/latest/meta-data/").ok();
        assert!(!metadata.as_ref().is_some_and(|u| policy.is_navigation_allowed(u)));

        assert_eq!(extract_file_name_hint(&PathBuf::from("C:/tmp/CON.rar")), None);
        assert_eq!(extract_file_name_hint(&PathBuf::from("..")), None);
    }

    #[test]
    fn script_allowlist_permits_trusted_cdns_and_blocks_ad_networks() {
        let target = Url::parse("https://datanodes.to/aep433smy891").ok();
        let policy = HosterNavigationPolicy::for_target_url(target.as_ref().unwrap_or_else(|| unreachable!()));

        let jsdelivr = Url::parse("https://cdn.jsdelivr.net/npm/alpinejs@3/dist/cdn.min.js").ok();
        assert!(jsdelivr.as_ref().is_some_and(|u| policy.is_script_allowed(u)));
        assert!(!jsdelivr.as_ref().is_some_and(|u| policy.is_navigation_allowed(u)));

        let first_party = Url::parse("https://static.datanodes.to/app.css").ok();
        assert!(first_party.as_ref().is_some_and(|u| policy.is_first_party_host(u)));

        let unknown_ad = Url::parse("https://dvwztnx4ab3fl.cloudfront.net/?tzwvd=1728256").ok();
        assert!(!unknown_ad.as_ref().is_some_and(|u| policy.is_script_allowed(u)));
        assert!(!unknown_ad.as_ref().is_some_and(|u| policy.is_first_party_host(u)));
    }

    #[test]
    fn rotated_cdn_download_paths_are_allowed_unless_dangerous_or_ad_domain() {
        let target = Url::parse("https://akirabox.com/Z9dzBKqQlGk1/file").ok();
        let policy = HosterNavigationPolicy::for_target_url(target.as_ref().unwrap_or_else(|| unreachable!()));

        let rotated_cdn = Url::parse("https://dl.gsledge.xyz/download/ag1.eyJjIjoiTV9EMnY1In0.sig").ok();
        assert!(rotated_cdn.as_ref().is_some_and(|u| policy.is_navigation_allowed(u)));

        let dangerous_dl = Url::parse("https://dl.gsledge.xyz/download/FakeInstaller.msi").ok();
        assert!(!dangerous_dl.as_ref().is_some_and(|u| policy.is_navigation_allowed(u)));

        let fake_ad_popup = Url::parse("https://file-link-jm0pn.i4k4ifly.store/F9zp2cAK/qo6lh2").ok();
        assert!(!fake_ad_popup.as_ref().is_some_and(|u| policy.is_navigation_allowed(u)));
    }
}
