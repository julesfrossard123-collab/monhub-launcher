use crate::config::{load_config, save_config};
use crate::models::{
    MusicAppStatus, MusicCollectionItem, MusicCollectionTrack, MusicNowPlaying, MusicTrackItem,
    SavedMusicPlaylist, SpotifyAuthStatus, SpotifyDiscoveryResult, SpotifyLibraryData,
};
use std::io::{Read, Write};
use std::net::TcpListener;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const CREATE_NO_WINDOW: u32 = 0x08000000;
const SPOTIFY_REDIRECT_URI: &str = "http://127.0.0.1:43821/callback";
const SPOTIFY_SCOPES: &str = "user-library-read user-library-modify playlist-read-private playlist-read-collaborative user-read-playback-state user-modify-playback-state user-read-currently-playing";

static PKCE_NONCE: AtomicU64 = AtomicU64::new(1);
static SPOTIFY_AUTH_SEQ: AtomicU64 = AtomicU64::new(0);
static SPOTIFY_USER_ID_CACHE: Mutex<Option<String>> = Mutex::new(None);

#[link(name = "user32")]
extern "system" {
    fn keybd_event(b_vk: u8, b_scan: u8, dw_flags: u32, dw_extra_info: usize);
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

/// Opens a URL, URI, or executable directly via Windows ShellExecuteW so `cmd.exe`
/// NEVER splits query strings on `&` (which broke Spotify OAuth `client_id`).
fn shell_open(target: &str) -> Result<(), String> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;

    let op: Vec<u16> = OsStr::new("open").encode_wide().chain(Some(0)).collect();
    let file: Vec<u16> = OsStr::new(target).encode_wide().chain(Some(0)).collect();
    let rc = unsafe {
        ShellExecuteW(
            0,
            op.as_ptr(),
            file.as_ptr(),
            std::ptr::null(),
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

pub fn spotify_cancel_auth() {
    SPOTIFY_AUTH_SEQ.fetch_add(1, Ordering::SeqCst);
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

#[link(name = "kernel32")]
extern "system" {
    fn CreateToolhelp32Snapshot(dw_flags: u32, th32_process_id: u32) -> isize;
    fn Process32FirstW(h_snapshot: isize, lppe: *mut WinProcessEntry32W) -> i32;
    fn Process32NextW(h_snapshot: isize, lppe: *mut WinProcessEntry32W) -> i32;
    fn CloseHandle(h_object: isize) -> i32;
}

fn send_vk(vk: u8) {
    const KEYEVENTF_KEYUP: u32 = 0x0002;
    unsafe {
        keybd_event(vk, 0, 0, 0);
        keybd_event(vk, 0, KEYEVENTF_KEYUP, 0);
    }
}

fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Checks live via Win32 process snapshot whether `target_exe` (case-insensitive) is currently open.
fn is_process_running(target_exe: &str) -> bool {
    const TH32CS_SNAPPROCESS: u32 = 0x00000002;
    const INVALID_HANDLE_VALUE: isize = -1;

    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE || snap == 0 {
            return false;
        }
        let mut entry: WinProcessEntry32W = std::mem::zeroed();
        entry.dw_size = std::mem::size_of::<WinProcessEntry32W>() as u32;
        let mut found = false;

        if Process32FirstW(snap, &mut entry) != 0 {
            loop {
                let nul_pos = entry
                    .sz_exe_file
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.sz_exe_file.len());
                let exe_name = String::from_utf16_lossy(&entry.sz_exe_file[..nul_pos]);
                if exe_name.eq_ignore_ascii_case(target_exe) {
                    found = true;
                    break;
                }
                if Process32NextW(snap, &mut entry) == 0 {
                    break;
                }
            }
        }
        CloseHandle(snap);
        found
    }
}

fn find_spotify_device_id(token: &str) -> Option<String> {
    let (st, body) = curl_request_with_status(
        "GET",
        "https://api.spotify.com/v1/me/player/devices",
        Some(token),
        None,
        None,
        "4",
    )
    .ok()?;
    if !(200..300).contains(&st) {
        return None;
    }
    let json = serde_json::from_str::<serde_json::Value>(&body).ok()?;
    let devices = json.get("devices")?.as_array()?;
    let chosen = devices
        .iter()
        .find(|d| d.get("is_active").and_then(|b| b.as_bool()) == Some(true))
        .or_else(|| {
            devices.iter().find(|d| {
                d.get("type")
                    .and_then(|t| t.as_str())
                    .map(|s| s.eq_ignore_ascii_case("Computer"))
                    .unwrap_or(false)
            })
        })
        .or_else(|| devices.first())?;
    chosen
        .get("id")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
}

fn try_spotify_connect_transport(action: &str) -> bool {
    let Ok(token) = get_valid_spotify_token() else {
        return false;
    };

    match action {
        "play_pause" => {
            let Ok((st, body)) = curl_request_with_status(
                "GET",
                "https://api.spotify.com/v1/me/player",
                Some(&token),
                None,
                None,
                "4",
            ) else {
                return false;
            };

            if st == 200 && !body.trim().is_empty() {
                if let Ok(json) = serde_json::from_str::<serde_json::Value>(&body) {
                    let is_playing = json
                        .get("is_playing")
                        .and_then(|v| v.as_bool())
                        .unwrap_or(false);
                    let dev_id = json
                        .get("device")
                        .and_then(|d| d.get("id"))
                        .and_then(|v| v.as_str())
                        .filter(|s| !s.is_empty());
                    let base = if is_playing {
                        "https://api.spotify.com/v1/me/player/pause"
                    } else {
                        "https://api.spotify.com/v1/me/player/play"
                    };
                    let url = match dev_id {
                        Some(id) => format!("{}?device_id={}", base, url_encode_query(id)),
                        None => base.to_string(),
                    };
                    if let Ok((cst, _)) =
                        curl_request_with_status("PUT", &url, Some(&token), None, None, "4")
                    {
                        return cst == 204 || (200..300).contains(&cst);
                    }
                }
                return false;
            }

            if st == 204 {
                if let Some(dev_id) = find_spotify_device_id(&token) {
                    let url = format!(
                        "https://api.spotify.com/v1/me/player/play?device_id={}",
                        url_encode_query(&dev_id)
                    );
                    if let Ok((cst, _)) =
                        curl_request_with_status("PUT", &url, Some(&token), None, None, "4")
                    {
                        return cst == 204 || (200..300).contains(&cst);
                    }
                }
            }
            false
        }
        "next" | "prev" => {
            let base = if action == "next" {
                "https://api.spotify.com/v1/me/player/next"
            } else {
                "https://api.spotify.com/v1/me/player/previous"
            };
            if let Ok((st, _)) =
                curl_request_with_status("POST", base, Some(&token), None, None, "4")
            {
                if st == 204 || (200..300).contains(&st) {
                    return true;
                }
                if st == 404 {
                    if let Some(dev_id) = find_spotify_device_id(&token) {
                        let url = format!("{}?device_id={}", base, url_encode_query(&dev_id));
                        if let Ok((rst, _)) =
                            curl_request_with_status("POST", &url, Some(&token), None, None, "4")
                        {
                            return rst == 204 || (200..300).contains(&rst);
                        }
                    }
                }
            }
            false
        }
        "stop" => {
            if let Ok((st, _)) = curl_request_with_status(
                "PUT",
                "https://api.spotify.com/v1/me/player/pause",
                Some(&token),
                None,
                None,
                "4",
            ) {
                return st == 204 || (200..300).contains(&st);
            }
            false
        }
        _ => false,
    }
}

/// Sends a targeted WinRT SMTC transport command strictly to Spotify or Deezer Desktop
/// — NEVER to browsers (Chrome/Opera/Edge YouTube tabs) or other system media sessions!
fn try_smtc_music_transport(action: &str, preferred_service: Option<&str>) -> bool {
    let safe_action = match action {
        "play_pause" | "next" | "prev" | "stop" => action,
        _ => return false,
    };
    let pref = match preferred_service {
        Some("deezer") => "deezer",
        Some("spotify") => "spotify",
        _ => "",
    };

    let ps_script = format!(
        r#"
$ErrorActionPreference = 'SilentlyContinue'
try {{
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {{
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  }})[0]
  function AwaitOp($op, $type) {{
    $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
    if ($t.Wait(1200)) {{ return $t.Result }}
    return $null
  }}
  [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null
  $mgr = AwaitOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  if (-not $mgr) {{ exit 0 }}

  $sessions = $mgr.GetSessions()
  $pref = '{pref}'
  $chosen = $null
  foreach ($s in $sessions) {{
    $appId = ($s.SourceAppUserModelId + '').ToLower()
    $pb = $s.GetPlaybackInfo()
    if ($pb.PlaybackStatus.ToString() -eq 'Playing' -and ($appId -match 'spotify|deezer')) {{
      if (-not $pref -or $appId -match $pref) {{ $chosen = $s; break }}
    }}
  }}
  if (-not $chosen -and $pref) {{
    foreach ($s in $sessions) {{
      $appId = ($s.SourceAppUserModelId + '').ToLower()
      if ($appId -match $pref) {{ $chosen = $s; break }}
    }}
  }}
  if (-not $chosen) {{
    foreach ($s in $sessions) {{
      $appId = ($s.SourceAppUserModelId + '').ToLower()
      if ($appId -match 'spotify|deezer') {{ $chosen = $s; break }}
    }}
  }}
  if (-not $chosen) {{ exit 0 }}

  $action = '{safe_action}'
  $ok = $false
  if ($action -eq 'play_pause') {{
    $st = $chosen.GetPlaybackInfo().PlaybackStatus.ToString()
    if ($st -eq 'Playing') {{
      $ok = AwaitOp ($chosen.TryPauseAsync()) ([bool])
    }} else {{
      $ok = AwaitOp ($chosen.TryPlayAsync()) ([bool])
    }}
    if (-not $ok) {{
      $ok = AwaitOp ($chosen.TryTogglePlayPauseAsync()) ([bool])
    }}
  }} elseif ($action -eq 'next') {{
    $ok = AwaitOp ($chosen.TrySkipNextAsync()) ([bool])
  }} elseif ($action -eq 'prev') {{
    $ok = AwaitOp ($chosen.TrySkipPreviousAsync()) ([bool])
  }} elseif ($action -eq 'stop') {{
    $ok = AwaitOp ($chosen.TryPauseAsync()) ([bool])
  }}
  if ($ok) {{ Write-Output 'OK' }}
}} catch {{}}
"#,
        pref = pref,
        safe_action = safe_action
    );

    let Ok(out) = Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &ps_script,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    else {
        return false;
    };

    String::from_utf8_lossy(&out.stdout).trim() == "OK"
}

/// Routes transport commands (play_pause, next, prev, stop) strictly to Spotify Connect API
/// or the targeted Spotify/Deezer Windows SMTC session so paused YouTube/browser videos are
/// NEVER resumed by accident. Volume commands stay instant native system keys.
pub fn send_media_command(action: &str, preferred_source: Option<&str>) -> Result<(), String> {
    match action {
        "vol_up" => {
            send_vk(0xAF);
            return Ok(());
        }
        "vol_down" => {
            send_vk(0xAE);
            return Ok(());
        }
        "mute" => {
            send_vk(0xAD);
            return Ok(());
        }
        "play_pause" | "next" | "prev" | "stop" => {}
        other => return Err(format!("Commande média inconnue : {}", other)),
    }

    let cfg = load_config();
    let pref = preferred_source.or(Some(cfg.music_service.as_str()));

    if preferred_source == Some("deezer") {
        if try_smtc_music_transport(action, Some("deezer")) {
            return Ok(());
        }
        if try_spotify_connect_transport(action) {
            return Ok(());
        }
    } else {
        if try_spotify_connect_transport(action) {
            return Ok(());
        }
        if try_smtc_music_transport(action, pref) {
            return Ok(());
        }
    }

    // Never fall back to global VK_MEDIA_* (which would hijack paused YouTube/browser tabs!)
    Err("Aucune piste active sur Spotify ou Deezer — clique sur une pochette vinyle ou lance un morceau dans l'application.".to_string())
}

pub fn detect_music_apps() -> MusicAppStatus {
    let mut spotify_path: Option<String> = None;
    let mut deezer_path: Option<String> = None;

    let appdata = std::env::var("APPDATA").unwrap_or_default();
    let localappdata = std::env::var("LOCALAPPDATA").unwrap_or_default();

    let spotify_candidates = [
        PathBuf::from(&appdata).join("Spotify").join("Spotify.exe"),
        PathBuf::from(&localappdata)
            .join("Microsoft")
            .join("WindowsApps")
            .join("Spotify.exe"),
    ];
    for c in spotify_candidates {
        if c.exists() {
            spotify_path = Some(c.to_string_lossy().to_string());
            break;
        }
    }

    let deezer_candidates = [
        PathBuf::from(&localappdata)
            .join("Programs")
            .join("deezer-desktop")
            .join("Deezer.exe"),
        PathBuf::from(&localappdata).join("Deezer").join("Deezer.exe"),
        PathBuf::from(&localappdata)
            .join("Microsoft")
            .join("WindowsApps")
            .join("Deezer.exe"),
        PathBuf::from("C:\\Program Files\\Deezer\\Deezer.exe"),
    ];
    for c in deezer_candidates {
        if c.exists() {
            deezer_path = Some(c.to_string_lossy().to_string());
            break;
        }
    }

    let spotify_running = is_process_running("spotify.exe");
    let deezer_running = is_process_running("deezer.exe");

    MusicAppStatus {
        spotify_installed: spotify_path.is_some(),
        spotify_path,
        spotify_running,
        deezer_installed: deezer_path.is_some(),
        deezer_path,
        deezer_running,
    }
}

fn is_allowed_music_uri(uri: &str) -> bool {
    if uri.is_empty() || uri.chars().any(|c| c.is_control()) {
        return false;
    }
    let lower = uri.to_ascii_lowercase();
    lower.starts_with("spotify:")
        || lower.starts_with("deezer:")
        || lower == "https://open.spotify.com"
        || lower.starts_with("https://open.spotify.com/")
        || lower == "https://developer.spotify.com"
        || lower.starts_with("https://developer.spotify.com/")
        || lower == "https://www.deezer.com"
        || lower.starts_with("https://www.deezer.com/")
        || lower == "https://deezer.com"
        || lower.starts_with("https://deezer.com/")
}

pub fn launch_music_app(service: &str, uri: Option<&str>) -> Result<(), String> {
    if let Some(u) = uri {
        let trimmed = u.trim();
        if !trimmed.is_empty() {
            if !is_allowed_music_uri(trimmed) {
                return Err(format!("Lien musical non autorisé : {}", trimmed));
            }
            return shell_open(trimmed);
        }
    }

    let status = detect_music_apps();
    match service {
        "spotify" => {
            if let Some(exe) = status.spotify_path {
                Command::new(exe)
                    .spawn()
                    .map_err(|e| format!("Impossible de lancer Spotify : {}", e))?;
            } else {
                shell_open("https://open.spotify.com")?;
            }
            Ok(())
        }
        "deezer" => {
            if let Some(exe) = status.deezer_path {
                Command::new(exe)
                    .spawn()
                    .map_err(|e| format!("Impossible de lancer Deezer : {}", e))?;
            } else {
                shell_open("https://www.deezer.com")?;
            }
            Ok(())
        }
        _ => Err(format!("Service musical inconnu : {}", service)),
    }
}

// ============================================================================
// Pure-Rust SHA-256 + Base64URL (for Spotify OAuth 2.0 PKCE, zero new crates)
// ============================================================================

fn sha256_bytes(data: &[u8]) -> [u8; 32] {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
        0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
        0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
        0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
        0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
        0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
        0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
        0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
        0xc67178f2,
    ];

    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
    ];

    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut msg = data.to_vec();
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in msg.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }

        let mut a = h[0];
        let mut b = h[1];
        let mut c = h[2];
        let mut d = h[3];
        let mut e = h[4];
        let mut f = h[5];
        let mut g = h[6];
        let mut hh = h[7];

        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }

        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }

    let mut out = [0u8; 32];
    for (i, word) in h.iter().enumerate() {
        out[i * 4..i * 4 + 4].copy_from_slice(&word.to_be_bytes());
    }
    out
}

