//! Utilidades para expandir rutas y listar archivos.

use regex::Regex;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;
use std::time::UNIX_EPOCH;

static ENV_VAR_REGEX: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"%([^%]+)%").unwrap());

/// Expande %VAR% y ~ en rutas.
pub fn expand_path(raw: &str) -> Option<String> {
    let mut result = raw.to_string();

    for cap in ENV_VAR_REGEX.captures_iter(raw) {
        if let Some(var) = cap.get(1) {
            let var_str = var.as_str();
            if let Ok(val) = std::env::var(var_str) {
                result = result.replace(&format!("%{}%", var_str), &val);
            }
        }
    }

    if result.starts_with('~') {
        let home = std::env::var("USERPROFILE")
            .or_else(|_| std::env::var("HOME"))
            .unwrap_or_default();

        if !home.is_empty() {
            let rest = result.trim_start_matches('~').trim_start_matches('/');
            result = if rest.is_empty() {
                home
            } else {
                format!("{}/{}", home.trim_end_matches(['/', '\\']), rest)
            };
        }
    }

    if result.is_empty() {
        None
    } else {
        Some(result)
    }
}

/// Segmento válido como prefijo de clave en almacenamiento de objetos (sin `/`).
fn sanitize_cloud_path_segment(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' | '\0' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    let t = cleaned.trim().trim_matches('.').to_string();
    if t.is_empty() {
        "root".into()
    } else {
        t
    }
}

/// Carpetilla “visible” configurada por el usuario: último componente de la ruta (archivo o directorio).
fn sync_leaf_name_for_game_path(raw: &str, root_index: usize) -> String {
    let fallback = format!("root{}", root_index + 1);
    let Some(expanded_str) = expand_path(raw.trim()) else {
        return sanitize_cloud_path_segment(&fallback);
    };
    let pb = PathBuf::from(&expanded_str);
    let Some(fname) = pb.file_name() else {
        return sanitize_cloud_path_segment(&fallback);
    };
    let raw_name = fname.to_string_lossy();
    let trimmed = raw_name.trim();
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        return sanitize_cloud_path_segment(&fallback);
    }
    sanitize_cloud_path_segment(trimmed)
}

/// Prefijos remotos únicos (`nombre/`) por cada ruta cuando el juego tiene varias bases.
///
/// Prioriza el **nombre real** de la carpeta (último segmento tras expandir). Si dos rutas comparten nombre
/// sanitizado, la segunda usa `nombre-2`, la tercera `nombre-3`, etc.
pub fn compute_sync_multi_root_prefixes(paths: &[String]) -> Vec<String> {
    if paths.len() <= 1 {
        return Vec::new();
    }

    let sanitized: Vec<String> = paths
        .iter()
        .enumerate()
        .map(|(i, p)| sync_leaf_name_for_game_path(p, i))
        .collect();

    let mut tally: HashMap<String, usize> = HashMap::new();
    let mut out = Vec::with_capacity(paths.len());
    for label in sanitized {
        let n = tally.entry(label.clone()).or_insert(0);
        let segment = if *n == 0 {
            label.clone()
        } else {
            format!("{}-{}", label, *n + 1)
        };
        *n += 1;
        out.push(format!("{}/", segment.replace(['/', '\\'], "_")));
    }
    out
}

