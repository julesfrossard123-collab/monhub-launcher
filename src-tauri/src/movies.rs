use crate::config::detect_vlc;
use crate::models::MovieEntry;
use std::collections::hash_map::DefaultHasher;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::hash::{Hash, Hasher};
use std::os::windows::fs::MetadataExt;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::UNIX_EPOCH;
use walkdir::WalkDir;

const CREATE_NO_WINDOW: u32 = 0x08000000;
const VIDEO_EXTENSIONS: [&str; 5] = ["mp4", "mkv", "avi", "mov", "webm"];
pub const UNCLASSIFIED_GROUP: &str = "Non classés";

const MOVIE_RELEASE_TOKENS: &[&str] = &[
    "2160p", "1080p", "720p", "4klight", "4k", "bluray", "bdrip", "webrip", "web-dl", "webdl",
    "x265", "x264", "hevc", "h264", "h265", "10bit", "hdr", "vff", "vfq", "truefrench", "french",
    "multi", "vostfr", "hdlight", "remux", "ac3", "dts", "aac", "he-aac", "dvdrip",
];

pub fn get_thumbs_cache_dir() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("MonHubLauncher").join("thumbnails")
}

/// Deterministic 64-bit FNV-1a opaque media ID derived from lowercase video path.
/// Stable across Rust versions, reboots, Desktop & Mobile watch-progress sync.
pub fn media_id_for_path(video_path: &str) -> String {
    let mut hash: u64 = 0xcbf29ce484222325;
    for byte in video_path.to_lowercase().as_bytes() {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{:016x}", hash)
}

pub fn thumb_file_for_path(video_path: &str) -> PathBuf {
    let mut hasher = DefaultHasher::new();
    video_path.to_lowercase().hash(&mut hasher);
    let h = hasher.finish();
    get_thumbs_cache_dir().join(format!("{:016x}.jpg", h))
}

/// Remove zero-width Unicode characters (e.g. Call of Duty window titles) and trademark glyphs
fn strip_invisible_and_symbols(input: &str) -> String {
    input
        .chars()
        .filter(|&c| {
            !matches!(
                c,
                '\u{200B}'
                    | '\u{200C}'
                    | '\u{200D}'
                    | '\u{FEFF}'
                    | '\u{00AD}'
                    | '®'
                    | '™'
                    | '©'
            )
        })
        .collect()
}

fn clean_movie_title(file_stem: &str, is_movie: bool) -> String {
    let cleaned = strip_invisible_and_symbols(file_stem);
    let replaced = cleaned.replace(['.', '_'], " ");
    let words: Vec<&str> = replaced.split_whitespace().collect();

    if is_movie {
        let mut clean_words: Vec<&str> = Vec::new();
        for w in &words {
            let lower = w.to_lowercase();
            let stripped = lower.trim_matches(|c: char| !c.is_alphanumeric() && c != '-');
            if MOVIE_RELEASE_TOKENS.contains(&stripped) {
                break;
            }
            clean_words.push(w);
        }
        if !clean_words.is_empty() {
            return clean_words.join(" ");
        }
    }

    words.join(" ")
}

/// Strip date/time patterns like `_11-09-2022_18-52-06`, `__2024-01-14`, ` 2023-08-16 19-48-33`, ` 2023.08.16`
fn strip_date_suffix(input: &str) -> String {
    let bytes = input.as_bytes();
    let len = bytes.len();

    for i in 0..len {
        let is_sep = matches!(bytes[i], b' ' | b'_' | b'-' | b'.');
        if !is_sep {
            continue;
        }
        let rest = &input[i + 1..];
        let rest_clean = rest.trim_start_matches(|c| c == '_' || c == '-' || c == ' ');
        let rb = rest_clean.as_bytes();

        // Pattern A: YYYY-MM-DD / YYYY.MM.DD / YYYY_MM_DD (2015..2039)
        if rb.len() >= 10
            && rb[0] == b'2'
            && rb[1] == b'0'
            && rb[2].is_ascii_digit()
            && rb[3].is_ascii_digit()
            && matches!(rb[4], b'-' | b'.' | b'_')
            && rb[5].is_ascii_digit()
            && rb[6].is_ascii_digit()
        {
            return input[..i].to_string();
        }

        // Pattern B: MM-DD-YYYY or DD-MM-YYYY (e.g. VALORANT_11-09-2022_18-52-06-701)
        if rb.len() >= 10
            && rb[0].is_ascii_digit()
            && rb[1].is_ascii_digit()
            && matches!(rb[2], b'-' | b'.' | b'_')
            && rb[3].is_ascii_digit()
            && rb[4].is_ascii_digit()
            && matches!(rb[5], b'-' | b'.' | b'_')
            && rb[6] == b'2'
            && rb[7] == b'0'
            && rb[8].is_ascii_digit()
            && rb[9].is_ascii_digit()
        {
            return input[..i].to_string();
        }
    }

    input.to_string()
}

/// Remove parenthetical engine/architecture suffixes like "(64-bit, DX11, Cooked)"
fn strip_tech_suffixes(input: &str) -> String {
    let mut s = input.to_string();
    while let Some(start) = s.find('(') {
        if let Some(end) = s[start..].find(')') {
            let inner = s[start + 1..start + end].to_lowercase();
            if inner.contains("64-bit")
                || inner.contains("32-bit")
                || inner.contains("dx11")
                || inner.contains("dx12")
                || inner.contains("cooked")
                || inner.contains("vulkan")
                || inner.contains("opengl")
                || inner.contains("shipping")
                || inner.contains("x64")
            {
                s.replace_range(start..=start + end, " ");
                continue;
            }
        }
        break;
    }

    // Strip trailing Minecraft version/mode like "Minecraft_ 1.18.2 - Singleplayer"
    for marker in [
        " - singleplayer",
        " - multiplayer",
        " - realms",
        " dvr",
        ".dvr",
    ] {
        let lower = s.to_lowercase();
        if let Some(idx) = lower.find(marker) {
            s.truncate(idx);
        }
    }

    s
}

/// Check if a raw candidate is clearly NOT a video game (browser tab, desktop, generic recorder name, date)
fn is_non_game_label(raw_lower: &str) -> bool {
    let generic = [
        "",
        "captures",
        "capture",
        "videos",
        "video",
        "exported clips",
        "shared clips",
        "clips",
        "moments",
        "steelseries moments",
        "stream",
        "downloads",
        "desktop",
        "bureau",
        "films",
        "movies",
        "replay",
        "replays",
        "recordings",
        "screen",
        "screen recording",
        "dji",
        "100media",
        "filmora",
        "obs",
        "medal",
        "outplayed",
        "nvidia",
        "amd",
        "unknown",
    ];
    if generic.contains(&raw_lower) {
        return true;
    }
    if raw_lower.starts_with("clipsmoments")
        || raw_lower.starts_with("volume{")
        || raw_lower.starts_with("desktop ")
        || raw_lower.starts_with("201")
        || raw_lower.starts_with("202")
        || raw_lower.starts_with("203")
        || raw_lower.starts_with("dji_")
        || raw_lower.starts_with("dji ")
        || raw_lower.starts_with("img_")
        || raw_lower.starts_with("vid_")
        || raw_lower.starts_with("mov_")
        || raw_lower.starts_with("pxl_")
        || raw_lower.starts_with("watch ")
        || raw_lower.contains("youtube")
        || raw_lower.contains("streamable")
        || raw_lower.contains(" - opera")
        || raw_lower.contains("– opera")
        || raw_lower.contains(" - google chrome")
        || raw_lower.contains(" - chrome")
        || raw_lower.contains(" - microsoft edge")
        || raw_lower.contains(" - mozilla firefox")
        || raw_lower.contains("discord")
        || raw_lower.contains("twitch")
        || raw_lower.contains("vlc media player")
        || raw_lower.contains("explorateur de fichiers")
    {
        return true;
    }
    // Reject strings starting with a number in parentheses like "(1680) ..."
    if raw_lower.starts_with('(') {
        return true;
    }
    // Reject strings without any ASCII letter
    if !raw_lower.chars().any(|c| c.is_ascii_alphabetic()) {
        return true;
    }
    false
}

/// Map cleaned capture label to a single canonical game name (merges all spelling/casing/edition variants!)
fn canonicalize_game_name(raw_candidate: &str) -> Option<String> {
    let clean = strip_invisible_and_symbols(raw_candidate);
    let no_date = strip_date_suffix(&clean);
    let no_tech = strip_tech_suffixes(&no_date);
    let spaced = no_tech
        .replace(['_', '-', ':'], " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let lower = spaced.to_lowercase();

    if is_non_game_label(&lower) {
        return None;
    }

    // Strip trailing version numbers for games like "minecraft 1.18.2"
    let compact: String = lower
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect();

    // Known canonical game mappings (one single unified folder per game!)
    let canonical = if compact.starts_with("valorant") {
        Some("Valorant")
    } else if compact.starts_with("rocketleague") {
        Some("Rocket League")
    } else if compact.starts_with("grandtheftautov") || compact == "gtav" || compact == "gta5" {
        Some("Grand Theft Auto V")
    } else if compact.starts_with("fortnite") {
        Some("Fortnite")
    } else if compact.starts_with("forzahorizon6") {
        Some("Forza Horizon 6")
    } else if compact.starts_with("forzahorizon5") {
        Some("Forza Horizon 5")
    } else if compact.starts_with("forzahorizon4") {
        Some("Forza Horizon 4")
    } else if compact.starts_with("forzahorizon") {
        Some("Forza Horizon")
    } else if compact.starts_with("watchdogs2") {
        Some("Watch Dogs 2")
    } else if compact.starts_with("watchdogslegion") {
        Some("Watch Dogs: Legion")
    } else if compact.starts_with("watchdogs") {
        Some("Watch Dogs")
    } else if compact.starts_with("minecraftlegends") {
        Some("Minecraft Legends")
    } else if compact.starts_with("minecraftdungeons") {
        Some("Minecraft Dungeons")
    } else if compact.starts_with("minecraft") {
        Some("Minecraft")
    } else if compact.starts_with("roblox") {
        Some("Roblox")
    } else if compact.starts_with("liftoff") {
        Some("Liftoff")
    } else if compact.starts_with("warthunder") {
        Some("War Thunder")
    } else if compact.starts_with("counterstrike") || compact == "csgo" || compact == "cs2" {
        Some("Counter-Strike")
    } else if compact.contains("callofduty") && compact.contains("coldwar") {
        Some("Call of Duty: Black Ops Cold War")
    } else if compact.contains("callofduty") && compact.contains("modernwarfare") {
        Some("Call of Duty: Modern Warfare")
    } else if compact.contains("callofduty") && compact.contains("warzone") {
        Some("Call of Duty: Warzone")
    } else if compact.contains("callofduty") {
        Some("Call of Duty")
    } else if compact.starts_with("farcry5") {
        Some("Far Cry 5")
    } else if compact.starts_with("farcry6") {
        Some("Far Cry 6")
    } else if compact.starts_with("farcry4") {
        Some("Far Cry 4")
    } else if compact.starts_with("farcry3") {
        Some("Far Cry 3")
    } else if compact.starts_with("justcause4") {
        Some("Just Cause 4")
    } else if compact.starts_with("justcause3") {
        Some("Just Cause 3")
    } else if compact.starts_with("assassinscreedunity") {
        Some("Assassin's Creed Unity")
    } else if compact.starts_with("assassinscreedvalhalla") {
        Some("Assassin's Creed Valhalla")
    } else if compact.starts_with("assassinscreedodyssey") {
        Some("Assassin's Creed Odyssey")
    } else if compact.starts_with("assassinscreedorigins") {
        Some("Assassin's Creed Origins")
    } else if compact.starts_with("assassinscreedmirage") {
        Some("Assassin's Creed Mirage")
    } else if compact.starts_with("seaofthieves") {
        Some("Sea of Thieves")
    } else if compact.starts_with("overwatch") {
        Some("Overwatch")
    } else if compact.starts_with("paladins") {
        Some("Paladins")
    } else if compact.starts_with("battlefieldv") || compact.starts_with("battlefield5") {
        Some("Battlefield V")
    } else if compact.starts_with("battlefield1") {
        Some("Battlefield 1")
    } else if compact.starts_with("battlefield2042") {
        Some("Battlefield 2042")
    } else if compact.starts_with("fifa") || compact.starts_with("eafc") {
        Some("FIFA / EA FC")
    } else if compact == "uno" {
        Some("UNO")
    } else if compact.starts_with("golfwithyourfriends") {
        Some("Golf With Your Friends")
    } else if compact.starts_with("beamng") {
        Some("BeamNG.drive")
    } else if compact.starts_with("apexlegends") {
        Some("Apex Legends")
    } else if compact.starts_with("leagueoflegends") {
        Some("League of Legends")
    } else if compact.starts_with("rainbowsix") || compact.starts_with("tomclancysrainbowsix") {
        Some("Rainbow Six Siege")
    } else if compact.starts_with("cyberpunk2077") {
        Some("Cyberpunk 2077")
    } else if compact.starts_with("fallout4") {
        Some("Fallout 4")
    } else if compact.starts_with("eldenring") {
        Some("Elden Ring")
    } else if compact.starts_with("reddeadredemption2") || compact == "rdr2" {
        Some("Red Dead Redemption 2")
    } else if compact.starts_with("assettocorsa") {
        Some("Assetto Corsa")
    } else if compact.starts_with("farmingsimulator25") {
        Some("Farming Simulator 25")
    } else if compact.starts_with("farmingsimulator22") {
        Some("Farming Simulator 22")
    } else if compact.starts_with("flightsimulator") || compact.starts_with("microsoftflightsimulator") {
        Some("Microsoft Flight Simulator")
    } else if compact.starts_with("lethalcompany") {
        Some("Lethal Company")
    } else if compact.starts_with("theescapists2") {
        Some("The Escapists 2")
    } else if compact.starts_with("theescapists") {
        Some("The Escapists")
    } else if compact.starts_with("helldivers2") {
        Some("Helldivers 2")
    } else if compact.starts_with("garrysmod") {
        Some("Garry's Mod")
    } else if compact.starts_with("rust") && compact.len() <= 8 {
        Some("Rust")
    } else if compact.starts_with("pubg") {
        Some("PUBG")
    } else if compact.starts_with("destiny2") {
        Some("Destiny 2")
    } else if compact.starts_with("deadbydaylight") {
        Some("Dead by Daylight")
    } else if compact.starts_with("fallguys") {
        Some("Fall Guys")
    } else if compact.starts_with("amongus") {
        Some("Among Us")
    } else if compact.starts_with("trackmania") {
        Some("Trackmania")
    } else if compact.starts_with("eurotrucksimulator2") {
        Some("Euro Truck Simulator 2")
    } else {
        None
    };

    if let Some(c) = canonical {
        return Some(c.to_string());
    }

    // Fallback for any other real game capture: only accept if the raw string actually had a capture date/timestamp
    // (meaning it was created by Xbox Game Bar / ShadowPlay / Outplayed / SteelSeries for a real game)
    let had_date = no_date.len() < clean.len();
    if had_date && spaced.len() >= 3 && spaced.len() <= 38 && spaced.split_whitespace().count() <= 5 {
        // Title-case cleanly so "SOME GAME" and "Some Game" never split into 2 folders
        let titled = spaced
            .split_whitespace()
            .map(|w| {
                let mut ch = w.chars();
                match ch.next() {
                    Some(first) => {
                        format!("{}{}", first.to_uppercase(), ch.as_str().to_lowercase())
                    }
                    None => String::new(),
                }
            })
            .collect::<Vec<_>>()
            .join(" ");
        return Some(titled);
    }

    None
}

fn extract_capture_game_group(file_stem: &str, parent_folder: &str) -> String {
    // 1. Try parent folder first (e.g. "VALORANT_11-09-2022_18-52-06-701" -> "Valorant", "Rocket League" -> "Rocket League")
    if let Some(from_parent) = canonicalize_game_name(parent_folder) {
        return from_parent;
    }
    // 2. Try filename (e.g. "Rocket League (64-bit, DX11, Cooked) 2023-07-01" -> "Rocket League")
    if let Some(from_file) = canonicalize_game_name(file_stem) {
        return from_file;
    }
    // 3. Anything unrecognizable goes straight to "Non classés"
    UNCLASSIFIED_GROUP.to_string()
}

fn classify_video(path: &Path, file_stem: &str, ext_lower: &str, size_bytes: u64) -> String {
    let path_lower = path.to_string_lossy().to_lowercase();
    let stem_lower = strip_invisible_and_symbols(file_stem).to_lowercase();

    // Explicit non-game personal video folders go into "Autres vidéos"
    if path_lower.contains("\\video gta")
        || path_lower.contains("\\videogta")
        || path_lower.contains("\\premier leek")
        || path_lower.contains("\\nouveauleek")
        || path_lower.contains("\\video drone")
        || path_lower.contains("\\drone\\")
        || path_lower.contains("\\100media")
        || path_lower.contains("\\filmora")
    {
        return "other".to_string();
    }

    let is_dvr = stem_lower.contains(".dvr")
        || stem_lower.contains(" dvr")
        || stem_lower.contains("clipsmoments")
        || stem_lower.contains("__202")
        || (stem_lower.contains("202")
            && (stem_lower.contains(" - ") || path_lower.contains("\\captures")));

    let in_capture_dir = path_lower.contains("\\captures")
        || path_lower.contains("\\capture\\")
        || path_lower.ends_with("\\capture")
        || path_lower.contains("\\clips")
        || path_lower.contains("\\moments")
        || path_lower.contains("\\replay")
        || path_lower.contains("\\stream\\")
        || path_lower.contains("\\videos\\");

    let has_movie_tag = MOVIE_RELEASE_TOKENS.iter().any(|tok| {
        stem_lower
            .split(|c: char| !c.is_alphanumeric() && c != '-')
            .any(|w| w == *tok)
    });

    if !is_dvr
        && (has_movie_tag
            || ((ext_lower == "mkv" || ext_lower == "avi") && size_bytes > 300 * 1024 * 1024)
            || ((path_lower.contains("\\films")
                || path_lower.contains("\\movies")
                || path_lower.contains("\\downloads"))
                && size_bytes > 400 * 1024 * 1024))
    {
        return "movie".to_string();
    }

    if is_dvr || in_capture_dir || path_lower.contains("\\video\\") {
        return "capture".to_string();
    }

    "other".to_string()
}

fn discover_video_roots(custom_folders: &[String]) -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    let mut push_root = |p: PathBuf| {
        if p.exists() && p.is_dir() {
            let key = p.to_string_lossy().to_lowercase();
            if seen.insert(key) {
                roots.push(p);
            }
        }
    };

    for f in custom_folders {
        push_root(PathBuf::from(f));
    }

    if let Ok(profile) = std::env::var("USERPROFILE") {
        let base = PathBuf::from(profile);
        push_root(base.join("Videos"));
        push_root(base.join("Downloads"));
    }

    let auto_subfolders = [
        "Films",
        "Movies",
        "Captures",
        "capture",
        "video",
        "Videos",
        "video gta 6",
        "videogta6",
        "stream",
    ];
    for letter in b'C'..=b'Z' {
        for sub in auto_subfolders {
            push_root(PathBuf::from(format!("{}:\\{}", letter as char, sub)));
        }
    }

    roots
}

fn extract_drive(path: &str) -> String {
    let bytes = path.as_bytes();
    if bytes.len() >= 2 && bytes[1] == b':' {
        format!("{}:", (bytes[0] as char).to_ascii_uppercase())
    } else {
        "PC".to_string()
    }
}

pub fn scan_movies(custom_folders: &[String]) -> Vec<MovieEntry> {
    let mut movies = Vec::new();
    let mut seen_paths: HashSet<String> = HashSet::new();
    let mut seen_fingerprints: HashSet<String> = HashSet::new();

    let roots = discover_video_roots(custom_folders);

    for root in roots {
        for entry in WalkDir::new(&root)
            .max_depth(5)
            .follow_links(false)
            .into_iter()
            .flatten()
        {
            if !entry.file_type().is_file() {
                continue;
            }
            let path = entry.path();
            let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
                continue;
            };
            let ext_lower = ext.to_lowercase();
            if !VIDEO_EXTENSIONS.contains(&ext_lower.as_str()) {
                continue;
            }

            let file_path = path.to_string_lossy().to_string();
            if !seen_paths.insert(file_path.to_lowercase()) {
                continue;
            }

            let metadata = entry.metadata().ok();
            let size_bytes = metadata.as_ref().map(|m| m.len()).unwrap_or(0);
            if size_bytes < 500 * 1024 {
                continue;
            }

            let file_name = path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();

            let fingerprint = format!("{}:{}", file_name.to_lowercase(), size_bytes);
            if !seen_fingerprints.insert(fingerprint) {
                continue;
            }

            let file_stem = path
                .file_stem()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| file_name.clone());

            let parent_name = path
                .parent()
                .and_then(|p| p.file_name())
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| root.to_string_lossy().to_string());

            let modified_ts = metadata
                .as_ref()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);

            let category = classify_video(path, &file_stem, &ext_lower, size_bytes);
            let game_group = if category == "capture" {
                Some(extract_capture_game_group(&file_stem, &parent_name))
            } else {
                None
            };
            let title = clean_movie_title(&file_stem, category == "movie");
            let drive = extract_drive(&file_path);

            let cached_thumb = thumb_file_for_path(&file_path);
            let thumb_path = if cached_thumb.exists() {
                Some(cached_thumb.to_string_lossy().to_string())
            } else {
                None
            };

            let media_id = media_id_for_path(&file_path);

            movies.push(MovieEntry {
                id: file_path.clone(),
                media_id,
                title,
                file_name,
                file_path,
                folder_name: parent_name,
                drive,
                category,
                game_group,
                thumb_path,
                extension: ext_lower.to_uppercase(),
                size_bytes,
                modified_ts,
            });
        }
    }

    // Sort all videos by creation/recording date descending (newest first)
    movies.sort_by(|a, b| b.modified_ts.cmp(&a.modified_ts));
    movies
}

