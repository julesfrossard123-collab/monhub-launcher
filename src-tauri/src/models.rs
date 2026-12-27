use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameEntry {
    pub id: String,
    pub name: String,
    pub platform: String, // "steam" | "epic" | "ubisoft" | "xbox" | "battlenet" | "windows" | "manual"
    pub category: String, // "game" | "software"
    pub launch_target: String,
    pub launch_type: String, // "uri" | "exe"
    pub install_dir: Option<String>,
    pub install_drive: Option<String>,
    pub playtime_minutes: Option<u64>,
    pub last_played: Option<u64>,
    pub cover_path: Option<String>,
    pub cover_url: Option<String>,
    pub is_manual: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManualGame {
    pub id: String,
    pub name: String,
    pub exe_path: String,
    pub cover_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OperaBookmark {
    pub id: String,
    pub title: String,
    pub url: String,
    pub color: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MovieEntry {
    pub id: String,
    #[serde(default)]
    pub media_id: String,
    pub title: String,
    pub file_name: String,
    pub file_path: String,
    pub folder_name: String,
    pub drive: String,
    pub category: String, // "movie" | "capture" | "other"
    pub game_group: Option<String>,
    pub thumb_path: Option<String>,
    pub extension: String,
    pub size_bytes: u64,
    pub modified_ts: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UninstalledGame {
    pub id: String,
    pub app_id: String,
    pub name: String,
    pub platform: String,
    pub install_uri: String,
    pub playtime_minutes: Option<u64>,
    pub last_played: Option<u64>,
    pub cover_path: Option<String>,
    pub cover_url: Option<String>,
    pub name_resolved: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamInstallProgress {
    pub app_id: String,
    pub status: String, // "not_installed" | "downloading" | "staging" | "paused" | "installed"
    pub percent: f64,
    pub bytes_downloaded: u64,
    pub bytes_total: u64,
    pub speed_bytes_per_sec: u64,
}

fn default_browser_id() -> String {
    "opera_gx".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedBrowser {
    pub id: String,
    pub name: String,
    pub exe_path: Option<String>,
    pub installed: bool,
}

fn default_theme() -> String {
    "obsidian".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModEntry {
    pub id: String,
    pub name: String,
    pub file_name: String,
    pub path: String,
    pub enabled: bool,
    pub is_dir: bool,
    pub size_bytes: u64,
    #[serde(default)]
    pub version: Option<String>,
    #[serde(default)]
    pub thumbnail_url: Option<String>,
    #[serde(default)]
    pub website_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModGameProfile {
    pub id: String,
    pub game_name: String,
    pub kind: String,   // "gtav" | "folder"
    pub source: String, // "nexus" | "curseforge" | "custom"
    pub root_path: String,
    pub backup_path: String,
    pub active_count: usize,
    pub disabled_count: usize,
    pub is_vanilla: bool,
    pub mods: Vec<ModEntry>,
    #[serde(default)]
    pub nexus_domain: Option<String>,
    #[serde(default)]
    pub mc_version: Option<String>,
    #[serde(default)]
    pub mod_loader: Option<String>,
    #[serde(default)]
    pub cover_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NexusModPreview {
    pub mod_id: u64,
    pub name: String,
    pub summary: String,
    pub author: String,
    pub picture_url: Option<String>,
    pub endorsements: u64,
    pub downloads: u64,
    pub version: String,
    pub mod_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomModProfile {
    pub id: String,
    pub game_name: String,
    pub folder_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveInfo {
    pub drive: String,
    pub free_gb: f64,
    pub total_gb: f64,
    pub used_percent: u32,
}

fn default_accent() -> String {
    "indigo".to_string()
}

fn default_bg_blur() -> u32 {
    6
}

fn default_bg_dim() -> u32 {
    62
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedWindowState {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub maximized: bool,
    #[serde(default)]
    pub monitor_name: Option<String>,
    #[serde(default)]
    pub monitor_x: i32,
    #[serde(default)]
    pub monitor_y: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedMusicPlaylist {
    pub id: String,
    pub service: String, // "spotify" | "deezer"
    pub kind: String,    // "playlist" | "album" | "track" | "artist"
    pub item_id: String,
    pub title: String,
    #[serde(default)]
    pub cover_url: Option<String>,
    pub embed_url: String,
    pub external_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicAppStatus {
    pub spotify_installed: bool,
    pub spotify_path: Option<String>,
    #[serde(default)]
    pub spotify_running: bool,
    pub deezer_installed: bool,
    pub deezer_path: Option<String>,
    #[serde(default)]
    pub deezer_running: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicNowPlaying {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub source: String, // "spotify" | "deezer" | "monhub" | "other"
    pub is_playing: bool,
    pub thumbnail_data_url: Option<String>,
    #[serde(default)]
    pub position_secs: f64,
    #[serde(default)]
    pub duration_secs: f64,
    #[serde(default)]
    pub device_name: Option<String>,
    #[serde(default)]
    pub track_uri: Option<String>,
    #[serde(default)]
    pub shuffle_state: bool,
    #[serde(default)]
    pub smart_shuffle_state: Option<bool>,
    #[serde(default)]
    pub repeat_state: String, // "off" | "context" | "track"
    #[serde(default)]
    pub volume_percent: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyAuthStatus {
    pub connected: bool,
    #[serde(default)]
    pub client_id: Option<String>,
    #[serde(default)]
    pub display_name: Option<String>,
    #[serde(default)]
    pub product: Option<String>,
    #[serde(default)]
    pub avatar_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicCollectionItem {
    pub id: String,
    pub service: String, // "spotify" | "deezer"
    pub kind: String,    // "liked" | "playlist" | "album"
    pub title: String,
    pub subtitle: String,
    #[serde(default)]
    pub cover_url: Option<String>,
    pub track_count: u64,
    pub uri: String,
    pub external_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyLibraryData {
    pub liked_count: u64,
    pub playlists: Vec<MusicCollectionItem>,
    pub albums: Vec<MusicCollectionItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyDiscoveryResult {
    pub message: String,
    pub mode: String,
    pub themes: Vec<String>,
    pub track_count: usize,
    pub first_cover_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicCollectionTrack {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    #[serde(default)]
    pub cover_url: Option<String>,
    pub duration_secs: u64,
    pub uri: String,
    #[serde(default)]
    pub context_uri: Option<String>,
    pub external_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicTrackItem {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub album_id: Option<String>,
    pub duration_secs: u64,
    pub cover_url: Option<String>,
    pub preview_url: Option<String>,
    pub deezer_url: String,
    pub spotify_search_url: String,
}

fn default_music_service() -> String {
    "spotify".to_string()
}

fn default_accent_hex() -> String {
    "#6366f1".to_string()
}

fn default_secondary_hex() -> String {
    "#a855f7".to_string()
}

fn default_bg_effect() -> String {
    "none".to_string()
}

fn default_bg_effect_intensity() -> u32 {
    55
}

fn default_shelf_material() -> String {
    "walnut".to_string()
}

fn default_shelf_led_mode() -> String {
    "accent".to_string()
}

fn default_shelf_led_hex() -> String {
    "#ffffff".to_string()
}

fn default_shelf_led_intensity() -> u32 {
    80
}

fn default_box_size() -> String {
    "normal".to_string()
}

fn default_shelf_glass_opacity() -> u32 {
    92
}

fn default_ui_radius() -> String {
    "balanced".to_string()
}

fn default_ui_font() -> String {
    "modern".to_string()
}

fn default_startup_tab() -> String {
    "games".to_string()
}

fn default_tab_order() -> Vec<String> {
    vec![
        "games".to_string(),
        "mods".to_string(),
        "free".to_string(),
        "friends".to_string(),
        "movies".to_string(),
        "music".to_string(),
        "opera".to_string(),
    ]
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedAppearancePreset {
    pub id: String,
    pub name: String,
    pub appearance: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppearanceConfig {
    #[serde(default = "default_accent_hex")]
    pub accent_hex: String,
    #[serde(default = "default_secondary_hex")]
    pub secondary_hex: String,
    #[serde(default)]
    pub chameleon_mode: bool,
    #[serde(default = "default_bg_effect")]
    pub bg_effect: String,
    #[serde(default = "default_bg_effect_intensity")]
    pub bg_effect_intensity: u32,
    #[serde(default)]
    pub bg_media_path: Option<String>,
    #[serde(default = "default_bg_blur")]
    pub bg_blur: u32,
    #[serde(default = "default_bg_dim")]
    pub bg_dim: u32,
    #[serde(default = "default_shelf_material")]
    pub shelf_material: String,
    #[serde(default = "default_shelf_led_mode")]
    pub shelf_led_mode: String,
    #[serde(default = "default_shelf_led_hex")]
    pub shelf_led_hex: String,
    #[serde(default = "default_shelf_led_intensity")]
    pub shelf_led_intensity: u32,
    #[serde(default = "default_box_size")]
    pub box_size: String,
    #[serde(default = "default_shelf_glass_opacity")]
    pub shelf_glass_opacity: u32,
    #[serde(default = "default_ui_radius")]
    pub ui_radius: String,
    #[serde(default = "default_ui_font")]
    pub ui_font: String,
    #[serde(default = "default_startup_tab")]
    pub startup_tab: String,
    #[serde(default)]
    pub hidden_tabs: Vec<String>,
    #[serde(default = "default_tab_order")]
    pub tab_order: Vec<String>,
    #[serde(default)]
    pub custom_presets: Vec<SavedAppearancePreset>,
}

impl Default for AppearanceConfig {
    fn default() -> Self {
        Self {
            accent_hex: default_accent_hex(),
            secondary_hex: default_secondary_hex(),
            chameleon_mode: false,
            bg_effect: default_bg_effect(),
            bg_effect_intensity: default_bg_effect_intensity(),
            bg_media_path: None,
            bg_blur: default_bg_blur(),
            bg_dim: default_bg_dim(),
            shelf_material: default_shelf_material(),
            shelf_led_mode: default_shelf_led_mode(),
            shelf_led_hex: default_shelf_led_hex(),
            shelf_led_intensity: default_shelf_led_intensity(),
            box_size: default_box_size(),
            shelf_glass_opacity: default_shelf_glass_opacity(),
            ui_radius: default_ui_radius(),
            ui_font: default_ui_font(),
            startup_tab: default_startup_tab(),
            hidden_tabs: Vec::new(),
            tab_order: default_tab_order(),
            custom_presets: Vec::new(),
        }
    }
}

fn default_remote_port() -> u16 {
    38420
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteServerConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_remote_port")]
    pub port: u16,
    #[serde(default)]
    pub auth_token: String,
    #[serde(default = "default_true")]
    pub minimize_to_tray: bool,
    #[serde(default)]
    pub auto_start_windows: bool,
}

impl Default for RemoteServerConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            port: default_remote_port(),
            auth_token: String::new(),
            minimize_to_tray: true,
            auto_start_windows: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoWatchProgress {
    pub position_secs: f64,
    pub duration_secs: f64,
    pub updated_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemotePairingInfo {
    pub enabled: bool,
    pub running: bool,
    pub port: u16,
    pub pc_name: String,
    pub auth_token: String,
    pub minimize_to_tray: bool,
    pub auto_start_windows: bool,
    pub lan_url: Option<String>,
    pub tailscale_url: Option<String>,
    pub tailscale_connected: bool,
    pub ffmpeg_available: bool,
    pub hw_encoder: String,
    pub qr_payload: String,
}

fn default_bookmarks() -> Vec<OperaBookmark> {
    vec![
        OperaBookmark {
            id: "default-youtube".to_string(),
            title: "YouTube".to_string(),
            url: "https://www.youtube.com".to_string(),
            color: Some("#ef4444".to_string()),
        },
        OperaBookmark {
            id: "default-twitch".to_string(),
            title: "Twitch".to_string(),
            url: "https://www.twitch.tv".to_string(),
            color: Some("#a855f7".to_string()),
        },
        OperaBookmark {
            id: "default-discord".to_string(),
            title: "Discord".to_string(),
            url: "https://discord.com/app".to_string(),
            color: Some("#6366f1".to_string()),
        },
    ]
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    #[serde(default = "default_browser_id")]
    pub browser_id: String,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_accent")]
    pub accent_color: String,
    #[serde(default)]
    pub custom_bg_path: Option<String>,
    #[serde(default = "default_bg_blur")]
    pub bg_blur: u32,
    #[serde(default = "default_bg_dim")]
    pub bg_dim: u32,
    #[serde(default)]
    pub opera_gx_path: Option<String>,
    #[serde(default)]
    pub vlc_path: Option<String>,
    #[serde(default)]
    pub movie_folders: Vec<String>,
    #[serde(default)]
    pub manual_games: Vec<ManualGame>,
    #[serde(default = "default_bookmarks")]
    pub opera_bookmarks: Vec<OperaBookmark>,
    #[serde(default)]
    pub category_overrides: HashMap<String, String>,
    #[serde(default)]
    pub cover_cache: HashMap<String, String>,
    #[serde(default)]
    pub cover_cache_version: u32,
    #[serde(default)]
    pub hidden_items: Vec<String>,
    #[serde(default)]
    pub steam_name_cache: HashMap<String, String>,
    #[serde(default)]
    pub feedback_webhook_url: Option<String>,
    #[serde(default)]
    pub update_manifest_url: Option<String>,
    #[serde(default)]
    pub v020_surprise_shown: bool,
    #[serde(default)]
    pub steam_api_key: Option<String>,
    #[serde(default)]
    pub steam_id: Option<String>,
    #[serde(default)]
    pub custom_mod_profiles: Vec<CustomModProfile>,
    #[serde(default)]
    pub window_state: Option<SavedWindowState>,
    #[serde(default = "default_music_service")]
    pub music_service: String,
    #[serde(default)]
    pub saved_music_playlists: Vec<SavedMusicPlaylist>,
    #[serde(default)]
    pub spotify_client_id: Option<String>,
    #[serde(default)]
    pub spotify_access_token: Option<String>,
    #[serde(default)]
    pub spotify_refresh_token: Option<String>,
    #[serde(default)]
    pub spotify_token_expires_at: u64,
    #[serde(default)]
    pub appearance: Option<AppearanceConfig>,
    #[serde(default)]
    pub remote_server: RemoteServerConfig,
    #[serde(default)]
    pub video_progress: HashMap<String, VideoWatchProgress>,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            browser_id: default_browser_id(),
            theme: default_theme(),
            accent_color: default_accent(),
            custom_bg_path: None,
            bg_blur: default_bg_blur(),
            bg_dim: default_bg_dim(),
            opera_gx_path: None,
            vlc_path: None,
            movie_folders: Vec::new(),
            manual_games: Vec::new(),
            opera_bookmarks: default_bookmarks(),
            category_overrides: HashMap::new(),
            cover_cache: HashMap::new(),
            cover_cache_version: 2,
            hidden_items: Vec::new(),
            steam_name_cache: HashMap::new(),
            feedback_webhook_url: None,
            update_manifest_url: None,
            v020_surprise_shown: false,
            steam_api_key: None,
            steam_id: None,
            custom_mod_profiles: Vec::new(),
            window_state: None,
            music_service: default_music_service(),
            saved_music_playlists: Vec::new(),
            spotify_client_id: None,
            spotify_access_token: None,
            spotify_refresh_token: None,
            spotify_token_expires_at: 0,
            appearance: None,
            remote_server: RemoteServerConfig::default(),
            video_progress: HashMap::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedTools {
    pub opera_gx_path: Option<String>,
    pub vlc_path: Option<String>,
    pub browsers: Vec<DetectedBrowser>,
}