/// Prefijos más largos primero por si un nombre es prefijo del otro.
fn longest_prefix_match<'a>(rf: &'a str, prefs: &[(usize, String)]) -> Option<(usize, &'a str)> {
    let mut best: Option<(usize, &'a str, usize)> = None;
    for &(idx, ref pref) in prefs {
        if rf.starts_with(pref.as_str()) {
            let len = pref.len();
            if best.is_none_or(|(_, _, l)| len > l) {
                best = Some((idx, &rf[len..], len));
            }
        }
    }
    best.map(|(i, tail, _)| (i, tail))
}

fn join_logical_base(base_norm: &Path, tail: &str) -> Option<PathBuf> {
    if tail.contains('\0') {
        return None;
    }
    let tail = tail.trim_matches(['/', '\\']);
    let mut pb = base_norm.to_path_buf();
    if tail.is_empty() {
        return Some(pb);
    }
    for seg in tail.split(['/', '\\']).filter(|s| !s.is_empty()) {
        if seg == "." || seg == ".." || seg.contains(':') {
            return None;
        }
        let mut comps = Path::new(seg).components();
        match (comps.next(), comps.next()) {
            (Some(std::path::Component::Normal(_)), None) => pb.push(seg),
            _ => return None,
        }
    }
    if !pb.starts_with(base_norm) {
        return None;
    }
    Some(pb)
}

#[derive(Clone, Debug)]
struct MultiRootResolverState {
    bases: Vec<Option<PathBuf>>,
    keyed_prefixes: Vec<(usize, String)>,
}

#[derive(Clone, Debug)]
pub struct CloudSavePathResolver {
    single_base: Option<PathBuf>,
    multi: Option<MultiRootResolverState>,
}

impl CloudSavePathResolver {
    pub fn new(game_paths: &[String]) -> Self {
        if game_paths.len() <= 1 {
            let single_base = game_paths
                .first()
                .and_then(|p| expand_path(p.trim()))
                .map(PathBuf::from);
            Self {
                single_base,
                multi: None,
            }
        } else {
            let bases: Vec<Option<PathBuf>> = game_paths
                .iter()
                .map(|p| expand_path(p.trim()).map(PathBuf::from))
                .collect();
            let mut keyed: Vec<(usize, String)> = Vec::new();
            let folder_prefs = compute_sync_multi_root_prefixes(game_paths);
            for (i, p) in folder_prefs.into_iter().enumerate() {
                keyed.push((i, p));
            }
            for i in 0..game_paths.len() {
                keyed.push((i, format!("sync-root-{}/", i)));
            }
            Self {
                single_base: None,
                multi: Some(MultiRootResolverState {
                    bases,
                    keyed_prefixes: keyed,
                }),
            }
        }
    }

    pub fn resolve(&self, remote_filename: &str) -> Option<PathBuf> {
        let rf = remote_filename.trim().trim_start_matches(['/', '\\']);
        if rf.is_empty() {
            return None;
        }

        if let Some(ref base) = self.single_base {
            let clean_rf = rf.strip_prefix("sync-root-0/").unwrap_or(rf);
            return join_logical_base(base, clean_rf);
        }

        if let Some(ref multi) = self.multi {
            let (idx, tail) = match longest_prefix_match(rf, &multi.keyed_prefixes) {
                Some((i, tail)) => (i, tail),
                None => (0usize, rf),
            };
            let base = multi.bases.get(idx).and_then(|b| b.as_ref())?;
            return join_logical_base(base, tail);
        }

        None
    }
}

/// Resuelve la ruta absoluta local donde debe escribirse un objeto listado como `remote_filename`
/// (`filename` desde la API, normalmente después de `{user}/{gameId}/`).
///
/// Una sola ruta: igual que antes (`base / remote`).
/// Varias rutas: prefijos por nombre de carpeta [`compute_sync_multi_root_prefixes`], más legado `sync-root-{i}/`.
/// Sin prefijo reconocido y varias rutas: plano sobre `paths[0]` (datos muy antiguos).
pub fn sync_abs_path_for_cloud_save(
    game_paths: &[String],
    remote_filename: &str,
) -> Option<PathBuf> {
    CloudSavePathResolver::new(game_paths).resolve(remote_filename)
}

/// Elige las raíces de destino para descargar guardados, usando una carpeta
/// puntual si el usuario la seleccionó o las rutas del juego en caso contrario.
pub fn resolve_cloud_download_roots(
    game_paths: &[String],
    destination_path: Option<&str>,
) -> Result<Vec<String>, String> {
    if let Some(raw_path) = destination_path
        .map(str::trim)
        .filter(|path| !path.is_empty())
    {
        let path = PathBuf::from(raw_path);
        if !path.is_absolute() {
            return Err("La carpeta de destino debe ser una ruta absoluta".to_string());
        }

        let canonical_path = fs::canonicalize(&path)
            .map_err(|error| format!("No se pudo abrir la carpeta de destino: {}", error))?;
        if !canonical_path.is_dir() {
            return Err("La ruta de destino seleccionada no es una carpeta".to_string());
        }

        return Ok(vec![canonical_path.to_string_lossy().into_owned()]);
    }

    if game_paths.is_empty() {
        return Err("El juego no tiene rutas de guardado configuradas".to_string());
    }

    Ok(game_paths.to_vec())
}

pub fn collect_files_with_mtime(
    dir: &Path,
    base: &Path,
    out: &mut Vec<(PathBuf, String, std::time::SystemTime, u64)>,
) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };

    for e in entries.flatten() {
        if e.file_name().to_str().is_some_and(|s| s.starts_with('.')) {
            continue;
        }

        let Ok(file_type) = e.file_type() else {
            continue;
        };

        let full = e.path();

        if file_type.is_dir() {
            collect_files_with_mtime(&full, base, out);
        } else if file_type.is_file() {
            let Ok(meta) = e.metadata() else {
                continue;
            };
            if let Ok(rel) = full.strip_prefix(base) {
                let rel_str = rel.to_string_lossy().replace('\\', "/");
                let mtime = meta.modified().unwrap_or(UNIX_EPOCH);
                out.push((full, rel_str, mtime, meta.len()));
            }
        }
    }
}