pub fn extract_video_thumbnails(paths: Vec<String>) -> Result<HashMap<String, String>, String> {
    let thumbs_dir = get_thumbs_cache_dir();
    fs::create_dir_all(&thumbs_dir)
        .map_err(|e| format!("Impossible de créer le dossier thumbnails: {}", e))?;

    let mut result: HashMap<String, String> = HashMap::new();
    let mut to_extract: Vec<serde_json::Value> = Vec::new();

    for video_path in paths {
        let out_jpg = thumb_file_for_path(&video_path);
        if out_jpg.exists() {
            result.insert(video_path, out_jpg.to_string_lossy().to_string());
            continue;
        }
        if Path::new(&video_path).exists() {
            to_extract.push(serde_json::json!({
                "src": video_path,
                "out": out_jpg.to_string_lossy().to_string(),
            }));
        }
    }

    if to_extract.is_empty() {
        return Ok(result);
    }

    let req_path = std::env::temp_dir().join(format!(
        "monhub_thumbs_{}.json",
        std::time::SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0)
    ));
    let req_json = serde_json::to_string(&to_extract)
        .map_err(|e| format!("Erreur JSON thumbnails: {}", e))?;
    fs::write(&req_path, req_json)
        .map_err(|e| format!("Erreur écriture temp thumbnails: {}", e))?;

    // Uses native Windows Explorer IShellItemImageFactory::GetImage for fast, authentic video previews
    let ps_script = format!(
        r#"
Add-Type -AssemblyName System.Drawing
$code = @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class WinThumb {{
    [StructLayout(LayoutKind.Sequential)]
    public struct SIZE {{
        public int cx;
        public int cy;
        public SIZE(int x, int y) {{ cx = x; cy = y; }}
    }}

    [ComImport]
    [Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItemImageFactory {{
        [PreserveSig]
        int GetImage(SIZE size, int flags, out IntPtr phbm);
    }}

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = true)]
    static extern int SHCreateItemFromParsingName(
        [MarshalAs(UnmanagedType.LPWStr)] string pszPath,
        IntPtr pbc,
        [MarshalAs(UnmanagedType.LPStruct)] Guid riid,
        out IShellItemImageFactory ppv
    );

    [DllImport("gdi32.dll")]
    static extern bool DeleteObject(IntPtr hObject);

    public static bool SaveThumb(string srcPath, string outPath) {{
        IntPtr hbm = IntPtr.Zero;
        try {{
            Guid iid = new Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b");
            IShellItemImageFactory factory;
            int hr = SHCreateItemFromParsingName(srcPath, IntPtr.Zero, iid, out factory);
            if (hr != 0 || factory == null) return false;
            hr = factory.GetImage(new SIZE(480, 270), 0x08 | 0x01, out hbm);
            if (hr != 0 || hbm == IntPtr.Zero) {{
                hr = factory.GetImage(new SIZE(480, 270), 0x00, out hbm);
            }}
            if (hr != 0 || hbm == IntPtr.Zero) return false;
            using (Bitmap bmp = Image.FromHbitmap(hbm)) {{
                bmp.Save(outPath, ImageFormat.Jpeg);
            }}
            return true;
        }} catch {{
            return false;
        }} finally {{
            if (hbm != IntPtr.Zero) DeleteObject(hbm);
        }}
    }}
}}
"@
Add-Type -TypeDefinition $code -ReferencedAssemblies System.Drawing
$items = Get-Content -Raw -Encoding UTF8 '{}' | ConvertFrom-Json
foreach ($item in $items) {{
    [WinThumb]::SaveThumb($item.src, $item.out) | Out-Null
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
        if let (Some(src), Some(out)) = (
            item.get("src").and_then(|v| v.as_str()),
            item.get("out").and_then(|v| v.as_str()),
        ) {
            if Path::new(out).exists() {
                result.insert(src.to_string(), out.to_string());
            }
        }
    }

    Ok(result)
}

