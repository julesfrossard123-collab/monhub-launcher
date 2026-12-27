use crate::models::{
    AppConfig, DetectedBrowser, DetectedTools, DriveInfo, SavedWindowState, VideoWatchProgress,
};
use std::collections::HashMap;
use std::fs;
use std::io;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use winreg::enums::*;
use winreg::RegKey;

const CREATE_NO_WINDOW: u32 = 0x08000000;
static CONFIG_LOCK: OnceLock<Mutex<()>> = OnceLock::new();

fn config_lock() -> &'static Mutex<()> {
    CONFIG_LOCK.get_or_init(|| Mutex::new(()))
}

pub fn get_config_path() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("MonHubLauncher").join("config.json")
}

enum ConfigReadState {
    Loaded(AppConfig),
    NotFound,
    IoError,
    Corrupt,
}

fn read_config_unlocked(path: &Path) -> ConfigReadState {
    match fs::read_to_string(path) {
        Ok(content) => match serde_json::from_str::<AppConfig>(&content) {
            Ok(cfg) => ConfigReadState::Loaded(cfg),
            Err(_) => ConfigReadState::Corrupt,
        },
        Err(e) if e.kind() == io::ErrorKind::NotFound => ConfigReadState::NotFound,
        Err(_) => ConfigReadState::IoError,
    }
}

pub fn load_config() -> AppConfig {
    let _guard = config_lock().lock().unwrap_or_else(|e| e.into_inner());
    let path = get_config_path();
    match read_config_unlocked(&path) {
        ConfigReadState::Loaded(cfg) => cfg,
        ConfigReadState::NotFound => {
            let default_cfg = AppConfig::default();
            let _ = write_config_unlocked(&default_cfg);
            default_cfg
        }
        ConfigReadState::IoError => {
            // Transient lock (e.g. antivirus/indexer): never clobber existing config.json on disk
            AppConfig::default()
        }
        ConfigReadState::Corrupt => {
            // Preserve corrupt file for recovery before returning defaults in memory
            let bak = path.with_extension("json.corrupt.bak");
            if !bak.exists() {
                let _ = fs::copy(&path, &bak);
            }
            AppConfig::default()
        }
    }
}

fn write_config_unlocked(config: &AppConfig) -> Result<(), String> {
    let path = get_config_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Impossible de créer le dossier config: {}", e))?;
    }
    let json = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Erreur de sérialisation: {}", e))?;
    let tmp = path.with_extension("json.tmp");
    if fs::write(&tmp, &json).is_ok() {
        for attempt in 0..3 {
            if fs::rename(&tmp, &path).is_ok() {
                return Ok(());
            }
            if attempt < 2 {
                std::thread::sleep(Duration::from_millis(25));
            }
        }
        let _ = fs::remove_file(&tmp);
    }
    fs::write(&path, json).map_err(|e| format!("Erreur d'écriture config.json: {}", e))
}

pub fn save_config(config: &AppConfig) -> Result<(), String> {
    let _guard = config_lock().lock().unwrap_or_else(|e| e.into_inner());
    write_config_unlocked(config)
}

/// Atomic read-modify-write under CONFIG_LOCK; aborts instead of wiping on I/O or JSON corruption.
pub fn update_config<F>(mutator: F) -> Result<AppConfig, String>
where
    F: FnOnce(&mut AppConfig),
{
    let _guard = config_lock().lock().unwrap_or_else(|e| e.into_inner());
    let path = get_config_path();
    let mut cfg = match read_config_unlocked(&path) {
        ConfigReadState::Loaded(c) => c,
        ConfigReadState::NotFound => AppConfig::default(),
        ConfigReadState::IoError => {
            return Err("config.json est temporairement verrouillé : sauvegarde annulée pour éviter toute perte.".to_string());
        }
        ConfigReadState::Corrupt => {
            return Err("config.json semble corrompu : sauvegarde annulée pour préserver le fichier.".to_string());
        }
    };
    mutator(&mut cfg);
    write_config_unlocked(&cfg)?;
    Ok(cfg)
}

