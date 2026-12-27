use crate::models::{AppConfig, DetectedBrowser, DetectedTools, DriveInfo, SavedWindowState};
use std::fs;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;
use std::sync::{Mutex, OnceLock};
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

pub fn load_config() -> AppConfig {
    let _guard = config_lock().lock();
    let path = get_config_path();
    if let Ok(content) = fs::read_to_string(&path) {
        if let Ok(cfg) = serde_json::from_str::<AppConfig>(&content) {
            return cfg;
        }
    }
    let default_cfg = AppConfig::default();
    let _ = write_config_unlocked(&default_cfg);
    default_cfg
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
        if fs::rename(&tmp, &path).is_ok() {
            return Ok(());
        }
        let _ = fs::remove_file(&tmp);
    }
    fs::write(&path, json).map_err(|e| format!("Erreur d'écriture config.json: {}", e))
}

pub fn save_config(config: &AppConfig) -> Result<(), String> {
    let _guard = config_lock().lock();
    write_config_unlocked(config)
}

pub fn save_window_state(state: SavedWindowState) {
    let _guard = config_lock().lock();
    let path = get_config_path();
    let mut cfg = fs::read_to_string(&path)
        .ok()
        .and_then(|c| serde_json::from_str::<AppConfig>(&c).ok())
        .unwrap_or_default();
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
