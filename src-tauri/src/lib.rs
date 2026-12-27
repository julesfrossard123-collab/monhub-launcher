mod cloud;
mod config;
mod freegames;
mod friends;
mod gamemode;
mod games;
mod models;
mod mods;
mod movies;
mod music;
mod opera;
mod player;
mod remote;
mod updater;

use cloud::CloudGamingStatus;
use freegames::FreeGameOffer;
use friends::SteamFriend;
use gamemode::GameModeStatus;
use models::{
    AppConfig, CustomModProfile, DetectedTools, DriveInfo, GameEntry, ManualGame, ModGameProfile,
    MovieEntry, MusicAppStatus, MusicCollectionTrack, MusicNowPlaying, MusicTrackItem,
    NexusModPreview, OperaBookmark, RemotePairingInfo, SavedWindowState, SpotifyAuthStatus,
    SpotifyDiscoveryResult, SpotifyLibraryData, SteamInstallProgress, UninstalledGame,
    VideoWatchProgress,
};
use player::MediaProbeResult;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, PhysicalPosition, PhysicalSize, WindowEvent};
use updater::UpdateCheckResult;

static LAST_WINDOW_SAVE: OnceLock<Mutex<Instant>> = OnceLock::new();
static WINDOW_READY: OnceLock<Mutex<bool>> = OnceLock::new();

fn capture_window_state(win: &tauri::Window) -> Option<SavedWindowState> {
    if win.is_minimized().unwrap_or(false) {
        return None;
    }
    let pos = win.outer_position().ok()?;
    let size = win.outer_size().ok()?;
    // Ignore Windows minimized sentinel coordinates (-32000, -32000)
    if pos.x < -10000 || pos.y < -10000 || size.width < 300 || size.height < 200 {
        return None;
    }
    let maximized = win.is_maximized().unwrap_or(false);
    let monitor = win.current_monitor().ok().flatten();
    let (monitor_name, monitor_x, monitor_y) = match monitor {
        Some(m) => (
            m.name().map(|s| s.to_string()),
            m.position().x,
            m.position().y,
        ),
        None => (None, pos.x, pos.y),
    };
    Some(SavedWindowState {
        x: pos.x,
        y: pos.y,
        width: size.width,
        height: size.height,
        maximized,
        monitor_name,
        monitor_x,
        monitor_y,
    })
}

fn restore_window_state(win: &tauri::WebviewWindow) {
    let cfg = config::load_config();
    if let Some(saved) = cfg.window_state {
        if let Ok(monitors) = win.available_monitors() {
            // Find the exact monitor where the window was last located
            let target_monitor = monitors
                .iter()
                .find(|m| {
                    saved
                        .monitor_name
                        .as_ref()
                        .zip(m.name())
                        .map(|(a, b)| a == b)
                        .unwrap_or(false)
                })
                .or_else(|| {
                    monitors.iter().find(|m| {
                        let mp = m.position();
                        let ms = m.size();
                        let px = saved.monitor_x + 40;
                        let py = saved.monitor_y + 40;
                        px >= mp.x
                            && px < mp.x + ms.width as i32
                            && py >= mp.y
                            && py < mp.y + ms.height as i32
                    })
                });

            if let Some(m) = target_monitor {
                let mp = m.position();
                let ms = m.size();
                if saved.maximized {
                    // Move window inside the target monitor first so maximize() snaps to THAT monitor
                    let _ = win.set_position(PhysicalPosition::new(mp.x + 40, mp.y + 40));
                    let _ = win.maximize();
                } else {
                    let w = saved.width.clamp(960, ms.width);
                    let h = saved.height.clamp(640, ms.height);
                    let max_x = mp.x + (ms.width as i32 - w as i32).max(0);
                    let max_y = mp.y + (ms.height as i32 - h as i32).max(0);
                    let x = saved.x.clamp(mp.x, max_x);
                    let y = saved.y.clamp(mp.y, max_y);
                    let _ = win.set_size(PhysicalSize::new(w, h));
                    let _ = win.set_position(PhysicalPosition::new(x, y));
                }
                let _ = win.show();
                let _ = win.set_focus();
                return;
            }
        }
    }

    // First run (or disconnected monitor fallback): start maximized cleanly
    let _ = win.maximize();
    let _ = win.show();
    let _ = win.set_focus();
}