pub fn save_window_state(state: SavedWindowState) {
    let _guard = config_lock().lock().unwrap_or_else(|e| e.into_inner());
    let path = get_config_path();
    let mut cfg = match read_config_unlocked(&path) {
        ConfigReadState::Loaded(c) => c,
        ConfigReadState::NotFound => AppConfig::default(),
        ConfigReadState::IoError | ConfigReadState::Corrupt => {
            // Never wipe config.json if reading failed transiently
            return;
        }
    };
    cfg.window_state = Some(state);
    let _ = write_config_unlocked(&cfg);
}

pub fn detect_opera_gx() -> Option<String> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        let base = PathBuf::from(&local_app_data).join("Programs").join("Opera GX");
        candidates.push(base.join("opera.exe"));
        candidates.push(base.join("launcher.exe"));
    }

    if let Ok(pf) = std::env::var("ProgramFiles") {
        candidates.push(PathBuf::from(&pf).join("Opera GX").join("opera.exe"));
        candidates.push(PathBuf::from(&pf).join("Opera GX").join("launcher.exe"));
    }

    if let Ok(pf86) = std::env::var("ProgramFiles(x86)") {
        candidates.push(PathBuf::from(&pf86).join("Opera GX").join("opera.exe"));
    }

    for candidate in candidates {
        if candidate.exists() {
            return Some(candidate.to_string_lossy().to_string());
        }
    }

    // Check registry App Paths
    for root in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        if let Ok(key) = RegKey::predef(root)
            .open_subkey("SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\opera.exe")
        {
            if let Ok(val) = key.get_value::<String, _>("") {
                let p = PathBuf::from(val.trim_matches('"'));
                if p.exists() {
                    return Some(p.to_string_lossy().to_string());
                }
            }
        }
    }

    None
}

pub fn detect_vlc() -> Option<String> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Ok(pf) = std::env::var("ProgramFiles") {
        candidates.push(PathBuf::from(&pf).join("VideoLAN").join("VLC").join("vlc.exe"));
    }
    if let Ok(pf86) = std::env::var("ProgramFiles(x86)") {
        candidates.push(PathBuf::from(&pf86).join("VideoLAN").join("VLC").join("vlc.exe"));
    }

    for candidate in candidates {
        if candidate.exists() {
            return Some(candidate.to_string_lossy().to_string());
        }
    }

    // Check registry
    for subkey in [
        "SOFTWARE\\VideoLAN\\VLC",
        "SOFTWARE\\WOW6432Node\\VideoLAN\\VLC",
    ] {
        if let Ok(key) = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(subkey) {
            if let Ok(val) = key.get_value::<String, _>("") {
                let p = PathBuf::from(val.trim_matches('"'));
                if p.exists() {
                    return Some(p.to_string_lossy().to_string());
                }
            }
            if let Ok(dir) = key.get_value::<String, _>("InstallDir") {
                let p = PathBuf::from(dir.trim_matches('"')).join("vlc.exe");
                if p.exists() {
                    return Some(p.to_string_lossy().to_string());
                }
            }
        }
    }

    None
}

fn find_first_existing(candidates: Vec<PathBuf>) -> Option<String> {
    for c in candidates {
        if c.exists() {
            return Some(c.to_string_lossy().to_string());
        }
    }
    None
}

fn lookup_app_path(exe_name: &str) -> Option<String> {
    let sub = format!(
        "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\{}",
        exe_name
    );
    for root in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        if let Ok(key) = RegKey::predef(root).open_subkey(&sub) {
            if let Ok(val) = key.get_value::<String, _>("") {
                let p = PathBuf::from(val.trim_matches('"'));
                if p.exists() {
                    return Some(p.to_string_lossy().to_string());
                }
            }
        }
    }
    None
}