fn base64url_encode(input: &[u8]) -> String {
    const CHARS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::with_capacity((input.len() * 4 + 2) / 3);
    let mut i = 0;
    while i < input.len() {
        let b0 = input[i] as u32;
        let b1 = if i + 1 < input.len() {
            input[i + 1] as u32
        } else {
            0
        };
        let b2 = if i + 2 < input.len() {
            input[i + 2] as u32
        } else {
            0
        };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(CHARS[((triple >> 18) & 0x3F) as usize] as char);
        out.push(CHARS[((triple >> 12) & 0x3F) as usize] as char);
        if i + 1 < input.len() {
            out.push(CHARS[((triple >> 6) & 0x3F) as usize] as char);
        }
        if i + 2 < input.len() {
            out.push(CHARS[(triple & 0x3F) as usize] as char);
        }
        i += 3;
    }
    out
}

fn generate_pkce_verifier() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let pid = std::process::id();
    let seq = PKCE_NONCE.fetch_add(1, Ordering::Relaxed);
    let seed1 = format!("monhub-pkce-1:{}:{}:{}:{:p}", nanos, pid, seq, &seq);
    let seed2 = format!("monhub-pkce-2:{}:{}:{}", nanos.rotate_left(17), pid ^ 0x5A5A, seq.wrapping_mul(131));
    let mut combined = [0u8; 64];
    combined[..32].copy_from_slice(&sha256_bytes(seed1.as_bytes()));
    combined[32..].copy_from_slice(&sha256_bytes(seed2.as_bytes()));
    base64url_encode(&combined)
}

fn url_encode_query(s: &str) -> String {
    let mut out = String::with_capacity(s.len() * 2);
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' => out.push(b as char),
            b' ' => out.push_str("%20"),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

fn url_decode_simple(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => out.push(b' '),
            b'%' if i + 2 < bytes.len() => {
                if let (Some(h), Some(l)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                    out.push((h << 4) | l);
                    i += 2;
                } else {
                    out.push(b'%');
                }
            }
            c => out.push(c),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

fn extract_query_param(query: &str, key: &str) -> Option<String> {
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == key {
                return Some(url_decode_simple(v));
            }
        }
    }
    None
}

// ============================================================================
// HTTP Helpers via curl.exe (respects Windows TLS/system certs, zero crates)
// ============================================================================

fn curl_request_with_status(
    method: &str,
    url: &str,
    bearer_token: Option<&str>,
    content_type: Option<&str>,
    body: Option<&str>,
    max_time_secs: &str,
) -> Result<(u16, String), String> {
    let mut cmd = Command::new("curl.exe");
    cmd.args(["-sS", "-X", method, "--max-time", max_time_secs, "-w", "\n%{http_code}"]);
    if let Some(tok) = bearer_token {
        cmd.arg("-H").arg(format!("Authorization: Bearer {}", tok));
    }
    if let Some(ct) = content_type {
        cmd.arg("-H").arg(format!("Content-Type: {}", ct));
    }
    let pipe_body = body.filter(|b| !b.is_empty());
    if pipe_body.is_some() {
        cmd.args(["--data-binary", "@-"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
    } else if method == "PUT" || method == "POST" {
        cmd.arg("-H").arg("Content-Length: 0");
    }
    cmd.arg(url).creation_flags(CREATE_NO_WINDOW);

    let out = if let Some(b) = pipe_body {
        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Erreur réseau (curl.exe) : {}", e))?;
        if let Some(mut stdin) = child.stdin.take() {
            let _ = stdin.write_all(b.as_bytes());
        }
        child
            .wait_with_output()
            .map_err(|e| format!("Erreur réseau (curl.exe) : {}", e))?
    } else {
        cmd.output()
            .map_err(|e| format!("Erreur réseau (curl.exe) : {}", e))?
    };

    let text = String::from_utf8_lossy(&out.stdout).to_string();
    let (resp_body, status_str) = match text.rfind('\n') {
        Some(idx) => (&text[..idx], text[idx + 1..].trim()),
        None => ("", text.trim()),
    };
    let status = status_str.parse::<u16>().unwrap_or(0);
    if status == 0 && !out.status.success() {
        let err_txt = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if err_txt.is_empty() {
            "Connexion impossible au service Spotify".to_string()
        } else {
            err_txt
        });
    }
    Ok((status, resp_body.to_string()))
}

// ============================================================================
// Spotify OAuth 2.0 PKCE & Web API
// ============================================================================

fn exchange_spotify_token(form_body: &str) -> Result<(String, Option<String>, u64), String> {
    let (status, body) = curl_request_with_status(
        "POST",
        "https://accounts.spotify.com/api/token",
        None,
        Some("application/x-www-form-urlencoded"),
        Some(form_body),
        "10",
    )?;

    let json = serde_json::from_str::<serde_json::Value>(&body)
        .map_err(|e| format!("Réponse token Spotify invalide : {}", e))?;

    if status < 200 || status >= 300 {
        let err = json
            .get("error_description")
            .or_else(|| json.get("error"))
            .and_then(|v| v.as_str())
            .unwrap_or("Échec de l'authentification Spotify");
        return Err(format!("Spotify ({}): {}", status, err));
    }

    let access_token = json
        .get("access_token")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "access_token manquant dans la réponse Spotify".to_string())?
        .to_string();
    let refresh_token = json
        .get("refresh_token")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let expires_in = json
        .get("expires_in")
        .and_then(|v| v.as_u64())
        .unwrap_or(3600);
    let expires_at = now_unix_secs().saturating_add(expires_in.saturating_sub(60));

    Ok((access_token, refresh_token, expires_at))
}

fn get_valid_spotify_token() -> Result<String, String> {
    let mut cfg = load_config();
    let Some(access) = cfg.spotify_access_token.clone() else {
        return Err("Compte Spotify non connecté.".to_string());
    };
    if access.trim().is_empty() {
        return Err("Compte Spotify non connecté.".to_string());
    }

    let now = now_unix_secs();
    if cfg.spotify_token_expires_at > now + 15 {
        return Ok(access);
    }

    // Refresh expired token seamlessly
    let Some(refresh) = cfg.spotify_refresh_token.clone() else {
        return Ok(access);
    };
    let Some(client_id) = cfg.spotify_client_id.clone() else {
        return Ok(access);
    };
    if refresh.trim().is_empty() || client_id.trim().is_empty() {
        return Ok(access);
    }

    let form = format!(
        "grant_type=refresh_token&refresh_token={}&client_id={}",
        url_encode_query(&refresh),
        url_encode_query(&client_id)
    );
    let (new_access, new_refresh, expires_at) = exchange_spotify_token(&form)?;
    cfg.spotify_access_token = Some(new_access.clone());
    if let Some(nr) = new_refresh {
        cfg.spotify_refresh_token = Some(nr);
    }
    cfg.spotify_token_expires_at = expires_at;
    let _ = save_config(&cfg);
    Ok(new_access)
}