#[tauri::command]
fn get_config() -> AppConfig {
    config::load_config()
}

#[tauri::command]
fn save_app_config(new_config: AppConfig) -> Result<AppConfig, String> {
    config::update_config(|existing| {
        // Preserve backend-owned state/tokens/caches unconditionally so stale frontend snapshots
        // can never resurrect disconnected Spotify tokens or clobber saved window state & caches.
        let window_state = existing.window_state.clone();
        let cover_cache = existing.cover_cache.clone();
        let steam_name_cache = existing.steam_name_cache.clone();
        let saved_music_playlists = existing.saved_music_playlists.clone();
        let spotify_client_id = existing.spotify_client_id.clone();
        let spotify_access_token = existing.spotify_access_token.clone();
        let spotify_refresh_token = existing.spotify_refresh_token.clone();
        let spotify_token_expires_at = existing.spotify_token_expires_at;
        let remote_server = existing.remote_server.clone();
        let video_progress = existing.video_progress.clone();

        *existing = new_config;
        existing.window_state = window_state;
        existing.cover_cache = cover_cache;
        existing.steam_name_cache = steam_name_cache;
        existing.saved_music_playlists = saved_music_playlists;
        existing.spotify_client_id = spotify_client_id;
        existing.spotify_access_token = spotify_access_token;
        existing.spotify_refresh_token = spotify_refresh_token;
        existing.spotify_token_expires_at = spotify_token_expires_at;
        existing.remote_server = remote_server;
        existing.video_progress = video_progress;
    })
}

#[tauri::command]
async fn get_drives_info() -> Result<Vec<DriveInfo>, String> {
    tauri::async_runtime::spawn_blocking(config::get_drives_info)
        .await
        .map_err(|e| format!("Erreur disques: {}", e))
}

#[tauri::command]
fn delete_video_file(video_path: String) -> Result<(), String> {
    movies::delete_video_file(&video_path)
}

#[tauri::command]
async fn scan_mod_profiles() -> Result<Vec<ModGameProfile>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let cfg = config::load_config();
        mods::scan_mod_profiles(&cfg)
    })
    .await
    .map_err(|e| format!("Erreur thread scan mods: {}", e))
}

#[tauri::command]
async fn fetch_nexus_mods_preview(
    domain: String,
    limit: Option<u32>,
) -> Result<Vec<NexusModPreview>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        mods::fetch_nexus_mods_preview(&domain, limit.unwrap_or(6))
    })
    .await
    .map_err(|e| format!("Erreur thread Nexus Mods: {}", e))?
}

#[tauri::command]
fn toggle_single_mod(
    root_path: String,
    backup_path: String,
    file_name: String,
    enable: bool,
) -> Result<(), String> {
    mods::toggle_single_mod(&root_path, &backup_path, &file_name, enable)
}

#[tauri::command]
fn set_game_vanilla_mode(
    root_path: String,
    backup_path: String,
    kind: String,
    vanilla: bool,
) -> Result<String, String> {
    mods::set_vanilla_mode(&root_path, &backup_path, &kind, vanilla)
}

#[tauri::command]
fn add_mod_file(root_path: String, source_path: String) -> Result<(), String> {
    mods::add_mod_file(&root_path, &source_path)
}

#[tauri::command]
fn add_custom_mod_profile(game_name: String, folder_path: String) -> Result<AppConfig, String> {
    let mut cfg = config::load_config();
    let id = format!(
        "mod-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0)
    );
    cfg.custom_mod_profiles.push(CustomModProfile {
        id,
        game_name: game_name.trim().to_string(),
        folder_path,
    });
    config::save_config(&cfg)?;
    Ok(cfg)
}

#[tauri::command]
fn open_folder_in_explorer(folder_path: String) -> Result<(), String> {
    mods::open_folder_in_explorer(&folder_path)
}

#[tauri::command]
fn delete_single_mod(mod_path: String) -> Result<(), String> {
    mods::delete_single_mod(&mod_path)
}

#[tauri::command]
fn delete_all_mods(root_path: String, backup_path: String, kind: String) -> Result<String, String> {
    mods::delete_all_mods(&root_path, &backup_path, &kind)
}

