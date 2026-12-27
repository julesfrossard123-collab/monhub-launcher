use serde::{Deserialize, Serialize};
use std::fs;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;
use winreg::enums::*;
use winreg::RegKey;

const CREATE_NO_WINDOW: u32 = 0x08000000;
const STEAM_ID64_BASE: u64 = 76561197960265728;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamFriend {
    pub steam_id: String,
    pub persona_name: String,
    pub avatar_url: String,
    pub persona_state: u32, // 0=Offline, 1=Online, 2=Busy, 3=Away, 4=Snooze, 5=Trade, 6=Play
    pub game_extra_info: Option<String>,
    pub game_id: Option<String>,
    pub profile_url: String,
    pub last_logoff: Option<u64>,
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
    let fallback = PathBuf::from("C:\\Program Files (x86)\\Steam");
    if fallback.exists() {
        return Some(fallback);
    }
    None
}

pub fn detect_steam_id64() -> Option<String> {
    let steam_root = find_steam_root()?;

    // 1. Check config/loginusers.vdf for MostRecent user
    let login_vdf = steam_root.join("config").join("loginusers.vdf");
    if let Ok(content) = fs::read_to_string(&login_vdf) {
        let mut current_id: Option<String> = None;
        let mut fallback_id: Option<String> = None;
        for raw_line in content.lines() {
            let line = raw_line.trim();
            if line.starts_with('"') && line.ends_with('"') && !line.contains('\t') {
                let candidate = line.trim_matches('"');
                if candidate.len() == 17 && candidate.chars().all(|c| c.is_ascii_digit()) {
                    current_id = Some(candidate.to_string());
                    if fallback_id.is_none() {
                        fallback_id = Some(candidate.to_string());
                    }
                }
            } else if line.contains("\"MostRecent\"") && line.contains("\"1\"") {
                if let Some(id) = current_id.clone() {
                    return Some(id);
                }
            }
        }
        if fallback_id.is_some() {
            return fallback_id;
        }
    }

    // 2. Fallback: convert userdata/<accountid> to SteamID64
    let userdata = steam_root.join("userdata");
    if let Ok(entries) = fs::read_dir(&userdata) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if let Ok(account_id) = name.parse::<u64>() {
                if account_id > 0 {
                    return Some((STEAM_ID64_BASE + account_id).to_string());
                }
            }
        }
    }

    None
}

fn fetch_json(url: &str) -> Result<serde_json::Value, String> {
    let out = Command::new("curl.exe")
        .args([
            "-sSL",
            "--max-time",
            "10",
            "-A",
            "MonHubLauncher/1.0",
            url,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Erreur réseau Steam API : {}", e))?;

    if !out.status.success() {
        return Err("Impossible de contacter l'API Steam.".to_string());
    }

    serde_json::from_slice::<serde_json::Value>(&out.stdout)
        .map_err(|_| "Réponse invalide de l'API Steam (vérifie ta clé API et la visibilité publique de ta liste d'amis).".to_string())
}

fn extract_between<'a>(src: &'a str, start_pat: &str, end_pat: &str) -> Option<&'a str> {
    let s = src.find(start_pat)? + start_pat.len();
    let rest = &src[s..];
    let e = rest.find(end_pat)?;
    Some(&rest[..e])
}

