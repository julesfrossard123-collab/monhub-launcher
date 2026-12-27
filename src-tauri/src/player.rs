use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::net::{TcpListener, TcpStream};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Mutex, OnceLock};
use std::thread;

const CREATE_NO_WINDOW: u32 = 0x08000000;

static SERVER_PORT: OnceLock<u16> = OnceLock::new();
static MEDIA_REGISTRY: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioTrackInfo {
    pub audio_index: usize,
    pub language: String,
    pub title: String,
    pub codec: String,
    pub channels: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubtitleTrackInfo {
    pub sub_index: usize,
    pub language: String,
    pub title: String,
    pub codec: String,
    pub is_text: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaProbeResult {
    pub duration_secs: f64,
    pub video_codec: String,
    pub audio_tracks: Vec<AudioTrackInfo>,
    pub subtitle_tracks: Vec<SubtitleTrackInfo>,
    pub needs_remux: bool,
    pub ffmpeg_available: bool,
}

pub(crate) fn find_binary(name: &str) -> Option<String> {
    let candidates = [
        PathBuf::from(format!("C:\\ffmpeg\\bin\\{}.exe", name)),
        PathBuf::from(format!("C:\\Program Files\\ffmpeg\\bin\\{}.exe", name)),
    ];
    for c in candidates {
        if c.exists() {
            return Some(c.to_string_lossy().to_string());
        }
    }
    // Try PATH
    if Command::new(name)
        .arg("-version")
        .creation_flags(CREATE_NO_WINDOW)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok()
    {
        return Some(name.to_string());
    }
    None
}

fn registry() -> &'static Mutex<HashMap<String, String>> {
    MEDIA_REGISTRY.get_or_init(|| Mutex::new(HashMap::new()))
}

pub fn start_media_server() -> u16 {
    *SERVER_PORT.get_or_init(|| {
        let listener =
            TcpListener::bind("127.0.0.1:0").expect("Impossible de démarrer le serveur média");
        let port = listener.local_addr().map(|a| a.port()).unwrap_or(0);

        thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                thread::spawn(move || {
                    handle_client(stream);
                });
            }
        });

        port
    })
}

pub fn get_server_port() -> u16 {
    start_media_server()
}

pub fn register_media_file(file_path: String) -> String {
    let token = format!(
        "m{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0)
    );
    if let Ok(mut map) = registry().lock() {
        map.insert(token.clone(), file_path);
    }
    token
}

fn lookup_token(token: &str) -> Option<String> {
    registry().lock().ok()?.get(token).cloned()
}

fn format_lang(code: &str) -> String {
    match code.to_lowercase().as_str() {
        "fre" | "fra" | "fr" => "Français".to_string(),
        "eng" | "en" => "Anglais".to_string(),
        "jpn" | "ja" => "Japonais".to_string(),
        "spa" | "es" => "Espagnol".to_string(),
        "ger" | "deu" | "de" => "Allemand".to_string(),
        "ita" | "it" => "Italien".to_string(),
        "und" | "" => "Piste".to_string(),
        other => other.to_uppercase(),
    }
}