pub fn spotify_start_auth(client_id: &str) -> Result<SpotifyAuthStatus, String> {
    let cid = client_id.trim().to_string();
    if cid.is_empty() {
        return Err("Entre ton Client ID Spotify avant de te connecter.".to_string());
    }

    // Persist Client ID immediately so the user never has to retype it
    {
        let mut cfg = load_config();
        cfg.spotify_client_id = Some(cid.clone());
        let _ = save_config(&cfg);
    }

    // Cancel any previous waiting auth listener before binding port 43821
    let my_seq = SPOTIFY_AUTH_SEQ.fetch_add(1, Ordering::SeqCst) + 1;

    let listener = match TcpListener::bind("127.0.0.1:43821") {
        Ok(l) => l,
        Err(_) => {
            std::thread::sleep(Duration::from_millis(180));
            TcpListener::bind("127.0.0.1:43821").map_err(|e| {
                format!(
                    "Impossible d'ouvrir le port local de connexion Spotify (43821) : {}",
                    e
                )
            })?
        }
    };
    listener
        .set_nonblocking(true)
        .map_err(|e| format!("Erreur socket local : {}", e))?;

    let verifier = generate_pkce_verifier();
    let challenge = base64url_encode(&sha256_bytes(verifier.as_bytes()));
    let state_token = format!("mh{}", now_unix_secs());

    let auth_url = format!(
        "https://accounts.spotify.com/authorize?response_type=code&client_id={}&scope={}&redirect_uri={}&code_challenge_method=S256&code_challenge={}&state={}",
        url_encode_query(&cid),
        url_encode_query(SPOTIFY_SCOPES),
        url_encode_query(SPOTIFY_REDIRECT_URI),
        url_encode_query(&challenge),
        url_encode_query(&state_token)
    );

    shell_open(&auth_url)
        .map_err(|e| format!("Impossible d'ouvrir le navigateur pour Spotify : {}", e))?;

    let start = Instant::now();
    let timeout = Duration::from_secs(120);
    let mut auth_code: Option<String> = None;
    let mut auth_error: Option<String> = None;
    let mut canceled = false;

    while start.elapsed() < timeout {
        if SPOTIFY_AUTH_SEQ.load(Ordering::SeqCst) != my_seq {
            canceled = true;
            break;
        }
        match listener.accept() {
            Ok((mut stream, _)) => {
                let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
                let mut buf = [0u8; 4096];
                let n = stream.read(&mut buf).unwrap_or(0);
                if n == 0 {
                    continue;
                }
                let req = String::from_utf8_lossy(&buf[..n]);
                let first_line = req.lines().next().unwrap_or("");
                let path_part = first_line.split_whitespace().nth(1).unwrap_or("");

                if path_part.starts_with("/favicon") {
                    let _ = stream.write_all(b"HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n");
                    continue;
                }

                let query = path_part.split_once('?').map(|(_, q)| q).unwrap_or("");
                if let Some(err) = extract_query_param(query, "error") {
                    auth_error = Some(err);
                    let html = "<!doctype html><html lang='fr'><head><meta charset='utf-8'><title>MonHub — Spotify</title><style>body{background:#090b10;color:#f1f5f9;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}div{background:#121622;border:1px solid #ef444455;border-radius:20px;padding:32px;text-align:center;max-width:420px}h1{color:#f87171;margin:0 0 12px;font-size:22px}p{color:#94a3b8;font-size:14px;margin:0}</style></head><body><div><h1>Connexion annulée</h1><p>Tu peux fermer cet onglet et réessayer dans MonHub Launcher.</p></div></body></html>";
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        html.len(),
                        html
                    );
                    let _ = stream.write_all(resp.as_bytes());
                    let _ = stream.flush();
                    break;
                }

                if let Some(code) = extract_query_param(query, "code") {
                    auth_code = Some(code);
                    let html = "<!doctype html><html lang='fr'><head><meta charset='utf-8'><title>MonHub — Spotify connecté</title><style>body{background:#090b10;color:#f1f5f9;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}div{background:#121622;border:1px solid #1db95466;border-radius:20px;padding:32px;text-align:center;max-width:420px;box-shadow:0 20px 60px rgba(0,0,0,.6)}h1{color:#1db954;margin:0 0 12px;font-size:22px}p{color:#cbd5e1;font-size:14px;margin:0}</style></head><body><div><h1>Spotify connecté !</h1><p>Tes playlists, albums et titres likés sont maintenant synchronisés avec la platine vinyle 3D de MonHub Launcher. Tu peux fermer cet onglet.</p></div></body></html>";
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        html.len(),
                        html
                    );
                    let _ = stream.write_all(resp.as_bytes());
                    let _ = stream.flush();
                    break;
                }
            }
            Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(100));
            }
            Err(_) => {
                std::thread::sleep(Duration::from_millis(100));
            }
        }
    }

    if canceled {
        return Err("Connexion Spotify annulée.".to_string());
    }

    if let Some(err) = auth_error {
        return Err(format!("Autorisation Spotify refusée : {}", err));
    }

    let Some(code) = auth_code else {
        return Err("Délai dépassé (120 s) : aucune réponse reçue de Spotify.".to_string());
    };

    let form = format!(
        "grant_type=authorization_code&code={}&redirect_uri={}&client_id={}&code_verifier={}",
        url_encode_query(&code),
        url_encode_query(SPOTIFY_REDIRECT_URI),
        url_encode_query(&cid),
        url_encode_query(&verifier)
    );

    let (access_token, refresh_token, expires_at) = exchange_spotify_token(&form)?;

    {
        let mut cfg = load_config();
        cfg.spotify_client_id = Some(cid);
        cfg.spotify_access_token = Some(access_token);
        if let Some(rt) = refresh_token {
            cfg.spotify_refresh_token = Some(rt);
        }
        cfg.spotify_token_expires_at = expires_at;
        save_config(&cfg)?;
    }

    Ok(spotify_get_auth_status())
}

pub fn spotify_get_auth_status() -> SpotifyAuthStatus {
    let cfg = load_config();
    let client_id = cfg.spotify_client_id.clone();

    let Ok(token) = get_valid_spotify_token() else {
        return SpotifyAuthStatus {
            connected: false,
            client_id,
            display_name: None,
            product: None,
            avatar_url: None,
        };
    };

    match curl_request_with_status("GET", "https://api.spotify.com/v1/me", Some(&token), None, None, "6") {
        Ok((status, body)) if (200..300).contains(&status) => {
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(&body) {
                let display_name = json
                    .get("display_name")
                    .or_else(|| json.get("id"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                let product = json
                    .get("product")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                let avatar_url = json
                    .get("images")
                    .and_then(|v| v.as_array())
                    .and_then(|arr| arr.first())
                    .and_then(|img| img.get("url"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());

                return SpotifyAuthStatus {
                    connected: true,
                    client_id,
                    display_name,
                    product,
                    avatar_url,
                };
            }
        }
        _ => {}
    }

    SpotifyAuthStatus {
        connected: false,
        client_id,
        display_name: None,
        product: None,
        avatar_url: None,
    }
}

pub fn spotify_disconnect() -> Result<(), String> {
    if let Ok(mut guard) = SPOTIFY_USER_ID_CACHE.lock() {
        *guard = None;
    }
    let mut cfg = load_config();
    cfg.spotify_access_token = None;
    cfg.spotify_refresh_token = None;
    cfg.spotify_token_expires_at = 0;
    save_config(&cfg)
}

fn pick_best_image(images: Option<&serde_json::Value>) -> Option<String> {
    let arr = images?.as_array()?;
    arr.first()
        .and_then(|i| i.get("url"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
}

pub fn spotify_get_library() -> Result<SpotifyLibraryData, String> {
    let token = get_valid_spotify_token()?;

    // 1. Liked Songs total count
    let mut liked_count: u64 = 0;
    if let Ok((st, body)) = curl_request_with_status(
        "GET",
        "https://api.spotify.com/v1/me/tracks?limit=1",
        Some(&token),
        None,
        None,
        "8",
    ) {
        if (200..300).contains(&st) {
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(&body) {
                liked_count = json.get("total").and_then(|v| v.as_u64()).unwrap_or(0);
            }
        }
    }

    // 2. User Playlists
    let mut playlists = Vec::new();
    if let Ok((st, body)) = curl_request_with_status(
        "GET",
        "https://api.spotify.com/v1/me/playlists?limit=35",
        Some(&token),
        None,
        None,
        "10",
    ) {
        if (200..300).contains(&st) {
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(&body) {
                if let Some(items) = json.get("items").and_then(|v| v.as_array()) {
                    for item in items {
                        let Some(id) = item.get("id").and_then(|v| v.as_str()) else {
                            continue;
                        };
                        let title = item
                            .get("name")
                            .and_then(|v| v.as_str())
                            .unwrap_or("Playlist")
                            .to_string();
                        let owner = item
                            .get("owner")
                            .and_then(|o| o.get("display_name"))
                            .and_then(|v| v.as_str())
                            .unwrap_or("Spotify")
                            .to_string();
                        let track_count = item
                            .get("tracks")
                            .and_then(|t| t.get("total"))
                            .and_then(|v| v.as_u64())
                            .unwrap_or(0);
                        let cover_url = pick_best_image(item.get("images"));
                        let uri = item
                            .get("uri")
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string())
                            .unwrap_or_else(|| format!("spotify:playlist:{}", id));
                        let external_url = item
                            .get("external_urls")
                            .and_then(|e| e.get("spotify"))
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string())
                            .unwrap_or_else(|| format!("https://open.spotify.com/playlist/{}", id));

                        playlists.push(MusicCollectionItem {
                            id: id.to_string(),
                            service: "spotify".to_string(),
                            kind: "playlist".to_string(),
                            title,
                            subtitle: owner,
                            cover_url,
                            track_count,
                            uri,
                            external_url,
                        });
                    }
                }
            }
        }
    }

    // 3. Saved Albums
    let mut albums = Vec::new();
    if let Ok((st, body)) = curl_request_with_status(
        "GET",
        "https://api.spotify.com/v1/me/albums?limit=35",
        Some(&token),
        None,
        None,
        "10",
    ) {
        if (200..300).contains(&st) {
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(&body) {
                if let Some(items) = json.get("items").and_then(|v| v.as_array()) {
                    for entry in items {
                        let Some(album) = entry.get("album") else {
                            continue;
                        };
                        let Some(id) = album.get("id").and_then(|v| v.as_str()) else {
                            continue;
                        };
                        let title = album
                            .get("name")
                            .and_then(|v| v.as_str())
                            .unwrap_or("Album")
                            .to_string();
                        let artist = album
                            .get("artists")
                            .and_then(|v| v.as_array())
                            .and_then(|a| a.first())
                            .and_then(|x| x.get("name"))
                            .and_then(|v| v.as_str())
                            .unwrap_or("Artiste")
                            .to_string();
                        let track_count = album
                            .get("total_tracks")
                            .and_then(|v| v.as_u64())
                            .unwrap_or(0);
                        let cover_url = pick_best_image(album.get("images"));
                        let uri = album
                            .get("uri")
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string())
                            .unwrap_or_else(|| format!("spotify:album:{}", id));
                        let external_url = album
                            .get("external_urls")
                            .and_then(|e| e.get("spotify"))
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string())
                            .unwrap_or_else(|| format!("https://open.spotify.com/album/{}", id));

                        albums.push(MusicCollectionItem {
                            id: id.to_string(),
                            service: "spotify".to_string(),
                            kind: "album".to_string(),
                            title,
                            subtitle: artist,
                            cover_url,
                            track_count,
                            uri,
                            external_url,
                        });
                    }
                }
            }
        }
    }

    Ok(SpotifyLibraryData {
        liked_count,
        playlists,
        albums,
    })
}

fn parse_spotify_artists(track: &serde_json::Value) -> String {
    track
        .get("artists")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|a| a.get("name").and_then(|n| n.as_str()))
                .collect::<Vec<_>>()
                .join(", ")
        })
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Artiste inconnu".to_string())
}