pub fn detect_browser_path(browser_id: &str) -> Option<String> {
    let local = std::env::var("LOCALAPPDATA").unwrap_or_default();
    let pf = std::env::var("ProgramFiles").unwrap_or_default();
    let pf86 = std::env::var("ProgramFiles(x86)").unwrap_or_default();

    match browser_id {
        "opera_gx" => detect_opera_gx(),
        "chrome" => find_first_existing(vec![
            PathBuf::from(&pf).join("Google\\Chrome\\Application\\chrome.exe"),
            PathBuf::from(&pf86).join("Google\\Chrome\\Application\\chrome.exe"),
            PathBuf::from(&local).join("Google\\Chrome\\Application\\chrome.exe"),
        ])
        .or_else(|| lookup_app_path("chrome.exe")),
        "firefox" => find_first_existing(vec![
            PathBuf::from(&pf).join("Mozilla Firefox\\firefox.exe"),
            PathBuf::from(&pf86).join("Mozilla Firefox\\firefox.exe"),
        ])
        .or_else(|| lookup_app_path("firefox.exe")),
        "brave" => find_first_existing(vec![
            PathBuf::from(&pf).join("BraveSoftware\\Brave-Browser\\Application\\brave.exe"),
            PathBuf::from(&pf86).join("BraveSoftware\\Brave-Browser\\Application\\brave.exe"),
            PathBuf::from(&local).join("BraveSoftware\\Brave-Browser\\Application\\brave.exe"),
        ])
        .or_else(|| lookup_app_path("brave.exe")),
        "edge" => find_first_existing(vec![
            PathBuf::from(&pf86).join("Microsoft\\Edge\\Application\\msedge.exe"),
            PathBuf::from(&pf).join("Microsoft\\Edge\\Application\\msedge.exe"),
        ])
        .or_else(|| lookup_app_path("msedge.exe")),
        "opera" => find_first_existing(vec![
            PathBuf::from(&local).join("Programs\\Opera\\opera.exe"),
            PathBuf::from(&pf).join("Opera\\opera.exe"),
        ]),
        "vivaldi" => find_first_existing(vec![
            PathBuf::from(&local).join("Vivaldi\\Application\\vivaldi.exe"),
            PathBuf::from(&pf).join("Vivaldi\\Application\\vivaldi.exe"),
        ]),
        _ => None,
    }
}

pub fn detect_all_browsers() -> Vec<DetectedBrowser> {
    let list = [
        ("opera_gx", "Opera GX"),
        ("chrome", "Google Chrome"),
        ("firefox", "Mozilla Firefox"),
        ("brave", "Brave"),
        ("edge", "Microsoft Edge"),
        ("opera", "Opera"),
        ("vivaldi", "Vivaldi"),
    ];
    list.iter()
        .map(|(id, name)| {
            let path = detect_browser_path(id);
            DetectedBrowser {
                id: id.to_string(),
                name: name.to_string(),
                installed: path.is_some(),
                exe_path: path,
            }
        })
        .collect()
}

pub fn get_drives_info() -> Vec<DriveInfo> {
    let ps = r#"Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Used -ne $null -and $_.Free -ne $null -and ($_.Used + $_.Free) -gt 10GB } | ForEach-Object { $tot = $_.Used + $_.Free; [PSCustomObject]@{ drive = ($_.Name + ':'); freeGb = [math]::Round($_.Free / 1GB, 1); totalGb = [math]::Round($tot / 1GB, 1); usedPercent = [int][math]::Round(($_.Used / $tot) * 100) } } | ConvertTo-Json -Compress"#;

    let Ok(out) = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", ps])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    else {
        return Vec::new();
    };

    if !out.status.success() {
        return Vec::new();
    }

    if let Ok(arr) = serde_json::from_slice::<Vec<DriveInfo>>(&out.stdout) {
        return arr;
    }
    if let Ok(single) = serde_json::from_slice::<DriveInfo>(&out.stdout) {
        return vec![single];
    }
    Vec::new()
}

pub fn detect_tools() -> DetectedTools {
    DetectedTools {
        opera_gx_path: detect_opera_gx(),
        vlc_path: detect_vlc(),
        browsers: detect_all_browsers(),
    }
}

/// Watch-progress persistence filter (user decision):
/// Only persist resume position for Movies (`category == "movie"`) or long videos (`>= 5 min`),
/// never for short 30-second game captures/clips.
pub fn should_persist_progress(category: &str, duration_secs: f64) -> bool {
    category.eq_ignore_ascii_case("movie") || duration_secs >= 300.0
}

