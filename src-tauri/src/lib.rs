mod config;
mod games;
mod models;
mod movies;
mod opera;
mod player;
mod updater;

use models::{
    AppConfig, DetectedTools, GameEntry, ManualGame, MovieEntry, OperaBookmark, UninstalledGame,
};
use player::MediaProbeResult;
use std::collections::HashMap;
use updater::UpdateCheckResult;

#[tauri::command]
fn get_config() -> AppConfig {
    config::load_config()
}

#[tauri::command]
fn save_app_config(new_config: AppConfig) -> Result<AppConfig, String> {
    config::save_config(&new_config)?;
    Ok(new_config)
}

#[tauri::command]
fn get_detected_tools() -> DetectedTools {
    config::detect_tools()
}

#[tauri::command]
fn scan_games() -> Vec<GameEntry> {
    let cfg = config::load_config();
    games::scan_all_games(&cfg)
}

#[tauri::command]
fn scan_uninstalled_games() -> Vec<UninstalledGame> {
    let cfg = config::load_config();
    games::scan_uninstalled_games(&cfg)
}

#[tauri::command]
async fn resolve_steam_app_name(app_id: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || games::resolve_steam_app_name(&app_id))
        .await
        .map_err(|e| format!("Erreur thread nom Steam: {}", e))?
}

#[tauri::command]
fn add_manual_game(name: String, exe_path: String, cover_path: Option<String>) -> Result<AppConfig, String> {
    let mut cfg = config::load_config();
    let id = format!(
        "manual-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0)
    );
    cfg.manual_games.push(ManualGame {
        id,
        name: name.trim().to_string(),
        exe_path,
        cover_path: cover_path.filter(|s| !s.trim().is_empty()),
    });
    config::save_config(&cfg)?;
    Ok(cfg)
}

#[tauri::command]
fn remove_manual_game(id: String) -> Result<AppConfig, String> {
    let mut cfg = config::load_config();
    cfg.manual_games.retain(|g| g.id != id);
    config::save_config(&cfg)?;
    Ok(cfg)
}

#[tauri::command]
fn launch_game(launch_target: String, launch_type: String) -> Result<(), String> {
    games::launch_game(&launch_target, &launch_type)
}

#[tauri::command]
fn set_item_category(id: String, category: String) -> Result<AppConfig, String> {
    let mut cfg = config::load_config();
    cfg.category_overrides.insert(id, category);
    config::save_config(&cfg)?;
    Ok(cfg)
}

#[tauri::command]
async fn resolve_game_cover(game_id: String, game_name: String) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || games::resolve_game_cover(&game_id, &game_name))
        .await
        .map_err(|e| format!("Erreur thread jaquette: {}", e))?
}

#[tauri::command]
async fn extract_software_icons(
    items: Vec<(String, String)>,
) -> Result<HashMap<String, String>, String> {
    tauri::async_runtime::spawn_blocking(move || games::extract_app_icons(items))
        .await
        .map_err(|e| format!("Erreur thread icônes: {}", e))?
}

#[tauri::command]
fn hide_item(id: String) -> Result<AppConfig, String> {
    let mut cfg = config::load_config();
    if !cfg.hidden_items.contains(&id) {
        cfg.hidden_items.push(id);
        config::save_config(&cfg)?;
    }
    Ok(cfg)
}

#[tauri::command]
fn restore_hidden_items() -> Result<AppConfig, String> {
    let mut cfg = config::load_config();
    cfg.hidden_items.clear();
    config::save_config(&cfg)?;
    Ok(cfg)
}

#[tauri::command]
fn launch_opera_gx(url: Option<String>) -> Result<(), String> {
    let cfg = config::load_config();
    opera::launch_browser(
        url.as_deref(),
        &cfg.browser_id,
        cfg.opera_gx_path.as_deref(),
    )
}

#[tauri::command]
fn add_opera_bookmark(title: String, url: String, color: Option<String>) -> Result<AppConfig, String> {
    let mut cfg = config::load_config();
    let id = format!(
        "bm-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0)
    );
    cfg.opera_bookmarks.push(OperaBookmark {
        id,
        title: title.trim().to_string(),
        url: url.trim().to_string(),
        color,
    });
    config::save_config(&cfg)?;
    Ok(cfg)
}

#[tauri::command]
fn remove_opera_bookmark(id: String) -> Result<AppConfig, String> {
    let mut cfg = config::load_config();
    cfg.opera_bookmarks.retain(|b| b.id != id);
    config::save_config(&cfg)?;
    Ok(cfg)
}

#[tauri::command]
fn scan_movies() -> Vec<MovieEntry> {
    let cfg = config::load_config();
    movies::scan_movies(&cfg.movie_folders)
}

#[tauri::command]
fn add_movie_folder(folder_path: String) -> Result<AppConfig, String> {
    let mut cfg = config::load_config();
    if !cfg
        .movie_folders
        .iter()
        .any(|f| f.eq_ignore_ascii_case(&folder_path))
    {
        cfg.movie_folders.push(folder_path);
        config::save_config(&cfg)?;
    }
    Ok(cfg)
}

#[tauri::command]
fn remove_movie_folder(folder_path: String) -> Result<AppConfig, String> {
    let mut cfg = config::load_config();
    cfg.movie_folders
        .retain(|f| !f.eq_ignore_ascii_case(&folder_path));
    config::save_config(&cfg)?;
    Ok(cfg)
}

