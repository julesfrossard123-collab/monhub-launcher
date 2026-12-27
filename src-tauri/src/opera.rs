use crate::config::{detect_all_browsers, detect_browser_path};
use std::path::Path;
use std::process::Command;

pub fn launch_browser(
    url: Option<&str>,
    browser_id: &str,
    configured_path: Option<&str>,
) -> Result<(), String> {
    let browser_exe = configured_path
        .filter(|s| !s.trim().is_empty())
        .map(|s| s.to_string())
        .or_else(|| detect_browser_path(browser_id))
        .or_else(|| {
            detect_all_browsers()
                .into_iter()
                .find_map(|b| b.exe_path)
        })
        .ok_or_else(|| {
            "Aucun navigateur trouvé automatiquement. Sélectionne ton navigateur ou son .exe dans Paramètres."
                .to_string()
        })?;

    if !Path::new(&browser_exe).exists() {
        return Err(format!("Navigateur introuvable à l'emplacement : {}", browser_exe));
    }

    let mut cmd = Command::new(&browser_exe);
    if let Some(target_url) = url.filter(|u| !u.trim().is_empty()) {
        let normalized = if target_url.starts_with("http://") || target_url.starts_with("https://") {
            target_url.to_string()
        } else {
            format!("https://{}", target_url)
        };
        cmd.arg(normalized);
    }

    cmd.spawn()
        .map_err(|e| format!("Impossible de lancer le navigateur : {}", e))?;

    Ok(())
}