fn strip_html_tags(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut in_tag = false;
    for c in input.chars() {
        match c {
            '<' => in_tag = true,
            '>' => {
                in_tag = false;
                out.push(' ');
            }
            _ if !in_tag => out.push(c),
            _ => {}
        }
    }
    out.replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn get_steam_friends_public(steam_id: &str) -> Result<Vec<SteamFriend>, String> {
    let url = format!("https://steamcommunity.com/profiles/{}/friends/", steam_id);
    let out = Command::new("curl.exe")
        .args([
            "-sSL",
            "--max-time",
            "10",
            "-A",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            &url,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Erreur réseau Steam : {}", e))?;

    if !out.status.success() {
        return Err("Impossible de charger la page publique d'amis Steam.".to_string());
    }

    let html = String::from_utf8_lossy(&out.stdout);
    if !html.contains("friend_block_v2") {
        return Err(
            "Impossible de lire ta liste d'amis Steam sans clé API. Vérifie dans Steam → Modifier le profil → Confidentialité que « Liste d'amis » est bien en Public."
                .to_string(),
        );
    }

    let mut friends: Vec<SteamFriend> = Vec::new();
    for block in html.split("data-steamid=\"").skip(1) {
        let Some(fid) = block.split('"').next() else {
            continue;
        };
        if fid.len() < 15 || !fid.chars().all(|c| c.is_ascii_digit()) {
            continue;
        }

        let header_slice = &block[..block.len().min(300)];
        let is_ingame = header_slice.contains("in-game");
        let is_online = header_slice.contains("online");
        let persona_state = if is_ingame || is_online { 1 } else { 0 };

        let profile_url = extract_between(block, "selectable_overlay\" href=\"", "\"")
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("https://steamcommunity.com/profiles/{}", fid));

        let avatar_url = if let Some(pos) = block.find("https://avatars.") {
            let rest = &block[pos..];
            let end = rest
                .find(|c: char| c == '"' || c == '\'' || c == ' ' || c == ',')
                .unwrap_or(0);
            if end > 16 {
                rest[..end].to_string()
            } else {
                String::new()
            }
        } else {
            extract_between(block, "playerAvatar", "friend_block_content")
                .and_then(|av| extract_between(av, "src=\"", "\""))
                .map(|s| s.to_string())
                .unwrap_or_default()
        };

        let content_raw = extract_between(block, "friend_block_content\">", "</div>").unwrap_or("");
        let name_part = content_raw.split("<br").next().unwrap_or(content_raw);
        let persona_name = strip_html_tags(name_part);
        if persona_name.is_empty() {
            continue;
        }

        let mut game_extra_info: Option<String> = None;
        if is_ingame {
            if let Some(small) = extract_between(content_raw, "friend_small_text\">", "</span>") {
                let cleaned = strip_html_tags(small);
                let game_clean = cleaned
                    .trim_start_matches("In-Game")
                    .trim_start_matches("En jeu")
                    .trim_start_matches("Dans un jeu non Steam")
                    .trim()
                    .to_string();
                if !game_clean.is_empty() {
                    game_extra_info = Some(game_clean);
                } else {
                    game_extra_info = Some("En jeu".to_string());
                }
            }
        }

        friends.push(SteamFriend {
            steam_id: fid.to_string(),
            persona_name,
            avatar_url,
            persona_state,
            game_extra_info,
            game_id: None,
            profile_url,
            last_logoff: None,
        });
    }

    friends.sort_by(|a, b| {
        let rank = |f: &SteamFriend| -> u8 {
            if f.game_extra_info.is_some() {
                0
            } else if f.persona_state > 0 {
                1
            } else {
                2
            }
        };
        rank(a)
            .cmp(&rank(b))
            .then_with(|| a.persona_name.to_lowercase().cmp(&b.persona_name.to_lowercase()))
    });

    Ok(friends)
}

pub fn get_steam_friends(api_key: &str, steam_id: &str) -> Result<Vec<SteamFriend>, String> {
    let key = api_key.trim();
    let sid = steam_id.trim();
    if sid.is_empty() {
        return Err("SteamID64 manquant (non détecté sur ce PC).".to_string());
    }
    if key.is_empty() {
        return get_steam_friends_public(sid);
    }

    let list_url = format!(
        "https://api.steampowered.com/ISteamUser/GetFriendList/v0001/?key={}&steamid={}&relationship=friend",
        key, sid
    );
    let list_json = fetch_json(&list_url)?;

    let friends_arr = list_json
        .get("friendslist")
        .and_then(|f| f.get("friends"))
        .and_then(|a| a.as_array())
        .ok_or_else(|| {
            "Liste d'amis Steam inaccessible. Vérifie que ta clé API est valide et que ta liste d'amis Steam est en mode Public."
                .to_string()
        })?;

    let friend_ids: Vec<String> = friends_arr
        .iter()
        .filter_map(|f| f.get("steamid").and_then(|v| v.as_str()).map(|s| s.to_string()))
        .collect();

    if friend_ids.is_empty() {
        return Ok(Vec::new());
    }

    let mut friends: Vec<SteamFriend> = Vec::new();

    for chunk in friend_ids.chunks(100) {
        let csv = chunk.join(",");
        let summary_url = format!(
            "https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key={}&steamids={}",
            key, csv
        );
        let Ok(summary_json) = fetch_json(&summary_url) else {
            continue;
        };

        if let Some(players) = summary_json
            .get("response")
            .and_then(|r| r.get("players"))
            .and_then(|p| p.as_array())
        {
            for p in players {
                let Some(id) = p.get("steamid").and_then(|v| v.as_str()) else {
                    continue;
                };
                let persona_name = p
                    .get("personaname")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Joueur Steam")
                    .to_string();
                let avatar_url = p
                    .get("avatarfull")
                    .or_else(|| p.get("avatarmedium"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let persona_state = p
                    .get("personastate")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(0) as u32;
                let game_extra_info = p
                    .get("gameextrainfo")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                let game_id = p
                    .get("gameid")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                let profile_url = p
                    .get("profileurl")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| format!("https://steamcommunity.com/profiles/{}", id));
                let last_logoff = p.get("lastlogoff").and_then(|v| v.as_u64());

                friends.push(SteamFriend {
                    steam_id: id.to_string(),
                    persona_name,
                    avatar_url,
                    persona_state,
                    game_extra_info,
                    game_id,
                    profile_url,
                    last_logoff,
                });
            }
        }
    }

    // Sort: In-game first, then Online (1/5/6), then Busy/Away (2/3/4), then Offline (0)
    friends.sort_by(|a, b| {
        let rank = |f: &SteamFriend| -> u8 {
            if f.game_extra_info.is_some() {
                0
            } else if f.persona_state == 1 || f.persona_state == 5 || f.persona_state == 6 {
                1
            } else if f.persona_state > 0 {
                2
            } else {
                3
            }
        };
        rank(a)
            .cmp(&rank(b))
            .then_with(|| a.persona_name.to_lowercase().cmp(&b.persona_name.to_lowercase()))
    });

    Ok(friends)
}
