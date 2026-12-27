use crate::models::{AppConfig, DetectedTools};
use std::fs;
use std::path::PathBuf;
use winreg::enums::*;
use winreg::RegKey;

pub fn get_config_path() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("MonHubLauncher").join("config.json")
}

pub fn load_config() -> AppConfig {
    let path = get_config_path();
    if let Ok(content) = fs::read_to_string(&path) {
        if let Ok(cfg) = serde_json::from_str::<AppConfig>(&content) {
            return cfg;
        }
    }
    let default_cfg = AppConfig::default();
    let _ = save_config(&default_cfg);
    default_cfg
}

pub fn save_config(config: &AppConfig) -> Result<(), String> {
    let path = get_config_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Impossible de créer le dossier config: {}", e))?;
    }
    let json = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Erreur de sérialisation: {}", e))?;
    fs::write(&path, json).map_err(|e| format!("Erreur d'écriture config.json: {}", e))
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

pub fn detect_tools() -> DetectedTools {
    DetectedTools {
        opera_gx_path: detect_opera_gx(),
        vlc_path: detect_vlc(),
    }
}
