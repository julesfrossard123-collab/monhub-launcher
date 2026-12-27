use crate::config::{load_config, save_config};
use crate::models::{AppConfig, GameEntry, SteamInstallProgress, UninstalledGame};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use winreg::enums::*;
use winreg::RegKey;

static COVER_CACHE_LOCK: Mutex<()> = Mutex::new(());

const CREATE_NO_WINDOW: u32 = 0x08000000;

const SOFTWARE_KEYWORDS: &[&str] = &[
    "3dmark",
    "pcmark",
    "vrmark",
    "cinebench",
    "benchmark",
    "wallpaper engine",
    "lossless scaling",
    "blender",
    "obs studio",
    "streamlabs",
    "sharex",
    "soundpad",
    "aseprite",
    "crosshair x",
    "crosshair v2",
    "fps monitor",
    "borderless gaming",
    "displayfusion",
    "steamvr",
    "dedicated server",
    "creation kit",
    "mod tools",
    "modding",
    "sdk",
    "unreal engine",
    "unreal",
    "ue_5",
    "ue_4",
    "ue 5",
    "ue 4",
    "godot",
    "rpg maker",
    "gamemaker",
    "substance 3d",
    "marmoset",
    "driver booster",
    "controller companion",
    "virtual desktop",
    "xsOverlay",
    "ovr toolkit",
    "voicemod",
    "voicemeeter",
    "tModLoader",
    "proton ",
    "steam linux runtime",
    "source filmmaker",
    "app",
    "editor",
    "utility",
    "overlay",
    "launcher",
];

fn classify_entry(id: &str, name: &str, config: &AppConfig) -> String {
    if let Some(overridden) = config.category_overrides.get(id) {
        if overridden == "software" || overridden == "game" {
            return overridden.clone();
        }
    }

    let lower = name.to_lowercase();
    for kw in SOFTWARE_KEYWORDS {
        let kw_lower = kw.to_lowercase();
        if kw_lower == "app" {
            // Match whole word "app" only to avoid false positives like "Happy"
            if lower.split_whitespace().any(|w| w == "app") {
                return "software".to_string();
            }
        } else if lower.contains(&kw_lower) {
            return "software".to_string();
        }
    }

    "game".to_string()
}

pub fn get_icons_cache_dir() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("MonHubLauncher").join("icons")
}

fn find_cached_icon(id: &str) -> Option<String> {
    let safe_id: String = id
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    let p = get_icons_cache_dir().join(format!("{}.png", safe_id));
    if p.exists() {
        Some(p.to_string_lossy().to_string())
    } else {
        None
    }
}

fn extract_drive(path: &Option<String>) -> Option<String> {
    let p = path.as_deref()?;
    let bytes = p.as_bytes();
    if bytes.len() >= 2 && bytes[1] == b':' {
        Some(format!("{}:", (bytes[0] as char).to_ascii_uppercase()))
    } else {
        None
    }
}

const CURRENT_COVER_CACHE_VERSION: u32 = 2;

pub fn scan_all_games(config: &AppConfig) -> Vec<GameEntry> {
    let effective_config = if config.cover_cache_version < CURRENT_COVER_CACHE_VERSION {
        let mut upgraded = config.clone();
        upgraded.cover_cache.clear();
        upgraded.cover_cache_version = CURRENT_COVER_CACHE_VERSION;
        let _ = save_config(&upgraded);
        upgraded
    } else {
        config.clone()
    };
    let config = &effective_config;

    let mut games: Vec<GameEntry> = Vec::new();
    let mut seen_ids: HashSet<String> = HashSet::new();
    let mut seen_game_names: HashSet<String> = HashSet::new();
    let hidden_set: HashSet<&str> = config.hidden_items.iter().map(|s| s.as_str()).collect();

    let mut push_game = |mut game: GameEntry| {
        if hidden_set.contains(game.id.as_str()) {
            return;
        }
        let norm = normalize_dedup_name(&game.name);
        if !seen_ids.insert(game.id.clone()) {
            return;
        }
        if !norm.is_empty() && seen_game_names.contains(&norm) && game.platform != "manual" {
            return;
        }
        seen_game_names.insert(norm);
        game.category = classify_entry(&game.id, &game.name, config);
        if game.cover_url.is_none() {
            game.cover_url = config.cover_cache.get(&game.id).cloned();
        }
        if game.install_drive.is_none() {
            game.install_drive = extract_drive(&game.install_dir);
        }
        games.push(game);
    };

    for game in scan_steam_games() {
        push_game(game);
    }
    for game in scan_epic_games() {
        push_game(game);
    }
    for game in scan_ubisoft_games() {
        push_game(game);
    }
    for game in scan_xbox_games() {
        push_game(game);
    }
    for game in scan_battlenet_games() {
        push_game(game);
    }

    for mut app in scan_windows_apps(&seen_game_names) {
        if !hidden_set.contains(app.id.as_str()) && seen_ids.insert(app.id.clone()) {
            app.category = config
                .category_overrides
                .get(&app.id)
                .cloned()
                .unwrap_or_else(|| "software".to_string());
            if app.cover_path.is_none() {
                app.cover_path = find_cached_icon(&app.id);
            }
            app.cover_url = config.cover_cache.get(&app.id).cloned();
            app.install_drive = extract_drive(&app.install_dir);
            games.push(app);
        }
    }

    for manual in &config.manual_games {
        if hidden_set.contains(manual.id.as_str()) {
            continue;
        }
        let install_dir = Path::new(&manual.exe_path)
            .parent()
            .map(|p| p.to_string_lossy().to_string());
        let install_drive = extract_drive(&install_dir);
        let category = classify_entry(&manual.id, &manual.name, config);
        let cover_url = config.cover_cache.get(&manual.id).cloned();
        let cover_path = manual
            .cover_path
            .clone()
            .or_else(|| find_cached_icon(&manual.id));
        let entry = GameEntry {
            id: manual.id.clone(),
            name: manual.name.clone(),
            platform: "manual".to_string(),
            category,
            launch_target: manual.exe_path.clone(),
            launch_type: "exe".to_string(),
            install_dir,
            install_drive,
            playtime_minutes: None,
            last_played: None,
            cover_path,
            cover_url,
            is_manual: true,
        };
        if seen_ids.insert(entry.id.clone()) {
            games.push(entry);
        }
    }

    games.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    games
}

fn find_steam_root() -> Option<PathBuf> {
    if let Ok(key) = RegKey::predef(HKEY_CURRENT_USER).open_subkey("Software\\Valve\\Steam") {
        if let Ok(path) = key.get_value::<String, _>("SteamPath") {
            let p = PathBuf::from(path);
            if p.exists() {
                return Some(p);
            }
        }
    }
    if let Ok(key) =
        RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey("SOFTWARE\\WOW6432Node\\Valve\\Steam")
    {
        if let Ok(path) = key.get_value::<String, _>("InstallPath") {
            let p = PathBuf::from(path);
            if p.exists() {
                return Some(p);
            }
        }
    }
    let fallback = PathBuf::from("C:\\Program Files (x86)\\Steam");
    if fallback.exists() {
        return Some(fallback);
    }
    None
}

fn extract_vdf_value(line: &str, key: &str) -> Option<String> {
    let trimmed = line.trim();
    let tokens: Vec<&str> = trimmed
        .split('"')
        .enumerate()
        .filter(|(i, _)| i % 2 == 1)
        .map(|(_, s)| s)
        .collect();
    if tokens.len() >= 2 && tokens[0].eq_ignore_ascii_case(key) {
        return Some(tokens[1].replace("\\\\", "\\"));
    }
    None
}

fn find_steam_cover(steam_root: &Path, app_id: &str) -> Option<String> {
    let cache_dir = steam_root.join("appcache").join("librarycache");
    let direct_candidates = [
        cache_dir.join(format!("{}_library_600x900.jpg", app_id)),
        cache_dir.join(app_id).join("library_600x900.jpg"),
        cache_dir.join(app_id).join("library_capsule.jpg"),
        cache_dir.join(format!("{}_header.jpg", app_id)),
        cache_dir.join(app_id).join("header.jpg"),
    ];
    for c in direct_candidates {
        if c.exists() {
            return Some(c.to_string_lossy().to_string());
        }
    }

    // Steam newer layout: appcache/librarycache/<appid>/<hash>/library_600x900.jpg
    let app_dir = cache_dir.join(app_id);
    if let Ok(entries) = fs::read_dir(&app_dir) {
        let mut fallback_header: Option<String> = None;
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                for preferred in ["library_600x900.jpg", "library_capsule.jpg"] {
                    let candidate = p.join(preferred);
                    if candidate.exists() {
                        return Some(candidate.to_string_lossy().to_string());
                    }
                }
                if fallback_header.is_none() {
                    let hdr = p.join("header.jpg");
                    if hdr.exists() {
                        fallback_header = Some(hdr.to_string_lossy().to_string());
                    }
                }
            }
        }
        if fallback_header.is_some() {
            return fallback_header;
        }
    }

    None
}

fn read_steam_playtimes(steam_root: &Path) -> HashMap<String, (u64, u64)> {
    let mut stats: HashMap<String, (u64, u64)> = HashMap::new();
    let userdata = steam_root.join("userdata");
    let Ok(users) = fs::read_dir(&userdata) else {
        return stats;
    };

    for user_entry in users.flatten() {
        let local_cfg = user_entry.path().join("config").join("localconfig.vdf");
        let Ok(content) = fs::read_to_string(&local_cfg) else {
            continue;
        };

        let mut in_apps = false;
        let mut apps_depth: i32 = 0;
        let mut current_app_id: Option<String> = None;
        let mut current_playtime: u64 = 0;
        let mut current_last_played: u64 = 0;

        for raw_line in content.lines() {
            let line = raw_line.trim();
            if !in_apps {
                if line.eq_ignore_ascii_case("\"apps\"") {
                    in_apps = true;
                    apps_depth = 0;
                }
                continue;
            }

            if line == "{" {
                apps_depth += 1;
                continue;
            }
            if line == "}" {
                if apps_depth == 2 {
                    if let Some(app_id) = current_app_id.take() {
                        if current_playtime > 0 || current_last_played > 0 {
                            let entry = stats.entry(app_id).or_insert((0, 0));
                            if current_playtime > entry.0 {
                                entry.0 = current_playtime;
                            }
                            if current_last_played > entry.1 {
                                entry.1 = current_last_played;
                            }
                        }
                    }
                    current_playtime = 0;
                    current_last_played = 0;
                }
                apps_depth -= 1;
                if apps_depth <= 0 {
                    in_apps = false;
                }
                continue;
            }

            if apps_depth == 1 && line.starts_with('"') && line.ends_with('"') {
                let candidate = line.trim_matches('"');
                if !candidate.is_empty() && candidate.chars().all(|c| c.is_ascii_digit()) {
                    current_app_id = Some(candidate.to_string());
                    current_playtime = 0;
                    current_last_played = 0;
                }
            } else if apps_depth == 2 && current_app_id.is_some() {
                if let Some(pt) = extract_vdf_value(line, "Playtime") {
                    if let Ok(mins) = pt.parse::<u64>() {
                        current_playtime = mins;
                    }
                } else if let Some(lp) = extract_vdf_value(line, "LastPlayed") {
                    if let Ok(ts) = lp.parse::<u64>() {
                        current_last_played = ts;
                    }
                }
            }
        }
    }

    stats
}

