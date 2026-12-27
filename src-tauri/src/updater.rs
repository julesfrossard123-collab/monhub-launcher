use serde::{Deserialize, Serialize};
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;

const CREATE_NO_WINDOW: u32 = 0x08000000;

pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const DEFAULT_UPDATE_URL: &str =
    "https://api.github.com/repos/julesfrossard123-collab/monhub-launcher/releases/latest";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub release_notes: String,
    pub download_url: Option<String>,
}

fn parse_semver(v: &str) -> (u32, u32, u32) {
    let clean = v.trim().trim_start_matches(['v', 'V']);
    let mut parts = clean
        .split('.')
        .map(|p| {
            p.chars()
                .take_while(|c| c.is_ascii_digit())
                .collect::<String>()
                .parse::<u32>()
                .unwrap_or(0)
        });
    (
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
        parts.next().unwrap_or(0),
    )
}

fn is_newer_version(current: &str, latest: &str) -> bool {
    parse_semver(latest) > parse_semver(current)
}

pub fn check_for_updates(manifest_url: &str) -> Result<UpdateCheckResult, String> {
    let url = manifest_url.trim();
    if url.is_empty() {
        return Err(
            "Aucune URL de mise à jour configurée. Ajoute ton lien GitHub Releases ou latest.json dans Paramètres."
                .to_string(),
        );
    }

    let output = Command::new("curl.exe")
        .args([
            "-sSL",
            "--max-time",
            "10",
            "-H",
            "Accept: application/vnd.github+json",
            "-A",
            "MonHubLauncher-Updater/1.0",
            url,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Erreur réseau lors de la vérification : {}", e))?;

    if !output.status.success() {
        return Err("Impossible de contacter le serveur de mises à jour.".to_string());
    }

    let json: serde_json::Value = serde_json::from_slice(&output.stdout)
        .map_err(|_| "Réponse invalide du serveur de mises à jour (JSON attendu).".to_string())?;

    // Format 1: GitHub Releases API (/repos/<owner>/<repo>/releases/latest)
    if let Some(tag) = json.get("tag_name").and_then(|v| v.as_str()) {
        let notes = json
            .get("body")
            .and_then(|v| v.as_str())
            .unwrap_or("Nouvelle version disponible.")
            .to_string();

        let mut download_url: Option<String> = None;
        if let Some(assets) = json.get("assets").and_then(|v| v.as_array()) {
            for asset in assets {
                let name = asset
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_lowercase();
                if name.ends_with(".exe") || name.ends_with(".msi") {
                    download_url = asset
                        .get("browser_download_url")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string());
                    if name.ends_with("-setup.exe") || name.ends_with(".msi") {
                        break;
                    }
                }
            }
        }

        let clean_latest = tag.trim_start_matches(['v', 'V']).to_string();
        return Ok(UpdateCheckResult {
            current_version: CURRENT_VERSION.to_string(),
            latest_version: clean_latest.clone(),
            update_available: is_newer_version(CURRENT_VERSION, &clean_latest),
            release_notes: notes,
            download_url,
        });
    }

    // Format 2: Simple custom JSON manifest { version, notes, downloadUrl }
    let latest_version = json
        .get("version")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Champ 'version' ou 'tag_name' introuvable dans le manifeste.".to_string())?
        .trim_start_matches(['v', 'V'])
        .to_string();

    let notes = json
        .get("notes")
        .and_then(|v| v.as_str())
        .unwrap_or("Nouvelle version disponible.")
        .to_string();

    let download_url = json
        .get("downloadUrl")
        .or_else(|| json.get("url"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    Ok(UpdateCheckResult {
        current_version: CURRENT_VERSION.to_string(),
        latest_version: latest_version.clone(),
        update_available: is_newer_version(CURRENT_VERSION, &latest_version),
        release_notes: notes,
        download_url,
    })
}

pub fn download_and_install_update(download_url: &str) -> Result<String, String> {
    let url = download_url.trim();
    if url.is_empty() {
        return Err("Lien de téléchargement manquant pour cette mise à jour.".to_string());
    }

    let is_msi = url.to_lowercase().contains(".msi");
    let file_name = if is_msi {
        "MonHubLauncher-Update.msi"
    } else {
        "MonHubLauncher-Update.exe"
    };
    let dest: PathBuf = std::env::temp_dir().join(file_name);
    let dest_str = dest.to_string_lossy().to_string();

    let status = Command::new("curl.exe")
        .args([
            "-sSL",
            "--max-time",
            "180",
            "-A",
            "MonHubLauncher-Updater/1.0",
            "-o",
            &dest_str,
            url,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Échec du téléchargement : {}", e))?;

    if !status.success() || !dest.exists() {
        return Err("Le téléchargement de la mise à jour a échoué.".to_string());
    }

    if is_msi {
        Command::new("msiexec")
            .args(["/i", &dest_str])
            .spawn()
            .map_err(|e| format!("Impossible de lancer l'installateur MSI : {}", e))?;
    } else {
        Command::new(&dest)
            .spawn()
            .map_err(|e| format!("Impossible de lancer l'installateur : {}", e))?;
    }

    Ok("Installateur lancé ! Tu peux fermer MonHub Launcher pendant la mise à jour.".to_string())
}