#[tauri::command]
fn get_music_app_status() -> MusicAppStatus {
    music::detect_music_apps()
}

#[tauri::command]
async fn get_music_now_playing() -> Option<MusicNowPlaying> {
    tauri::async_runtime::spawn_blocking(music::get_now_playing)
        .await
        .ok()
        .flatten()
}

#[tauri::command]
async fn send_music_media_command(
    action: String,
    source: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        music::send_media_command(&action, source.as_deref())
    })
    .await
    .map_err(|e| format!("Erreur commande média : {}", e))?
}

#[tauri::command]
fn launch_music_app(service: String, uri: Option<String>) -> Result<(), String> {
    music::launch_music_app(&service, uri.as_deref())
}

#[tauri::command]
fn open_music_webview(app: tauri::AppHandle, service: String) -> Result<(), String> {
    let (label, title, url_str) = match service.as_str() {
        "deezer" => (
            "monhub-music-deezer",
            "MonHub Musique — Deezer",
            "https://www.deezer.com",
        ),
        _ => (
            "monhub-music-spotify",
            "MonHub Musique — Spotify",
            "https://open.spotify.com",
        ),
    };

    if let Some(existing) = app.get_webview_window(label) {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    let parsed: tauri::Url = url_str
        .parse()
        .map_err(|e| format!("URL invalide : {}", e))?;

    tauri::WebviewWindowBuilder::new(&app, label, tauri::WebviewUrl::External(parsed))
        .title(title)
        .inner_size(1180.0, 780.0)
        .min_inner_size(820.0, 560.0)
        .center()
        .build()
        .map_err(|e| format!("Impossible d'ouvrir le lecteur intégré : {}", e))?;

    Ok(())
}

#[tauri::command]
async fn search_music_tracks(query: String) -> Result<Vec<MusicTrackItem>, String> {
    tauri::async_runtime::spawn_blocking(move || music::search_music(&query))
        .await
        .map_err(|e| format!("Erreur recherche musique : {}", e))?
}

#[tauri::command]
async fn add_music_playlist(url: String, custom_title: Option<String>) -> Result<AppConfig, String> {
    let item = tauri::async_runtime::spawn_blocking(move || {
        music::resolve_music_playlist_url(&url, custom_title.as_deref())
    })
    .await
    .map_err(|e| format!("Erreur résolution playlist : {}", e))??;

    let mut cfg = config::load_config();
    cfg.saved_music_playlists.retain(|p| p.id != item.id);
    cfg.saved_music_playlists.insert(0, item);
    config::save_config(&cfg)?;
    Ok(cfg)
}

#[tauri::command]
fn remove_music_playlist(id: String) -> Result<AppConfig, String> {
    let mut cfg = config::load_config();
    cfg.saved_music_playlists.retain(|p| p.id != id);
    config::save_config(&cfg)?;
    Ok(cfg)
}

#[tauri::command]
fn set_music_service(service: String) -> Result<AppConfig, String> {
    let mut cfg = config::load_config();
    cfg.music_service = if service == "deezer" {
        "deezer".to_string()
    } else {
        "spotify".to_string()
    };
    config::save_config(&cfg)?;
    Ok(cfg)
}

#[tauri::command]
async fn seek_music_position(position_secs: f64) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || music::seek_music_position(position_secs))
        .await
        .map_err(|e| format!("Erreur déplacement lecture : {}", e))?
}

#[tauri::command]
async fn set_music_shuffle(enabled: bool) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || music::set_music_shuffle(enabled))
        .await
        .map_err(|e| format!("Erreur mode aléatoire : {}", e))?
}

#[tauri::command]
async fn set_music_repeat(mode: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || music::set_music_repeat(&mode))
        .await
        .map_err(|e| format!("Erreur mode boucle : {}", e))?
}

#[tauri::command]
async fn set_music_volume(volume_percent: u32) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || music::set_music_volume(volume_percent))
        .await
        .map_err(|e| format!("Erreur volume : {}", e))?
}

#[tauri::command]
async fn spotify_smart_shuffle_boost() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(music::spotify_smart_shuffle_boost)
        .await
        .map_err(|e| format!("Erreur shuffle intelligent : {}", e))?
}

