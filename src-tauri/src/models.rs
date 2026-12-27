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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    #[serde(default = "default_browser_id")]
    pub browser_id: String,
    pub opera_gx_path: Option<String>,
    pub vlc_path: Option<String>,
    pub movie_folders: Vec<String>,
    pub manual_games: Vec<ManualGame>,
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
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            browser_id: default_browser_id(),
            opera_gx_path: None,
            vlc_path: None,
            movie_folders: Vec::new(),
            manual_games: Vec::new(),
            opera_bookmarks: vec![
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
            ],
            category_overrides: HashMap::new(),
            cover_cache: HashMap::new(),
            cover_cache_version: 2,
            hidden_items: Vec::new(),
            steam_name_cache: HashMap::new(),
            feedback_webhook_url: None,
            update_manifest_url: None,
            v020_surprise_shown: false,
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