#[tauri::command]
fn play_movie_vlc(video_path: String) -> Result<(), String> {
    let cfg = config::load_config();
    movies::launch_in_vlc(&video_path, cfg.vlc_path.as_deref())
}

#[tauri::command]
async fn extract_video_thumbnails(paths: Vec<String>) -> Result<HashMap<String, String>, String> {
    tauri::async_runtime::spawn_blocking(move || movies::extract_video_thumbnails(paths))
        .await
        .map_err(|e| format!("Erreur thread miniatures: {}", e))?
}

#[tauri::command]
fn get_media_server_port() -> u16 {
    player::get_server_port()
}

#[tauri::command]
fn register_media_file(file_path: String) -> String {
    player::register_media_file(file_path)
}

#[tauri::command]
async fn probe_media_tracks(video_path: String) -> Result<MediaProbeResult, String> {
    tauri::async_runtime::spawn_blocking(move || player::probe_media_tracks(&video_path))
        .await
        .map_err(|e| format!("Erreur thread ffprobe: {}", e))?
}

#[tauri::command]
fn get_app_version() -> String {
    updater::CURRENT_VERSION.to_string()
}

#[tauri::command]
async fn check_for_updates(url_override: Option<String>) -> Result<UpdateCheckResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cfg = config::load_config();
        let target_url = url_override
            .filter(|s| !s.trim().is_empty())
            .or_else(|| cfg.update_manifest_url.filter(|s| !s.trim().is_empty()))
            .unwrap_or_else(|| updater::DEFAULT_UPDATE_URL.to_string());
        updater::check_for_updates(&target_url)
    })
    .await
    .map_err(|e| format!("Erreur thread mise à jour: {}", e))?
}

#[tauri::command]
async fn download_and_install_update(download_url: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || updater::download_and_install_update(&download_url))
        .await
        .map_err(|e| format!("Erreur thread téléchargement: {}", e))?
}

#[tauri::command]
async fn submit_feedback(
    kind: String,
    author: String,
    title: String,
    message: String,
    system_info: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;

        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);

        let dir = dirs::config_dir()
            .unwrap_or_else(|| std::path::PathBuf::from("."))
            .join("MonHubLauncher")
            .join("feedbacks");
        std::fs::create_dir_all(&dir)
            .map_err(|e| format!("Impossible de créer le dossier feedbacks: {}", e))?;

        let report = serde_json::json!({
            "timestamp": ts,
            "kind": kind,
            "author": if author.trim().is_empty() { "Anonyme" } else { author.trim() },
            "title": title.trim(),
            "message": message.trim(),
            "systemInfo": system_info,
        });

        let file_path = dir.join(format!("feedback-{}.json", ts));
        let pretty = serde_json::to_string_pretty(&report)
            .map_err(|e| format!("Erreur JSON feedback: {}", e))?;
        std::fs::write(&file_path, &pretty)
            .map_err(|e| format!("Impossible d'enregistrer le feedback: {}", e))?;

        let cfg = config::load_config();
        if let Some(webhook) = cfg.feedback_webhook_url.filter(|u| !u.trim().is_empty()) {
            let emoji = if kind == "bug" {
                "🐛"
            } else if kind == "idea" {
                "💡"
            } else {
                "💬"
            };
            let payload = serde_json::json!({
                "embeds": [{
                    "title": format!("{} [{}] {}", emoji, kind.to_uppercase(), title.trim()),
                    "description": message.trim(),
                    "color": if kind == "bug" { 15548997 } else if kind == "idea" { 5793266 } else { 10070709 },
                    "fields": [
                        { "name": "Auteur", "value": if author.trim().is_empty() { "Anonyme" } else { author.trim() }, "inline": true },
                        { "name": "Infos système", "value": system_info, "inline": true }
                    ]
                }]
            });
            let payload_str = serde_json::to_string(&payload).unwrap_or_default();
            let out = std::process::Command::new("curl.exe")
                .args([
                    "-sS",
                    "--max-time",
                    "8",
                    "-H",
                    "Content-Type: application/json",
                    "-d",
                    &payload_str,
                    webhook.trim(),
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
            if let Ok(res) = out {
                if res.status.success() {
                    return Ok("Feedback envoyé sur Discord et sauvegardé localement !".to_string());
                }
            }
        }

        Ok(format!(
            "Feedback enregistré dans {}",
            file_path.to_string_lossy()
        ))
    })
    .await
    .map_err(|e| format!("Erreur thread feedback: {}", e))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    player::start_media_server();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            get_config,
            save_app_config,
            get_detected_tools,
            scan_games,
            scan_uninstalled_games,
            resolve_steam_app_name,
            add_manual_game,
            remove_manual_game,
            launch_game,
            set_item_category,
            resolve_game_cover,
            extract_software_icons,
            hide_item,
            restore_hidden_items,
            launch_opera_gx,
            add_opera_bookmark,
            remove_opera_bookmark,
            scan_movies,
            add_movie_folder,
            remove_movie_folder,
            play_movie_vlc,
            extract_video_thumbnails,
            get_media_server_port,
            register_media_file,
            probe_media_tracks,
            submit_feedback,
            get_app_version,
            check_for_updates,
            download_and_install_update,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