fn scan_steam_games() -> Vec<GameEntry> {
    let mut results = Vec::new();
    let Some(steam_root) = find_steam_root() else {
        return results;
    };

    let playtimes = read_steam_playtimes(&steam_root);
    let mut libraries: Vec<PathBuf> = vec![steam_root.clone()];
    let vdf_path = steam_root.join("steamapps").join("libraryfolders.vdf");
    if let Ok(content) = fs::read_to_string(&vdf_path) {
        for line in content.lines() {
            if let Some(path_str) = extract_vdf_value(line, "path") {
                let lib = PathBuf::from(path_str);
                if lib.exists() && !libraries.iter().any(|l| l == &lib) {
                    libraries.push(lib);
                }
            }
        }
    }

    for lib in libraries {
        let steamapps = lib.join("steamapps");
        let Ok(entries) = fs::read_dir(&steamapps) else {
            continue;
        };
        for entry in entries.flatten() {
            let file_name = entry.file_name().to_string_lossy().to_string();
            if !file_name.starts_with("appmanifest_") || !file_name.ends_with(".acf") {
                continue;
            }
            let Ok(content) = fs::read_to_string(entry.path()) else {
                continue;
            };
            let mut app_id = None;
            let mut name = None;
            let mut installdir = None;
            let mut state_flags: u64 = 0;

            for line in content.lines() {
                if app_id.is_none() {
                    app_id = extract_vdf_value(line, "appid");
                }
                if name.is_none() {
                    name = extract_vdf_value(line, "name");
                }
                if installdir.is_none() {
                    installdir = extract_vdf_value(line, "installdir");
                }
                if state_flags == 0 {
                    if let Some(sf) = extract_vdf_value(line, "StateFlags") {
                        state_flags = sf.parse::<u64>().unwrap_or(0);
                    }
                }
            }

            // Only count Steam apps that have the official StateFullyInstalled bit (0x04)!
            // Skips uninstalled (1), canceled (514), or incomplete first-time downloads (1026/1034).
            if (state_flags & 4) == 0 {
                continue;
            }

            if let (Some(id), Some(game_name)) = (app_id, name) {
                if id == "228980" || game_name.to_lowercase().contains("redistributable") {
                    continue;
                }
                let full_install = installdir.map(|d| {
                    steamapps
                        .join("common")
                        .join(d)
                        .to_string_lossy()
                        .to_string()
                });
                let cover_path = find_steam_cover(&steam_root, &id);
                let cover_url = Some(format!(
                    "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{}/library_600x900.jpg",
                    id
                ));
                let (pt, lp) = playtimes
                    .get(&id)
                    .map(|&(m, t)| (if m > 0 { Some(m) } else { None }, if t > 0 { Some(t) } else { None }))
                    .unwrap_or((None, None));
                results.push(GameEntry {
                    id: format!("steam-{}", id),
                    name: game_name,
                    platform: "steam".to_string(),
                    category: "game".to_string(),
                    launch_target: format!("steam://rungameid/{}", id),
                    launch_type: "uri".to_string(),
                    install_drive: extract_drive(&full_install),
                    install_dir: full_install,
                    playtime_minutes: pt,
                    last_played: lp,
                    cover_path,
                    cover_url,
                    is_manual: false,
                });
            }
        }
    }

    results
}

fn normalize_dedup_name(name: &str) -> String {
    name.to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric())
        .collect()
}

fn format_folder_game_name(raw: &str) -> String {
    let lower = raw.to_lowercase();
    if lower == "rocketleague" {
        return "Rocket League".to_string();
    }
    split_camel_case(raw)
        .replace(['_', '-'], " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn find_main_exe(dir: &Path) -> Option<PathBuf> {
    let skip_terms = [
        "unins",
        "crash",
        "report",
        "redist",
        "setup",
        "install",
        "prereq",
        "helper",
        "update",
        "eac",
        "battleye",
        "anticheat",
    ];

    let mut best: Option<(u64, PathBuf)> = None;
    for entry in walkdir::WalkDir::new(dir)
        .max_depth(4)
        .into_iter()
        .flatten()
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()).map(|s| s.eq_ignore_ascii_case("exe")) != Some(true) {
            continue;
        }
        let fname = path
            .file_name()
            .map(|n| n.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        if skip_terms.iter().any(|t| fname.contains(t)) {
            continue;
        }
        let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
        if best.as_ref().map(|(s, _)| size > *s).unwrap_or(true) {
            best = Some((size, path.to_path_buf()));
        }
    }
    best.map(|(_, p)| p)
}

fn scan_epic_games() -> Vec<GameEntry> {
    let mut results = Vec::new();
    let mut seen_apps: HashSet<String> = HashSet::new();
    let mut seen_dirs: HashSet<String> = HashSet::new();

    // 1. Official Epic Manifests
    let manifests_dir = PathBuf::from("C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests");
    if let Ok(entries) = fs::read_dir(&manifests_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("item") {
                continue;
            }
            let Ok(content) = fs::read_to_string(&path) else {
                continue;
            };
            let Ok(json) = serde_json::from_str::<serde_json::Value>(&content) else {
                continue;
            };
            if json.get("bIsIncompleteInstall").and_then(|v| v.as_bool()) == Some(true) {
                continue;
            }
            let display_name = json
                .get("DisplayName")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let app_name = json
                .get("AppName")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let install_location = json
                .get("InstallLocation")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());

            if let (Some(name), Some(app)) = (display_name, app_name) {
                if seen_apps.insert(app.to_lowercase()) {
                    if let Some(ref loc) = install_location {
                        seen_dirs.insert(loc.to_lowercase());
                    }
                    results.push(GameEntry {
                        id: format!("epic-{}", app),
                        name,
                        platform: "epic".to_string(),
                        category: "game".to_string(),
                        launch_target: format!(
                            "com.epicgames.launcher://apps/{}?action=launch&silent=true",
                            app
                        ),
                        launch_type: "uri".to_string(),
                        install_drive: extract_drive(&install_location),
                        install_dir: install_location,
                        playtime_minutes: None,
                        last_played: None,
                        cover_path: None,
                        cover_url: None,
                        is_manual: false,
                    });
                }
            }
        }
    }

    // 2. Fallback: LauncherInstalled.dat
    let installed_dat = PathBuf::from("C:\\ProgramData\\Epic\\UnrealEngineLauncher\\LauncherInstalled.dat");
    if let Ok(content) = fs::read_to_string(&installed_dat) {
        if let Ok(json) = serde_json::from_str::<serde_json::Value>(&content) {
            if let Some(list) = json.get("InstallationList").and_then(|v| v.as_array()) {
                for item in list {
                    let Some(app) = item.get("AppName").and_then(|v| v.as_str()) else {
                        continue;
                    };
                    let Some(loc) = item.get("InstallLocation").and_then(|v| v.as_str()) else {
                        continue;
                    };
                    if !Path::new(loc).exists() || !seen_apps.insert(app.to_lowercase()) {
                        continue;
                    }
                    seen_dirs.insert(loc.to_lowercase());
                    let folder_name = Path::new(loc)
                        .file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or_else(|| app.to_string());
                    let loc_opt = Some(loc.to_string());
                    results.push(GameEntry {
                        id: format!("epic-{}", app),
                        name: format_folder_game_name(&folder_name),
                        platform: "epic".to_string(),
                        category: "game".to_string(),
                        launch_target: format!(
                            "com.epicgames.launcher://apps/{}?action=launch&silent=true",
                            app
                        ),
                        launch_type: "uri".to_string(),
                        install_drive: extract_drive(&loc_opt),
                        install_dir: loc_opt,
                        playtime_minutes: None,
                        last_played: None,
                        cover_path: None,
                        cover_url: None,
                        is_manual: false,
                    });
                }
            }
        }
    }

    // 3. Fallback: Direct scan of "<Drive>:\Program Files\Epic Games", "Epic Games", "epic", "EpicGames"
    for letter in b'C'..=b'Z' {
        for sub in ["Program Files\\Epic Games", "Epic Games", "epic", "EpicGames"] {
            let root = PathBuf::from(format!("{}:\\{}", letter as char, sub));
            let Ok(entries) = fs::read_dir(&root) else {
                continue;
            };
            for entry in entries.flatten() {
                let game_dir = entry.path();
                if !game_dir.is_dir() {
                    continue;
                }
                let dir_str = game_dir.to_string_lossy().to_string();
                if seen_dirs.contains(&dir_str.to_lowercase()) {
                    continue;
                }
                let folder_name = game_dir
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default();
                if folder_name.is_empty()
                    || folder_name.eq_ignore_ascii_case("Launcher")
                    || folder_name.eq_ignore_ascii_case("DirectXRedist")
                {
                    continue;
                }

                // Try reading .egstore/*.mancpn for official AppName
                let mut eg_app_name: Option<String> = None;
                let egstore = game_dir.join(".egstore");
                if let Ok(eg_entries) = fs::read_dir(&egstore) {
                    for eg_entry in eg_entries.flatten() {
                        let p = eg_entry.path();
                        if p.extension().and_then(|e| e.to_str()) == Some("mancpn") {
                            if let Ok(c) = fs::read_to_string(&p) {
                                if let Ok(v) = serde_json::from_str::<serde_json::Value>(&c) {
                                    if let Some(a) = v.get("AppName").and_then(|x| x.as_str()) {
                                        eg_app_name = Some(a.to_string());
                                        break;
                                    }
                                }
                            }
                        }
                    }
                }

                let (launch_target, launch_type, id_suffix) = if let Some(app) = eg_app_name {
                    if !seen_apps.insert(app.to_lowercase()) {
                        continue;
                    }
                    (
                        format!(
                            "com.epicgames.launcher://apps/{}?action=launch&silent=true",
                            app
                        ),
                        "uri".to_string(),
                        app,
                    )
                } else if folder_name.eq_ignore_ascii_case("Fortnite") {
                    if !seen_apps.insert("fortnite".to_string()) {
                        continue;
                    }
                    (
                        "com.epicgames.launcher://apps/Fortnite?action=launch&silent=true"
                            .to_string(),
                        "uri".to_string(),
                        "fortnite".to_string(),
                    )
                } else if let Some(exe) = find_main_exe(&game_dir) {
                    (
                        exe.to_string_lossy().to_string(),
                        "exe".to_string(),
                        folder_name.to_lowercase(),
                    )
                } else {
                    continue;
                };

                seen_dirs.insert(dir_str.to_lowercase());
                let dir_opt = Some(dir_str);
                results.push(GameEntry {
                    id: format!("epic-{}", id_suffix),
                    name: format_folder_game_name(&folder_name),
                    platform: "epic".to_string(),
                    category: "game".to_string(),
                    launch_target,
                    launch_type,
                    install_drive: extract_drive(&dir_opt),
                    install_dir: dir_opt,
                    playtime_minutes: None,
                    last_played: None,
                    cover_path: None,
                    cover_url: None,
                    is_manual: false,
                });
            }
        }
    }

    results
}

