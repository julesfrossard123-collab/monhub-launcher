use crate::config::detect_vlc;
use crate::models::MovieEntry;
use std::collections::hash_map::DefaultHasher;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::hash::{Hash, Hasher};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::UNIX_EPOCH;
use walkdir::WalkDir;

const CREATE_NO_WINDOW: u32 = 0x08000000;
const VIDEO_EXTENSIONS: [&str; 5] = ["mp4", "mkv", "avi", "mov", "webm"];

const MOVIE_RELEASE_TOKENS: &[&str] = &[
    "2160p", "1080p", "720p", "4klight", "4k", "bluray", "bdrip", "webrip", "web-dl", "webdl",
    "x265", "x264", "hevc", "h264", "h265", "10bit", "hdr", "vff", "vfq", "truefrench", "french",
    "multi", "vostfr", "hdlight", "remux", "ac3", "dts", "aac", "he-aac", "dvdrip",
];

pub fn get_thumbs_cache_dir() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("MonHubLauncher").join("thumbnails")
}

fn thumb_file_for_path(video_path: &str) -> PathBuf {
    let mut hasher = DefaultHasher::new();
    video_path.to_lowercase().hash(&mut hasher);
    let h = hasher.finish();
    get_thumbs_cache_dir().join(format!("{:016x}.jpg", h))
}

fn clean_movie_title(file_stem: &str, is_movie: bool) -> String {
    let replaced = file_stem.replace(['.', '_'], " ");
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

fn extract_capture_game_group(file_stem: &str, parent_folder: &str) -> String {
    let generic_folders = [
        "captures",
        "capture",
        "videos",
        "video",
        "exported clips",
        "shared clips",
        "clips",
        "moments",
        "stream",
        "downloads",
    ];

    let parent_lower = parent_folder.trim().to_lowercase();
    if !parent_lower.is_empty() && !generic_folders.contains(&parent_lower.as_str()) {
        return parent_folder
            .replace(['®', '™', '©'], "")
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");
    }

    // Parse from filename (e.g. "Forza-Horizon-5__2024-01-14", "Rocket-League®__2024...", "Forza Horizon 5 2023-01-05")
    let cleaned = file_stem.replace(['®', '™', '©'], "");
    if cleaned.to_lowercase().starts_with("clipsmoments") {
        return "Clips & Moments".to_string();
    }

    // Split before "__202" or " 202" or " 201"
    let cut_source = if let Some((before, _)) = cleaned.split_once("__20") {
        before
    } else if let Some((before, _)) = cleaned.split_once(" 20") {
        before
    } else if let Some((before, _)) = cleaned.split_once("_20") {
        before
    } else if let Some((before, _)) = cleaned.split_once("-20") {
        before
    } else {
        cleaned.as_str()
    };

    let normalized = cut_source
        .replace(['-', '_'], " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");

    if normalized.len() >= 2 && normalized.len() <= 48 {
        normalized
    } else {
        "Autres captures".to_string()
    }
}

fn classify_video(path: &Path, file_stem: &str, ext_lower: &str, size_bytes: u64) -> String {
    let path_lower = path.to_string_lossy().to_lowercase();
    let stem_lower = file_stem.to_lowercase();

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
        if path_lower.contains("\\video gta") || path_lower.contains("\\videogta") {
            return "other".to_string();
        }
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

            movies.push(MovieEntry {
                id: file_path.clone(),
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
            // 0x08 = SIIGBF_THUMBNAILONLY, 0x01 = SIIGBF_BIGGERSIZEOK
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