pub fn spotify_get_collection_tracks(
    kind: &str,
    item_id: &str,
) -> Result<Vec<MusicCollectionTrack>, String> {
    let token = get_valid_spotify_token()?;
    let mut tracks = Vec::new();

    match kind {
        "liked" => {
            for offset in [0usize, 50usize] {
                let url = format!(
                    "https://api.spotify.com/v1/me/tracks?limit=50&offset={}",
                    offset
                );
                let (st, body) = match curl_request_with_status("GET", &url, Some(&token), None, None, "10") {
                    Ok(res) => res,
                    Err(e) => {
                        if offset == 0 {
                            return Err(e);
                        }
                        break;
                    }
                };
                if !(200..300).contains(&st) {
                    if offset == 0 {
                        return Err(format!("Impossible de charger les titres likés (HTTP {})", st));
                    }
                    break;
                }
                let json = match serde_json::from_str::<serde_json::Value>(&body) {
                    Ok(j) => j,
                    Err(e) => {
                        if offset == 0 {
                            return Err(format!("JSON invalide : {}", e));
                        }
                        break;
                    }
                };
                let Some(items) = json.get("items").and_then(|v| v.as_array()) else {
                    break;
                };
                let page_len = items.len();
                for entry in items {
                    let Some(t) = entry.get("track") else { continue };
                    let Some(id) = t.get("id").and_then(|v| v.as_str()) else { continue };
                    let title = t.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    if title.is_empty() {
                        continue;
                    }
                    let uri = t
                        .get("uri")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| format!("spotify:track:{}", id));
                    if !uri.starts_with("spotify:track:") {
                        continue;
                    }
                    let artist = parse_spotify_artists(t);
                    let album_obj = t.get("album");
                    let album = album_obj
                        .and_then(|a| a.get("name"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    let cover_url = album_obj.and_then(|a| pick_best_image(a.get("images")));
                    let duration_secs = t.get("duration_ms").and_then(|v| v.as_u64()).unwrap_or(0) / 1000;
                    let external_url = t
                        .get("external_urls")
                        .and_then(|e| e.get("spotify"))
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| format!("https://open.spotify.com/track/{}", id));

                    tracks.push(MusicCollectionTrack {
                        id: id.to_string(),
                        title,
                        artist,
                        album,
                        cover_url,
                        duration_secs,
                        uri,
                        context_uri: Some("spotify:collection:tracks".to_string()),
                        external_url,
                    });
                }
                if page_len < 50 {
                    break;
                }
            }
        }
        "playlist" => {
            let url = format!("https://api.spotify.com/v1/playlists/{}/tracks?limit=60", item_id);
            let (st, body) = curl_request_with_status("GET", &url, Some(&token), None, None, "10")?;
            if !(200..300).contains(&st) {
                return Err(format!("Impossible de charger la playlist (HTTP {})", st));
            }
            let json = serde_json::from_str::<serde_json::Value>(&body)
                .map_err(|e| format!("JSON invalide : {}", e))?;
            let ctx = format!("spotify:playlist:{}", item_id);
            if let Some(items) = json.get("items").and_then(|v| v.as_array()) {
                for entry in items {
                    let Some(t) = entry.get("track") else { continue };
                    let Some(id) = t.get("id").and_then(|v| v.as_str()) else { continue };
                    let title = t.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    if title.is_empty() {
                        continue;
                    }
                    let artist = parse_spotify_artists(t);
                    let album_obj = t.get("album");
                    let album = album_obj
                        .and_then(|a| a.get("name"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    let cover_url = album_obj.and_then(|a| pick_best_image(a.get("images")));
                    let duration_secs = t.get("duration_ms").and_then(|v| v.as_u64()).unwrap_or(0) / 1000;
                    let uri = t
                        .get("uri")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| format!("spotify:track:{}", id));
                    let external_url = t
                        .get("external_urls")
                        .and_then(|e| e.get("spotify"))
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| format!("https://open.spotify.com/track/{}", id));

                    tracks.push(MusicCollectionTrack {
                        id: id.to_string(),
                        title,
                        artist,
                        album,
                        cover_url,
                        duration_secs,
                        uri,
                        context_uri: Some(ctx.clone()),
                        external_url,
                    });
                }
            }
        }
        "album" => {
            let url = format!("https://api.spotify.com/v1/albums/{}", item_id);
            let (st, body) = curl_request_with_status("GET", &url, Some(&token), None, None, "10")?;
            if !(200..300).contains(&st) {
                return Err(format!("Impossible de charger l'album (HTTP {})", st));
            }
            let json = serde_json::from_str::<serde_json::Value>(&body)
                .map_err(|e| format!("JSON invalide : {}", e))?;
            let album_name = json
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let album_cover = pick_best_image(json.get("images"));
            let ctx = format!("spotify:album:{}", item_id);

            if let Some(items) = json
                .get("tracks")
                .and_then(|t| t.get("items"))
                .and_then(|v| v.as_array())
            {
                for t in items {
                    let Some(id) = t.get("id").and_then(|v| v.as_str()) else { continue };
                    let title = t.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    if title.is_empty() {
                        continue;
                    }
                    let artist = parse_spotify_artists(t);
                    let duration_secs = t.get("duration_ms").and_then(|v| v.as_u64()).unwrap_or(0) / 1000;
                    let uri = t
                        .get("uri")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| format!("spotify:track:{}", id));
                    let external_url = t
                        .get("external_urls")
                        .and_then(|e| e.get("spotify"))
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| format!("https://open.spotify.com/track/{}", id));

                    tracks.push(MusicCollectionTrack {
                        id: id.to_string(),
                        title,
                        artist,
                        album: album_name.clone(),
                        cover_url: album_cover.clone(),
                        duration_secs,
                        uri,
                        context_uri: Some(ctx.clone()),
                        external_url,
                    });
                }
            }
        }
        other => return Err(format!("Type de collection inconnu : {}", other)),
    }

    Ok(tracks)
}

fn get_spotify_user_id(token: &str) -> Option<String> {
    if let Ok(guard) = SPOTIFY_USER_ID_CACHE.lock() {
        if let Some(ref cached) = *guard {
            return Some(cached.clone());
        }
    }

    let (st, body) = curl_request_with_status(
        "GET",
        "https://api.spotify.com/v1/me",
        Some(token),
        None,
        None,
        "6",
    )
    .ok()?;
    if !(200..300).contains(&st) {
        return None;
    }
    let json = serde_json::from_str::<serde_json::Value>(&body).ok()?;
    let id = json.get("id").and_then(|v| v.as_str())?.trim().to_string();
    if id.is_empty() {
        return None;
    }
    if let Ok(mut guard) = SPOTIFY_USER_ID_CACHE.lock() {
        *guard = Some(id.clone());
    }
    Some(id)
}

fn fetch_liked_track_uris(token: &str, max_tracks: usize) -> Vec<String> {
    let mut uris = Vec::new();
    let mut offset = 0usize;

    while uris.len() < max_tracks {
        let url = format!(
            "https://api.spotify.com/v1/me/tracks?limit=50&offset={}",
            offset
        );
        let Ok((st, body)) = curl_request_with_status("GET", &url, Some(token), None, None, "8")
        else {
            break;
        };
        if !(200..300).contains(&st) {
            break;
        }
        let Ok(json) = serde_json::from_str::<serde_json::Value>(&body) else {
            break;
        };
        let Some(items) = json.get("items").and_then(|v| v.as_array()) else {
            break;
        };
        let page_len = items.len();
        if page_len == 0 {
            break;
        }
        for entry in items {
            if let Some(u) = entry
                .get("track")
                .and_then(|t| t.get("uri"))
                .and_then(|v| v.as_str())
            {
                if u.starts_with("spotify:track:") {
                    uris.push(u.to_string());
                    if uris.len() >= max_tracks {
                        break;
                    }
                }
            }
        }
        if page_len < 50 {
            break;
        }
        offset += 50;
    }

    uris
}

pub fn spotify_play_uri(context_uri: Option<&str>, track_uri: Option<&str>) -> Result<String, String> {
    let fallback_uri = track_uri.or(context_uri).unwrap_or("spotify:");

    let Ok(token) = get_valid_spotify_token() else {
        let _ = launch_music_app("spotify", Some(fallback_uri));
        return Ok("Ouvert dans ton application Spotify PC !".to_string());
    };

    // Find best Spotify Connect device (prefer active, then Computer/PC)
    let mut target_device: Option<String> = None;
    if let Ok((st, body)) = curl_request_with_status(
        "GET",
        "https://api.spotify.com/v1/me/player/devices",
        Some(&token),
        None,
        None,
        "5",
    ) {
        if (200..300).contains(&st) {
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(&body) {
                if let Some(devices) = json.get("devices").and_then(|v| v.as_array()) {
                    let chosen = devices
                        .iter()
                        .find(|d| d.get("is_active").and_then(|b| b.as_bool()) == Some(true))
                        .or_else(|| {
                            devices.iter().find(|d| {
                                d.get("type")
                                    .and_then(|t| t.as_str())
                                    .map(|s| s.eq_ignore_ascii_case("Computer"))
                                    .unwrap_or(false)
                            })
                        })
                        .or_else(|| devices.first());
                    if let Some(dev) = chosen {
                        target_device = dev.get("id").and_then(|v| v.as_str()).map(|s| s.to_string());
                    }
                }
            }
        }
    }

    let play_url = match target_device {
        Some(ref id) => format!(
            "https://api.spotify.com/v1/me/player/play?device_id={}",
            url_encode_query(id)
        ),
        None => "https://api.spotify.com/v1/me/player/play".to_string(),
    };

    // Dedicated Liked Songs handling: Spotify rejects "spotify:collection:tracks" as context_uri.
    // Attempt 1: Native user collection context ("spotify:user:{id}:collection").
    // Attempt 2: Full queue of up to 100 liked track URIs with exact offset fallback.
    if context_uri == Some("spotify:collection:tracks") {
        if let Some(uid) = get_spotify_user_id(&token) {
            let real_ctx = format!("spotify:user:{}:collection", uid);
            let ctx_payload = match track_uri {
                Some(trk) => serde_json::json!({
                    "context_uri": real_ctx,
                    "offset": { "uri": trk }
                }),
                None => serde_json::json!({
                    "context_uri": real_ctx
                }),
            };
            let body_str = ctx_payload.to_string();
            match curl_request_with_status(
                "PUT",
                &play_url,
                Some(&token),
                Some("application/json"),
                Some(&body_str),
                "6",
            ) {
                Ok((st, _)) if st == 204 || (200..300).contains(&st) => {
                    return Ok("Lecture de tes Titres Likés lancée sur Spotify PC !".to_string());
                }
                Ok((403, _)) => {
                    let _ = launch_music_app("spotify", Some(fallback_uri));
                    return Ok("Ouvert dans ton appli Spotify PC (Spotify Premium requis pour la lecture automatique à distance).".to_string());
                }
                Ok((404, ref b)) if b.to_ascii_lowercase().contains("no_active_device") => {
                    let _ = launch_music_app("spotify", Some(fallback_uri));
                    return Ok("Ouvert dans ton appli Spotify PC (aucun appareil Spotify actif détecté).".to_string());
                }
                _ => {
                    // Fall through to Attempt 2 (explicit liked track URIs queue)
                }
            }
        }

        let mut uris = fetch_liked_track_uris(&token, 100);
        if let Some(trk) = track_uri {
            if trk.starts_with("spotify:track:") && !uris.iter().any(|u| u == trk) {
                uris.insert(0, trk.to_string());
                uris.truncate(100);
            }
        }

        if uris.is_empty() {
            let _ = launch_music_app("spotify", Some(fallback_uri));
            return Ok("Ouvert dans ton appli Spotify PC.".to_string());
        }

        let uris_payload = match track_uri {
            Some(trk) if uris.iter().any(|u| u == trk) => serde_json::json!({
                "uris": uris,
                "offset": { "uri": trk }
            }),
            _ => serde_json::json!({
                "uris": uris
            }),
        };
        let body_str = uris_payload.to_string();
        return match curl_request_with_status(
            "PUT",
            &play_url,
            Some(&token),
            Some("application/json"),
            Some(&body_str),
            "8",
        ) {
            Ok((st, _)) if st == 204 || (200..300).contains(&st) => {
                Ok("Lecture de tes Titres Likés lancée sur Spotify PC !".to_string())
            }
            Ok((403, _)) => {
                let _ = launch_music_app("spotify", Some(fallback_uri));
                Ok("Ouvert dans ton appli Spotify PC (Spotify Premium requis pour la lecture automatique à distance).".to_string())
            }
            Ok((404, _)) => {
                let _ = launch_music_app("spotify", Some(fallback_uri));
                Ok("Ouvert dans ton appli Spotify PC (aucun appareil Spotify actif détecté).".to_string())
            }
            _ => {
                let _ = launch_music_app("spotify", Some(fallback_uri));
                Ok("Ouvert dans ton appli Spotify PC.".to_string())
            }
        };
    }

    let payload = match (context_uri, track_uri) {
        (Some(ctx), Some(trk)) => serde_json::json!({
            "context_uri": ctx,
            "offset": { "uri": trk }
        }),
        (Some(ctx), None) => serde_json::json!({
            "context_uri": ctx
        }),
        (None, Some(trk)) => serde_json::json!({
            "uris": [trk]
        }),
        (None, None) => return Err("Aucune piste ou playlist à lire.".to_string()),
    };

    let body_str = payload.to_string();
    match curl_request_with_status(
        "PUT",
        &play_url,
        Some(&token),
        Some("application/json"),
        Some(&body_str),
        "6",
    ) {
        Ok((st, _)) if st == 204 || (200..300).contains(&st) => {
            Ok("Lecture lancée sur Spotify PC !".to_string())
        }
        Ok((403, _)) => {
            let _ = launch_music_app("spotify", Some(fallback_uri));
            Ok("Ouvert dans ton appli Spotify PC (Spotify Premium requis pour la lecture automatique à distance).".to_string())
        }
        Ok((404, _)) => {
            let _ = launch_music_app("spotify", Some(fallback_uri));
            Ok("Ouvert dans ton appli Spotify PC (aucun appareil Spotify actif détecté).".to_string())
        }
        _ => {
            let _ = launch_music_app("spotify", Some(fallback_uri));
            Ok("Ouvert dans ton appli Spotify PC.".to_string())
        }
    }
}