fn scan_ubisoft_games() -> Vec<GameEntry> {
    let mut results = Vec::new();
    let Ok(installs_key) = RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey("SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher\\Installs")
    else {
        return results;
    };

    for subkey_name in installs_key.enum_keys().flatten() {
        let Ok(game_key) = installs_key.open_subkey(&subkey_name) else {
            continue;
        };
        let Ok(install_dir) = game_key.get_value::<String, _>("InstallDir") else {
            continue;
        };
        let clean_dir = install_dir.trim_end_matches(&['/', '\\'][..]).to_string();
        if !Path::new(&clean_dir).exists() {
            continue;
        }

        let uninstall_path = format!(
            "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Uplay Install {}",
            subkey_name
        );
        let display_name = RegKey::predef(HKEY_LOCAL_MACHINE)
            .open_subkey(&uninstall_path)
            .and_then(|k| k.get_value::<String, _>("DisplayName"))
            .ok()
            .unwrap_or_else(|| {
                Path::new(&clean_dir)
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| format!("Ubisoft Game {}", subkey_name))
            });

        let dir_opt = Some(clean_dir);
        results.push(GameEntry {
            id: format!("ubisoft-{}", subkey_name),
            name: display_name,
            platform: "ubisoft".to_string(),
            category: "game".to_string(),
            launch_target: format!("uplay://launch/{}/0", subkey_name),
            launch_type: "uri".to_string(),
            install_drive: extract_drive(&dir_opt),
            install_dir: dir_opt,
            playtime_minutes: None,
            last_played: None,
            cover_path: None,
            cover_url: None,
            is_manual: false,
        });
    }

    // Fallback: custom "<Drive>:\ubi" or "<Drive>:\Ubisoft" folders
    for letter in b'C'..=b'Z' {
        for sub in ["ubi", "Ubisoft"] {
            let root = PathBuf::from(format!("{}:\\{}", letter as char, sub));
            let Ok(entries) = fs::read_dir(&root) else {
                continue;
            };
            for entry in entries.flatten() {
                let game_dir = entry.path();
                if !game_dir.is_dir() {
                    continue;
                }
                let folder_name = game_dir
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default();
                if folder_name.is_empty()
                    || folder_name.eq_ignore_ascii_case("EA")
                    || folder_name.eq_ignore_ascii_case("Ubisoft Game Launcher")
                {
                    continue;
                }
                if let Some(exe) = find_main_exe(&game_dir) {
                    let dir_opt = Some(game_dir.to_string_lossy().to_string());
                    results.push(GameEntry {
                        id: format!("ubisoft-dir-{}", normalize_dedup_name(&folder_name)),
                        name: folder_name,
                        platform: "ubisoft".to_string(),
                        category: "game".to_string(),
                        launch_target: exe.to_string_lossy().to_string(),
                        launch_type: "exe".to_string(),
                        install_drive: extract_drive(&dir_opt),
                        install_dir: dir_opt,
                        playtime_minutes: None,
                        last_played: None,
                        cover_path: None,
                        cover_url: None,
                        is_manual: false,
                    });
                }
            }
        }
    }

    results
}

fn extract_xml_attr(xml: &str, attr_name: &str) -> Option<String> {
    let pattern = format!("{}=\"", attr_name);
    let start = xml.find(&pattern)? + pattern.len();
    let rest = &xml[start..];
    let end = rest.find('"')?;
    Some(rest[..end].to_string())
}

fn extract_xbox_executable(xml: &str) -> Option<String> {
    // Search specifically inside <Executable ... Name="...exe" ...>
    let mut search_slice = xml;
    while let Some(pos) = search_slice.find("<Executable") {
        let rest = &search_slice[pos..];
        let tag_end = rest.find('>').unwrap_or(rest.len());
        let tag = &rest[..tag_end];
        if let Some(name) = extract_xml_attr(tag, "Name") {
            if name.to_lowercase().ends_with(".exe") {
                return Some(name);
            }
        }
        search_slice = &rest[tag_end..];
    }
    None
}

fn scan_xbox_games() -> Vec<GameEntry> {
    let mut results = Vec::new();
    for letter in b'C'..=b'Z' {
        for sub in ["XboxGames", "xboxgame", "Xbox Games"] {
            let drive = format!("{}:\\{}", letter as char, sub);
            let root = PathBuf::from(&drive);
            if !root.exists() {
                continue;
            }
            let Ok(entries) = fs::read_dir(&root) else {
                continue;
            };
            for entry in entries.flatten() {
                let game_dir = entry.path();
                if !game_dir.is_dir() {
                    continue;
                }
                let folder_name = game_dir
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default();
                let lower_folder = folder_name.to_lowercase();
                if folder_name.is_empty()
                    || lower_folder == "gamesave"
                    || lower_folder == "ea"
                    || lower_folder.contains("expansion ")
                    || lower_folder.contains("stub")
                    || lower_folder.ends_with("_1")
                {
                    continue;
                }

                let content_dir = game_dir.join("Content");
                let scan_root = if content_dir.exists() {
                    content_dir.clone()
                } else {
                    game_dir.clone()
                };

                let config_file = if scan_root.join("MicrosoftGame.Config").exists() {
                    Some(scan_root.join("MicrosoftGame.Config"))
                } else if scan_root.join("MicrosoftGame.config").exists() {
                    Some(scan_root.join("MicrosoftGame.config"))
                } else {
                    None
                };

                let mut display_name = folder_name.clone();
                let mut exe_path: Option<PathBuf> = None;

                if let Some(cfg_path) = config_file {
                    if let Ok(xml) = fs::read_to_string(&cfg_path) {
                        if let Some(name) = extract_xml_attr(&xml, "DefaultDisplayName")
                            .filter(|s| !s.starts_with("ms-resource:") && !s.trim().is_empty())
                        {
                            display_name = name;
                        }
                        if let Some(exe_name) = extract_xbox_executable(&xml) {
                            let candidate = scan_root.join(&exe_name);
                            if candidate.exists() {
                                exe_path = Some(candidate);
                            }
                        }
                    }
                }

                if exe_path.is_none() {
                    exe_path = find_main_exe(&scan_root);
                }

                if let Some(exe) = exe_path {
                    let dir_opt = Some(scan_root.to_string_lossy().to_string());
                    results.push(GameEntry {
                        id: format!("xbox-{}", normalize_dedup_name(&folder_name)),
                        name: display_name,
                        platform: "xbox".to_string(),
                        category: "game".to_string(),
                        launch_target: exe.to_string_lossy().to_string(),
                        launch_type: "exe".to_string(),
                        install_drive: extract_drive(&dir_opt),
                        install_dir: dir_opt,
                        playtime_minutes: None,
                        last_played: None,
                        cover_path: None,
                        cover_url: None,
                        is_manual: false,
                    });
                }
            }
        }
    }
    results
}

fn scan_battlenet_games() -> Vec<GameEntry> {
    let mut results = Vec::new();
    for letter in b'C'..=b'Z' {
        for sub in ["battle net", "Battle.net", "Games\\Battle.net"] {
            let root = PathBuf::from(format!("{}:\\{}", letter as char, sub));
            let Ok(entries) = fs::read_dir(&root) else {
                continue;
            };
            for entry in entries.flatten() {
                let game_dir = entry.path();
                if !game_dir.is_dir() {
                    continue;
                }
                let folder_name = game_dir
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default();
                if folder_name.is_empty() || folder_name.to_lowercase().contains("battle.net") {
                    continue;
                }
                if let Some(exe) = find_main_exe(&game_dir) {
                    let dir_opt = Some(game_dir.to_string_lossy().to_string());
                    results.push(GameEntry {
                        id: format!("battlenet-{}", normalize_dedup_name(&folder_name)),
                        name: folder_name,
                        platform: "battlenet".to_string(),
                        category: "game".to_string(),
                        launch_target: exe.to_string_lossy().to_string(),
                        launch_type: "exe".to_string(),
                        install_drive: extract_drive(&dir_opt),
                        install_dir: dir_opt,
                        playtime_minutes: None,
                        last_played: None,
                        cover_path: None,
                        cover_url: None,
                        is_manual: false,
                    });
                }
            }
        }
    }
    results
}

