use crate::config::detect_opera_gx;
use std::path::Path;
use std::process::Command;

pub fn launch_opera_gx(url: Option<&str>, configured_opera: Option<&str>) -> Result<(), String> {
    let opera_exe = configured_opera
        .filter(|s| !s.trim().is_empty())
        .map(|s| s.to_string())
        .or_else(detect_opera_gx)
        .ok_or_else(|| {
            "Opera GX n'a pas été trouvé automatiquement. Définis le chemin vers opera.exe dans Paramètres."
                .to_string()
        })?;

    if !Path::new(&opera_exe).exists() {
        return Err(format!("Opera GX introuvable à l'emplacement : {}", opera_exe));
    }

    let mut cmd = Command::new(&opera_exe);
    if let Some(target_url) = url.filter(|u| !u.trim().is_empty()) {
        let normalized = if target_url.starts_with("http://") || target_url.starts_with("https://") {
            target_url.to_string()
        } else {
            format!("https://{}", target_url)
        };
        cmd.arg(normalized);
    }

    cmd.spawn()
        .map_err(|e| format!("Impossible de lancer Opera GX : {}", e))?;

    Ok(())
}