pub fn probe_media_tracks(video_path: &str) -> Result<MediaProbeResult, String> {
    let ext = Path::new(video_path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();

    let Some(ffprobe) = find_binary("ffprobe") else {
        return Ok(MediaProbeResult {
            duration_secs: 0.0,
            video_codec: String::new(),
            audio_tracks: Vec::new(),
            subtitle_tracks: Vec::new(),
            needs_remux: ext != "mp4" && ext != "webm",
            ffmpeg_available: false,
        });
    };

    let output = Command::new(&ffprobe)
        .args([
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            video_path,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Erreur ffprobe: {}", e))?;

    if !output.status.success() {
        return Err("Impossible d'analyser les pistes de la vidéo.".to_string());
    }

    let json: serde_json::Value = serde_json::from_slice(&output.stdout)
        .map_err(|e| format!("Erreur JSON ffprobe: {}", e))?;

    let duration_secs = json
        .get("format")
        .and_then(|f| f.get("duration"))
        .and_then(|d| d.as_str())
        .and_then(|s| s.parse::<f64>().ok())
        .unwrap_or(0.0);

    let mut video_codec = String::new();
    let mut audio_tracks = Vec::new();
    let mut subtitle_tracks = Vec::new();
    let mut audio_idx = 0usize;
    let mut sub_idx = 0usize;

    if let Some(streams) = json.get("streams").and_then(|s| s.as_array()) {
        for s in streams {
            let codec_type = s.get("codec_type").and_then(|v| v.as_str()).unwrap_or("");
            let codec_name = s
                .get("codec_name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let tags = s.get("tags");
            let raw_lang = tags
                .and_then(|t| t.get("language"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let raw_title = tags
                .and_then(|t| t.get("title"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();

            if codec_type == "video" && video_codec.is_empty() {
                video_codec = codec_name;
            } else if codec_type == "audio" {
                let channels = s
                    .get("channels")
                    .and_then(|v| v.as_u64())
                    .unwrap_or(2) as u32;
                audio_tracks.push(AudioTrackInfo {
                    audio_index: audio_idx,
                    language: format_lang(raw_lang),
                    title: raw_title,
                    codec: codec_name.to_uppercase(),
                    channels,
                });
                audio_idx += 1;
            } else if codec_type == "subtitle" {
                let lower_c = codec_name.to_lowercase();
                let is_text = matches!(
                    lower_c.as_str(),
                    "subrip" | "srt" | "ass" | "ssa" | "webvtt" | "mov_text" | "text"
                );
                subtitle_tracks.push(SubtitleTrackInfo {
                    sub_index: sub_idx,
                    language: format_lang(raw_lang),
                    title: raw_title,
                    codec: codec_name.to_uppercase(),
                    is_text,
                });
                sub_idx += 1;
            }
        }
    }

    let first_audio_unsupported = audio_tracks
        .first()
        .map(|a| {
            let c = a.codec.to_lowercase();
            c.contains("ac3") || c.contains("dts") || c.contains("truehd") || a.channels > 2
        })
        .unwrap_or(false);

    let needs_remux =
        ext == "mkv" || ext == "avi" || audio_tracks.len() > 1 || first_audio_unsupported;

    Ok(MediaProbeResult {
        duration_secs,
        video_codec,
        audio_tracks,
        subtitle_tracks,
        needs_remux,
        ffmpeg_available: find_binary("ffmpeg").is_some(),
    })
}

fn parse_query(query: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            map.insert(k.to_string(), v.to_string());
        }
    }
    map
}

fn handle_client(mut stream: TcpStream) {
    let mut reader = BufReader::new(match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    });

    let mut request_line = String::new();
    if reader.read_line(&mut request_line).is_err() {
        return;
    }

    let mut range_header: Option<String> = None;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).is_err() || line.trim().is_empty() {
            break;
        }
        let lower = line.to_lowercase();
        if lower.starts_with("range:") {
            range_header = Some(line[6..].trim().to_string());
        }
    }

    let parts: Vec<&str> = request_line.split_whitespace().collect();
    if parts.len() < 2 {
        return;
    }
    let full_path = parts[1];
    let (route, query_str) = full_path.split_once('?').unwrap_or((full_path, ""));
    let params = parse_query(query_str);

    let Some(token) = params.get("token") else {
        let _ = stream.write_all(b"HTTP/1.1 400 Bad Request\r\n\r\n");
        return;
    };
    let Some(file_path) = lookup_token(token) else {
        let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\n\r\n");
        return;
    };

    match route {
        "/direct" => serve_direct_file(&mut stream, &file_path, range_header.as_deref(), None),
        "/stream" => {
            let audio_idx = params
                .get("audio")
                .and_then(|s| s.parse::<usize>().ok())
                .unwrap_or(0);
            let start_sec = params
                .get("start")
                .and_then(|s| s.parse::<f64>().ok())
                .unwrap_or(0.0);
            let copy_audio = params
                .get("copyAudio")
                .map(|s| s == "1" || s == "true")
                .unwrap_or(false);
            serve_ffmpeg_stream(&mut stream, &file_path, audio_idx, start_sec, copy_audio);
        }
        "/subtitle" => {
            let sub_idx = params
                .get("sub")
                .and_then(|s| s.parse::<usize>().ok())
                .unwrap_or(0);
            serve_subtitle_vtt(&mut stream, &file_path, sub_idx);
        }
        _ => {
            let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\n\r\n");
        }
    }
}

pub(crate) fn serve_direct_file(
    stream: &mut TcpStream,
    file_path: &str,
    range_header: Option<&str>,
    download_filename: Option<&str>,
) {
    let Ok(mut file) = File::open(file_path) else {
        let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\n\r\n");
        return;
    };
    let Ok(meta) = file.metadata() else {
        return;
    };
    let total_len = meta.len();

    let ext = Path::new(file_path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    let content_type = match ext.as_str() {
        "webm" => "video/webm",
        "mkv" => "video/x-matroska",
        _ => "video/mp4",
    };

    let (start, end, is_partial) = if let Some(rh) = range_header {
        if let Some(spec) = rh.strip_prefix("bytes=") {
            let (s_str, e_str) = spec.split_once('-').unwrap_or(("0", ""));
            let s = s_str.parse::<u64>().unwrap_or(0);
            let e = e_str
                .parse::<u64>()
                .ok()
                .filter(|&v| v < total_len)
                .unwrap_or(total_len.saturating_sub(1));
            (s, e, true)
        } else {
            (0, total_len.saturating_sub(1), false)
        }
    } else {
        (0, total_len.saturating_sub(1), false)
    };

    if start > end || start >= total_len {
        let _ = stream.write_all(b"HTTP/1.1 416 Range Not Satisfiable\r\n\r\n");
        return;
    }

    let disposition_hdr = match download_filename {
        Some(name) => {
            let safe_name: String = name
                .chars()
                .filter(|c| *c != '"' && *c != '\r' && *c != '\n' && *c != '\\' && *c != '/')
                .collect();
            format!(
                "Content-Disposition: attachment; filename=\"{}\"\r\n",
                if safe_name.is_empty() {
                    "video.mp4".to_string()
                } else {
                    safe_name
                }
            )
        }
        None => String::new(),
    };

    let chunk_len = end - start + 1;
    let headers = if is_partial {
        format!(
            "HTTP/1.1 206 Partial Content\r\nContent-Type: {}\r\nAccept-Ranges: bytes\r\nContent-Range: bytes {}-{}/{}\r\nContent-Length: {}\r\n{}Access-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
            content_type, start, end, total_len, chunk_len, disposition_hdr
        )
    } else {
        format!(
            "HTTP/1.1 200 OK\r\nContent-Type: {}\r\nAccept-Ranges: bytes\r\nContent-Length: {}\r\n{}Access-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
            content_type, total_len, disposition_hdr
        )
    };

    if stream.write_all(headers.as_bytes()).is_err() {
        return;
    }
    if file.seek(SeekFrom::Start(start)).is_err() {
        return;
    }

    let mut remaining = chunk_len;
    let mut buf = [0u8; 65536];
    while remaining > 0 {
        let to_read = (remaining as usize).min(buf.len());
        match file.read(&mut buf[..to_read]) {
            Ok(0) => break,
            Ok(n) => {
                if stream.write_all(&buf[..n]).is_err() {
                    break;
                }
                remaining -= n as u64;
            }
            Err(_) => break,
        }
    }
}

fn serve_ffmpeg_stream(
    stream: &mut TcpStream,
    file_path: &str,
    audio_idx: usize,
    start_sec: f64,
    copy_audio: bool,
) {
    let Some(ffmpeg) = find_binary("ffmpeg") else {
        let _ = stream.write_all(b"HTTP/1.1 500 Internal Server Error\r\n\r\n");
        return;
    };

    let mut cmd = Command::new(&ffmpeg);
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.args(["-hide_banner", "-loglevel", "error"]);
    if start_sec > 0.5 {
        cmd.args(["-noaccurate_seek", "-ss", &format!("{:.2}", start_sec)]);
    }
    cmd.args([
        "-i",
        file_path,
        "-map",
        "0:v:0",
        "-map",
        &format!("0:a:{}?", audio_idx),
        "-c:v",
        "copy",
    ]);

    if copy_audio {
        // Direct stream copy preserves exact original MKV audio/video timestamps (0ms desync)
        cmd.args(["-c:a", "copy"]);
    } else {
        cmd.args(["-c:a", "aac", "-ac", "2", "-b:a", "192k"]);
    }

    cmd.args([
        "-avoid_negative_ts",
        "make_zero",
        "-max_muxing_queue_size",
        "1024",
        "-f",
        "matroska",
        "pipe:1",
    ]);
    cmd.stdout(Stdio::piped()).stderr(Stdio::null());

    let Ok(mut child) = cmd.spawn() else {
        let _ = stream.write_all(b"HTTP/1.1 500 Internal Server Error\r\n\r\n");
        return;
    };

    let headers = "HTTP/1.1 200 OK\r\nContent-Type: video/x-matroska\r\nAccess-Control-Allow-Origin: *\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n";
    if stream.write_all(headers.as_bytes()).is_err() {
        let _ = child.kill();
        let _ = child.wait();
        return;
    }

    if let Some(mut stdout) = child.stdout.take() {
        let mut buf = [0u8; 65536];
        loop {
            match stdout.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    if stream.write_all(&buf[..n]).is_err() {
                        break;
                    }
                }
                Err(_) => break,
            }
        }
    }

    let _ = child.kill();
    let _ = child.wait();
}

pub(crate) fn serve_subtitle_vtt(stream: &mut TcpStream, file_path: &str, sub_idx: usize) {
    let Some(ffmpeg) = find_binary("ffmpeg") else {
        let _ = stream.write_all(b"HTTP/1.1 500 Internal Server Error\r\n\r\n");
        return;
    };

    let output = Command::new(&ffmpeg)
        .args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            file_path,
            "-map",
            &format!("0:s:{}", sub_idx),
            "-f",
            "webvtt",
            "pipe:1",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    if let Ok(out) = output {
        if out.status.success() {
            let headers = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/vtt; charset=utf-8\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
                out.stdout.len()
            );
            let _ = stream.write_all(headers.as_bytes());
            let _ = stream.write_all(&out.stdout);
            return;
        }
    }

    let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\n\r\n");
}