pub fn delete_video_file(video_path: &str) -> Result<(), String> {
    const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0400;
    let p = Path::new(video_path);
    let sym_meta = fs::symlink_metadata(p)
        .map_err(|_| "Fichier déjà supprimé ou introuvable.".to_string())?;
    if sym_meta.file_type().is_symlink()
        || (sym_meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0
    {
        return Err("Suppression refusée sur un lien symbolique ou une jonction.".to_string());
    }
    if !sym_meta.is_file() {
        return Err("Seuls les fichiers vidéo peuvent être supprimés.".to_string());
    }

    let ext = p
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if !VIDEO_EXTENSIONS.contains(&ext.as_str()) {
        return Err("Suppression refusée : format non reconnu comme vidéo.".to_string());
    }

    let canon_file = fs::canonicalize(p)
        .map_err(|e| format!("Chemin vidéo invalide : {}", e))?;
    let cfg = crate::config::load_config();
    let roots = discover_video_roots(&cfg.movie_folders);
    let in_allowed_root = roots.iter().any(|root| {
        fs::canonicalize(root)
            .map(|cr| canon_file.starts_with(&cr))
            .unwrap_or(false)
    });
    if !in_allowed_root {
        return Err(
            "Suppression refusée : ce fichier ne se trouve dans aucun dossier vidéo autorisé."
                .to_string(),
        );
    }

    fs::remove_file(&canon_file)
        .map_err(|e| format!("Impossible de supprimer le fichier : {}", e))?;
    let thumb = thumb_file_for_path(video_path);
    if thumb.exists() {
        let _ = fs::remove_file(thumb);
    }
    Ok(())
}

pub fn launch_in_vlc(video_path: &str, configured_vlc: Option<&str>) -> Result<(), String> {
    if !Path::new(video_path).exists() {
        return Err(format!("Fichier vidéo introuvable : {}", video_path));
    }

    let vlc_exe = configured_vlc
        .filter(|s| !s.trim().is_empty())
        .map(|s| s.to_string())
        .or_else(detect_vlc)
        .ok_or_else(|| {
            "VLC n'a pas été trouvé automatiquement. Définis le chemin vers vlc.exe dans Paramètres."
                .to_string()
        })?;

    if !Path::new(&vlc_exe).exists() {
        return Err(format!("VLC introuvable à l'emplacement : {}", vlc_exe));
    }

    Command::new(&vlc_exe)
        .arg(video_path)
        .spawn()
        .map_err(|e| format!("Impossible de lancer VLC : {}", e))?;

    Ok(())
}