pub fn normalize_progress_entry(
    category: &str,
    position_secs: f64,
    duration_secs: f64,
    now_ts: u64,
) -> Option<VideoWatchProgress> {
    if !should_persist_progress(category, duration_secs) {
        return None;
    }
    if !position_secs.is_finite() || !duration_secs.is_finite() || duration_secs <= 0.0 {
        return None;
    }
    // Auto-clear when near beginning (< 15s) or practically finished (>= 95%)
    if position_secs < 15.0 || position_secs >= duration_secs * 0.95 {
        return None;
    }
    Some(VideoWatchProgress {
        position_secs: position_secs.max(0.0).min(duration_secs),
        duration_secs,
        updated_at: now_ts,
    })
}

pub fn save_video_progress(
    media_id: &str,
    category: &str,
    position_secs: f64,
    duration_secs: f64,
) -> Result<Option<VideoWatchProgress>, String> {
    if media_id.trim().is_empty() || !should_persist_progress(category, duration_secs) {
        return Ok(None);
    }
    let now_ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let entry = normalize_progress_entry(category, position_secs, duration_secs, now_ts);
    let key = media_id.trim().to_string();
    let entry_clone = entry.clone();

    update_config(|cfg| {
        if let Some(val) = entry_clone {
            cfg.video_progress.insert(key, val);
            // Keep config.json compact (cap at 200 most recently updated items)
            if cfg.video_progress.len() > 200 {
                let mut pairs: Vec<(String, u64)> = cfg
                    .video_progress
                    .iter()
                    .map(|(k, v)| (k.clone(), v.updated_at))
                    .collect();
                pairs.sort_by_key(|(_, ts)| *ts);
                let to_drop = cfg.video_progress.len() - 200;
                for (old_k, _) in pairs.into_iter().take(to_drop) {
                    cfg.video_progress.remove(&old_k);
                }
            }
        } else {
            cfg.video_progress.remove(&key);
        }
    })?;

    Ok(entry)
}

pub fn get_video_progress_map() -> HashMap<String, VideoWatchProgress> {
    load_config().video_progress
}

pub fn set_windows_autostart(enabled: bool) -> Result<(), String> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let (run_key, _) = hkcu
        .create_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Run")
        .map_err(|e| format!("Impossible d'accéder au registre Windows Run: {}", e))?;

    if enabled {
        let exe = std::env::current_exe()
            .map_err(|e| format!("Impossible de trouver le chemin de MonHub: {}", e))?;
        let cmd = format!("\"{}\" --minimized", exe.to_string_lossy());
        run_key
            .set_value("MonHubLauncher", &cmd)
            .map_err(|e| format!("Impossible d'activer le démarrage automatique: {}", e))?;
    } else {
        let _ = run_key.delete_value("MonHubLauncher");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn short_captures_never_persist_progress() {
        assert!(!should_persist_progress("capture", 30.0));
        assert!(!should_persist_progress("other", 120.0));
        assert!(normalize_progress_entry("capture", 20.0, 30.0, 1000).is_none());
    }

    #[test]
    fn movies_and_long_videos_persist_and_auto_clear_bounds() {
        assert!(should_persist_progress("movie", 5400.0));
        assert!(should_persist_progress("other", 600.0));
        assert!(normalize_progress_entry("movie", 10.0, 5400.0, 1000).is_none());
        let mid = normalize_progress_entry("movie", 1200.0, 5400.0, 1000).unwrap();
        assert_eq!(mid.position_secs, 1200.0);
        assert!(normalize_progress_entry("movie", 5200.0, 5400.0, 1000).is_none());
    }

    #[test]
    fn media_id_is_deterministic_case_insensitive() {
        let a = crate::movies::media_id_for_path(r"D:\Films\Inception.mkv");
        let b = crate::movies::media_id_for_path(r"d:\films\inception.mkv");
        assert_eq!(a, b);
        assert_eq!(a.len(), 16);
    }
}
