//! Path, process, and disk-space safety guards for storage operations.
//!
//! All destructive or relocating filesystem operations pass through this module
//! to prevent moving system roots, traversing symlinks, overlapping source and
//! destination trees, or exhausting target disk space.

use std::fs;
use std::path::{Component, Path, PathBuf};
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

/// Windows reserved device names that cannot be used as file or folder names.
const WINDOWS_RESERVED_NAMES: &[&str] = &[
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// Strips the Windows extended-length prefix (`\\?\`) for clean comparison and display.
#[cfg(target_os = "windows")]
pub fn strip_extended_prefix(path: &Path) -> PathBuf {
    let raw = path.to_string_lossy();
    if let Some(stripped) = raw.strip_prefix(r"\\?\UNC\") {
        PathBuf::from(format!(r"\\{stripped}"))
    } else if let Some(stripped) = raw.strip_prefix(r"\\?\") {
        PathBuf::from(stripped)
    } else {
        path.to_path_buf()
    }
}

#[cfg(not(target_os = "windows"))]
pub fn strip_extended_prefix(path: &Path) -> PathBuf {
    path.to_path_buf()
}

/// Lexically resolves `.` and `..` components without requiring the path to exist.
pub fn normalize_lexical(path: &Path) -> PathBuf {
    let cleaned = strip_extended_prefix(path);
    let mut out = PathBuf::new();
    for comp in cleaned.components() {
        match comp {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

/// Canonicalizes `path` if it exists; otherwise canonicalizes the deepest existing
/// ancestor and appends the remaining lexical components.
pub fn normalize_for_comparison(path: &Path) -> PathBuf {
    if let Ok(canon) = fs::canonicalize(path) {
        return strip_extended_prefix(&canon);
    }

    let lexical = normalize_lexical(path);
    let mut tail: Vec<std::ffi::OsString> = Vec::new();
    let mut cursor = lexical.as_path();

    while let Some(parent) = cursor.parent() {
        if let Some(name) = cursor.file_name() {
            tail.push(name.to_os_string());
        }
        if let Ok(canon_parent) = fs::canonicalize(parent) {
            let mut resolved = strip_extended_prefix(&canon_parent);
            for part in tail.into_iter().rev() {
                resolved.push(part);
            }
            return resolved;
        }
        cursor = parent;
    }

    lexical
}

/// Produces a comparable string key (lowercase with `/` separators on Windows).
pub fn comparable_path_key(path: &Path) -> String {
    let normalized = normalize_for_comparison(path);
    let raw = normalized.to_string_lossy();
    #[cfg(target_os = "windows")]
    {
        raw.replace('\\', "/")
            .trim_end_matches('/')
            .to_ascii_lowercase()
    }
    #[cfg(not(target_os = "windows"))]
    {
        let trimmed = raw.trim_end_matches('/');
        if trimmed.is_empty() {
            "/".to_string()
        } else {
            trimmed.to_string()
        }
    }
}

/// Returns true if `child` is equal to or strictly inside `parent`.
pub fn is_same_or_descendant(child: &Path, parent: &Path) -> bool {
    let child_key = comparable_path_key(child);
    let parent_key = comparable_path_key(parent);

    if child_key == parent_key {
        return true;
    }
    if parent_key == "/" {
        return child_key.starts_with('/');
    }
    child_key
        .strip_prefix(&parent_key)
        .is_some_and(|rest| rest.starts_with('/'))
}

/// Counts `Component::Normal` segments in a normalized path.
pub fn normal_component_depth(path: &Path) -> usize {
    normalize_lexical(path)
        .components()
        .filter(|c| matches!(c, Component::Normal(_)))
        .count()
}

/// Checks whether a path is a forbidden system/critical root or too shallow to move.
pub fn check_not_forbidden_path(path: &Path) -> Result<(), String> {
    let normalized = normalize_for_comparison(path);
    let depth = normal_component_depth(&normalized);

    if depth < 2 {
        return Err(format!(
            "Path '{}' is too shallow (must be at least 2 folders deep from the drive root).",
            normalized.display()
        ));
    }

    let key = comparable_path_key(&normalized);

    // Protect SaveCloud's own configuration/data directory.
    if let Some(cfg_dir) = crate::config::config_dir() {
        if is_same_or_descendant(&normalized, &cfg_dir) {
            return Err("Cannot move SaveCloud's own configuration or data directory.".to_string());
        }
    }

    #[cfg(target_os = "windows")]
    {
        check_forbidden_windows_path(&normalized, &key)?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        check_forbidden_unix_path(&key)?;
    }

    Ok(())
}

#[cfg(target_os = "windows")]
fn check_forbidden_windows_path(normalized: &Path, key: &str) -> Result<(), String> {
    // Subtree-forbidden Windows system directories (neither the dir nor anything inside it).
    let mut subtree_forbidden: Vec<String> = vec!["c:/windows".to_string()];
    if let Ok(sys_root) = std::env::var("SYSTEMROOT") {
        if !sys_root.trim().is_empty() {
            subtree_forbidden.push(comparable_path_key(Path::new(&sys_root)));
        }
    }
    for root in &subtree_forbidden {
        if key == root || key.strip_prefix(root).is_some_and(|r| r.starts_with('/')) {
            return Err(format!(
                "Path '{}' is inside a protected Windows system directory.",
                normalized.display()
            ));
        }
    }

    // Exact-match forbidden roots (depth check already catches single-segment roots like C:\Windows,
    // C:\Users, C:\Program Files, etc., and we also guard %APPDATA%, %LOCALAPPDATA%, %USERPROFILE%).
    let mut exact_forbidden: Vec<String> = vec![
        "c:/program files".to_string(),
        "c:/program files (x86)".to_string(),
        "c:/users".to_string(),
        "c:/programdata".to_string(),
    ];
    for env_var in ["APPDATA", "LOCALAPPDATA", "USERPROFILE", "PROGRAMDATA"] {
        if let Ok(val) = std::env::var(env_var) {
            if !val.trim().is_empty() {
                exact_forbidden.push(comparable_path_key(Path::new(&val)));
            }
        }
    }
    if exact_forbidden.iter().any(|f| f == key) {
        return Err(format!(
            "Path '{}' is a protected system or user profile directory.",
            normalized.display()
        ));
    }

    // Reject %APPDATA% directly or any top-level roaming app data folder as a game root.
    if let Ok(appdata) = std::env::var("APPDATA") {
        if !appdata.trim().is_empty() {
            let appdata_path = Path::new(&appdata);
            if is_same_or_descendant(normalized, appdata_path) {
                return Err(format!(
                    "Path '{}' is inside %APPDATA% and cannot be moved.",
                    normalized.display()
                ));
            }
        }
    }

    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn check_forbidden_unix_path(key: &str) -> Result<(), String> {
    let subtree_forbidden = [
        "/bin", "/sbin", "/etc", "/usr", "/lib", "/lib64", "/proc", "/sys", "/dev", "/boot",
        "/System",
    ];
    for root in subtree_forbidden {
        if key == root || key.strip_prefix(root).is_some_and(|r| r.starts_with('/')) {
            return Err(format!(
                "Path '{key}' is inside a protected system directory."
            ));
        }
    }

    let exact_forbidden = ["/", "/home", "/Users", "/Applications", "/var", "/opt"];
    if exact_forbidden.contains(&key) {
        return Err(format!("Path '{key}' is a protected system root."));
    }

    Ok(())
}

/// Validates that `dir` is an existing, non-symlink, non-system directory safe to relocate.
pub fn validate_movable_source_dir(dir: &Path) -> Result<PathBuf, String> {
    let meta = fs::symlink_metadata(dir)
        .map_err(|e| format!("Install directory '{}' is not accessible: {e}", dir.display()))?;
    if meta.file_type().is_symlink() {
        return Err("Cannot move an install directory that is a symbolic link.".to_string());
    }
    if !meta.is_dir() {
        return Err(format!(
            "Install path '{}' is not a directory.",
            dir.display()
        ));
    }

    let canon = fs::canonicalize(dir)
        .map(|p| strip_extended_prefix(&p))
        .map_err(|e| format!("Failed to resolve install directory: {e}"))?;

    check_not_forbidden_path(&canon)?;
    Ok(canon)
}

/// Validates that `destination` is safe relative to `source` and does not already exist.
pub fn validate_move_target(source: &Path, destination: &Path) -> Result<(), String> {
    if destination.exists() || fs::symlink_metadata(destination).is_ok() {
        return Err(format!(
            "Destination '{}' already exists.",
            destination.display()
        ));
    }

    check_not_forbidden_path(destination)?;

    let src_norm = normalize_for_comparison(source);
    let dst_norm = normalize_for_comparison(destination);

    if comparable_path_key(&src_norm) == comparable_path_key(&dst_norm) {
        return Err("Destination directory is the same as the source directory.".to_string());
    }
    if is_same_or_descendant(&dst_norm, &src_norm) {
        return Err("Destination directory cannot be inside the source directory.".to_string());
    }
    if is_same_or_descendant(&src_norm, &dst_norm) {
        return Err("Source directory cannot be inside the destination directory.".to_string());
    }

    Ok(())
}

/// Sanitizes a single directory segment name (rejects traversal, separators,
/// control characters, invalid filename chars, and Windows reserved device names).
pub fn sanitize_subdir_name(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Target subfolder name cannot be empty.".to_string());
    }
    if trimmed == "." || trimmed == ".." {
        return Err("Target subfolder name cannot be '.' or '..'.".to_string());
    }
    if trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains(':')
        || trimmed.contains('\0')
    {
        return Err(
            "Target subfolder name must be a single folder name without path separators."
                .to_string(),
        );
    }
    if trimmed.chars().any(|c| {
        c.is_control() || matches!(c, '<' | '>' | '"' | '|' | '?' | '*')
    }) {
        return Err("Target subfolder name contains invalid or control characters.".to_string());
    }
    if trimmed.ends_with('.') || trimmed.ends_with(' ') {
        return Err("Target subfolder name cannot end with a dot or space.".to_string());
    }

    let stem = trimmed.split('.').next().unwrap_or(trimmed);
    if WINDOWS_RESERVED_NAMES
        .iter()
        .any(|reserved| stem.eq_ignore_ascii_case(reserved))
    {
        return Err(format!(
            "Target subfolder name '{trimmed}' is a reserved system name."
        ));
    }

    let mut comps = Path::new(trimmed).components();
    match (comps.next(), comps.next()) {
        (Some(Component::Normal(_)), None) => Ok(trimmed.to_string()),
        _ => Err("Target subfolder name must be a single valid path component.".to_string()),
    }
}

/// Ensures `available_bytes` covers `required_bytes` plus a 5% safety margin.
pub fn check_available_space(available_bytes: u64, required_bytes: u64) -> Result<(), String> {
    let margin = required_bytes / 20;
    let required_with_margin = required_bytes.saturating_add(margin);
    if available_bytes < required_with_margin {
        return Err(format!(
            "Insufficient free space on target drive: need {} bytes (including 5% safety margin), but only {} bytes are available.",
            required_with_margin, available_bytes
        ));
    }
    Ok(())
}

/// Checks if a process matching the game's executable is currently running.
pub fn is_game_executable_running(exe_path: &Path, extra_exe_names: Option<&[String]>) -> bool {
    let mut sys = System::new();
    sys.refresh_processes_specifics(
        ProcessesToUpdate::All,
        ProcessRefreshKind::new().with_exe(UpdateKind::OnlyIfNotSet),
    );

    let target_exe_key = comparable_path_key(exe_path);
    let target_file_name = exe_path
        .file_name()
        .and_then(|n| n.to_str())
        .map(str::to_ascii_lowercase);

    let extra_lower: Vec<String> = extra_exe_names
        .unwrap_or(&[])
        .iter()
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty())
        .collect();

    for process in sys.processes().values() {
        if let Some(proc_exe) = process.exe() {
            if !proc_exe.as_os_str().is_empty() && comparable_path_key(proc_exe) == target_exe_key {
                return true;
            }
        }

        let proc_name = process.name().to_string_lossy().to_ascii_lowercase();
        if let Some(ref expected) = target_file_name {
            if proc_name == *expected {
                return true;
            }
        }
        if extra_lower.contains(&proc_name) {
            return true;
        }
    }

    false
}

/// Validates that `candidate` is a real (non-symlink) path strictly inside `root`.
pub fn validate_path_inside_root(root: &Path, candidate: &Path) -> Result<PathBuf, String> {
    let meta = fs::symlink_metadata(candidate)
        .map_err(|e| format!("Cannot inspect path '{}': {e}", candidate.display()))?;
    if meta.file_type().is_symlink() {
        return Err("Refusing to operate on a symbolic link.".to_string());
    }

    let canon_root = fs::canonicalize(root)
        .map(|p| strip_extended_prefix(&p))
        .map_err(|e| format!("Cannot resolve root directory: {e}"))?;
    let canon_candidate = fs::canonicalize(candidate)
        .map(|p| strip_extended_prefix(&p))
        .map_err(|e| format!("Cannot resolve target path: {e}"))?;

    if !is_same_or_descendant(&canon_candidate, &canon_root)
        || comparable_path_key(&canon_candidate) == comparable_path_key(&canon_root)
    {
        return Err("Target path escapes the permitted root directory.".to_string());
    }

    Ok(canon_candidate)
}

/// Resolves the game's install directory from its `launch_executable_path`.
///
/// Conservatively steps up out of common shallow binary subdirectories
/// (`Binaries/Win64`, `Binaries/Win32`, `Binaries/Linux`, `bin`, `bin64`, `x64`, `x86`)
/// only when the resulting parent passes `validate_movable_source_dir`.
pub fn resolve_game_install_dir(exe_path: &Path) -> Option<PathBuf> {
    let parent = exe_path.parent()?;
    let parent_name = parent
        .file_name()
        .and_then(|n| n.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();

    // Handle Unreal-style `<GameRoot>/<Sub>/Binaries/Win64/Game.exe` or `<GameRoot>/Binaries/Win64/Game.exe`
    if matches!(parent_name.as_str(), "win64" | "win32" | "linux") {
        if let Some(grandparent) = parent.parent() {
            let gp_name = grandparent
                .file_name()
                .and_then(|n| n.to_str())
                .map(str::to_ascii_lowercase)
                .unwrap_or_default();
            if gp_name == "binaries" {
                if let Some(candidate) = grandparent.parent() {
                    if validate_movable_source_dir(candidate).is_ok() {
                        return Some(candidate.to_path_buf());
                    }
                }
            }
        }
    }

    // Handle shallow `<GameRoot>/bin/game.exe`, `bin64`, `x64`, `x86`
    if matches!(parent_name.as_str(), "bin" | "bin64" | "x64" | "x86") {
        if let Some(candidate) = parent.parent() {
            if validate_movable_source_dir(candidate).is_ok() {
                return Some(candidate.to_path_buf());
            }
        }
    }

    Some(parent.to_path_buf())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn rejects_shallow_and_system_paths() {
        #[cfg(target_os = "windows")]
        {
            assert!(check_not_forbidden_path(Path::new(r"C:\")).is_err());
            assert!(check_not_forbidden_path(Path::new(r"D:\")).is_err());
            assert!(check_not_forbidden_path(Path::new(r"C:\Windows")).is_err());
            assert!(check_not_forbidden_path(Path::new(r"C:\Windows\System32")).is_err());
            assert!(check_not_forbidden_path(Path::new(r"C:\Program Files")).is_err());
            assert!(check_not_forbidden_path(Path::new(r"C:\Program Files (x86)")).is_err());
            assert!(check_not_forbidden_path(Path::new(r"C:\Users")).is_err());
            if let Ok(appdata) = std::env::var("APPDATA") {
                assert!(check_not_forbidden_path(Path::new(&appdata)).is_err());
            }
        }

        #[cfg(not(target_os = "windows"))]
        {
            assert!(check_not_forbidden_path(Path::new("/")).is_err());
            assert!(check_not_forbidden_path(Path::new("/usr")).is_err());
            assert!(check_not_forbidden_path(Path::new("/usr/local/games")).is_err());
            assert!(check_not_forbidden_path(Path::new("/bin")).is_err());
            assert!(check_not_forbidden_path(Path::new("/etc")).is_err());
            assert!(check_not_forbidden_path(Path::new("/home")).is_err());
            assert!(check_not_forbidden_path(Path::new("/Users")).is_err());
            assert!(check_not_forbidden_path(Path::new("/Applications")).is_err());
            assert!(check_not_forbidden_path(Path::new("/System")).is_err());
        }
    }

    #[test]
    fn rejects_nested_destination_inside_source_and_vice_versa() {
        let tmp = tempdir().expect("tempdir");
        let source = tmp.path().join("Games").join("Hades");
        fs::create_dir_all(&source).expect("create source");

        let dest_inside_source = source.join("Subfolder");
        assert!(validate_move_target(&source, &dest_inside_source).is_err());

        let dest_same = source.clone();
        assert!(validate_move_target(&source, &dest_same).is_err());

        let valid_dest = tmp.path().join("OtherDrive").join("Hades");
        assert!(validate_move_target(&source, &valid_dest).is_ok());
    }

    #[test]
    fn checks_available_space_with_five_percent_margin() {
        let size = 1_000_000_u64;
        // Need 1_050_000 bytes
        assert!(check_available_space(1_049_999, size).is_err());
        assert!(check_available_space(1_050_000, size).is_ok());
        assert!(check_available_space(2_000_000, size).is_ok());
    }

    #[test]
    fn sanitizes_subdir_names_strictly() {
        assert_eq!(sanitize_subdir_name("Games").unwrap(), "Games");
        assert_eq!(
            sanitize_subdir_name("  My Steam Games  ").unwrap(),
            "My Steam Games"
        );
        assert!(sanitize_subdir_name("").is_err());
        assert!(sanitize_subdir_name("..").is_err());
        assert!(sanitize_subdir_name("../escape").is_err());
        assert!(sanitize_subdir_name(r"Games\Nested").is_err());
        assert!(sanitize_subdir_name("CON").is_err());
        assert!(sanitize_subdir_name("nul.txt").is_err());
        assert!(sanitize_subdir_name("bad\x07name").is_err());
    }
}