pub fn list_all_files_with_mtime(
    paths: &[String],
) -> Vec<(String, String, std::time::SystemTime, u64)> {
    let mut seen = std::collections::HashSet::new();
    let mut results = Vec::new();
    let folder_prefixes = compute_sync_multi_root_prefixes(paths);

    for (root_idx, raw) in paths.iter().enumerate() {
        let prefix = folder_prefixes.get(root_idx).cloned().unwrap_or_default();

        let Some(expanded_str) = expand_path(raw.trim()) else {
            continue;
        };
        let expanded = PathBuf::from(expanded_str);

        let Ok(meta) = fs::metadata(&expanded) else {
            continue;
        };

        if meta.is_file() {
            let abs = expanded.to_string_lossy().to_string();
            if seen.insert(abs.clone()) {
                let name = expanded
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or_default()
                    .to_string();
                let rel = format!("{prefix}{name}");
                let mtime = meta.modified().unwrap_or(UNIX_EPOCH);
                results.push((abs, rel, mtime, meta.len()));
            }
        } else if meta.is_dir() {
            let mut files = Vec::new();
            collect_files_with_mtime(&expanded, &expanded, &mut files);

            for (abs_path, rel, mtime, size) in files {
                let abs = abs_path.to_string_lossy().to_string();
                if seen.insert(abs.clone()) {
                    let rel = format!("{prefix}{rel}");
                    results.push((abs, rel, mtime, size));
                }
            }
        }
    }

    results
}

/// Retorna tan pronto como un archivo satisface el `predicado`, sin recopilar el árbol completo.
pub fn any_file_with_mtime(
    paths: &[String],
    mut predicate: impl FnMut(&str, std::time::SystemTime, u64) -> bool,
) -> bool {
    let mut seen = std::collections::HashSet::new();
    let folder_prefixes = compute_sync_multi_root_prefixes(paths);

    for (root_idx, raw) in paths.iter().enumerate() {
        let prefix = folder_prefixes.get(root_idx).cloned().unwrap_or_default();
        let Some(expanded_str) = expand_path(raw.trim()) else {
            continue;
        };
        let expanded = PathBuf::from(expanded_str);
        let Ok(meta) = fs::metadata(&expanded) else {
            continue;
        };

        if meta.is_file() {
            let abs = expanded.to_string_lossy().to_string();
            if seen.insert(abs) {
                let name = expanded
                    .file_name()
                    .and_then(|name| name.to_str())
                    .unwrap_or_default();
                let rel = format!("{prefix}{name}");
                let modified = meta.modified().unwrap_or(UNIX_EPOCH);
                if predicate(&rel, modified, meta.len()) {
                    return true;
                }
            }
        } else if meta.is_dir()
            && any_file_in_directory_with_mtime(
                &expanded,
                &expanded,
                &prefix,
                &mut seen,
                &mut predicate,
            )
        {
            return true;
        }
    }

    false
}

fn any_file_in_directory_with_mtime(
    dir: &Path,
    base: &Path,
    prefix: &str,
    seen: &mut std::collections::HashSet<String>,
    predicate: &mut impl FnMut(&str, std::time::SystemTime, u64) -> bool,
) -> bool {
    let Ok(entries) = fs::read_dir(dir) else {
        return false;
    };

    for entry in entries.flatten() {
        if entry
            .file_name()
            .to_str()
            .is_some_and(|name| name.starts_with('.'))
        {
            continue;
        }
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        let full = entry.path();

        if file_type.is_dir() {
            if any_file_in_directory_with_mtime(&full, base, prefix, seen, predicate) {
                return true;
            }
        } else if file_type.is_file() {
            let abs = full.to_string_lossy().to_string();
            if !seen.insert(abs) {
                continue;
            }
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let Ok(relative) = full.strip_prefix(base) else {
                continue;
            };
            let relative = format!("{prefix}{}", relative.to_string_lossy().replace('\\', "/"));
            let modified = meta.modified().unwrap_or(UNIX_EPOCH);
            if predicate(&relative, modified, meta.len()) {
                return true;
            }
        }
    }

    false
}

pub fn list_all_files_from_paths(paths: &[String]) -> Vec<(String, String)> {
    list_all_files_with_mtime(paths)
        .into_iter()
        .map(|(a, r, _, _)| (a, r))
        .collect()
}