#[tauri::command]
async fn spotify_play_discovery_radio(mode: String) -> Result<SpotifyDiscoveryResult, String> {
    tauri::async_runtime::spawn_blocking(move || music::spotify_play_discovery_radio(&mode))
        .await
        .map_err(|e| format!("Erreur radio découverte : {}", e))?
}

#[tauri::command]
async fn spotify_check_track_liked(track_uri: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || music::spotify_check_track_liked(&track_uri))
        .await
        .map_err(|e| format!("Erreur vérification titre liké : {}", e))?
}

#[tauri::command]
async fn spotify_set_track_liked(track_uri: String, liked: bool) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || music::spotify_set_track_liked(&track_uri, liked))
        .await
        .map_err(|e| format!("Erreur mise à jour titre liké : {}", e))?
}

#[tauri::command]
async fn spotify_start_auth(client_id: String) -> Result<SpotifyAuthStatus, String> {
    tauri::async_runtime::spawn_blocking(move || music::spotify_start_auth(&client_id))
        .await
        .map_err(|e| format!("Erreur authentification Spotify : {}", e))?
}

#[tauri::command]
async fn spotify_get_auth_status() -> SpotifyAuthStatus {
    tauri::async_runtime::spawn_blocking(music::spotify_get_auth_status)
        .await
        .unwrap_or(SpotifyAuthStatus {
            connected: false,
            client_id: None,
            display_name: None,
            product: None,
            avatar_url: None,
        })
}

#[tauri::command]
fn spotify_disconnect() -> Result<(), String> {
    music::spotify_disconnect()
}

#[tauri::command]
fn spotify_cancel_auth() {
    music::spotify_cancel_auth();
}

#[tauri::command]
async fn spotify_get_library() -> Result<SpotifyLibraryData, String> {
    tauri::async_runtime::spawn_blocking(music::spotify_get_library)
        .await
        .map_err(|e| format!("Erreur bibliothèque Spotify : {}", e))?
}

#[tauri::command]
async fn spotify_get_collection_tracks(
    kind: String,
    item_id: String,
) -> Result<Vec<MusicCollectionTrack>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        music::spotify_get_collection_tracks(&kind, &item_id)
    })
    .await
    .map_err(|e| format!("Erreur pistes Spotify : {}", e))?
}

#[tauri::command]
async fn spotify_play_uri(
    context_uri: Option<String>,
    track_uri: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        music::spotify_play_uri(context_uri.as_deref(), track_uri.as_deref())
    })
    .await
    .map_err(|e| format!("Erreur lecture Spotify : {}", e))?
}

#[tauri::command]
async fn get_deezer_collection_tracks(
    kind: String,
    item_id: String,
) -> Result<Vec<MusicCollectionTrack>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        music::get_deezer_collection_tracks(&kind, &item_id)
    })
    .await
    .map_err(|e| format!("Erreur pistes Deezer : {}", e))?
}

#[tauri::command]
fn get_detected_tools() -> DetectedTools {
    config::detect_tools()
}

#[tauri::command]
fn scan_games() -> Vec<GameEntry> {
    let cfg = config::load_config();
    let list = games::scan_all_games(&cfg);
    remote::update_games_cache(list.clone());
    list
}

#[tauri::command]
fn scan_uninstalled_games() -> Vec<UninstalledGame> {
    let cfg = config::load_config();
    let list = games::scan_uninstalled_games(&cfg);
    remote::update_uninstalled_games_cache(list.clone());
    list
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
fn uninstall_game(
    game_id: String,
    platform: String,
    name: String,
    launch_target: String,
    install_dir: Option<String>,
) -> Result<String, String> {
    games::uninstall_game(
        &game_id,
        &platform,
        &name,
        &launch_target,
        install_dir.as_deref(),
    )
}

#[tauri::command]
fn get_steam_install_progress(app_id: String) -> SteamInstallProgress {
    games::get_steam_install_progress(&app_id)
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
    let list = movies::scan_movies(&cfg.movie_folders);
    remote::update_catalog_cache(list.clone());
    list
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
async fn get_remote_pairing_info() -> Result<RemotePairingInfo, String> {
    tauri::async_runtime::spawn_blocking(remote::get_pairing_info)
        .await
        .map_err(|e| format!("Erreur thread appairage mobile: {}", e))
}

#[tauri::command]
async fn set_remote_server_settings(
    enabled: bool,
    port: u16,
    minimize_to_tray: bool,
    auto_start_windows: bool,
) -> Result<RemotePairingInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        remote::set_remote_settings(enabled, port, minimize_to_tray, auto_start_windows)
    })
    .await
    .map_err(|e| format!("Erreur thread config serveur mobile: {}", e))?
}

