use crate::remote;
use serde::{Deserialize, Serialize};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;
use std::time::Duration;

const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudGamingStatus {
    pub installed: bool,
    pub provider: String, // "apollo" | "sunshine" | "none"
    pub exe_path: Option<String>,
    pub running: bool,
    pub web_ui_url: String,
    pub lan_ip: Option<String>,
    pub tailscale_ip: Option<String>,
    pub vigem_installed: bool,
    pub pc_name: String,
}

fn find_cloud_host_binary() -> Option<(String, PathBuf)> {
    // Prefer Apollo (Sunshine fork with built-in virtual display) if installed, then official Sunshine
    let candidates: &[(&str, &str)] = &[
        ("apollo", r"C:\Program Files\Apollo\sunshine.exe"),
        ("apollo", r"C:\Program Files\Apollo\apollo.exe"),
        ("sunshine", r"C:\Program Files\Sunshine\sunshine.exe"),
        ("sunshine", r"C:\Program Files (x86)\Sunshine\sunshine.exe"),
    ];

    for (provider, path_str) in candidates {
        let p = PathBuf::from(path_str);
        if p.exists() {
            return Some(((*provider).to_string(), p));
        }
    }

    // Also check PATH via `where sunshine`
    if let Ok(out) = Command::new("where")
        .arg("sunshine")
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        if out.status.success() {
            let stdout = String::from_utf8_lossy(&out.stdout);
            if let Some(first) = stdout.lines().map(str::trim).find(|l| !l.is_empty()) {
                let p = PathBuf::from(first);
                if p.exists() {
                    let lower = first.to_lowercase();
                    let provider = if lower.contains("apollo") {
                        "apollo"
                    } else {
                        "sunshine"
                    };
                    return Some((provider.to_string(), p));
                }
            }
        }
    }

    None
}

fn is_cloud_host_running() -> bool {
    let Ok(out) = Command::new("tasklist")
        .args(["/NH", "/FO", "CSV"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    else {
        return false;
    };
    if !out.status.success() {
        return false;
    }
    let text = String::from_utf8_lossy(&out.stdout).to_lowercase();
    text.contains("\"sunshine.exe\"") || text.contains("\"apollo.exe\"")
}

fn is_vigem_bus_installed() -> bool {
    let driver_paths = [
        r"C:\Program Files\Nefarius Software Solutions\ViGEm Bus Driver",
        r"C:\Windows\System32\drivers\ViGEmBus.sys",
    ];
    if driver_paths.iter().any(|p| Path::new(p).exists()) {
        return true;
    }
    if let Ok(out) = Command::new("sc")
        .args(["query", "ViGEmBus"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        if out.status.success() {
            let s = String::from_utf8_lossy(&out.stdout).to_lowercase();
            return s.contains("running") || s.contains("stopped") || s.contains("vigembus");
        }
    }
    false
}

pub fn detect_cloud_status() -> CloudGamingStatus {
    let detected = find_cloud_host_binary();
    let (installed, provider, exe_path) = match detected {
        Some((prov, path)) => (true, prov, Some(path.to_string_lossy().to_string())),
        None => (false, "none".to_string(), None),
    };
    let running = if installed {
        is_cloud_host_running()
    } else {
        false
    };
    let pc_name = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "MonHub PC".to_string());

    CloudGamingStatus {
        installed,
        provider,
        exe_path,
        running,
        web_ui_url: "https://localhost:47990".to_string(),
        lan_ip: remote::detect_lan_ip(),
        tailscale_ip: remote::detect_tailscale_ip(),
        vigem_installed: is_vigem_bus_installed(),
        pc_name,
    }
}

pub fn start_cloud_host() -> Result<CloudGamingStatus, String> {
    let Some((provider, exe_path)) = find_cloud_host_binary() else {
        return Err(
            "Sunshine / Apollo n'est pas encore installé sur ce PC. Installe-le depuis Paramètres → Application Mobile."
                .to_string(),
        );
    };

    if is_cloud_host_running() {
        return Ok(detect_cloud_status());
    }

    // 1. Try starting the Windows service first (Sunshine installs as SunshineService)
    let svc_names: &[&str] = if provider == "apollo" {
        &["ApolloService", "SunshineService"]
    } else {
        &["SunshineService", "ApolloService"]
    };
    for svc in svc_names {
        let _ = Command::new("net")
            .args(["start", svc])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
    }

    thread::sleep(Duration::from_millis(600));
    if is_cloud_host_running() {
        return Ok(detect_cloud_status());
    }

    // 2. Fallback: launch binary directly detached
    let mut cmd = Command::new(&exe_path);
    if let Some(parent) = exe_path.parent() {
        cmd.current_dir(parent);
    }
    cmd.creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("Impossible de démarrer {} : {}", provider, e))?;

    for _ in 0..8 {
        thread::sleep(Duration::from_millis(250));
        if is_cloud_host_running() {
            break;
        }
    }

    Ok(detect_cloud_status())
}

pub fn install_sunshine_host() -> Result<String, String> {
    if find_cloud_host_binary().is_some() {
        return Ok("Sunshine / Apollo est déjà installé sur ce PC.".to_string());
    }

    // Launch winget inside a visible PowerShell window so Windows UAC & progress bar work smoothly
    let ps_script = "Write-Host '=== Installation de Sunshine (Cloud Gaming MonHub) ===' -ForegroundColor Cyan; \
winget install --id LizardByte.Sunshine -e --accept-package-agreements --accept-source-agreements; \
Write-Host ''; Write-Host 'Installation terminée ! Tu peux fermer cette fenêtre et cliquer sur Actualiser dans MonHub.' -ForegroundColor Green; \
Pause";

    let spawned = Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_script])
        .spawn();

    match spawned {
        Ok(_) => Ok(
            "Installation de Sunshine lancée via winget (accepte la demande Windows si elle apparaît)."
                .to_string(),
        ),
        Err(_) => {
            // Fallback: open official Sunshine releases page
            let _ = Command::new("cmd")
                .args(["/C", "start", "", "https://github.com/LizardByte/Sunshine/releases/latest"])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
            Ok("Page officielle de téléchargement Sunshine ouverte dans ton navigateur.".to_string())
        }
    }
}

pub fn open_sunshine_web_ui() -> Result<(), String> {
    let url = "https://localhost:47990";
    let status = Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            &format!("Start-Process '{}'", url),
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Impossible d'ouvrir l'interface Sunshine : {}", e))?;
    if status.success() {
        Ok(())
    } else {
        Err("Impossible d'ouvrir https://localhost:47990".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detect_cloud_status_returns_valid_struct() {
        let status = detect_cloud_status();
        assert_eq!(status.web_ui_url, "https://localhost:47990");
        assert!(
            status.provider == "apollo"
                || status.provider == "sunshine"
                || status.provider == "none"
        );
        assert!(!status.pc_name.is_empty());
    }
}
