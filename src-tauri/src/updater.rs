use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;

const CREATE_NO_WINDOW: u32 = 0x08000000;
const TRUSTED_RELEASE_HOSTS: &[&str] = &[
    "github.com",
    "api.github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
];

fn extract_https_host(url: &str) -> Result<String, String> {
    let trimmed = url.trim();
    if trimmed.is_empty() || trimmed.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err("URL de mise à jour invalide.".to_string());
    }
    let rest = trimmed
        .strip_prefix("https://")
        .ok_or_else(|| "Seules les URL HTTPS sécurisées sont autorisées pour les mises à jour.".to_string())?;
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    if authority.is_empty() || authority.contains('@') {
        return Err("Hôte de mise à jour invalide.".to_string());
    }
    let host = authority.split(':').next().unwrap_or("").to_ascii_lowercase();
    if host.is_empty() {
        return Err("Hôte de mise à jour invalide.".to_string());
    }
    Ok(host)
}

fn is_trusted_download_host(host: &str) -> bool {
    if TRUSTED_RELEASE_HOSTS.contains(&host) {
        return true;
    }
    // Also allow the host of a user-configured custom HTTPS update manifest URL
    let cfg = crate::config::load_config();
    if let Some(custom_url) = cfg.update_manifest_url.as_deref() {
        if let Ok(custom_host) = extract_https_host(custom_url) {
            if custom_host == host {
                return true;
            }
        }
    }
    false
}

fn verify_installer_magic(path: &PathBuf, is_msi: bool) -> Result<(), String> {
    let meta = fs::metadata(path)
        .map_err(|_| "Fichier de mise à jour introuvable après téléchargement.".to_string())?;
    if meta.len() < 4096 {
        return Err("Le fichier téléchargé est trop petit ou incomplet.".to_string());
    }
    let mut file = fs::File::open(path)
        .map_err(|e| format!("Impossible de vérifier le fichier téléchargé : {}", e))?;
    let mut header = [0u8; 8];
    file.read_exact(&mut header)
        .map_err(|_| "Impossible de lire l'en-tête de l'installateur.".to_string())?;

    if is_msi {
        const OLE2_MAGIC: [u8; 8] = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
        if header != OLE2_MAGIC {
            return Err("Le fichier téléchargé n'est pas un installateur MSI valide.".to_string());
        }
    } else if &header[..2] != b"MZ" {
        return Err("Le fichier téléchargé n'est pas un exécutable Windows valide.".to_string());
    }
    Ok(())
}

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
    let _ = extract_https_host(url)?;

    let output = Command::new("curl.exe")
        .args([
            "-fsSL",
            "--max-time",
            "10",
            "-H",
            "Accept: application/vnd.github+json",
            "-A",
            "MonHubLauncher-Updater/1.0",
            "--",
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

    let host = extract_https_host(url)?;
    if !is_trusted_download_host(&host) {
        return Err(format!(
            "Téléchargement bloqué : hôte non autorisé ({}). Utilise GitHub Releases ou ton serveur HTTPS configuré.",
            host
        ));
    }

    let clean_path = url.split(['?', '#']).next().unwrap_or(url).to_ascii_lowercase();
    let is_msi = clean_path.ends_with(".msi");
    let is_exe = clean_path.ends_with(".exe");
    if !is_msi && !is_exe {
        return Err("Format d'installateur non pris en charge (.exe ou .msi requis).".to_string());
    }

    let file_name = if is_msi {
        "MonHubLauncher-Update.msi"
    } else {
        "MonHubLauncher-Update.exe"
    };
    let dest: PathBuf = std::env::temp_dir().join(file_name);
    let _ = fs::remove_file(&dest);
    let dest_str = dest.to_string_lossy().to_string();

    let status = Command::new("curl.exe")
        .args([
            "-fsSL",
            "--max-time",
            "180",
            "-A",
            "MonHubLauncher-Updater/1.0",
            "-o",
            &dest_str,
            "--",
            url,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Échec du téléchargement : {}", e))?;

    if !status.success() || !dest.exists() {
        let _ = fs::remove_file(&dest);
        return Err("Le téléchargement de la mise à jour a échoué (HTTP ou réseau).".to_string());
    }

    if let Err(err) = verify_installer_magic(&dest, is_msi) {
        let _ = fs::remove_file(&dest);
        return Err(err);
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