#[tauri::command]
async fn regenerate_remote_token() -> Result<RemotePairingInfo, String> {
    tauri::async_runtime::spawn_blocking(remote::regenerate_auth_token)
        .await
        .map_err(|e| format!("Erreur thread regénération jeton: {}", e))?
}

#[tauri::command]
async fn get_cloud_gaming_status() -> Result<CloudGamingStatus, String> {
    tauri::async_runtime::spawn_blocking(cloud::detect_cloud_status)
        .await
        .map_err(|e| format!("Erreur statut Cloud Gaming : {}", e))
}

#[tauri::command]
fn trim_launcher_memory() -> u64 {
    gamemode::trim_launcher_memory()
}

#[tauri::command]
fn get_game_mode_status() -> GameModeStatus {
    gamemode::get_status()
}

#[tauri::command]
async fn toggle_game_mode(
    app: tauri::AppHandle,
    enable: bool,
    fullscreen_console: Option<bool>,
) -> Result<GameModeStatus, String> {
    let want_fullscreen = fullscreen_console.unwrap_or(true);
    let status = tauri::async_runtime::spawn_blocking(move || {
        if enable {
            gamemode::enable_game_mode(false, want_fullscreen)
        } else {
            gamemode::disable_game_mode(false)
        }
    })
    .await
    .map_err(|e| format!("Erreur Mode Jeu : {}", e))?;

    if let Some(win) = app.get_webview_window("main") {
        if enable && want_fullscreen {
            let _ = win.set_fullscreen(true);
        } else if !enable {
            let _ = win.set_fullscreen(false);
        }
    }

    Ok(status)
}

#[tauri::command]
fn install_vigem_driver() -> Result<String, String> {
    cloud::install_vigem_driver()
}

#[tauri::command]
async fn configure_remote_firewall(port: u16) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || remote::configure_firewall_rule(port))
        .await
        .map_err(|e| format!("Erreur thread pare-feu: {}", e))?
}

#[tauri::command]
fn get_video_progress_map() -> HashMap<String, VideoWatchProgress> {
    config::get_video_progress_map()
}

#[tauri::command]
fn save_video_progress(
    media_id: String,
    category: String,
    position_secs: f64,
    duration_secs: f64,
) -> Result<Option<VideoWatchProgress>, String> {
    config::save_video_progress(&media_id, &category, position_secs, duration_secs)
}

#[tauri::command]
fn detect_steam_id() -> Option<String> {
    friends::detect_steam_id64()
}

#[tauri::command]
async fn get_steam_friends(
    api_key: Option<String>,
    steam_id: Option<String>,
) -> Result<Vec<SteamFriend>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cfg = config::load_config();
        let key = api_key
            .filter(|s| !s.trim().is_empty())
            .or(cfg.steam_api_key)
            .unwrap_or_default();
        let sid = steam_id
            .filter(|s| !s.trim().is_empty())
            .or(cfg.steam_id)
            .or_else(friends::detect_steam_id64)
            .unwrap_or_default();
        friends::get_steam_friends(&key, &sid)
    })
    .await
    .map_err(|e| format!("Erreur thread amis Steam: {}", e))?
}