fn scan_windows_apps(existing_game_names: &HashSet<String>) -> Vec<GameEntry> {
    let mut results = Vec::new();
    let mut seen_names: HashSet<String> = HashSet::new();

    let mut roots: Vec<PathBuf> = vec![PathBuf::from(
        "C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs",
    )];
    if let Ok(appdata) = std::env::var("APPDATA") {
        roots.push(
            PathBuf::from(appdata)
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs"),
        );
    }

    let skip_name_keywords = [
        "uninstall",
        "désinstaller",
        "desinstaller",
        "readme",
        "lisez-moi",
        "help",
        "aide",
        "manual",
        "manuel",
        "documentation",
        "website",
        "site web",
        "license",
        "licence",
        "updater",
        "update",
        "mise à jour",
        "repair",
        "réparer",
        "setup",
        "installer",
        "command prompt",
        "invite de commandes",
        "powershell",
        "developer command",
        "x64 native",
        "x86 native",
        "x64_x86",
        "x86_x64",
        "idle (python",
        "python 3.",
        "node.js command",
        "git bash",
        "git cmd",
        "git faqs",
        "git gui",
        "release notes",
        "notes de version",
        "safe mode",
        "mode sans échec",
        "reset ",
        "troubleshoot",
        "diagnostic",
        "character map",
        "table des caractères",
        "narrator",
        "narrateur",
        "magnifier",
        "loupe",
        "on-screen keyboard",
        "clavier visuel",
        "steps recorder",
        "enregistreur d'actions",
        "windows fax",
        "télécopie",
        "wordpad",
        "odbc",
        "control panel",
        "panneau de configuration",
        "file explorer",
        "explorateur de fichiers",
        "run",
        "exécuter",
        "task manager",
        "gestionnaire des tâches",
        "registry editor",
        "éditeur du registre",
        "disk cleanup",
        "nettoyage de disque",
        "defragment",
        "défragmenter",
        "system information",
        "informations système",
        "system configuration",
        "configuration du système",
        "event viewer",
        "observateur d'événements",
        "resource monitor",
        "moniteur de ressources",
        "performance monitor",
        "component services",
        "computer management",
        "gestion de l'ordinateur",
        "windows memory",
        "windows defender",
        "sécurité windows",
        "recovery",
        "récupération",
        "reference",
        "changelog",
        "what's new",
        "bug report",
        "crash report",
        "configurator",
        "configure ",
        "settings wizard",
        "redistributable",
        "sdk",
        "build tools",
        "live share",
        "blend for visual studio",
        "visual studio installer",
    ];

    let skip_folder_keywords = [
        "accessibility",
        "ergonomie",
        "administrative tools",
        "outils d'administration",
        "windows tools",
        "outils windows",
        "system tools",
        "outils système",
        "maintenance",
        "startup",
        "démarrage",
        "windows accessories",
        "accessoires windows",
        "windows powershell",
        "windows kits",
        "visual studio 2022",
        "python 3",
    ];

    for root in roots {
        if !root.exists() {
            continue;
        }
        for entry in walkdir::WalkDir::new(&root)
            .max_depth(3)
            .into_iter()
            .flatten()
        {
            if !entry.file_type().is_file() {
                continue;
            }
            let path = entry.path();
            if path
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.eq_ignore_ascii_case("lnk"))
                != Some(true)
            {
                continue;
            }

            let path_lower = path.to_string_lossy().to_lowercase();
            if skip_folder_keywords.iter().any(|k| path_lower.contains(k)) {
                continue;
            }

            let Some(stem) = path.file_stem().map(|s| s.to_string_lossy().trim().to_string())
            else {
                continue;
            };
            if stem.len() < 2 {
                continue;
            }

            let stem_lower = stem.to_lowercase();
            if skip_name_keywords.iter().any(|k| stem_lower.contains(k)) {
                continue;
            }

            let dedup = normalize_dedup_name(&stem);
            if existing_game_names.contains(&dedup) || !seen_names.insert(dedup.clone()) {
                continue;
            }

            let dir_opt = path.parent().map(|p| p.to_string_lossy().to_string());
            results.push(GameEntry {
                id: format!("winapp-{}", dedup),
                name: stem,
                platform: "windows".to_string(),
                category: "software".to_string(),
                launch_target: path.to_string_lossy().to_string(),
                launch_type: "uri".to_string(),
                install_drive: extract_drive(&dir_opt),
                install_dir: dir_opt,
                playtime_minutes: None,
                last_played: None,
                cover_path: None,
                cover_url: None,
                is_manual: false,
            });
        }
    }

    results
}

fn split_camel_case(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 8);
    let chars: Vec<char> = input.chars().collect();
    for (i, &c) in chars.iter().enumerate() {
        if i > 0 {
            let prev = chars[i - 1];
            let next = chars.get(i + 1).copied();
            let boundary_upper = c.is_uppercase()
                && (prev.is_lowercase() || next.map(|n| n.is_lowercase()).unwrap_or(false));
            let boundary_digit = c.is_ascii_digit() && prev.is_alphabetic();
            if (boundary_upper || boundary_digit) && !prev.is_whitespace() {
                out.push(' ');
            }
        }
        out.push(c);
    }
    out
}