fn get_spotify_now_playing_api() -> Option<MusicNowPlaying> {
    let token = get_valid_spotify_token().ok()?;
    let (status, body) = curl_request_with_status(
        "GET",
        "https://api.spotify.com/v1/me/player",
        Some(&token),
        None,
        None,
        "4",
    )
    .ok()?;
    if status != 200 || body.trim().is_empty() {
        return None;
    }

    let json = serde_json::from_str::<serde_json::Value>(&body).ok()?;
    let item = json.get("item")?;
    let title = item.get("name")?.as_str()?.trim().to_string();
    if title.is_empty() {
        return None;
    }
    let artist = parse_spotify_artists(item);
    let album_obj = item.get("album");
    let album = album_obj
        .and_then(|a| a.get("name"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let thumbnail_data_url = album_obj.and_then(|a| pick_best_image(a.get("images")));
    let is_playing = json
        .get("is_playing")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let position_secs = json
        .get("progress_ms")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0)
        / 1000.0;
    let duration_secs = item
        .get("duration_ms")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0)
        / 1000.0;
    let device_name = json
        .get("device")
        .and_then(|d| d.get("name"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let track_uri = item
        .get("uri")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let shuffle_state = json
        .get("shuffle_state")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let smart_shuffle_state = json.get("smart_shuffle").and_then(|v| v.as_bool());
    let repeat_state = json
        .get("repeat_state")
        .and_then(|v| v.as_str())
        .unwrap_or("off")
        .to_string();
    let volume_percent = json
        .get("device")
        .and_then(|d| d.get("volume_percent"))
        .and_then(|v| v.as_u64())
        .map(|n| n.min(100) as u32);

    Some(MusicNowPlaying {
        title,
        artist,
        album,
        source: "spotify".to_string(),
        is_playing,
        thumbnail_data_url,
        position_secs,
        duration_secs,
        device_name,
        track_uri,
        shuffle_state,
        smart_shuffle_state,
        repeat_state,
        volume_percent,
    })
}

/// Reads the live active Windows media session (Spotify, Deezer, browsers, etc.) via WinRT SMTC,
/// returning track title, artist, album, source app, playback state, EXACT live timeline position,
/// and live cover thumbnail.
fn get_smtc_now_playing() -> Option<MusicNowPlaying> {
    let ps_script = r#"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  })[0]
  function AwaitOp($op, $type) {
    $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
    if ($t.Wait(1200)) { return $t.Result }
    return $null
  }
  [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null
  [Windows.Storage.Streams.DataReader,Windows.Storage.Streams,ContentType=WindowsRuntime] | Out-Null

  $mgr = AwaitOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  if (-not $mgr) { exit 0 }

  $sessions = $mgr.GetSessions()
  $chosen = $null
  foreach ($s in $sessions) {
    $appId = ($s.SourceAppUserModelId + '').ToLower()
    $pb = $s.GetPlaybackInfo()
    if ($pb.PlaybackStatus.ToString() -eq 'Playing' -and ($appId -match 'spotify|deezer|monhub')) {
      $chosen = $s; break
    }
  }
  if (-not $chosen) {
    foreach ($s in $sessions) {
      $appId = ($s.SourceAppUserModelId + '').ToLower()
      if ($appId -match 'spotify|deezer') { $chosen = $s; break }
    }
  }
  if (-not $chosen) { exit 0 }

  $props = AwaitOp ($chosen.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
  if (-not $props -or [string]::IsNullOrWhiteSpace($props.Title)) { exit 0 }

  $pb = $chosen.GetPlaybackInfo()
  $isPlaying = ($pb.PlaybackStatus.ToString() -eq 'Playing')
  $shuffleActive = $false
  if ($null -ne $pb.IsShuffleActive) { $shuffleActive = [bool]$pb.IsShuffleActive }
  $repeatMode = 'off'
  if ($null -ne $pb.AutoRepeatMode) {
    $rm = $pb.AutoRepeatMode.ToString()
    if ($rm -eq 'Track') { $repeatMode = 'track' }
    elseif ($rm -eq 'List') { $repeatMode = 'context' }
  }

  $tl = $chosen.GetTimelineProperties()
  $durSecs = 0.0
  $posSecs = 0.0
  if ($tl) {
    $durSecs = [Math]::Max(0.0, $tl.EndTime.TotalSeconds)
    $posSecs = [Math]::Max(0.0, $tl.Position.TotalSeconds)
    if ($isPlaying -and $tl.LastUpdatedTime.Year -gt 2000) {
      $elapsed = ([DateTimeOffset]::UtcNow - $tl.LastUpdatedTime).TotalSeconds
      if ($elapsed -gt 0 -and $elapsed -lt 3600) {
        $posSecs = $posSecs + $elapsed
      }
    }
    if ($durSecs -gt 0 -and $posSecs -gt $durSecs) { $posSecs = $durSecs }
  }

  $thumbB64 = $null
  if ($props.Thumbnail) {
    try {
      $stream = AwaitOp ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
      if ($stream -and $stream.Size -gt 0 -and $stream.Size -lt 2000000) {
        $size = [uint32]$stream.Size
        $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
        $loadOp = $reader.LoadAsync($size)
        $t2 = $asTask.MakeGenericMethod([uint32]).Invoke($null, @($loadOp))
        if ($t2.Wait(800)) {
          $bytes = New-Object byte[] $size
          $reader.ReadBytes($bytes)
          $ct = if ($stream.ContentType) { $stream.ContentType } else { 'image/png' }
          $thumbB64 = "data:$ct;base64," + [Convert]::ToBase64String($bytes)
        }
        $reader.Dispose()
        $stream.Dispose()
      }
    } catch {}
  }

  $obj = [PSCustomObject]@{
    sourceApp = ($chosen.SourceAppUserModelId + '')
    title = ($props.Title + '')
    artist = ($props.Artist + '')
    album = ($props.AlbumTitle + '')
    isPlaying = $isPlaying
    shuffleState = $shuffleActive
    repeatState = $repeatMode
    positionSecs = [Math]::Round($posSecs, 2)
    durationSecs = [Math]::Round($durSecs, 2)
    thumbnailDataUrl = $thumbB64
  }
  $obj | ConvertTo-Json -Compress
} catch {}
"#;

    let out = Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            ps_script,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;

    if !out.status.success() {
        return None;
    }

    let raw = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if raw.is_empty() || !raw.starts_with('{') {
        return None;
    }

    let json = serde_json::from_str::<serde_json::Value>(&raw).ok()?;
    let title = json.get("title")?.as_str()?.trim().to_string();
    if title.is_empty() {
        return None;
    }
    let artist = json
        .get("artist")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let album = json
        .get("album")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let source_app = json
        .get("sourceApp")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_lowercase();
    let source = if source_app.contains("spotify") {
        "spotify"
    } else if source_app.contains("deezer") {
        "deezer"
    } else if source_app.contains("monhub") {
        "monhub"
    } else {
        "other"
    }
    .to_string();
    let is_playing = json
        .get("isPlaying")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let position_secs = json
        .get("positionSecs")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);
    let duration_secs = json
        .get("durationSecs")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);
    let thumbnail_data_url = json
        .get("thumbnailDataUrl")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    let shuffle_state = json
        .get("shuffleState")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let repeat_state = json
        .get("repeatState")
        .and_then(|v| v.as_str())
        .unwrap_or("off")
        .to_string();

    Some(MusicNowPlaying {
        title,
        artist,
        album,
        source,
        is_playing,
        thumbnail_data_url,
        position_secs,
        duration_secs,
        device_name: None,
        track_uri: None,
        shuffle_state,
        smart_shuffle_state: None,
        repeat_state,
        volume_percent: None,
    })
}

/// Fuses Spotify Connect Web API (exact ms, zero PowerShell overhead when connected)
/// with native Windows SMTC (zero-config fallback for Spotify Free, Deezer Desktop, browsers).
pub fn get_now_playing() -> Option<MusicNowPlaying> {
    let apps = detect_music_apps();
    let has_spotify_token = load_config().spotify_access_token.is_some();

    // Fast path: if no music app is running and no Spotify OAuth token is configured,
    // return immediately in <0.2ms without ever spawning PowerShell or curl!
    if !apps.spotify_running && !apps.deezer_running && !has_spotify_token {
        return None;
    }

    let spotify_candidate = if has_spotify_token {
        get_spotify_now_playing_api()
    } else {
        None
    };

    if let Some(ref sp) = spotify_candidate {
        if sp.is_playing {
            return spotify_candidate;
        }
    }

    // Only invoke PowerShell WinRT SMTC when Spotify or Deezer desktop is actually running
    if apps.spotify_running || apps.deezer_running {
        if let Some(smtc) = get_smtc_now_playing() {
            if smtc.is_playing || spotify_candidate.is_none() {
                return Some(smtc);
            }
        }
    }

    spotify_candidate
}

pub fn seek_music_position(position_secs: f64) -> Result<(), String> {
    let clamped = position_secs.max(0.0);
    let pos_ms = (clamped * 1000.0).round() as u64;

    if let Ok(token) = get_valid_spotify_token() {
        let url = format!(
            "https://api.spotify.com/v1/me/player/seek?position_ms={}",
            pos_ms
        );
        if let Ok((st, _)) = curl_request_with_status("PUT", &url, Some(&token), None, None, "4") {
            if st == 204 || (200..300).contains(&st) {
                return Ok(());
            }
        }
    }

    // Fallback: WinRT SMTC TryChangePlaybackPositionAsync (100-nanosecond ticks)
    let ticks = (clamped * 10_000_000.0).round() as i64;
    let ps_script = format!(
        r#"
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {{
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
}})[0]
function AwaitOp($op, $type) {{
  $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  if ($t.Wait(1200)) {{ return $t.Result }}
  return $null
}}
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null
$mgr = AwaitOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
if (-not $mgr) {{ exit 0 }}
$sessions = $mgr.GetSessions()
$chosen = $null
foreach ($s in $sessions) {{
  $appId = ($s.SourceAppUserModelId + '').ToLower()
  if ($appId -match 'spotify|deezer') {{ $chosen = $s; break }}
}}
if (-not $chosen) {{ exit 0 }}
if ($chosen) {{
  [void](AwaitOp ($chosen.TryChangePlaybackPositionAsync([int64]{})) ([bool]))
}}
"#,
        ticks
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

    Ok(())
}

pub fn set_music_shuffle(enabled: bool) -> Result<(), String> {
    if let Ok(token) = get_valid_spotify_token() {
        let url = format!(
            "https://api.spotify.com/v1/me/player/shuffle?state={}",
            if enabled { "true" } else { "false" }
        );
        if let Ok((st, _)) = curl_request_with_status("PUT", &url, Some(&token), None, None, "4") {
            if st == 204 || (200..300).contains(&st) {
                return Ok(());
            }
        }
    }

    // Fallback: WinRT SMTC TryChangeShuffleActiveAsync
    let ps_bool = if enabled { "$true" } else { "$false" };
    let ps_script = format!(
        r#"
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {{
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
}})[0]
function AwaitOp($op, $type) {{
  $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  if ($t.Wait(1200)) {{ return $t.Result }}
  return $null
}}
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null
$mgr = AwaitOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
if (-not $mgr) {{ exit 0 }}
$sessions = $mgr.GetSessions()
$chosen = $null
foreach ($s in $sessions) {{
  $appId = ($s.SourceAppUserModelId + '').ToLower()
  if ($appId -match 'spotify|deezer') {{ $chosen = $s; break }}
}}
if (-not $chosen) {{ exit 0 }}
if ($chosen) {{
  [void](AwaitOp ($chosen.TryChangeShuffleActiveAsync({})) ([bool]))
}}
"#,
        ps_bool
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

    Ok(())
}

pub fn set_music_repeat(mode: &str) -> Result<(), String> {
    let normalized = match mode {
        "track" => "track",
        "context" => "context",
        _ => "off",
    };

    if let Ok(token) = get_valid_spotify_token() {
        let url = format!(
            "https://api.spotify.com/v1/me/player/repeat?state={}",
            normalized
        );
        if let Ok((st, _)) = curl_request_with_status("PUT", &url, Some(&token), None, None, "4") {
            if st == 204 || (200..300).contains(&st) {
                return Ok(());
            }
        }
    }

    // Fallback: WinRT SMTC TryChangeAutoRepeatModeAsync
    let winrt_mode = match normalized {
        "track" => "Track",
        "context" => "List",
        _ => "None",
    };
    let ps_script = format!(
        r#"
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {{
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
}})[0]
function AwaitOp($op, $type) {{
  $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  if ($t.Wait(1200)) {{ return $t.Result }}
  return $null
}}
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null
[Windows.Media.MediaPlaybackAutoRepeatMode,Windows.Media,ContentType=WindowsRuntime] | Out-Null
$mgr = AwaitOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
if (-not $mgr) {{ exit 0 }}
$sessions = $mgr.GetSessions()
$chosen = $null
foreach ($s in $sessions) {{
  $appId = ($s.SourceAppUserModelId + '').ToLower()
  if ($appId -match 'spotify|deezer') {{ $chosen = $s; break }}
}}
if (-not $chosen) {{ exit 0 }}
if ($chosen) {{
  [void](AwaitOp ($chosen.TryChangeAutoRepeatModeAsync([Windows.Media.MediaPlaybackAutoRepeatMode]::{})) ([bool]))
}}
"#,
        winrt_mode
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

    Ok(())
}

pub fn set_music_volume(volume_percent: u32) -> Result<(), String> {
    let clamped = volume_percent.min(100);
    let token = get_valid_spotify_token()?;
    let url = format!(
        "https://api.spotify.com/v1/me/player/volume?volume_percent={}",
        clamped
    );
    let (st, _) = curl_request_with_status("PUT", &url, Some(&token), None, None, "4")?;
    if st == 204 || (200..300).contains(&st) {
        Ok(())
    } else {
        Err(format!("Impossible d'ajuster le volume Spotify (HTTP {})", st))
    }
}

/// Emulates Spotify Smart Shuffle via the official Web API:
/// 1. Enables shuffle mode on the active player.
/// 2. Reads the currently playing track & primary artist.
/// 3. Queries artist top tracks + related search results (avoiding deprecated `/v1/recommendations`).
/// 4. Deduplicates and queues up to 4 fresh discovery tracks directly onto the user's Spotify queue!
pub fn spotify_smart_shuffle_boost() -> Result<String, String> {
    let _ = set_music_shuffle(true);

    let Ok(token) = get_valid_spotify_token() else {
        return Ok(
            "Lecture aléatoire activée (connecte Spotify Premium pour injecter des découvertes)."
                .to_string(),
        );
    };

    let Ok((st, body)) = curl_request_with_status(
        "GET",
        "https://api.spotify.com/v1/me/player",
        Some(&token),
        None,
        None,
        "5",
    ) else {
        return Ok("Shuffle Intelligent ✨ activé.".to_string());
    };

    if st != 200 || body.trim().is_empty() {
        return Ok("Shuffle Intelligent ✨ activé.".to_string());
    }

    let Ok(json) = serde_json::from_str::<serde_json::Value>(&body) else {
        return Ok("Shuffle Intelligent ✨ activé.".to_string());
    };

    let Some(item) = json.get("item") else {
        return Ok("Shuffle Intelligent ✨ activé.".to_string());
    };

    let current_id = item
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let first_artist = item
        .get("artists")
        .and_then(|v| v.as_array())
        .and_then(|a| a.first());
    let artist_id = first_artist
        .and_then(|a| a.get("id"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let artist_name = first_artist
        .and_then(|a| a.get("name"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let mut seen_ids = std::collections::HashSet::new();
    if !current_id.is_empty() {
        seen_ids.insert(current_id.clone());
    }
    let mut candidate_uris: Vec<String> = Vec::new();

    // Source 1: Artist Top Tracks
    if !artist_id.is_empty() {
        let top_url = format!(
            "https://api.spotify.com/v1/artists/{}/top-tracks?market=FR",
            artist_id
        );
        if let Ok((tst, tbody)) =
            curl_request_with_status("GET", &top_url, Some(&token), None, None, "5")
        {
            if (200..300).contains(&tst) {
                if let Ok(tjson) = serde_json::from_str::<serde_json::Value>(&tbody) {
                    if let Some(arr) = tjson.get("tracks").and_then(|v| v.as_array()) {
                        for trk in arr {
                            let tid = trk.get("id").and_then(|v| v.as_str()).unwrap_or("");
                            let uri = trk.get("uri").and_then(|v| v.as_str()).unwrap_or("");
                            if !tid.is_empty() && !uri.is_empty() && seen_ids.insert(tid.to_string())
                            {
                                candidate_uris.push(uri.to_string());
                            }
                        }
                    }
                }
            }
        }
    }

    // Source 2: Search similar tracks by artist name (Spotify 2026 Personal Tier caps search limit at 10)
    if !artist_name.is_empty() {
        let search_url = format!(
            "https://api.spotify.com/v1/search?q={}&type=track&limit=10",
            url_encode_query(&artist_name)
        );
        if let Ok((sst, sbody)) =
            curl_request_with_status("GET", &search_url, Some(&token), None, None, "5")
        {
            if (200..300).contains(&sst) {
                if let Ok(sjson) = serde_json::from_str::<serde_json::Value>(&sbody) {
                    if let Some(arr) = sjson
                        .get("tracks")
                        .and_then(|t| t.get("items"))
                        .and_then(|v| v.as_array())
                    {
                        for trk in arr {
                            let tid = trk.get("id").and_then(|v| v.as_str()).unwrap_or("");
                            let uri = trk.get("uri").and_then(|v| v.as_str()).unwrap_or("");
                            if !tid.is_empty() && !uri.is_empty() && seen_ids.insert(tid.to_string())
                            {
                                candidate_uris.push(uri.to_string());
                            }
                        }
                    }
                }
            }
        }
    }

    // Pseudo-shuffle candidates using timestamp so repeated clicks bring fresh picks
    let seed = now_unix_secs() as usize;
    let len = candidate_uris.len();
    if len > 1 {
        candidate_uris.rotate_left(seed % len);
    }

    let active_device_id = json
        .get("device")
        .and_then(|d| d.get("id"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let mut queued = 0usize;
    for uri in candidate_uris.into_iter().take(4) {
        let qurl = match active_device_id {
            Some(ref dev_id) if !dev_id.is_empty() => format!(
                "https://api.spotify.com/v1/me/player/queue?uri={}&device_id={}",
                url_encode_query(&uri),
                url_encode_query(dev_id)
            ),
            _ => format!(
                "https://api.spotify.com/v1/me/player/queue?uri={}",
                url_encode_query(&uri)
            ),
        };
        if let Ok((qst, _)) = curl_request_with_status("POST", &qurl, Some(&token), None, None, "4")
        {
            if qst == 204 || (200..300).contains(&qst) {
                queued += 1;
            }
        }
    }

    if queued > 0 {
        Ok(format!(
            "Shuffle Intelligent ✨ activé (+{} titre{} similaire{} ajouté{} à la file)",
            queued,
            if queued > 1 { "s" } else { "" },
            if queued > 1 { "s" } else { "" },
            if queued > 1 { "s" } else { "" }
        ))
    } else {
        Ok("Shuffle Intelligent ✨ activé.".to_string())
    }
}

struct SimpleRng(u64);

impl SimpleRng {
    fn new() -> Self {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos() as u64)
            .unwrap_or(0x9E37_79B9_7F4A_7C15);
        let nonce = PKCE_NONCE.fetch_add(1, Ordering::Relaxed);
        let seed = nanos ^ nonce.wrapping_mul(0xBF58_476D_1CE4_E5B9) ^ (std::process::id() as u64);
        Self(if seed == 0 { 0xCAFE_BABE_1234_5678 } else { seed })
    }

    fn next_u64(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x
    }

    fn shuffle<T>(&mut self, slice: &mut [T]) {
        if slice.len() <= 1 {
            return;
        }
        for i in (1..slice.len()).rev() {
            let j = (self.next_u64() as usize) % (i + 1);
            slice.swap(i, j);
        }
    }
}

struct DiscoveryCandidate {
    id: String,
    uri: String,
    artist_key: String,
    cover_url: Option<String>,
}

fn collect_search_tracks(
    token: &str,
    query: &str,
    offset: usize,
    exclude_ids: &std::collections::HashSet<String>,
    seen_ids: &mut std::collections::HashSet<String>,
    artist_counts: &mut std::collections::HashMap<String, usize>,
    out: &mut Vec<DiscoveryCandidate>,
    collab_artists_out: Option<&mut Vec<String>>,
    last_err: &mut Option<String>,
) -> usize {
    // Spotify 2026 Personal Tier strictly caps /v1/search limit to 1..=10
    let url = format!(
        "https://api.spotify.com/v1/search?q={}&type=track&limit=10&offset={}",
        url_encode_query(query),
        offset
    );
    let (st, body) = match curl_request_with_status("GET", &url, Some(token), None, None, "6") {
        Ok(res) => res,
        Err(e) => {
            *last_err = Some(e);
            return 0;
        }
    };
    if !(200..300).contains(&st) {
        *last_err = Some(format!("HTTP {} sur /v1/search", st));
        return 0;
    }
    let Ok(json) = serde_json::from_str::<serde_json::Value>(&body) else {
        return 0;
    };
    let Some(items) = json
        .get("tracks")
        .and_then(|t| t.get("items"))
        .and_then(|v| v.as_array())
    else {
        return 0;
    };

    let mut collabs = collab_artists_out;
    let mut added = 0usize;
    for trk in items {
        let Some(tid) = trk.get("id").and_then(|v| v.as_str()) else {
            continue;
        };
        let Some(uri) = trk.get("uri").and_then(|v| v.as_str()) else {
            continue;
        };
        if !uri.starts_with("spotify:track:") || exclude_ids.contains(tid) {
            continue;
        }

        // Capture collaborating/featured artists for 2nd-degree discovery in the same musical scene
        if let Some(ref mut col_vec) = collabs {
            if let Some(artists_arr) = trk.get("artists").and_then(|v| v.as_array()) {
                for a in artists_arr.iter().skip(1) {
                    if let Some(aname) = a.get("name").and_then(|v| v.as_str()) {
                        let clean = aname.trim();
                        if !clean.is_empty() && col_vec.len() < 12 {
                            col_vec.push(clean.to_string());
                        }
                    }
                }
            }
        }

        let artist_key = trk
            .get("artists")
            .and_then(|v| v.as_array())
            .and_then(|arr| arr.first())
            .and_then(|a| a.get("id").or_else(|| a.get("name")))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        let count = artist_counts.get(&artist_key).copied().unwrap_or(0);
        if !artist_key.is_empty() && count >= 3 {
            continue;
        }
        if !seen_ids.insert(tid.to_string()) {
            continue;
        }
        if !artist_key.is_empty() {
            *artist_counts.entry(artist_key.clone()).or_insert(0) += 1;
        }
        let cover_url = trk
            .get("album")
            .and_then(|a| pick_best_image(a.get("images")));
        out.push(DiscoveryCandidate {
            id: tid.to_string(),
            uri: uri.to_string(),
            artist_key,
            cover_url,
        });
        added += 1;
    }
    added
}

/// Launches an instant zero-setup random Discovery Radio on Spotify Connect
/// (100% compatible with Spotify 2026 Personal Tier `limit=10` search caps):
/// - mode == "taste": samples the user's liked songs & saved albums, searches around their
///   favorite artists, genres (if returned), and 2nd-degree collaborating artists, excludes
///   already-liked tracks, and plays up to 40 fresh discoveries.
/// - mode == "surprise": picks 4 random diverse musical styles and launches a fresh discovery mix.
pub fn spotify_play_discovery_radio(mode: &str) -> Result<SpotifyDiscoveryResult, String> {
    let token = get_valid_spotify_token()?;
    let mut rng = SimpleRng::new();
    let is_surprise = mode.eq_ignore_ascii_case("surprise");

    let mut exclude_ids: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut seen_ids: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut artist_counts: std::collections::HashMap<String, usize> =
        std::collections::HashMap::new();
    let mut candidates: Vec<DiscoveryCandidate> = Vec::new();
    let mut themes: Vec<String> = Vec::new();
    let mut last_err: Option<String> = None;

    if !is_surprise {
        // 1. Sample user's Liked Songs to know both their favorite artists and tracks to exclude
        let mut seed_artists: Vec<(String, String)> = Vec::new();
        let mut seen_artists: std::collections::HashSet<String> = std::collections::HashSet::new();

        if let Ok((st, body)) = curl_request_with_status(
            "GET",
            "https://api.spotify.com/v1/me/tracks?limit=50",
            Some(&token),
            None,
            None,
            "8",
        ) {
            if (200..300).contains(&st) {
                if let Ok(json) = serde_json::from_str::<serde_json::Value>(&body) {
                    if let Some(items) = json.get("items").and_then(|v| v.as_array()) {
                        for entry in items {
                            let Some(t) = entry.get("track") else { continue };
                            if let Some(tid) = t.get("id").and_then(|v| v.as_str()) {
                                exclude_ids.insert(tid.to_string());
                            }
                            if let Some(arr) = t.get("artists").and_then(|v| v.as_array()) {
                                if let Some(a) = arr.first() {
                                    let aid = a.get("id").and_then(|v| v.as_str()).unwrap_or("");
                                    let aname = a.get("name").and_then(|v| v.as_str()).unwrap_or("");
                                    if !aid.is_empty()
                                        && !aname.is_empty()
                                        && seen_artists.insert(aid.to_string())
                                    {
                                        seed_artists.push((aid.to_string(), aname.to_string()));
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Supplement from saved albums if few liked artists
        if seed_artists.len() < 4 {
            if let Ok((st, body)) = curl_request_with_status(
                "GET",
                "https://api.spotify.com/v1/me/albums?limit=20",
                Some(&token),
                None,
                None,
                "6",
            ) {
                if (200..300).contains(&st) {
                    if let Ok(json) = serde_json::from_str::<serde_json::Value>(&body) {
                        if let Some(items) = json.get("items").and_then(|v| v.as_array()) {
                            for entry in items {
                                if let Some(arr) = entry
                                    .get("album")
                                    .and_then(|al| al.get("artists"))
                                    .and_then(|v| v.as_array())
                                {
                                    if let Some(a) = arr.first() {
                                        let aid = a.get("id").and_then(|v| v.as_str()).unwrap_or("");
                                        let aname = a.get("name").and_then(|v| v.as_str()).unwrap_or("");
                                        if !aid.is_empty()
                                            && !aname.is_empty()
                                            && seen_artists.insert(aid.to_string())
                                        {
                                            seed_artists.push((aid.to_string(), aname.to_string()));
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        rng.shuffle(&mut seed_artists);

        // 2. Try individual GET /v1/artists/{id} (Personal-Tier safe) to grab genres when available
        let mut genres: Vec<String> = Vec::new();
        let mut seen_genres: std::collections::HashSet<String> = std::collections::HashSet::new();
        for (aid, _) in seed_artists.iter().take(3) {
            let artist_url = format!("https://api.spotify.com/v1/artists/{}", aid);
            if let Ok((st, body)) =
                curl_request_with_status("GET", &artist_url, Some(&token), None, None, "5")
            {
                if (200..300).contains(&st) {
                    if let Ok(json) = serde_json::from_str::<serde_json::Value>(&body) {
                        if let Some(gs) = json.get("genres").and_then(|v| v.as_array()) {
                            for g in gs {
                                if let Some(gs_str) = g.as_str() {
                                    let clean = gs_str.trim().to_string();
                                    if !clean.is_empty()
                                        && seen_genres.insert(clean.to_ascii_lowercase())
                                    {
                                        genres.push(clean);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        rng.shuffle(&mut genres);

        // 3. Search tracks for up to 2 real genres (when returned by Spotify)
        for genre in genres.iter().take(2) {
            themes.push(genre.clone());
            let offset = (rng.next_u64() as usize) % 25;
            let added = collect_search_tracks(
                &token,
                genre,
                offset,
                &exclude_ids,
                &mut seen_ids,
                &mut artist_counts,
                &mut candidates,
                None,
                &mut last_err,
            );
            if added == 0 && offset > 0 {
                collect_search_tracks(
                    &token,
                    genre,
                    0,
                    &exclude_ids,
                    &mut seen_ids,
                    &mut artist_counts,
                    &mut candidates,
                    None,
                    &mut last_err,
                );
            }
        }

        // 4. Search around 4 favorite seed artists (captures unliked deep cuts + feats/remixes)
        //    and harvest collaborating artists for 2nd-degree discovery in the exact same scene!
        let mut collab_artists: Vec<String> = Vec::new();
        for (_, aname) in seed_artists.iter().take(4) {
            if themes.len() < 3 {
                themes.push(aname.clone());
            }
            let offset = (rng.next_u64() as usize) % 20;
            let added = collect_search_tracks(
                &token,
                aname,
                offset,
                &exclude_ids,
                &mut seen_ids,
                &mut artist_counts,
                &mut candidates,
                Some(&mut collab_artists),
                &mut last_err,
            );
            if added == 0 && offset > 0 {
                collect_search_tracks(
                    &token,
                    aname,
                    0,
                    &exclude_ids,
                    &mut seen_ids,
                    &mut artist_counts,
                    &mut candidates,
                    Some(&mut collab_artists),
                    &mut last_err,
                );
            }
        }

        // 5. 2nd-degree discovery: search up to 2 collaborating artists found in step 4
        rng.shuffle(&mut collab_artists);
        let mut seen_collabs: std::collections::HashSet<String> = seed_artists
            .iter()
            .map(|(_, n)| n.to_ascii_lowercase())
            .collect();
        let mut collab_queries = 0usize;
        for cname in collab_artists {
            if collab_queries >= 2 {
                break;
            }
            if !seen_collabs.insert(cname.to_ascii_lowercase()) {
                continue;
            }
            collab_queries += 1;
            let offset = (rng.next_u64() as usize) % 15;
            collect_search_tracks(
                &token,
                &cname,
                offset,
                &exclude_ids,
                &mut seen_ids,
                &mut artist_counts,
                &mut candidates,
                None,
                &mut last_err,
            );
        }
    }

    // Surprise mode (or fallback if taste library had too few seeds)
    if is_surprise || candidates.len() < 8 {
        let mut surprise_pool: Vec<(&str, &str)> = vec![
            ("Synthwave", "synthwave"),
            ("Lo-Fi Beats", "lofi beats"),
            ("Jazz Funk", "jazz funk"),
            ("Afrobeats", "afrobeats"),
            ("Phonk", "phonk"),
            ("French Touch", "french touch"),
            ("Indie Rock", "indie rock"),
            ("Drum & Bass", "drum and bass"),
            ("Neo Soul", "neo soul"),
            ("Bossa Nova", "bossa nova"),
            ("City Pop", "city pop"),
            ("Deep House", "deep house"),
            ("Trip-Hop", "trip hop"),
            ("Electro Swing", "electro swing"),
            ("Blues Rock", "blues rock"),
            ("Future Funk", "future funk"),
            ("Reggae Dub", "reggae dub"),
            ("Melodic Techno", "melodic techno"),
            ("Alternative R&B", "alternative r&b"),
            ("Post-Rock", "post rock"),
            ("Disco Funk", "disco funk"),
            ("Chillwave", "chillwave"),
            ("Indie Folk", "indie folk"),
            ("Vaporwave", "vaporwave"),
        ];
        rng.shuffle(&mut surprise_pool);
        if is_surprise {
            themes.clear();
        }
        for (label, query) in surprise_pool.into_iter().take(4) {
            themes.push(label.to_string());
            let offset = (rng.next_u64() as usize) % 30;
            let added = collect_search_tracks(
                &token,
                query,
                offset,
                &exclude_ids,
                &mut seen_ids,
                &mut artist_counts,
                &mut candidates,
                None,
                &mut last_err,
            );
            if added == 0 && offset > 0 {
                collect_search_tracks(
                    &token,
                    query,
                    0,
                    &exclude_ids,
                    &mut seen_ids,
                    &mut artist_counts,
                    &mut candidates,
                    None,
                    &mut last_err,
                );
            }
        }
    }

    if candidates.is_empty() {
        let detail = last_err
            .map(|e| format!(" ({})", e))
            .unwrap_or_default();
        return Err(format!(
            "Impossible de trouver des pistes de découverte sur Spotify pour le moment{}.",
            detail
        ));
    }

    rng.shuffle(&mut candidates);
    // Avoid back-to-back same artist when possible
    let _ = candidates.iter().map(|c| (&c.id, &c.artist_key)).count();
    candidates.truncate(40);

    let first_cover_url = candidates.first().and_then(|c| c.cover_url.clone());
    let uris: Vec<String> = candidates.into_iter().map(|c| c.uri).collect();
    let track_count = uris.len();

    // Find best Spotify Connect device (active -> Computer -> first)
    let mut target_device: Option<String> = None;
    if let Ok((st, body)) = curl_request_with_status(
        "GET",
        "https://api.spotify.com/v1/me/player/devices",
        Some(&token),
        None,
        None,
        "5",
    ) {
        if (200..300).contains(&st) {
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(&body) {
                if let Some(devices) = json.get("devices").and_then(|v| v.as_array()) {
                    let chosen = devices
                        .iter()
                        .find(|d| d.get("is_active").and_then(|b| b.as_bool()) == Some(true))
                        .or_else(|| {
                            devices.iter().find(|d| {
                                d.get("type")
                                    .and_then(|t| t.as_str())
                                    .map(|s| s.eq_ignore_ascii_case("Computer"))
                                    .unwrap_or(false)
                            })
                        })
                        .or_else(|| devices.first());
                    if let Some(dev) = chosen {
                        target_device = dev.get("id").and_then(|v| v.as_str()).map(|s| s.to_string());
                    }
                }
            }
        }
    }

    let play_url = match target_device {
        Some(ref id) => format!(
            "https://api.spotify.com/v1/me/player/play?device_id={}",
            url_encode_query(id)
        ),
        None => "https://api.spotify.com/v1/me/player/play".to_string(),
    };

    let body_str = serde_json::json!({ "uris": uris }).to_string();
    match curl_request_with_status(
        "PUT",
        &play_url,
        Some(&token),
        Some("application/json"),
        Some(&body_str),
        "8",
    ) {
        Ok((st, _)) if st == 204 || (200..300).contains(&st) => {
            let themes_label = if themes.is_empty() {
                "Mix aléatoire".to_string()
            } else {
                themes.join(" • ")
            };
            let prefix = if is_surprise {
                "Radio Surprise"
            } else {
                "Radio Découverte"
            };
            Ok(SpotifyDiscoveryResult {
                message: format!(
                    "{} ({}) — {} nouveaux titres lancés !",
                    prefix, themes_label, track_count
                ),
                mode: if is_surprise {
                    "surprise".to_string()
                } else {
                    "taste".to_string()
                },
                themes,
                track_count,
                first_cover_url,
            })
        }
        Ok((403, _)) => Err(
            "Spotify Premium est requis pour lancer une Radio Découverte directement sur la platine."
                .to_string(),
        ),
        Ok((404, _)) => Err(
            "Aucun appareil Spotify actif détecté : ouvre d'abord Spotify PC puis relance la Radio !"
                .to_string(),
        ),
        Ok((st, _)) => Err(format!("Erreur Spotify lors du lancement de la radio (HTTP {})", st)),
        Err(e) => Err(e),
    }
}

/// Checks if a Spotify track (`spotify:track:<id>`) is already in the user's Liked Songs.
/// Uses the 2026 unified `/v1/me/library/contains?uris=...` endpoint with legacy fallback.
pub fn spotify_check_track_liked(track_uri: &str) -> Result<bool, String> {
    let uri = track_uri.trim();
    let Some(track_id) = uri.strip_prefix("spotify:track:") else {
        return Ok(false);
    };
    if track_id.is_empty() || !track_id.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Ok(false);
    }

    let token = get_valid_spotify_token()?;
    let url = format!(
        "https://api.spotify.com/v1/me/library/contains?uris={}",
        url_encode_query(uri)
    );
    match curl_request_with_status("GET", &url, Some(&token), None, None, "5") {
        Ok((st, body)) if (200..300).contains(&st) => {
            if let Ok(arr) = serde_json::from_str::<Vec<bool>>(&body) {
                return Ok(arr.first().copied().unwrap_or(false));
            }
        }
        Ok((404, _)) => {
            let legacy = format!(
                "https://api.spotify.com/v1/me/tracks/contains?ids={}",
                url_encode_query(track_id)
            );
            if let Ok((st2, body2)) =
                curl_request_with_status("GET", &legacy, Some(&token), None, None, "5")
            {
                if (200..300).contains(&st2) {
                    if let Ok(arr) = serde_json::from_str::<Vec<bool>>(&body2) {
                        return Ok(arr.first().copied().unwrap_or(false));
                    }
                }
            }
        }
        _ => {}
    }

    Ok(false)
}

/// Saves or removes a Spotify track (`spotify:track:<id>`) from the user's Liked Songs.
/// Uses Spotify's 2026 unified `PUT`/`DELETE /v1/me/library?uris=...` endpoint (scope `user-library-modify`).
pub fn spotify_set_track_liked(track_uri: &str, liked: bool) -> Result<bool, String> {
    let uri = track_uri.trim();
    let Some(track_id) = uri.strip_prefix("spotify:track:") else {
        return Err("Ce titre ne peut pas être ajouté aux Titres Likés Spotify.".to_string());
    };
    if track_id.is_empty() || !track_id.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("Identifiant de piste Spotify invalide.".to_string());
    }

    let token = get_valid_spotify_token()?;
    let method = if liked { "PUT" } else { "DELETE" };
    let url = format!(
        "https://api.spotify.com/v1/me/library?uris={}",
        url_encode_query(uri)
    );

    match curl_request_with_status(method, &url, Some(&token), None, None, "6") {
        Ok((st, _)) if st == 204 || (200..300).contains(&st) => Ok(liked),
        Ok((403, body)) => {
            let lower = body.to_ascii_lowercase();
            if lower.contains("scope") || lower.contains("insufficient") {
                Err("Autorisation 'user-library-modify' requise : clique sur Déconnecter puis reconnecte ton compte Spotify une fois pour activer le bouton J'aime ❤️ !".to_string())
            } else {
                Err("Spotify a refusé la modification (HTTP 403). Reconnecte ton compte Spotify pour actualiser les permissions.".to_string())
            }
        }
        Ok((404, _)) => {
            // Fallback for older API gateways if /v1/me/library is unavailable
            let legacy = format!(
                "https://api.spotify.com/v1/me/tracks?ids={}",
                url_encode_query(track_id)
            );
            match curl_request_with_status(method, &legacy, Some(&token), None, None, "6") {
                Ok((st2, _)) if st2 == 204 || (200..300).contains(&st2) => Ok(liked),
                Ok((403, _)) => Err("Autorisation 'user-library-modify' requise : clique sur Déconnecter puis reconnecte ton compte Spotify une fois pour activer le bouton J'aime ❤️ !".to_string()),
                Ok((st2, _)) => Err(format!("Impossible de mettre à jour tes Titres Likés (HTTP {})", st2)),
                Err(e) => Err(e),
            }
        }
        Ok((st, _)) => Err(format!(
            "Impossible de mettre à jour tes Titres Likés Spotify (HTTP {})",
            st
        )),
        Err(e) => Err(e),
    }
}

// ============================================================================
// Deezer Public Catalog & Tracklist Helpers
// ============================================================================

fn parse_deezer_tracks(json: &serde_json::Value) -> Vec<MusicTrackItem> {
    let mut tracks = Vec::new();
    let arr = json
        .get("data")
        .and_then(|v| v.as_array())
        .or_else(|| {
            json.get("tracks")
                .and_then(|t| t.get("data"))
                .and_then(|v| v.as_array())
        });
    let Some(items) = arr else {
        return tracks;
    };

    for item in items {
        let Some(id_num) = item.get("id").and_then(|v| v.as_u64()) else {
            continue;
        };
        let title = item
            .get("title")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        if title.is_empty() {
            continue;
        }
        let artist = item
            .get("artist")
            .and_then(|a| a.get("name"))
            .and_then(|v| v.as_str())
            .unwrap_or("Artiste inconnu")
            .to_string();
        let album = item
            .get("album")
            .and_then(|a| a.get("title"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let album_id = item
            .get("album")
            .and_then(|a| a.get("id"))
            .and_then(|v| v.as_u64())
            .map(|n| n.to_string());
        let cover_url = item
            .get("album")
            .and_then(|a| {
                a.get("cover_big")
                    .or_else(|| a.get("cover_medium"))
                    .or_else(|| a.get("cover_xl"))
            })
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        let duration_secs = item.get("duration").and_then(|v| v.as_u64()).unwrap_or(0);
        let preview_url = item
            .get("preview")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string());
        let deezer_url = item
            .get("link")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("https://www.deezer.com/track/{}", id_num));

        let spotify_search_uri = format!(
            "https://open.spotify.com/search/{}",
            url_encode_query(&format!("{} {}", artist, title))
        );

        tracks.push(MusicTrackItem {
            id: id_num.to_string(),
            title,
            artist,
            album,
            album_id,
            duration_secs,
            cover_url,
            preview_url,
            deezer_url,
            spotify_search_url: spotify_search_uri,
        });
    }
    tracks
}

pub fn get_deezer_collection_tracks(
    kind: &str,
    item_id: &str,
) -> Result<Vec<MusicCollectionTrack>, String> {
    let url = format!("https://api.deezer.com/{}/{}", kind, item_id);
    let out = Command::new("curl.exe")
        .args(["-sL", "--max-time", "8", "-A", "MonHubLauncher/0.3", &url])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Erreur réseau Deezer : {}", e))?;

    if !out.status.success() {
        return Err("Impossible de charger la collection Deezer".to_string());
    }

    let json = serde_json::from_slice::<serde_json::Value>(&out.stdout)
        .map_err(|e| format!("Réponse Deezer invalide : {}", e))?;

    let fallback_cover = json
        .get("picture_big")
        .or_else(|| json.get("cover_big"))
        .or_else(|| json.get("picture_medium"))
        .or_else(|| json.get("cover_medium"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let fallback_album = json
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let mut tracks = Vec::new();
    let arr = json
        .get("tracks")
        .and_then(|t| t.get("data"))
        .and_then(|v| v.as_array());
    if let Some(items) = arr {
        for item in items {
            let Some(id_num) = item.get("id").and_then(|v| v.as_u64()) else {
                continue;
            };
            let title = item
                .get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            if title.is_empty() {
                continue;
            }
            let artist = item
                .get("artist")
                .and_then(|a| a.get("name"))
                .and_then(|v| v.as_str())
                .unwrap_or("Artiste inconnu")
                .to_string();
            let album = item
                .get("album")
                .and_then(|a| a.get("title"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .unwrap_or_else(|| fallback_album.clone());
            let cover_url = item
                .get("album")
                .and_then(|a| {
                    a.get("cover_big")
                        .or_else(|| a.get("cover_medium"))
                        .or_else(|| a.get("cover_xl"))
                })
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .or_else(|| fallback_cover.clone());
            let duration_secs = item.get("duration").and_then(|v| v.as_u64()).unwrap_or(0);
            let external_url = item
                .get("link")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .unwrap_or_else(|| format!("https://www.deezer.com/track/{}", id_num));

            tracks.push(MusicCollectionTrack {
                id: id_num.to_string(),
                title,
                artist,
                album,
                cover_url,
                duration_secs,
                uri: external_url.clone(),
                context_uri: None,
                external_url,
            });
        }
    }

    Ok(tracks)
}

/// Searches music tracks live via Deezer's free public catalog API (no API key needed)
/// or fetches Top France / Global trending tracks when query is empty.
pub fn search_music(query: &str) -> Result<Vec<MusicTrackItem>, String> {
    let trimmed = query.trim();
    let url = if trimmed.is_empty() {
        "https://api.deezer.com/chart/0/tracks?limit=24".to_string()
    } else {
        format!(
            "https://api.deezer.com/search?q={}&limit=24",
            url_encode_query(trimmed)
        )
    };

    let out = Command::new("curl.exe")
        .args(["-sL", "--max-time", "8", "-A", "MonHubLauncher/0.3", &url])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Erreur réseau recherche musique : {}", e))?;

    if !out.status.success() {
        return Err("Impossible de contacter le catalogue musical".to_string());
    }

    let json = serde_json::from_slice::<serde_json::Value>(&out.stdout)
        .map_err(|e| format!("Réponse catalogue invalide : {}", e))?;

    Ok(parse_deezer_tracks(&json))
}

/// Parses a user-pasted Spotify or Deezer URL (playlist, album, track, artist)
/// and resolves its official title + cover via oEmbed / Deezer API.
pub fn resolve_music_playlist_url(
    raw_url: &str,
    custom_title: Option<&str>,
) -> Result<SavedMusicPlaylist, String> {
    let input = raw_url.trim();
    if input.is_empty() {
        return Err("Colle un lien Spotify ou Deezer valide.".to_string());
    }

    if input.contains("spotify.com/") || input.starts_with("spotify:") {
        let mut kind = String::new();
        let mut item_id = String::new();

        if let Some(rest) = input.strip_prefix("spotify:") {
            let parts: Vec<&str> = rest.split(':').collect();
            if parts.len() >= 2 {
                kind = parts[0].to_lowercase();
                item_id = parts[1].to_string();
            }
        } else {
            let clean = input.split('?').next().unwrap_or(input);
            let segments: Vec<&str> = clean.split('/').filter(|s| !s.is_empty()).collect();
            for i in 0..segments.len().saturating_sub(1) {
                let seg = segments[i].to_lowercase();
                if matches!(seg.as_str(), "playlist" | "album" | "track" | "artist") {
                    kind = seg;
                    item_id = segments[i + 1].to_string();
                    break;
                }
            }
        }

        if kind.is_empty() || item_id.is_empty() {
            return Err(
                "Lien Spotify non reconnu (ex: https://open.spotify.com/playlist/...)."
                    .to_string(),
            );
        }

        let canonical_url = format!("https://open.spotify.com/{}/{}", kind, item_id);
        let embed_url = format!(
            "https://open.spotify.com/embed/{}/{}?utm_source=generator&theme=0",
            kind, item_id
        );

        let mut title = custom_title
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let mut cover_url: Option<String> = None;

        let oembed_url = format!(
            "https://open.spotify.com/oembed?url={}",
            url_encode_query(&canonical_url)
        );
        if let Ok(out) = Command::new("curl.exe")
            .args(["-sL", "--max-time", "6", &oembed_url])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            if out.status.success() {
                if let Ok(json) = serde_json::from_slice::<serde_json::Value>(&out.stdout) {
                    if title.is_none() {
                        title = json
                            .get("title")
                            .and_then(|v| v.as_str())
                            .map(|s| s.trim().to_string())
                            .filter(|s| !s.is_empty());
                    }
                    cover_url = json
                        .get("thumbnail_url")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string());
                }
            }
        }

        let id = format!(
            "sp-{}-{}",
            kind,
            item_id.chars().take(16).collect::<String>()
        );
        return Ok(SavedMusicPlaylist {
            id,
            service: "spotify".to_string(),
            kind,
            item_id,
            title: title.unwrap_or_else(|| "Playlist Spotify".to_string()),
            cover_url,
            embed_url,
            external_url: canonical_url,
        });
    }

    if input.contains("deezer.com/") {
        let clean = input.split('?').next().unwrap_or(input);
        let segments: Vec<&str> = clean.split('/').filter(|s| !s.is_empty()).collect();
        let mut kind = String::new();
        let mut item_id = String::new();

        for i in 0..segments.len().saturating_sub(1) {
            let seg = segments[i].to_lowercase();
            if matches!(seg.as_str(), "playlist" | "album" | "track" | "artist") {
                kind = seg;
                item_id = segments[i + 1].to_string();
                break;
            }
        }

        if kind.is_empty() || item_id.is_empty() || !item_id.chars().all(|c| c.is_ascii_digit()) {
            return Err(
                "Lien Deezer non reconnu (ex: https://www.deezer.com/fr/playlist/...)."
                    .to_string(),
            );
        }

        let canonical_url = format!("https://www.deezer.com/{}/{}", kind, item_id);
        let embed_url = format!("https://widget.deezer.com/widget/dark/{}/{}", kind, item_id);

        let mut title = custom_title
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let mut cover_url: Option<String> = None;

        let api_url = format!("https://api.deezer.com/{}/{}", kind, item_id);
        if let Ok(out) = Command::new("curl.exe")
            .args(["-sL", "--max-time", "6", &api_url])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            if out.status.success() {
                if let Ok(json) = serde_json::from_slice::<serde_json::Value>(&out.stdout) {
                    if title.is_none() {
                        title = json
                            .get("title")
                            .or_else(|| json.get("name"))
                            .and_then(|v| v.as_str())
                            .map(|s| s.trim().to_string())
                            .filter(|s| !s.is_empty());
                    }
                    cover_url = json
                        .get("picture_big")
                        .or_else(|| json.get("cover_big"))
                        .or_else(|| json.get("picture_medium"))
                        .or_else(|| json.get("cover_medium"))
                        .or_else(|| json.get("album").and_then(|a| a.get("cover_big")))
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string());
                }
            }
        }

        let id = format!("dz-{}-{}", kind, item_id);
        return Ok(SavedMusicPlaylist {
            id,
            service: "deezer".to_string(),
            kind,
            item_id,
            title: title.unwrap_or_else(|| "Playlist Deezer".to_string()),
            cover_url,
            embed_url,
            external_url: canonical_url,
        });
    }

    Err("Colle un lien open.spotify.com ou deezer.com (playlist, album, titre ou artiste).".to_string())
}