#[tauri::command]
async fn get_free_games() -> Result<Vec<FreeGameOffer>, String> {
    tauri::async_runtime::spawn_blocking(freegames::get_free_games)
        .await
        .map_err(|e| format!("Erreur thread jeux gratuits: {}", e))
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
    remote::start_if_enabled();
    let launched_minimized = std::env::args().any(|a| a == "--minimized");

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(move |app| {
            // Setup Windows System Tray icon & menu so MonHub PC stays alive for remote mobile streaming
            let open_item = MenuItem::with_id(app, "tray_open", "Ouvrir MonHub", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(
                app,
                "tray_quit",
                "Quitter MonHub (arrête le serveur mobile)",
                true,
                None::<&str>,
            )?;
            let tray_menu = Menu::with_items(app, &[&open_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id("monhub-tray")
                .tooltip("MonHub Launcher")
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app_handle, event| match event.id.as_ref() {
                    "tray_open" => {
                        if let Some(win) = app_handle.get_webview_window("main") {
                            let _ = win.unminimize();
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                    "tray_quit" => {
                        remote::shutdown_all_hls_sessions();
                        cloud::shutdown_all_cloud_sessions();
                        gamemode::disable_game_mode(false);
                        app_handle.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app_handle = tray.app_handle();
                        if let Some(win) = app_handle.get_webview_window("main") {
                            let _ = win.unminimize();
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _ = tray_builder.build(app);

            let cfg = config::load_config();
            let start_hidden =
                launched_minimized && cfg.remote_server.enabled && cfg.remote_server.minimize_to_tray;

            if let Some(win) = app.get_webview_window("main") {
                if start_hidden {
                    let _ = win.hide();
                } else {
                    restore_window_state(&win);
                }
            }
            if let Ok(mut ready) = WINDOW_READY.get_or_init(|| Mutex::new(false)).lock() {
                *ready = true;
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            let ready = WINDOW_READY
                .get_or_init(|| Mutex::new(false))
                .lock()
                .map(|g| *g)
                .unwrap_or(false);
            if !ready {
                return;
            }
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    if let Some(state) = capture_window_state(window) {
                        config::save_window_state(state);
                    }
                    let cfg = config::load_config();
                    if cfg.remote_server.enabled && cfg.remote_server.minimize_to_tray {
                        api.prevent_close();
                        let _ = window.hide();
                        let _ = gamemode::trim_launcher_memory();
                    } else {
                        remote::shutdown_all_hls_sessions();
                        cloud::shutdown_all_cloud_sessions();
                        gamemode::disable_game_mode(false);
                    }
                }
                WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
                    let lock = LAST_WINDOW_SAVE
                        .get_or_init(|| Mutex::new(Instant::now() - Duration::from_secs(5)));
                    let should_save = lock
                        .lock()
                        .map(|mut last| {
                            if last.elapsed() >= Duration::from_millis(900) {
                                *last = Instant::now();
                                true
                            } else {
                                false
                            }
                        })
                        .unwrap_or(false);
                    if should_save {
                        if let Some(state) = capture_window_state(window) {
                            config::save_window_state(state);
                        }
                    }
                }
                _ => {}
            }
        })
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
            uninstall_game,
            get_steam_install_progress,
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
            get_remote_pairing_info,
            set_remote_server_settings,
            regenerate_remote_token,
            configure_remote_firewall,
            get_cloud_gaming_status,
            install_vigem_driver,
            get_game_mode_status,
            toggle_game_mode,
            trim_launcher_memory,
            get_video_progress_map,
            save_video_progress,
            submit_feedback,
            get_app_version,
            check_for_updates,
            download_and_install_update,
            get_free_games,
            detect_steam_id,
            get_steam_friends,
            get_drives_info,
            delete_video_file,
            scan_mod_profiles,
            fetch_nexus_mods_preview,
            toggle_single_mod,
            set_game_vanilla_mode,
            add_mod_file,
            add_custom_mod_profile,
            open_folder_in_explorer,
            delete_single_mod,
            delete_all_mods,
            get_music_app_status,
            get_music_now_playing,
            send_music_media_command,
            launch_music_app,
            open_music_webview,
            search_music_tracks,
            add_music_playlist,
            remove_music_playlist,
            set_music_service,
            seek_music_position,
            set_music_shuffle,
            set_music_repeat,
            set_music_volume,
            spotify_smart_shuffle_boost,
            spotify_play_discovery_radio,
            spotify_check_track_liked,
            spotify_set_track_liked,
            spotify_start_auth,
            spotify_cancel_auth,
            spotify_get_auth_status,
            spotify_disconnect,
            spotify_get_library,
            spotify_get_collection_tracks,
            spotify_play_uri,
            get_deezer_collection_tracks,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