fn clean_search_term(name: &str) -> String {
    let spaced = split_camel_case(name)
        .replace(['®', '™', '©', '_', '-', '.'], " ");

    let mut cleaned = spaced.split_whitespace().collect::<Vec<_>>().join(" ");
    let strip_phrases = [
        "Standard Edition",
        "Deluxe Edition",
        "Gold Edition",
        "Ultimate Edition",
        "Complete Edition",
        "Game of the Year Edition",
        "Definitive Edition",
        "Ubisoft Connect",
        "Uplay",
        "(PC)",
        "[PC]",
    ];
    for phrase in strip_phrases {
        let lower_c = cleaned.to_lowercase();
        let lower_p = phrase.to_lowercase();
        if let Some(idx) = lower_c.find(&lower_p) {
            cleaned.replace_range(idx..idx + phrase.len(), "");
        }
    }
    cleaned.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn extract_numbers(s: &str) -> Vec<String> {
    let mut nums = Vec::new();
    let mut cur = String::new();
    for c in s.chars() {
        if c.is_ascii_digit() {
            cur.push(c);
        } else if !cur.is_empty() {
            nums.push(cur.clone());
            cur.clear();
        }
    }
    if !cur.is_empty() {
        nums.push(cur);
    }
    nums
}

fn score_title_match(query: &str, candidate: &str) -> i32 {
    let q_norm = normalize_dedup_name(query);
    let c_norm = normalize_dedup_name(candidate);
    if q_norm.is_empty() || c_norm.is_empty() {
        return -1000;
    }
    if q_norm == c_norm {
        return 1000;
    }

    // Check sequel numbers carefully (e.g. "Watch Dogs" vs "Watch Dogs 2", "Forza Horizon 6" vs "Forza Horizon 5")
    let q_nums = extract_numbers(query);
    let c_nums = extract_numbers(candidate);
    if q_nums != c_nums {
        return -500;
    }

    let q_words: Vec<String> = query
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(|s| s.to_string())
        .collect();
    let c_words: Vec<String> = candidate
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(|s| s.to_string())
        .collect();

    let mut score = 0i32;
    let mut matched = 0usize;
    for w in &q_words {
        if c_words.contains(w) {
            matched += 1;
            score += 40;
        }
    }

    if matched == 0 {
        return -500;
    }

    // Penalize extra words (e.g. "Soundtrack", "DLC", "Edition", "Demo", "Legion")
    let extra = c_words.len().saturating_sub(matched) as i32;
    score -= extra * 15;

    let c_lower = candidate.to_lowercase();
    for bad in ["soundtrack", "artbook", "season pass", "dlc", "pack", "bundle", "demo"] {
        if c_lower.contains(bad) && !query.to_lowercase().contains(bad) {
            score -= 120;
        }
    }

    score
}

fn search_steam_store(term: &str) -> Option<String> {
    let steam_output = Command::new("curl.exe")
        .args([
            "-sL",
            "--max-time",
            "6",
            "-A",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            "-G",
            "https://store.steampowered.com/api/storesearch/",
            "--data-urlencode",
            &format!("term={}", term),
            "--data-urlencode",
            "l=english",
            "--data-urlencode",
            "cc=US",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;

    if !steam_output.status.success() {
        return None;
    }

    let json = serde_json::from_slice::<serde_json::Value>(&steam_output.stdout).ok()?;
    let items = json.get("items")?.as_array()?;

    let mut best_item: Option<&serde_json::Value> = None;
    let mut best_score = 0i32;

    for item in items {
        let Some(name) = item.get("name").and_then(|v| v.as_str()) else {
            continue;
        };
        let sc = score_title_match(term, name);
        if sc > best_score {
            best_score = sc;
            best_item = Some(item);
        }
    }

    let chosen = best_item?;
    if let Some(app_id) = chosen.get("id").and_then(|v| v.as_u64()) {
        return Some(format!(
            "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{}/library_600x900.jpg",
            app_id
        ));
    }
    chosen
        .get("tiny_image")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
}

fn search_cheapshark(term: &str) -> Option<String> {
    let cs_output = Command::new("curl.exe")
        .args([
            "-sL",
            "--max-time",
            "6",
            "-A",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            "-G",
            "https://www.cheapshark.com/api/1.0/games",
            "--data-urlencode",
            &format!("title={}", term),
            "--data-urlencode",
            "limit=1",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;

    if !cs_output.status.success() {
        return None;
    }

    let json = serde_json::from_slice::<serde_json::Value>(&cs_output.stdout).ok()?;
    json.as_array()?
        .first()?
        .get("thumb")?
        .as_str()
        .map(|s| s.to_string())
}

fn search_microsoft_store(term: &str) -> Option<String> {
    let out = Command::new("curl.exe")
        .args([
            "-sL",
            "--max-time",
            "6",
            "-A",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            "-G",
            "https://www.microsoft.com/msstoreapiprod/api/autosuggest",
            "--data-urlencode",
            "market=fr-fr",
            "--data-urlencode",
            "clientId=7F27B536-CF6B-4C65-8638-A0F8CBDFCA65",
            "--data-urlencode",
            "sources=DCatAll-Products",
            "--data-urlencode",
            "filter=+ClientType:StoreWeb",
            "--data-urlencode",
            "counts=5",
            "--data-urlencode",
            &format!("query={}", term),
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;

    if !out.status.success() {
        return None;
    }

    let json = serde_json::from_slice::<serde_json::Value>(&out.stdout).ok()?;
    let mut best_url: Option<String> = None;
    let mut best_score = 0i32;

    let sets = json.get("ResultSets")?.as_array()?;
    for set in sets {
        if let Some(suggests) = set.get("Suggests").and_then(|v| v.as_array()) {
            for item in suggests {
                let title = item.get("Title").and_then(|v| v.as_str()).unwrap_or("");
                let sc = score_title_match(term, title);
                if sc > best_score {
                    if let Some(img) = item.get("ImageUrl").and_then(|v| v.as_str()) {
                        if !img.is_empty() {
                            best_score = sc;
                            best_url = Some(if img.starts_with("//") {
                                format!("https:{}", img)
                            } else {
                                img.to_string()
                            });
                        }
                    }
                }
            }
        }
    }
    best_url
}

fn search_wikipedia_cover(term: &str) -> Option<String> {
    let out = Command::new("curl.exe")
        .args([
            "-sL",
            "--max-time",
            "6",
            "-A",
            "MonHubLauncher/1.0",
            "-G",
            "https://en.wikipedia.org/w/api.php",
            "--data-urlencode",
            "action=query",
            "--data-urlencode",
            "generator=search",
            "--data-urlencode",
            &format!("gsrsearch={} video game", term),
            "--data-urlencode",
            "gsrlimit=3",
            "--data-urlencode",
            "prop=pageimages",
            "--data-urlencode",
            "piprop=original|thumbnail",
            "--data-urlencode",
            "pithumbsize=600",
            "--data-urlencode",
            "format=json",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;

    if !out.status.success() {
        return None;
    }

    let json = serde_json::from_slice::<serde_json::Value>(&out.stdout).ok()?;
    let pages = json.get("query")?.get("pages")?.as_object()?;
    for page in pages.values() {
        if let Some(src) = page
            .get("original")
            .and_then(|o| o.get("source"))
            .and_then(|s| s.as_str())
            .or_else(|| {
                page.get("thumbnail")
                    .and_then(|o| o.get("source"))
                    .and_then(|s| s.as_str())
            })
        {
            return Some(src.to_string());
        }
    }
    None
}

fn url_encode_simple(s: &str) -> String {
    let mut out = String::with_capacity(s.len() * 2);
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' => out.push(b as char),
            b' ' => out.push('+'),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

fn build_web_cover_fallback(term: &str) -> String {
    let q = url_encode_simple(&format!("{} video game cover box art", term));
    format!("https://tse2.mm.bing.net/th?q={}&w=400&h=600&c=7&rs=1&p=0", q)
}

pub fn resolve_game_cover(game_id: &str, game_name: &str) -> Result<Option<String>, String> {
    {
        let _guard = COVER_CACHE_LOCK.lock().ok();
        let cfg = load_config();
        if let Some(cached) = cfg.cover_cache.get(game_id) {
            if !cached.trim().is_empty() {
                return Ok(Some(cached.clone()));
            }
        }
    }

    let primary_term = clean_search_term(game_name);
    if primary_term.is_empty() {
        return Ok(None);
    }

    // Build fallback query variants
    let mut queries = vec![primary_term.clone()];
    let without_clancy = primary_term
        .replace("Tom Clancy's", "")
        .replace("Tom Clancys", "")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if !without_clancy.is_empty() && without_clancy != primary_term {
        queries.push(without_clancy);
    }
    if let Some((before_colon, _)) = primary_term.split_once(':') {
        let trimmed = before_colon.trim().to_string();
        if trimmed.len() >= 4 && !queries.contains(&trimmed) {
            queries.push(trimmed);
        }
    }

    let mut found_url: Option<String> = None;

    // 1. Steam Store Search API (highest quality 600x900 vertical posters)
    for q in &queries {
        if let Some(url) = search_steam_store(q) {
            found_url = Some(url);
            break;
        }
    }

    // 2. Microsoft Store Autosuggest API (great for Xbox & PC Store titles like Forza Horizon 6)
    if found_url.is_none() {
        for q in &queries {
            if let Some(url) = search_microsoft_store(q) {
                found_url = Some(url);
                break;
            }
        }
    }

    // 3. CheapShark API
    if found_url.is_none() {
        for q in &queries {
            if let Some(url) = search_cheapshark(q) {
                found_url = Some(url);
                break;
            }
        }
    }

    // 4. Wikipedia Search + PageImages API
    if found_url.is_none() {
        for q in &queries {
            if let Some(url) = search_wikipedia_cover(q) {
                found_url = Some(url);
                break;
            }
        }
    }

    // 5. Guaranteed web cover search fallback (Bing thumbnail)
    if found_url.is_none() {
        found_url = Some(build_web_cover_fallback(&primary_term));
    }

    if let Some(ref url) = found_url {
        let _guard = COVER_CACHE_LOCK.lock().ok();
        let mut cfg = load_config();
        cfg.cover_cache.insert(game_id.to_string(), url.clone());
        let _ = save_config(&cfg);
    }

    Ok(found_url)
}

pub fn extract_app_icons(items: Vec<(String, String)>) -> Result<HashMap<String, String>, String> {
    let icons_dir = get_icons_cache_dir();
    fs::create_dir_all(&icons_dir)
        .map_err(|e| format!("Impossible de créer le dossier icons: {}", e))?;

    let mut result: HashMap<String, String> = HashMap::new();
    let mut to_extract: Vec<serde_json::Value> = Vec::new();

    for (id, target_path) in items {
        let safe_id: String = id
            .chars()
            .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
            .collect();
        let out_png = icons_dir.join(format!("{}.png", safe_id));
        if out_png.exists() {
            result.insert(id, out_png.to_string_lossy().to_string());
            continue;
        }
        if Path::new(&target_path).exists() {
            to_extract.push(serde_json::json!({
                "id": id,
                "src": target_path,
                "out": out_png.to_string_lossy().to_string(),
            }));
        }
    }

    if to_extract.is_empty() {
        return Ok(result);
    }

    let req_path = std::env::temp_dir().join("monhub_icon_extract.json");
    let req_json = serde_json::to_string(&to_extract)
        .map_err(|e| format!("Erreur JSON icons: {}", e))?;
    fs::write(&req_path, req_json).map_err(|e| format!("Erreur écriture temp icons: {}", e))?;

    let ps_script = format!(
        r#"
Add-Type -AssemblyName System.Drawing
$shell = New-Object -ComObject WScript.Shell
$items = Get-Content -Raw -Encoding UTF8 '{}' | ConvertFrom-Json
foreach ($item in $items) {{
  try {{
    $src = $item.src
    $iconPath = $src
    if ($src.ToLower().EndsWith('.lnk')) {{
      $sc = $shell.CreateShortcut($src)
      $loc = $sc.IconLocation
      if ($loc) {{
        $candidate = ($loc -split ',')[0].Trim().Trim('"')
        $candidate = [Environment]::ExpandEnvironmentVariables($candidate)
        if ($candidate -and (Test-Path $candidate)) {{
          $iconPath = $candidate
        }}
      }}
      if ($iconPath -eq $src -and $sc.TargetPath -and (Test-Path $sc.TargetPath)) {{
        $iconPath = $sc.TargetPath
      }}
    }}
    $ico = [System.Drawing.Icon]::ExtractAssociatedIcon($iconPath)
    if ($ico) {{
      $bmp = $ico.ToBitmap()
      $bmp.Save($item.out, [System.Drawing.Imaging.ImageFormat]::Png)
      $bmp.Dispose()
      $ico.Dispose()
    }}
  }} catch {{}}
}}
"#,
        req_path.to_string_lossy().replace('\'', "''")
    );

    let _ = Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &ps_script,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    let _ = fs::remove_file(&req_path);

    for item in to_extract {
        if let (Some(id), Some(out)) = (
            item.get("id").and_then(|v| v.as_str()),
            item.get("out").and_then(|v| v.as_str()),
        ) {
            if Path::new(out).exists() {
                result.insert(id.to_string(), out.to_string());
            }
        }
    }

    Ok(result)
}

pub fn scan_uninstalled_games(config: &AppConfig) -> Vec<UninstalledGame> {
    let mut results = Vec::new();
    let Some(steam_root) = find_steam_root() else {
        return results;
    };

    let installed_steam_ids: HashSet<String> = scan_steam_games()
        .into_iter()
        .filter_map(|g| g.id.strip_prefix("steam-").map(|s| s.to_string()))
        .collect();

    // Known non-game Steam tools/redistributables to skip
    let skip_app_ids: HashSet<&str> = [
        "228980", "250820", "1070560", "1391110", "1628350", "1826330", "1493710",
        "1007", "243750", "211", "480",
    ]
    .into_iter()
    .collect();

    let playtimes = read_steam_playtimes(&steam_root);
    let mut candidate_ids: HashSet<String> = playtimes.keys().cloned().collect();
    let mut manifest_uninstalled_names: HashMap<String, String> = HashMap::new();

    // Include any leftover/uninstalled or partially-downloading appmanifest_*.acf (StateFlags & 4 == 0)
    let mut libraries: Vec<PathBuf> = vec![steam_root.clone()];
    let vdf_path = steam_root.join("steamapps").join("libraryfolders.vdf");
    if let Ok(content) = fs::read_to_string(&vdf_path) {
        for line in content.lines() {
            if let Some(path_str) = extract_vdf_value(line, "path") {
                let lib = PathBuf::from(path_str);
                if lib.exists() && !libraries.iter().any(|l| l == &lib) {
                    libraries.push(lib);
                }
            }
        }
    }
    for lib in libraries {
        let Ok(entries) = fs::read_dir(lib.join("steamapps")) else {
            continue;
        };
        for entry in entries.flatten() {
            let fname = entry.file_name().to_string_lossy().to_string();
            if !fname.starts_with("appmanifest_") || !fname.ends_with(".acf") {
                continue;
            }
            let Ok(content) = fs::read_to_string(entry.path()) else {
                continue;
            };
            let mut aid = None;
            let mut aname = None;
            let mut sf: u64 = 0;
            for line in content.lines() {
                if aid.is_none() {
                    aid = extract_vdf_value(line, "appid");
                }
                if aname.is_none() {
                    aname = extract_vdf_value(line, "name");
                }
                if sf == 0 {
                    if let Some(v) = extract_vdf_value(line, "StateFlags") {
                        sf = v.parse::<u64>().unwrap_or(0);
                    }
                }
            }
            if (sf & 4) == 0 {
                if let Some(id) = aid {
                    candidate_ids.insert(id.clone());
                    if let Some(nm) = aname {
                        if !nm.trim().is_empty() {
                            manifest_uninstalled_names.insert(id, nm);
                        }
                    }
                }
            }
        }
    }

    // Also include apps present in librarycache that have a vertical cover
    let cache_dir = steam_root.join("appcache").join("librarycache");
    if let Ok(entries) = fs::read_dir(&cache_dir) {
        for entry in entries.flatten() {
            let fname = entry.file_name().to_string_lossy().to_string();
            if entry.path().is_dir() && fname.chars().all(|c| c.is_ascii_digit()) {
                candidate_ids.insert(fname);
            } else if let Some(prefix) = fname.strip_suffix("_library_600x900.jpg") {
                if prefix.chars().all(|c| c.is_ascii_digit()) {
                    candidate_ids.insert(prefix.to_string());
                }
            }
        }
    }

    for app_id in candidate_ids {
        if installed_steam_ids.contains(&app_id) || skip_app_ids.contains(app_id.as_str()) {
            continue;
        }
        let (pt, lp) = playtimes.get(&app_id).copied().unwrap_or((0, 0));
        let cover_path = find_steam_cover(&steam_root, &app_id);
        // Only include if played/owned in localconfig or has a cached cover
        if pt == 0 && lp == 0 && cover_path.is_none() {
            continue;
        }

        let cached_name = config
            .steam_name_cache
            .get(&app_id)
            .cloned()
            .or_else(|| manifest_uninstalled_names.get(&app_id).cloned());
        let name_resolved = cached_name.is_some();
        let name = cached_name.unwrap_or_else(|| format!("Steam #{}", app_id));

        results.push(UninstalledGame {
            id: format!("uninstalled-steam-{}", app_id),
            app_id: app_id.clone(),
            name,
            platform: "steam".to_string(),
            install_uri: format!("steam://install/{}", app_id),
            playtime_minutes: if pt > 0 { Some(pt) } else { None },
            last_played: if lp > 0 { Some(lp) } else { None },
            cover_path,
            cover_url: Some(format!(
                "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{}/library_600x900.jpg",
                app_id
            )),
            name_resolved,
        });
    }

    // Sort by most played first, then last played, then name
    results.sort_by(|a, b| {
        b.playtime_minutes
            .unwrap_or(0)
            .cmp(&a.playtime_minutes.unwrap_or(0))
            .then_with(|| b.last_played.unwrap_or(0).cmp(&a.last_played.unwrap_or(0)))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    results
}

pub fn resolve_steam_app_name(app_id: &str) -> Result<Option<String>, String> {
    {
        let _guard = COVER_CACHE_LOCK.lock().ok();
        let cfg = load_config();
        if let Some(cached) = cfg.steam_name_cache.get(app_id) {
            return Ok(Some(cached.clone()));
        }
    }

    let url = format!(
        "https://store.steampowered.com/api/appdetails?appids={}&filters=basic",
        app_id
    );
    let out = Command::new("curl.exe")
        .args([
            "-sL",
            "--max-time",
            "5",
            "-A",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            &url,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Erreur curl appdetails: {}", e))?;

    if !out.status.success() {
        return Ok(None);
    }

    let Ok(json) = serde_json::from_slice::<serde_json::Value>(&out.stdout) else {
        return Ok(None);
    };

    let name = json
        .get(app_id)
        .and_then(|entry| entry.get("data"))
        .and_then(|data| data.get("name"))
        .and_then(|n| n.as_str())
        .map(|s| s.to_string());

    if let Some(ref resolved) = name {
        let _guard = COVER_CACHE_LOCK.lock().ok();
        let mut cfg = load_config();
        cfg.steam_name_cache
            .insert(app_id.to_string(), resolved.clone());
        let _ = save_config(&cfg);
    }

    Ok(name)
}

#[link(name = "shell32")]
extern "system" {
    fn ShellExecuteW(
        hwnd: isize,
        lp_operation: *const u16,
        lp_file: *const u16,
        lp_parameters: *const u16,
        lp_directory: *const u16,
        n_show_cmd: i32,
    ) -> isize;
}

fn to_wide_null(s: &str) -> Vec<u16> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    OsStr::new(s).encode_wide().chain(Some(0)).collect()
}

fn shell_open_with_params(target: &str, params: Option<&str>) -> Result<(), String> {
    let op = to_wide_null("open");
    let file = to_wide_null(target);
    let params_wide = params.map(to_wide_null);
    let params_ptr = params_wide
        .as_ref()
        .map_or(std::ptr::null(), |v| v.as_ptr());
    let rc = unsafe {
        ShellExecuteW(
            0,
            op.as_ptr(),
            file.as_ptr(),
            params_ptr,
            std::ptr::null(),
            5, // SW_SHOW
        )
    };
    if rc > 32 {
        Ok(())
    } else {
        Err(format!("Impossible d'ouvrir {} (code {})", target, rc))
    }
}

fn is_allowed_launch_uri(target: &str) -> bool {
    if target.is_empty() || target.chars().any(|c| c.is_control()) {
        return false;
    }
    let lower = target.to_ascii_lowercase();
    const ALLOWED_SCHEMES: &[&str] = &[
        "steam://",
        "com.epicgames.launcher://",
        "uplay://",
        "battlenet://",
        "ms-settings:",
        "shell:appsfolder\\",
    ];
    if ALLOWED_SCHEMES.iter().any(|p| lower.starts_with(p)) {
        return true;
    }
    // Allow existing Windows Start Menu shortcuts (.lnk / .url)
    let p = Path::new(target);
    if p.is_file() {
        if let Some(ext) = p.extension().and_then(|e| e.to_str()) {
            let ext_lower = ext.to_ascii_lowercase();
            return ext_lower == "lnk" || ext_lower == "url";
        }
    }
    false
}

pub fn launch_game(launch_target: &str, launch_type: &str) -> Result<(), String> {
    let trimmed = launch_target.trim();
    if launch_type == "uri" {
        if !is_allowed_launch_uri(trimmed) {
            return Err(format!("Cible de lancement non autorisée : {}", trimmed));
        }
        shell_open_with_params(trimmed, None)
            .map_err(|e| format!("Impossible de lancer le jeu ({}): {}", trimmed, e))
    } else {
        let exe_path = Path::new(trimmed);
        if !exe_path.is_file() {
            return Err(format!("Exécutable introuvable : {}", trimmed));
        }
        let mut cmd = Command::new(exe_path);
        if let Some(parent) = exe_path.parent() {
            cmd.current_dir(parent);
        }
        cmd.spawn()
            .map_err(|e| format!("Impossible de lancer {} : {}", trimmed, e))?;
        Ok(())
    }
}

#[repr(C)]
#[derive(Default)]
struct WinIoCounters {
    read_operation_count: u64,
    write_operation_count: u64,
    other_operation_count: u64,
    read_transfer_count: u64,
    write_transfer_count: u64,
    other_transfer_count: u64,
}

#[repr(C)]
struct WinProcessEntry32W {
    dw_size: u32,
    cnt_usage: u32,
    th32_process_id: u32,
    th32_default_heap_id: usize,
    th32_module_id: u32,
    cnt_threads: u32,
    th32_parent_process_id: u32,
    pc_pri_class_base: i32,
    dw_flags: u32,
    sz_exe_file: [u16; 260],
}

#[repr(C)]
struct StartupInfoW {
    cb: u32,
    lp_reserved: *mut u16,
    lp_desktop: *mut u16,
    lp_title: *mut u16,
    dw_x: u32,
    dw_y: u32,
    dw_x_size: u32,
    dw_y_size: u32,
    dw_x_count_chars: u32,
    dw_y_count_chars: u32,
    dw_fill_attribute: u32,
    dw_flags: u32,
    w_show_window: u16,
    cb_reserved2: u16,
    lp_reserved2: *mut u8,
    h_std_input: isize,
    h_std_output: isize,
    h_std_error: isize,
}

#[repr(C)]
struct ProcessInformation {
    h_process: isize,
    h_thread: isize,
    dw_process_id: u32,
    dw_thread_id: u32,
}

#[link(name = "kernel32")]
extern "system" {
    fn CreateToolhelp32Snapshot(dw_flags: u32, th32_process_id: u32) -> isize;
    fn Process32FirstW(h_snapshot: isize, lppe: *mut WinProcessEntry32W) -> i32;
    fn Process32NextW(h_snapshot: isize, lppe: *mut WinProcessEntry32W) -> i32;
    fn OpenProcess(dw_desired_access: u32, b_inherit_handle: i32, dw_process_id: u32) -> isize;
    fn GetProcessIoCounters(h_process: isize, lp_io_counters: *mut WinIoCounters) -> i32;
    fn CloseHandle(h_object: isize) -> i32;
    fn GetLastError() -> u32;
    fn CreateProcessW(
        lp_application_name: *const u16,
        lp_command_line: *mut u16,
        lp_process_attributes: *const std::ffi::c_void,
        lp_thread_attributes: *const std::ffi::c_void,
        b_inherit_handles: i32,
        dw_creation_flags: u32,
        lp_environment: *const std::ffi::c_void,
        lp_current_directory: *const u16,
        lp_startup_info: *const StartupInfoW,
        lp_process_information: *mut ProcessInformation,
    ) -> i32;
}

/// Queries live Windows kernel I/O WriteTransferCount of `steam.exe` (updates every millisecond
/// as Steam writes downloaded chunks to disk, even when appmanifest_<id>.acf hasn't flushed yet!).
fn get_steam_process_write_bytes() -> Option<u64> {
    const TH32CS_SNAPPROCESS: u32 = 0x00000002;
    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
    const INVALID_HANDLE_VALUE: isize = -1;

    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE || snap == 0 {
            return None;
        }

        let mut entry: WinProcessEntry32W = std::mem::zeroed();
        entry.dw_size = std::mem::size_of::<WinProcessEntry32W>() as u32;

        let mut total_written: u64 = 0;
        let mut found_any = false;

        if Process32FirstW(snap, &mut entry) != 0 {
            loop {
                let nul_pos = entry
                    .sz_exe_file
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.sz_exe_file.len());
                let exe_name = String::from_utf16_lossy(&entry.sz_exe_file[..nul_pos]);
                if exe_name.eq_ignore_ascii_case("steam.exe") {
                    let h_proc =
                        OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, entry.th32_process_id);
                    if h_proc != 0 && h_proc != INVALID_HANDLE_VALUE {
                        let mut counters = WinIoCounters::default();
                        if GetProcessIoCounters(h_proc, &mut counters) != 0 {
                            total_written = total_written.saturating_add(counters.write_transfer_count);
                            found_any = true;
                        }
                        CloseHandle(h_proc);
                    }
                }

                if Process32NextW(snap, &mut entry) == 0 {
                    break;
                }
            }
        }

        CloseHandle(snap);
        if found_any {
            Some(total_written)
        } else {
            None
        }
    }
}

#[derive(Default)]
struct SteamContentLogState {
    seen_for_app: bool,
    is_actively_downloading: bool,
    is_preallocating: bool,
    is_paused: bool,
    phase: String, // "downloading" | "staging"
    downloaded: u64,
    to_download: u64,
    staged: u64,
    to_stage: u64,
    stats_bytes_after_start: u64,
}

fn parse_pair_slash(segment: &str) -> Option<(u64, u64)> {
    let token = segment
        .split(|c: char| c == ',' || c.is_whitespace())
        .next()?
        .trim();
    let (a, b) = token.split_once('/')?;
    Some((a.trim().parse().ok()?, b.trim().parse().ok()?))
}

/// Reads the tail of Steam's live `logs/content_log.txt` (last 160 KB) to know instantly
/// whether THIS specific appId is currently downloading, staging, preallocating, or paused.
fn parse_steam_content_log(steam_root: &Path, app_id: &str) -> SteamContentLogState {
    use std::io::{Read, Seek, SeekFrom};

    let mut state = SteamContentLogState {
        phase: "downloading".to_string(),
        ..Default::default()
    };

    let log_path = steam_root.join("logs").join("content_log.txt");
    let Ok(mut file) = fs::File::open(&log_path) else {
        return state;
    };
    let Ok(meta) = file.metadata() else {
        return state;
    };
    let len = meta.len();
    let tail_size: u64 = 163_840; // 160 KB tail is plenty for live updates and parses in <0.5ms
    let start_pos = len.saturating_sub(tail_size);
    if file.seek(SeekFrom::Start(start_pos)).is_err() {
        return state;
    }
    let mut buf = Vec::with_capacity((len - start_pos) as usize);
    if file.read_to_end(&mut buf).is_err() {
        return state;
    }
    let text = String::from_utf8_lossy(&buf);

    let app_prefix = format!("AppID {} ", app_id);
    let mut current_running_app: Option<String> = None;

    for line in text.lines() {
        // Strip leading "[YYYY-MM-DD HH:MM:SS] " timestamp
        let body = match line.find("] ") {
            Some(idx) => &line[idx + 2..],
            None => line,
        };

        if let Some(rest) = body.strip_prefix("AppID ") {
            let line_app = rest.split_whitespace().next().unwrap_or("");
            if rest.contains("update started :") {
                current_running_app = Some(line_app.to_string());
                if line_app == app_id {
                    state.seen_for_app = true;
                    state.stats_bytes_after_start = 0;
                    state.is_paused = false;
                    if let Some(dl_pos) = rest.find("download ") {
                        if let Some((d, dt)) = parse_pair_slash(&rest[dl_pos + 9..]) {
                            state.downloaded = d;
                            state.to_download = dt;
                        }
                    }
                    if let Some(st_pos) = rest.find("stage ") {
                        if let Some((s, st)) = parse_pair_slash(&rest[st_pos + 6..]) {
                            state.staged = s;
                            state.to_stage = st;
                        }
                    }
                }
            }
        }

        if body.starts_with(&app_prefix) {
            state.seen_for_app = true;
            if let Some(idx) = body.find("App update changed :") {
                let flags = body[idx + 20..].trim();
                let stopping = flags.contains("Stopping");
                if !stopping && (flags.contains("Downloading") || flags.contains("Staging")) {
                    state.is_actively_downloading = true;
                    state.is_preallocating = false;
                    state.is_paused = false;
                    current_running_app = Some(app_id.to_string());
                    state.phase = if flags.contains("Downloading") {
                        "downloading".to_string()
                    } else {
                        "staging".to_string()
                    };
                } else if !stopping
                    && (flags.contains("Preallocating")
                        || flags.contains("Reconfiguring")
                        || flags.contains("Verifying")
                        || flags.contains("Committing"))
                {
                    state.is_actively_downloading = false;
                    state.is_preallocating = true;
                    state.is_paused = false;
                } else if flags == "None" || stopping {
                    state.is_actively_downloading = false;
                    state.is_preallocating = false;
                }
            } else if body.contains("finished uninstall")
                || body.contains("state changed : Uninstalled")
            {
                state.is_actively_downloading = false;
                state.is_preallocating = false;
                state.is_paused = false;
                state.downloaded = 0;
                state.to_download = 0;
                state.staged = 0;
                state.to_stage = 0;
                state.stats_bytes_after_start = 0;
            } else if body.contains("update canceled")
                || body.contains("(Suspended)")
                || body.contains("result Suspended")
            {
                state.is_actively_downloading = false;
                state.is_preallocating = false;
                state.is_paused = true;
            } else if body.contains("Fully Installed") {
                state.is_actively_downloading = false;
                state.is_preallocating = false;
                state.is_paused = false;
            }
        } else if let Some(rest) = body.strip_prefix("stats: (Invalid, 0) : ") {
            if state.is_actively_downloading && current_running_app.as_deref() == Some(app_id) {
                if let Some(bytes_str) = rest.split_whitespace().next() {
                    if let Ok(b) = bytes_str.parse::<u64>() {
                        state.stats_bytes_after_start =
                            state.stats_bytes_after_start.saturating_add(b);
                    }
                }
            }
        }
    }

    state
}

struct SteamLiveTracker {
    anchor_downloaded: u64,
    anchor_auth_checkpoint: u64,
    anchor_steam_write: u64,
    last_reported_downloaded: u64,
    prev_steam_write: u64,
    prev_sample_time: std::time::Instant,
    smoothed_speed_bps: f64,
    was_actively_downloading: bool,
}

static STEAM_LIVE_TRACKERS: std::sync::OnceLock<Mutex<HashMap<String, SteamLiveTracker>>> =
    std::sync::OnceLock::new();

/// Reads real-time Steam download / staging / installation progress by fusing:
/// 1. `appmanifest_<appid>.acf` (authoritative checkpoints & StateFlags == 4 completion)
/// 2. `logs/content_log.txt` (instantaneous Downloading / Staging / Paused state & 30s stats)
/// 3. Live `steam.exe` Win32 `GetProcessIoCounters` WriteTransferCount (millisecond-fresh bytes written!)
pub fn get_steam_install_progress(app_id: &str) -> SteamInstallProgress {
    let default_res = SteamInstallProgress {
        app_id: app_id.to_string(),
        status: "not_installed".to_string(),
        percent: 0.0,
        bytes_downloaded: 0,
        bytes_total: 0,
        speed_bytes_per_sec: 0,
    };

    let Some(steam_root) = find_steam_root() else {
        return default_res;
    };

    let mut libraries: Vec<PathBuf> = vec![steam_root.clone()];
    let vdf_path = steam_root.join("steamapps").join("libraryfolders.vdf");
    if let Ok(content) = fs::read_to_string(&vdf_path) {
        for line in content.lines() {
            if let Some(p) = extract_vdf_value(line, "path") {
                let pb = PathBuf::from(p);
                if pb.exists() && !libraries.iter().any(|l| l.eq(&pb)) {
                    libraries.push(pb);
                }
            }
        }
    }

    let manifest_name = format!("appmanifest_{}.acf", app_id);
    let mut found_content: Option<String> = None;
    for lib in libraries {
        let mpath = lib.join("steamapps").join(&manifest_name);
        if mpath.exists() {
            if let Ok(c) = fs::read_to_string(&mpath) {
                found_content = Some(c);
                break;
            }
        }
    }

    let log_state = parse_steam_content_log(&steam_root, app_id);

    let mut state_flags: u64 = 0;
    let mut manifest_to_dl: u64 = 0;
    let mut manifest_dl: u64 = 0;
    let mut manifest_to_stage: u64 = 0;
    let mut manifest_staged: u64 = 0;
    let mut size_on_disk: u64 = 0;

    let has_manifest = found_content.is_some();

    if let Some(content) = found_content {
        for line in content.lines() {
            if let Some(v) = extract_vdf_value(line, "StateFlags") {
                state_flags = v.parse().unwrap_or(0);
            } else if let Some(v) = extract_vdf_value(line, "BytesToDownload") {
                manifest_to_dl = v.parse().unwrap_or(0);
            } else if let Some(v) = extract_vdf_value(line, "BytesDownloaded") {
                manifest_dl = v.parse().unwrap_or(0);
            } else if let Some(v) = extract_vdf_value(line, "BytesToStage") {
                manifest_to_stage = v.parse().unwrap_or(0);
            } else if let Some(v) = extract_vdf_value(line, "BytesStaged") {
                manifest_staged = v.parse().unwrap_or(0);
            } else if let Some(v) = extract_vdf_value(line, "SizeOnDisk") {
                size_on_disk = v.parse().unwrap_or(0);
            }
        }
    } else if !log_state.is_actively_downloading && !log_state.is_preallocating {
        return default_res;
    }

    let _ = has_manifest;

    let trackers_mutex = STEAM_LIVE_TRACKERS.get_or_init(|| Mutex::new(HashMap::new()));

    // StateFlags == 1 means Steam explicitly marked this manifest as Uninstalled!
    if state_flags == 1 && !log_state.is_actively_downloading && !log_state.is_preallocating {
        if let Ok(mut map) = trackers_mutex.lock() {
            map.remove(app_id);
        }
        return default_res;
    }

    // StateFlags == 4 (or bit 4 with no remaining bytes) means 100% fully installed!
    if (state_flags & 4) != 0 && (manifest_to_dl == 0 || manifest_dl >= manifest_to_dl) {
        if let Ok(mut map) = trackers_mutex.lock() {
            map.remove(app_id);
        }
        let total = if size_on_disk > 0 {
            size_on_disk
        } else {
            manifest_to_dl.max(manifest_to_stage)
        };
        return SteamInstallProgress {
            app_id: app_id.to_string(),
            status: "installed".to_string(),
            percent: 100.0,
            bytes_downloaded: total,
            bytes_total: total,
            speed_bytes_per_sec: 0,
        };
    }

    let total_dl = if manifest_to_dl > 0 {
        manifest_to_dl
    } else {
        log_state.to_download
    };
    let total_stage = if manifest_to_stage > 0 {
        manifest_to_stage
    } else {
        log_state.to_stage
    };
    let auth_dl = manifest_dl.max(log_state.downloaded);
    let auth_staged = manifest_staged.max(log_state.staged);

    // If neither manifest nor content_log shows any active/pending install, it's not installed
    if state_flags == 0 && total_dl == 0 && total_stage == 0 && !log_state.is_actively_downloading && !log_state.is_preallocating {
        return default_res;
    }

    let is_active_now = if log_state.seen_for_app {
        log_state.is_actively_downloading
    } else {
        // Fallback if log scrolled past: StateFlags bit 0x100 (256) = UpdateRunning
        (state_flags & 256) != 0
    };

    if is_active_now {
        let cur_write = get_steam_process_write_bytes().unwrap_or(0);
        let now = std::time::Instant::now();
        let target_total = if total_dl > 0 { total_dl } else { total_stage };
        let ratio = if total_stage > 0 && total_dl > 0 {
            (total_dl as f64 / total_stage as f64).clamp(0.35, 1.0)
        } else {
            1.0
        };

        let (live_dl, speed_bps) = if let Ok(mut map) = trackers_mutex.lock() {
            let entry = map.entry(app_id.to_string()).or_insert_with(|| {
                let init_base = auth_dl
                    .max(log_state.downloaded.saturating_add(log_state.stats_bytes_after_start));
                SteamLiveTracker {
                    anchor_downloaded: init_base,
                    anchor_auth_checkpoint: auth_dl,
                    anchor_steam_write: cur_write,
                    last_reported_downloaded: init_base,
                    prev_steam_write: cur_write,
                    prev_sample_time: now,
                    smoothed_speed_bps: 0.0,
                    was_actively_downloading: true,
                }
            });

            if !entry.was_actively_downloading {
                // Resumed from pause -> re-anchor cleanly at exact Steam checkpoint!
                entry.anchor_downloaded = auth_dl;
                entry.anchor_auth_checkpoint = auth_dl;
                entry.anchor_steam_write = cur_write;
                entry.last_reported_downloaded = auth_dl;
                entry.prev_steam_write = cur_write;
                entry.prev_sample_time = now;
                entry.smoothed_speed_bps = 0.0;
                entry.was_actively_downloading = true;
            } else if auth_dl > entry.anchor_auth_checkpoint {
                // Steam flushed a fresh authoritative checkpoint -> re-anchor to stay 100% calibrated!
                entry.anchor_downloaded = auth_dl;
                entry.anchor_auth_checkpoint = auth_dl;
                entry.anchor_steam_write = cur_write;
            }

            // Compute live speed (Mo/s) from rolling steam.exe disk write delta
            let elapsed = now.duration_since(entry.prev_sample_time).as_secs_f64();
            if elapsed >= 0.25 {
                let sample_write_delta = cur_write.saturating_sub(entry.prev_steam_write);
                let inst_bps = (sample_write_delta as f64 * ratio) / elapsed;
                entry.smoothed_speed_bps = if entry.smoothed_speed_bps <= 1.0 {
                    inst_bps
                } else {
                    entry.smoothed_speed_bps * 0.55 + inst_bps * 0.45
                };
                entry.prev_steam_write = cur_write;
                entry.prev_sample_time = now;
            }

            let delta_write = cur_write.saturating_sub(entry.anchor_steam_write);
            let from_io = entry
                .anchor_downloaded
                .saturating_add((delta_write as f64 * ratio) as u64);
            let from_log_stats = log_state
                .downloaded
                .saturating_add(log_state.stats_bytes_after_start);
            let mut combined = from_io.max(from_log_stats).max(entry.last_reported_downloaded);
            if target_total > 0 {
                combined = combined.min(target_total.saturating_sub(1));
            }
            entry.last_reported_downloaded = combined;
            (combined, entry.smoothed_speed_bps.max(0.0) as u64)
        } else {
            (auth_dl, 0)
        };

        let pct = if target_total > 0 {
            ((live_dl as f64 / target_total as f64) * 100.0).clamp(0.1, 99.6)
        } else {
            1.0
        };

        return SteamInstallProgress {
            app_id: app_id.to_string(),
            status: log_state.phase,
            percent: pct,
            bytes_downloaded: live_dl,
            bytes_total: target_total,
            speed_bytes_per_sec: speed_bps,
        };
    }

    // Preallocating / verifying / reconfiguring right before chunks start arriving
    if log_state.is_preallocating {
        let target_total = if total_dl > 0 { total_dl } else { total_stage };
        let pct = if target_total > 0 {
            ((auth_dl as f64 / target_total as f64) * 100.0).clamp(0.2, 99.5)
        } else {
            0.5
        };
        return SteamInstallProgress {
            app_id: app_id.to_string(),
            status: "downloading".to_string(),
            percent: pct,
            bytes_downloaded: auth_dl,
            bytes_total: target_total,
            speed_bytes_per_sec: 0,
        };
    }

    // Paused / Suspended / Queued -> sync tracker to exact flushed appmanifest value!
    let target_total = if total_dl > 0 { total_dl } else { total_stage };
    let current_done = if total_dl > 0 { auth_dl } else { auth_staged };
    if let Ok(mut map) = trackers_mutex.lock() {
        if let Some(entry) = map.get_mut(app_id) {
            entry.was_actively_downloading = false;
            entry.smoothed_speed_bps = 0.0;
            entry.anchor_downloaded = current_done;
            entry.anchor_auth_checkpoint = current_done;
            entry.last_reported_downloaded = current_done;
        }
    }

    let pct = if target_total > 0 {
        ((current_done as f64 / target_total as f64) * 100.0).clamp(0.0, 99.6)
    } else {
        0.0
    };

    SteamInstallProgress {
        app_id: app_id.to_string(),
        status: "paused".to_string(),
        percent: pct,
        bytes_downloaded: current_done,
        bytes_total: target_total,
        speed_bytes_per_sec: 0,
    }
}

fn find_registry_uninstall_string(name: &str, install_dir: Option<&str>) -> Option<String> {
    let target_name = name.trim().to_lowercase();
    let target_dir = install_dir
        .map(|d| d.trim().trim_end_matches(&['\\', '/'][..]).to_lowercase())
        .filter(|d| !d.is_empty());

    let hives: &[(winreg::HKEY, &str)] = &[
        (HKEY_LOCAL_MACHINE, "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall"),
        (HKEY_LOCAL_MACHINE, "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall"),
        (HKEY_CURRENT_USER, "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall"),
    ];

    for (hive, sub) in hives {
        let Ok(root) = RegKey::predef(*hive).open_subkey(sub) else {
            continue;
        };
        for key_name in root.enum_keys().flatten() {
            let Ok(k) = root.open_subkey(&key_name) else {
                continue;
            };
            let Ok(uninstall_str) = k.get_value::<String, _>("UninstallString") else {
                continue;
            };
            if uninstall_str.trim().is_empty() {
                continue;
            }
            if let Some(ref td) = target_dir {
                if let Ok(loc) = k.get_value::<String, _>("InstallLocation") {
                    let clean_loc = loc.trim().trim_end_matches(&['\\', '/'][..]).to_lowercase();
                    if !clean_loc.is_empty() && clean_loc == *td {
                        return Some(uninstall_str);
                    }
                }
            }
            if let Ok(disp) = k.get_value::<String, _>("DisplayName") {
                if disp.trim().to_lowercase() == target_name {
                    return Some(uninstall_str);
                }
            }
        }
    }
    None
}

fn split_uninstall_exe_and_args(cmd_str: &str) -> (&str, Option<&str>) {
    let trimmed = cmd_str.trim();
    if let Some(after_quote) = trimmed.strip_prefix('"') {
        if let Some(end_q) = after_quote.find('"') {
            let exe = &after_quote[..end_q];
            let rest = after_quote[end_q + 1..].trim();
            return (exe, if rest.is_empty() { None } else { Some(rest) });
        }
    }
    // Unquoted path: try splitting after ".exe" (case-insensitive) to support paths with spaces
    let lower = trimmed.to_ascii_lowercase();
    if let Some(exe_idx) = lower.find(".exe") {
        let split_at = exe_idx + 4;
        if split_at == trimmed.len()
            || trimmed.as_bytes()[split_at].is_ascii_whitespace()
        {
            let exe = trimmed[..split_at].trim();
            let rest = trimmed[split_at..].trim();
            return (exe, if rest.is_empty() { None } else { Some(rest) });
        }
    }
    match trimmed.split_once(char::is_whitespace) {
        Some((exe, rest)) => {
            let r = rest.trim();
            (exe, if r.is_empty() { None } else { Some(r) })
        }
        None => (trimmed, None),
    }
}

fn run_uninstall_command(cmd_str: &str) -> Result<(), String> {
    let trimmed = cmd_str.trim();
    if trimmed.is_empty() {
        return Err("Commande de désinstallation vide.".to_string());
    }
    let mut wide_cmd = to_wide_null(trimmed);
    let mut si: StartupInfoW = unsafe { std::mem::zeroed() };
    si.cb = std::mem::size_of::<StartupInfoW>() as u32;
    let mut pi: ProcessInformation = unsafe { std::mem::zeroed() };

    let ok = unsafe {
        CreateProcessW(
            std::ptr::null(),
            wide_cmd.as_mut_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            0,
            0,
            std::ptr::null(),
            std::ptr::null(),
            &si,
            &mut pi,
        )
    };
    if ok != 0 {
        unsafe {
            if pi.h_process != 0 {
                CloseHandle(pi.h_process);
            }
            if pi.h_thread != 0 {
                CloseHandle(pi.h_thread);
            }
        }
        return Ok(());
    }

    let err_code = unsafe { GetLastError() };
    // ERROR_ELEVATION_REQUIRED (740): launch via ShellExecuteW so Windows shows the UAC prompt cleanly
    if err_code == 740 {
        let (exe, args) = split_uninstall_exe_and_args(trimmed);
        return shell_open_with_params(exe, args)
            .map_err(|e| format!("Impossible de lancer la désinstallation : {}", e));
    }

    Err(format!(
        "Impossible de lancer la désinstallation (code Windows {})",
        err_code
    ))
}

/// Triggers the official platform / Windows uninstaller for an installed game.
pub fn uninstall_game(
    game_id: &str,
    platform: &str,
    name: &str,
    launch_target: &str,
    install_dir: Option<&str>,
) -> Result<String, String> {
    // 1. Steam: native official steam://uninstall/<appid> dialog
    if platform == "steam" {
        let app_id = game_id
            .strip_prefix("steam-")
            .or_else(|| launch_target.strip_prefix("steam://rungameid/"))
            .unwrap_or("")
            .trim();
        if !app_id.is_empty() && app_id.chars().all(|c| c.is_ascii_digit()) {
            let uri = format!("steam://uninstall/{}", app_id);
            shell_open_with_params(&uri, None)
                .map_err(|e| format!("Impossible d'ouvrir Steam : {}", e))?;
            return Ok(format!("Fenêtre de désinstallation Steam ouverte pour {}", name));
        }
    }

    // 2. Ubisoft Connect: official Uplay Install <id> UninstallString in registry
    if platform == "ubisoft" {
        if let Some(ubi_id) = game_id.strip_prefix("ubisoft-") {
            let ubi_id = ubi_id.trim();
            if !ubi_id.is_empty()
                && ubi_id
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
            {
                let reg_path = format!(
                    "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Uplay Install {}",
                    ubi_id
                );
                if let Ok(k) = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(&reg_path) {
                    if let Ok(ustr) = k.get_value::<String, _>("UninstallString") {
                        if !ustr.trim().is_empty() {
                            run_uninstall_command(&ustr)?;
                            return Ok(format!("Désinstalleur Ubisoft lancé pour {}", name));
                        }
                    }
                }
                let uri = format!("uplay://uninstall/{}", ubi_id);
                let _ = shell_open_with_params(&uri, None);
                return Ok(format!("Ubisoft Connect ouvert pour désinstaller {}", name));
            }
        }
    }

    // 3. Windows Registry official UninstallString (Battle.net, GOG, installers, etc.)
    if let Some(ustr) = find_registry_uninstall_string(name, install_dir) {
        run_uninstall_command(&ustr)?;
        return Ok(format!("Désinstalleur lancé pour {}", name));
    }

    // 4. Local uninstaller executable inside the game's folder (unins000.exe / uninstall.exe)
    if let Some(dir) = install_dir {
        let dir_path = Path::new(dir);
        if let Ok(entries) = fs::read_dir(dir_path) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_file() {
                    let fname = p
                        .file_name()
                        .map(|n| n.to_string_lossy().to_lowercase())
                        .unwrap_or_default();
                    if fname.ends_with(".exe")
                        && (fname.starts_with("unins") || fname.contains("uninstall"))
                    {
                        Command::new(&p)
                            .current_dir(dir_path)
                            .spawn()
                            .map_err(|e| format!("Impossible de lancer {} : {}", fname, e))?;
                        return Ok(format!("Désinstalleur local lancé pour {}", name));
                    }
                }
            }
        }
    }

    // 5. Epic Games: open Epic library directly so user can click Uninstall in 1 click
    if platform == "epic" {
        let _ = shell_open_with_params("com.epicgames.launcher://store/library", None);
        return Ok(format!("Bibliothèque Epic Games ouverte pour désinstaller {}", name));
    }

    // 6. Xbox / Microsoft Store / Windows fallback: open Windows Installed Apps settings
    shell_open_with_params("ms-settings:appsfeatures", None)
        .map_err(|e| format!("Impossible d'ouvrir les paramètres Applications Windows : {}", e))?;
    Ok(format!("Paramètres Applications Windows ouverts pour désinstaller {}", name))
}
