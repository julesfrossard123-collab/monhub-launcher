use crate::cloud;
use crate::config;
use crate::games;
use crate::models::{
    GameEntry, MovieEntry, RemotePairingInfo, RemoteServerConfig, UninstalledGame,
    VideoWatchProgress,
};
use crate::movies;
use crate::player;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{IpAddr, Ipv4Addr, TcpListener, TcpStream, UdpSocket};
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const CREATE_NO_WINDOW: u32 = 0x08000000;
const HLS_IDLE_TIMEOUT_SECS: u64 = 90;
const MAX_HLS_SESSIONS: usize = 2;

#[link(name = "bcrypt")]
extern "system" {
    fn BCryptGenRandom(
        h_algorithm: *mut core::ffi::c_void,
        pb_buffer: *mut u8,
        cb_buffer: u32,
        dw_flags: u32,
    ) -> i32;
}

struct ServerHandle {
    stop_flag: Arc<AtomicBool>,
    port: u16,
}

struct HlsSession {
    id: String,
    media_id: String,
    dir: PathBuf,
    child: Option<Child>,
    last_access: Instant,
}

struct CatalogCache {
    entries: Vec<MovieEntry>,
    by_id: HashMap<String, MovieEntry>,
    loaded: bool,
}

struct GamesCatalogCache {
    installed: Vec<GameEntry>,
    by_id: HashMap<String, GameEntry>,
    loaded: bool,
    uninstalled: Vec<UninstalledGame>,
    uninstalled_loaded: bool,
}

static SERVER_HANDLE: OnceLock<Mutex<Option<ServerHandle>>> = OnceLock::new();
static HLS_SESSIONS: OnceLock<Mutex<HashMap<String, HlsSession>>> = OnceLock::new();
static CATALOG: OnceLock<Mutex<CatalogCache>> = OnceLock::new();
static GAMES_CATALOG: OnceLock<Mutex<GamesCatalogCache>> = OnceLock::new();
static HW_ENCODER: OnceLock<String> = OnceLock::new();
static REAPER_STARTED: OnceLock<()> = OnceLock::new();
static THUMB_JOBS: AtomicUsize = AtomicUsize::new(0);
const MAX_CONCURRENT_THUMB_JOBS: usize = 3;

/// Caps simultaneous FFmpeg thumbnail extractions: a mobile grid can request dozens of thumbnails at once.
struct ThumbSlot;

impl ThumbSlot {
    fn acquire() -> ThumbSlot {
        loop {
            let cur = THUMB_JOBS.load(Ordering::SeqCst);
            if cur < MAX_CONCURRENT_THUMB_JOBS
                && THUMB_JOBS
                    .compare_exchange(cur, cur + 1, Ordering::SeqCst, Ordering::SeqCst)
                    .is_ok()
            {
                return ThumbSlot;
            }
            thread::sleep(Duration::from_millis(40));
        }
    }
}

impl Drop for ThumbSlot {
    fn drop(&mut self) {
        THUMB_JOBS.fetch_sub(1, Ordering::SeqCst);
    }
}

fn server_handle() -> &'static Mutex<Option<ServerHandle>> {
    SERVER_HANDLE.get_or_init(|| Mutex::new(None))
}

fn hls_sessions() -> &'static Mutex<HashMap<String, HlsSession>> {
    HLS_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn catalog() -> &'static Mutex<CatalogCache> {
    CATALOG.get_or_init(|| {
        Mutex::new(CatalogCache {
            entries: Vec::new(),
            by_id: HashMap::new(),
            loaded: false,
        })
    })
}

fn games_catalog() -> &'static Mutex<GamesCatalogCache> {
    GAMES_CATALOG.get_or_init(|| {
        Mutex::new(GamesCatalogCache {
            installed: Vec::new(),
            by_id: HashMap::new(),
            loaded: false,
            uninstalled: Vec::new(),
            uninstalled_loaded: false,
        })
    })
}

pub fn update_games_cache(entries: Vec<GameEntry>) {
    if let Ok(mut guard) = games_catalog().lock() {
        guard.by_id.clear();
        for g in &entries {
            guard.by_id.insert(g.id.clone(), g.clone());
        }
        guard.installed = entries;
        guard.loaded = true;
    }
}

pub fn update_uninstalled_games_cache(entries: Vec<UninstalledGame>) {
    if let Ok(mut guard) = games_catalog().lock() {
        guard.uninstalled = entries;
        guard.uninstalled_loaded = true;
    }
}

fn ensure_games_loaded(force: bool) -> Vec<GameEntry> {
    if !force {
        if let Ok(guard) = games_catalog().lock() {
            if guard.loaded {
                return guard.installed.clone();
            }
        }
    }
    let cfg = config::load_config();
    let entries = games::scan_all_games(&cfg);
    update_games_cache(entries.clone());
    entries
}

fn ensure_uninstalled_loaded(force: bool) -> Vec<UninstalledGame> {
    if !force {
        if let Ok(guard) = games_catalog().lock() {
            if guard.uninstalled_loaded {
                return guard.uninstalled.clone();
            }
        }
    }
    let cfg = config::load_config();
    let entries = games::scan_uninstalled_games(&cfg);
    update_uninstalled_games_cache(entries.clone());
    entries
}

fn lookup_game_entry(game_id: &str) -> Option<GameEntry> {
    {
        if let Ok(guard) = games_catalog().lock() {
            if let Some(found) = guard.by_id.get(game_id) {
                return Some(found.clone());
            }
            if guard.loaded {
                return None;
            }
        }
    }
    let _ = ensure_games_loaded(true);
    games_catalog()
        .lock()
        .ok()
        .and_then(|g| g.by_id.get(game_id).cloned())
}

pub fn is_safe_steam_app_id(app_id: &str) -> bool {
    !app_id.is_empty() && app_id.len() <= 12 && app_id.bytes().all(|b| b.is_ascii_digit())
}

pub fn generate_secure_token(byte_len: usize) -> String {
    let mut buf = vec![0u8; byte_len];
    let status = unsafe {
        BCryptGenRandom(
            core::ptr::null_mut(),
            buf.as_mut_ptr(),
            buf.len() as u32,
            0x00000002, // BCRYPT_USE_SYSTEM_PREFERRED_RNG
        )
    };
    if status != 0 {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let pid = std::process::id() as u128;
        let mut state = nanos ^ (pid.wrapping_mul(0x9e3779b97f4a7c15));
        for b in &mut buf {
            state = state.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            *b = (state >> 56) as u8;
        }
    }
    buf.iter().map(|b| format!("{:02x}", b)).collect()
}

pub fn constant_time_eq(a: &str, b: &str) -> bool {
    let ab = a.as_bytes();
    let bb = b.as_bytes();
    if ab.len() != bb.len() || ab.is_empty() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in ab.iter().zip(bb.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

pub fn is_safe_hls_filename(name: &str) -> bool {
    if name == "index.m3u8" {
        return true;
    }
    if let Some(rest) = name.strip_prefix("seg_") {
        if let Some(digits) = rest.strip_suffix(".ts") {
            return !digits.is_empty()
                && digits.len() <= 8
                && digits.bytes().all(|b| b.is_ascii_digit());
        }
    }
    false
}

fn is_tailscale_ipv4(ip: Ipv4Addr) -> bool {
    let oct = ip.octets();
    // Tailscale uses CGNAT range 100.64.0.0/10
    oct[0] == 100 && (oct[1] & 0b1100_0000) == 64
}

fn is_private_lan_ipv4(ip: Ipv4Addr) -> bool {
    if ip.is_loopback() || ip.is_link_local() || is_tailscale_ipv4(ip) {
        return false;
    }
    let oct = ip.octets();
    oct[0] == 192 && oct[1] == 168
        || oct[0] == 10
        || (oct[0] == 172 && (16..=31).contains(&oct[1]))
}

pub fn detect_lan_ip() -> Option<String> {
    // Prefer real physical Ethernet/Wi-Fi adapters first so active VPNs (PrivadoVPN, OpenVPN, WireGuard, etc.)
    // never hijack the LAN URL encoded into the pairing QR code!
    let ps = r#"(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -match '^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)' -and $_.PrefixOrigin -ne 'WellKnown' -and $_.InterfaceAlias -notmatch 'vEthernet|WSL|Loopback|Tailscale|VPN|OpenVPN|WireGuard|Privado|Nord|Proton|Mullvad|ZeroTier|Virtual|VMware|VirtualBox|Hyper-V|TAP|TUN' } | Sort-Object @{Expression={ if ($_.IPAddress -match '^192\.168\.') { 0 } else { 1 } }}, InterfaceMetric | Select-Object -First 1 -ExpandProperty IPAddress)"#;
    if let Ok(out) = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", ps])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        if out.status.success() {
            let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if let Ok(v4) = s.parse::<Ipv4Addr>() {
                if is_private_lan_ipv4(v4) {
                    return Some(v4.to_string());
                }
            }
        }
    }

    // Fallback: route-based socket probe when no VPN hijacks default route
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = sock.local_addr() {
                if let IpAddr::V4(v4) = addr.ip() {
                    if is_private_lan_ipv4(v4) {
                        return Some(v4.to_string());
                    }
                }
            }
        }
    }

    None
}

pub fn detect_tailscale_ip() -> Option<String> {
    let candidates = [
        "tailscale".to_string(),
        r"C:\Program Files\Tailscale\tailscale.exe".to_string(),
    ];
    for bin in candidates {
        let Ok(out) = Command::new(&bin)
            .args(["ip", "-4"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        else {
            continue;
        };
        if out.status.success() {
            let text = String::from_utf8_lossy(&out.stdout);
            for line in text.lines() {
                let trimmed = line.trim();
                if let Ok(v4) = trimmed.parse::<Ipv4Addr>() {
                    if is_tailscale_ipv4(v4) {
                        return Some(v4.to_string());
                    }
                }
            }
        }
    }
    None
}

pub fn detect_hw_encoder() -> &'static str {
    HW_ENCODER
        .get_or_init(|| {
            let Some(ffmpeg) = player::find_binary("ffmpeg") else {
                return "none".to_string();
            };
            // Test hardware encoders with a 1-frame dummy probe so we never fail on missing GPU drivers
            for enc in ["h264_nvenc", "h264_qsv", "h264_amf"] {
                let status = Command::new(&ffmpeg)
                    .args([
                        "-hide_banner",
                        "-loglevel",
                        "error",
                        "-f",
                        "lavfi",
                        "-i",
                        "color=c=black:s=64x64:d=0.04",
                        "-frames:v",
                        "1",
                        "-c:v",
                        enc,
                        "-f",
                        "null",
                        "-",
                    ])
                    .creation_flags(CREATE_NO_WINDOW)
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .status();
                if matches!(status, Ok(s) if s.success()) {
                    return enc.to_string();
                }
            }
            "libx264".to_string()
        })
        .as_str()
}

pub fn update_catalog_cache(entries: Vec<MovieEntry>) {
    if let Ok(mut guard) = catalog().lock() {
        let mut by_id = HashMap::with_capacity(entries.len());
        for e in &entries {
            by_id.insert(e.media_id.clone(), e.clone());
        }
        guard.entries = entries;
        guard.by_id = by_id;
        guard.loaded = true;
    }
}

fn ensure_catalog_loaded(force_rescan: bool) -> Vec<MovieEntry> {
    if !force_rescan {
        if let Ok(guard) = catalog().lock() {
            if guard.loaded {
                return guard.entries.clone();
            }
        }
    }
    let cfg = config::load_config();
    let entries = movies::scan_movies(&cfg.movie_folders);
    update_catalog_cache(entries.clone());
    entries
}

fn lookup_media_entry(media_id: &str) -> Option<MovieEntry> {
    let _ = ensure_catalog_loaded(false);
    catalog().lock().ok()?.by_id.get(media_id).cloned()
}

fn ensure_auth_token_initialized() -> RemoteServerConfig {
    let cfg = config::load_config();
    if cfg.remote_server.auth_token.len() >= 32 {
        return cfg.remote_server;
    }
    let new_token = generate_secure_token(32);
    let updated = config::update_config(|c| {
        if c.remote_server.auth_token.len() < 32 {
            c.remote_server.auth_token = new_token.clone();
        }
    });
    match updated {
        Ok(c) => c.remote_server,
        Err(_) => {
            let mut fallback = cfg.remote_server;
            fallback.auth_token = new_token;
            fallback
        }
    }
}

fn start_hls_reaper_once() {
    REAPER_STARTED.get_or_init(|| {
        thread::spawn(|| loop {
            thread::sleep(Duration::from_secs(20));
            let mut expired: Vec<HlsSession> = Vec::new();
            if let Ok(mut map) = hls_sessions().lock() {
                let expired_ids: Vec<String> = map
                    .iter()
                    .filter(|(_, s)| s.last_access.elapsed().as_secs() > HLS_IDLE_TIMEOUT_SECS)
                    .map(|(k, _)| k.clone())
                    .collect();
                for id in expired_ids {
                    if let Some(s) = map.remove(&id) {
                        expired.push(s);
                    }
                }
            }
            for mut s in expired {
                if let Some(mut c) = s.child.take() {
                    let _ = c.kill();
                    let _ = c.wait();
                }
                let _ = fs::remove_dir_all(&s.dir);
            }
        });
    });
}

pub fn shutdown_all_hls_sessions() {
    let mut drained = Vec::new();
    if let Ok(mut map) = hls_sessions().lock() {
        for (_, s) in map.drain() {
            drained.push(s);
        }
    }
    for mut s in drained {
        if let Some(mut c) = s.child.take() {
            let _ = c.kill();
            let _ = c.wait();
        }
        let _ = fs::remove_dir_all(&s.dir);
    }
}

pub fn is_server_running() -> bool {
    server_handle()
        .lock()
        .map(|g| g.is_some())
        .unwrap_or(false)
}

pub fn stop_server() {
    if let Ok(mut guard) = server_handle().lock() {
        if let Some(h) = guard.take() {
            h.stop_flag.store(true, Ordering::SeqCst);
            let _ = TcpStream::connect(("127.0.0.1", h.port));
        }
    }
    shutdown_all_hls_sessions();
}

/// Pauses the Mobile Companion HTTP server & drops in-memory catalogs when Mode Jeu is triggered
/// directly from the PC (without altering `config.json` `remote_server.enabled`).
pub fn pause_for_pc_game_mode() -> bool {
    let was_running = is_server_running();
    if was_running {
        stop_server();
    }
    if let Ok(mut cat) = catalog().lock() {
        cat.entries.clear();
        cat.by_id.clear();
        cat.loaded = false;
    }
    if let Ok(mut gcat) = games_catalog().lock() {
        gcat.installed.clear();
        gcat.by_id.clear();
        gcat.uninstalled.clear();
        gcat.loaded = false;
        gcat.uninstalled_loaded = false;
    }
    was_running
}

/// Restarts the Mobile Companion HTTP server automatically when PC Mode Jeu is turned off.
pub fn resume_after_pc_game_mode() {
    start_if_enabled();
}

pub fn start_server_on_port(port: u16) -> Result<(), String> {
    start_hls_reaper_once();

    // If already running on the same port, keep running
    if let Ok(guard) = server_handle().lock() {
        if let Some(existing) = guard.as_ref() {
            if existing.port == port {
                return Ok(());
            }
        }
    }
    stop_server();

    let addr = format!("0.0.0.0:{}", port);
    let listener = TcpListener::bind(&addr).map_err(|e| {
        format!(
            "Impossible de démarrer le serveur compagnon sur le port {} : {}",
            port, e
        )
    })?;
    let _ = listener.set_nonblocking(true);

    let stop_flag = Arc::new(AtomicBool::new(false));
    let thread_stop = Arc::clone(&stop_flag);

    thread::spawn(move || {
        while !thread_stop.load(Ordering::SeqCst) {
            match listener.accept() {
                Ok((stream, _)) => {
                    if thread_stop.load(Ordering::SeqCst) {
                        break;
                    }
                    let _ = stream.set_nonblocking(false);
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(15)));
                    thread::spawn(move || {
                        handle_remote_client(stream);
                    });
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    thread::sleep(Duration::from_millis(80));
                }
                Err(_) => {
                    thread::sleep(Duration::from_millis(120));
                }
            }
        }
    });

    if let Ok(mut guard) = server_handle().lock() {
        *guard = Some(ServerHandle { stop_flag, port });
    }
    Ok(())
}

pub fn start_if_enabled() {
    let remote_cfg = ensure_auth_token_initialized();
    if remote_cfg.enabled {
        let port = if remote_cfg.port == 0 {
            38420
        } else {
            remote_cfg.port
        };
        let _ = start_server_on_port(port);
    }
}

pub fn get_pairing_info() -> RemotePairingInfo {
    let remote_cfg = ensure_auth_token_initialized();
    let port = if remote_cfg.port == 0 {
        38420
    } else {
        remote_cfg.port
    };
    let pc_name = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "MonHub PC".to_string());
    let lan_ip = detect_lan_ip();
    let ts_ip = detect_tailscale_ip();
    let lan_url = lan_ip.map(|ip| format!("http://{}:{}", ip, port));
    let tailscale_url = ts_ip.as_ref().map(|ip| format!("http://{}:{}", ip, port));
    let ffmpeg_available = player::find_binary("ffmpeg").is_some();
    let hw_encoder = if ffmpeg_available {
        detect_hw_encoder().to_string()
    } else {
        "none".to_string()
    };

    let qr_payload = json!({
        "v": 1,
        "name": pc_name,
        "lanUrl": lan_url,
        "tailscaleUrl": tailscale_url,
        "token": remote_cfg.auth_token,
    })
    .to_string();

    RemotePairingInfo {
        enabled: remote_cfg.enabled,
        running: is_server_running(),
        port,
        pc_name,
        auth_token: remote_cfg.auth_token,
        minimize_to_tray: remote_cfg.minimize_to_tray,
        auto_start_windows: remote_cfg.auto_start_windows,
        lan_url,
        tailscale_url,
        tailscale_connected: ts_ip.is_some(),
        ffmpeg_available,
        hw_encoder,
        qr_payload,
    }
}

pub fn set_remote_settings(
    enabled: bool,
    port: u16,
    minimize_to_tray: bool,
    auto_start_windows: bool,
) -> Result<RemotePairingInfo, String> {
    let safe_port = if port < 1024 { 38420 } else { port };
    let current = ensure_auth_token_initialized();

    // Apply Windows startup registry change first
    config::set_windows_autostart(auto_start_windows)?;

    if enabled {
        start_server_on_port(safe_port)?;
    } else {
        stop_server();
    }

    config::update_config(|cfg| {
        cfg.remote_server.enabled = enabled;
        cfg.remote_server.port = safe_port;
        cfg.remote_server.minimize_to_tray = minimize_to_tray;
        cfg.remote_server.auto_start_windows = auto_start_windows;
        if cfg.remote_server.auth_token.len() < 32 {
            cfg.remote_server.auth_token = current.auth_token.clone();
        }
    })?;

    Ok(get_pairing_info())
}

pub fn regenerate_auth_token() -> Result<RemotePairingInfo, String> {
    let new_token = generate_secure_token(32);
    shutdown_all_hls_sessions();
    config::update_config(|cfg| {
        cfg.remote_server.auth_token = new_token;
    })?;
    Ok(get_pairing_info())
}

pub fn configure_firewall_rule(port: u16) -> Result<String, String> {
    let safe_port = if port < 1024 { 38420 } else { port };
    let rule_name = "MonHub Launcher Companion Server";
    let ps_cmd = format!(
        "Start-Process netsh -Verb RunAs -Wait -ArgumentList 'advfirewall firewall delete rule name=\"{}\"'; Start-Process netsh -Verb RunAs -Wait -ArgumentList 'advfirewall firewall add rule name=\"{}\" dir=in action=allow protocol=TCP localport={}'",
        rule_name, rule_name, safe_port
    );
    let status = Command::new("powershell")
        .args(["-NoProfile", "-Command", &ps_cmd])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Erreur lancement pare-feu Windows: {}", e))?;
    if status.success() {
        Ok(format!(
            "Règle Pare-feu Windows ajoutée pour le port TCP {}.",
            safe_port
        ))
    } else {
        Err("Autorisation pare-feu annulée ou refusée.".to_string())
    }
}

fn cors_origin_for(req_origin: Option<&str>) -> String {
    if let Some(orig) = req_origin {
        let lower = orig.to_lowercase();
        if lower == "https://localhost"
            || lower == "http://localhost"
            || lower == "capacitor://localhost"
            || lower.starts_with("http://localhost:")
            || lower.starts_with("http://127.0.0.1:")
            || lower.starts_with("http://192.168.")
            || lower.starts_with("http://10.")
            || lower.starts_with("http://100.")
        {
            return orig.to_string();
        }
    }
    "https://localhost".to_string()
}

fn url_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Ok(h1), Ok(h2)) = (
                std::str::from_utf8(&bytes[i + 1..i + 2]),
                std::str::from_utf8(&bytes[i + 2..i + 3]),
            ) {
                if let Ok(val) = u8::from_str_radix(&format!("{}{}", h1, h2), 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

pub fn parse_query(query: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            map.insert(url_decode(k), url_decode(v));
        }
    }
    map
}

fn write_json_response(stream: &mut TcpStream, status: &str, cors: &str, body: &serde_json::Value) {
    let payload = body.to_string();
    let resp = format!(
        "HTTP/1.1 {}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: {}\r\nAccess-Control-Allow-Headers: Authorization, Content-Type\r\nAccess-Control-Allow-Methods: GET, POST, DELETE, OPTIONS\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{}",
        status,
        payload.len(),
        cors,
        payload
    );
    let _ = stream.write_all(resp.as_bytes());
}

fn write_empty_response(stream: &mut TcpStream, status: &str, cors: &str) {
    let resp = format!(
        "HTTP/1.1 {}\r\nContent-Length: 0\r\nAccess-Control-Allow-Origin: {}\r\nAccess-Control-Allow-Headers: Authorization, Content-Type\r\nAccess-Control-Allow-Methods: GET, POST, DELETE, OPTIONS\r\nConnection: close\r\n\r\n",
        status, cors
    );
    let _ = stream.write_all(resp.as_bytes());
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct RemoteMediaItem {
    media_id: String,
    title: String,
    file_name: String,
    folder_name: String,
    drive: String,
    category: String, // "movie" | "capture" | "other"
    game_group: Option<String>,
    extension: String,
    size_bytes: u64,
    modified_ts: u64,
    has_thumb: bool,
    progress: Option<VideoWatchProgress>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct HlsStartRequest {
    #[serde(default = "default_hls_quality")]
    quality: String, // "copy" | "1080p" | "720p" | "480p"
    #[serde(default)]
    audio_idx: usize,
    #[serde(default)]
    start_sec: f64,
}

fn default_hls_quality() -> String {
    "720p".to_string()
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ProgressUpdateRequest {
    position_secs: f64,
    duration_secs: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct RemoteGameItem {
    game_id: String,
    name: String,
    platform: String,
    install_drive: Option<String>,
    playtime_minutes: Option<u64>,
    last_played: Option<u64>,
    has_local_cover: bool,
    cover_url: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct RemoteUninstalledGameItem {
    app_id: String,
    name: String,
    platform: String,
    playtime_minutes: Option<u64>,
    last_played: Option<u64>,
    cover_url: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LaunchGameRequest {
    #[allow(dead_code)]
    #[serde(default)]
    cloud_mode: bool,
}

fn build_remote_games_list(entries: &[GameEntry]) -> Vec<RemoteGameItem> {
    let cfg = config::load_config();
    entries
        .iter()
        .filter(|g| g.category == "game" && !cfg.hidden_items.contains(&g.id))
        .map(|g| {
            let has_local_cover = g
                .cover_path
                .as_deref()
                .map(|p| std::path::Path::new(p).exists())
                .unwrap_or(false);
            RemoteGameItem {
                game_id: g.id.clone(),
                name: g.name.clone(),
                platform: g.platform.clone(),
                install_drive: g.install_drive.clone(),
                playtime_minutes: g.playtime_minutes,
                last_played: g.last_played,
                has_local_cover,
                cover_url: g.cover_url.clone(),
            }
        })
        .collect()
}

fn build_remote_uninstalled_list(entries: &[UninstalledGame]) -> Vec<RemoteUninstalledGameItem> {
    entries
        .iter()
        .map(|g| RemoteUninstalledGameItem {
            app_id: g.app_id.clone(),
            name: g.name.clone(),
            platform: g.platform.clone(),
            playtime_minutes: g.playtime_minutes,
            last_played: g.last_played,
            cover_url: g.cover_url.clone(),
        })
        .collect()
}

fn build_remote_media_list(entries: &[MovieEntry]) -> Vec<RemoteMediaItem> {
    let progress_map = config::get_video_progress_map();
    entries
        .iter()
        .map(|m| {
            let progress = progress_map.get(&m.media_id).cloned();
            RemoteMediaItem {
                media_id: m.media_id.clone(),
                title: m.title.clone(),
                file_name: m.file_name.clone(),
                folder_name: m.folder_name.clone(),
                drive: m.drive.clone(),
                category: m.category.clone(),
                game_group: m.game_group.clone(),
                extension: m.extension.clone(),
                size_bytes: m.size_bytes,
                modified_ts: m.modified_ts,
                has_thumb: m.thumb_path.is_some(),
                progress,
            }
        })
        .collect()
}

fn handle_remote_client(mut stream: TcpStream) {
    let mut reader = BufReader::new(match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    });

    let mut request_line = String::new();
    if reader.read_line(&mut request_line).is_err() || request_line.trim().is_empty() {
        return;
    }

    let mut headers: HashMap<String, String> = HashMap::new();
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).is_err() || line.trim().is_empty() {
            break;
        }
        if let Some((k, v)) = line.split_once(':') {
            headers.insert(k.trim().to_lowercase(), v.trim().to_string());
        }
    }

    let parts: Vec<&str> = request_line.split_whitespace().collect();
    if parts.len() < 2 {
        return;
    }
    let method = parts[0];
    let full_path = parts[1];
    let (route, query_str) = full_path.split_once('?').unwrap_or((full_path, ""));
    let params = parse_query(query_str);
    let cors = cors_origin_for(headers.get("origin").map(|s| s.as_str()));

    if method == "OPTIONS" {
        write_empty_response(&mut stream, "204 No Content", &cors);
        return;
    }

    // Read JSON body if Content-Length is present (capped at 256 KB)
    let content_len = headers
        .get("content-length")
        .and_then(|s| s.parse::<usize>().ok())
        .unwrap_or(0)
        .min(256 * 1024);
    let mut body_bytes = vec![0u8; content_len];
    if content_len > 0 && reader.read_exact(&mut body_bytes).is_err() {
        write_json_response(
            &mut stream,
            "400 Bad Request",
            &cors,
            &json!({ "error": "Corps de requête incomplet" }),
        );
        return;
    }

    // Strict bearer / query-token authentication on ALL /api/* routes
    let expected_token = config::load_config().remote_server.auth_token;
    let provided_token = headers
        .get("authorization")
        .and_then(|h| h.strip_prefix("Bearer ").or_else(|| h.strip_prefix("bearer ")))
        .map(|s| s.trim().to_string())
        .or_else(|| params.get("auth").cloned())
        .unwrap_or_default();

    if !constant_time_eq(&provided_token, &expected_token) {
        write_json_response(
            &mut stream,
            "401 Unauthorized",
            &cors,
            &json!({ "error": "Jeton d'authentification manquant ou invalide" }),
        );
        return;
    }

    let segments: Vec<&str> = route.trim_matches('/').split('/').collect();

    match (method, segments.as_slice()) {
        ("GET", ["api", "ping"]) => {
            let pc_name =
                std::env::var("COMPUTERNAME").unwrap_or_else(|_| "MonHub PC".to_string());
            let ffmpeg_available = player::find_binary("ffmpeg").is_some();
            let hw_encoder = if ffmpeg_available {
                detect_hw_encoder()
            } else {
                "none"
            };
            write_json_response(
                &mut stream,
                "200 OK",
                &cors,
                &json!({
                    "ok": true,
                    "pcName": pc_name,
                    "version": env!("CARGO_PKG_VERSION"),
                    "ffmpegAvailable": ffmpeg_available,
                    "hwEncoder": hw_encoder,
                }),
            );
        }
        ("GET", ["api", "status"]) => {
            let entries = ensure_catalog_loaded(false);
            let mut movies_count = 0usize;
            let mut captures_count = 0usize;
            let mut other_count = 0usize;
            for e in &entries {
                match e.category.as_str() {
                    "movie" => movies_count += 1,
                    "capture" => captures_count += 1,
                    _ => other_count += 1,
                }
            }
            let active_transcodes = hls_sessions().lock().map(|m| m.len()).unwrap_or(0);
            let drives = config::get_drives_info();
            let pc_name =
                std::env::var("COMPUTERNAME").unwrap_or_else(|_| "MonHub PC".to_string());
            let ffmpeg_available = player::find_binary("ffmpeg").is_some();
            write_json_response(
                &mut stream,
                "200 OK",
                &cors,
                &json!({
                    "pcName": pc_name,
                    "version": env!("CARGO_PKG_VERSION"),
                    "drives": drives,
                    "counts": {
                        "movie": movies_count,
                        "capture": captures_count,
                        "other": other_count,
                        "total": entries.len(),
                    },
                    "activeTranscodes": active_transcodes,
                    "ffmpegAvailable": ffmpeg_available,
                    "hwEncoder": if ffmpeg_available { detect_hw_encoder() } else { "none" },
                }),
            );
        }
        ("GET", ["api", "media"]) => {
            let entries = ensure_catalog_loaded(false);
            let items = build_remote_media_list(&entries);
            write_json_response(&mut stream, "200 OK", &cors, &json!({ "items": items }));
        }
        ("POST", ["api", "media", "rescan"]) => {
            let entries = ensure_catalog_loaded(true);
            let items = build_remote_media_list(&entries);
            write_json_response(&mut stream, "200 OK", &cors, &json!({ "items": items }));
        }
        ("GET", ["api", "media", media_id, "thumb"]) => {
            let Some(entry) = lookup_media_entry(media_id) else {
                write_empty_response(&mut stream, "404 Not Found", &cors);
                return;
            };
            serve_media_thumbnail(&mut stream, &entry, &cors);
        }
        ("GET", ["api", "media", media_id, "probe"]) => {
            let Some(entry) = lookup_media_entry(media_id) else {
                write_json_response(
                    &mut stream,
                    "404 Not Found",
                    &cors,
                    &json!({ "error": "Média introuvable" }),
                );
                return;
            };
            match player::probe_media_tracks(&entry.file_path) {
                Ok(probe) => {
                    let ext = entry.extension.to_lowercase();
                    let vc = probe.video_codec.to_lowercase();
                    let first_audio_ok = probe
                        .audio_tracks
                        .first()
                        .map(|a| {
                            let c = a.codec.to_lowercase();
                            (c == "aac" || c == "mp3" || c == "opus" || c == "vorbis")
                                && a.channels <= 2
                        })
                        .unwrap_or(true);
                    let can_direct_play = (ext == "mp4" || ext == "webm")
                        && (vc.is_empty()
                            || vc == "h264"
                            || vc == "vp8"
                            || vc == "vp9"
                            || vc == "av1"
                            || vc == "hevc")
                        && probe.audio_tracks.len() <= 1
                        && first_audio_ok;
                    let progress = config::get_video_progress_map().get(*media_id).cloned();
                    write_json_response(
                        &mut stream,
                        "200 OK",
                        &cors,
                        &json!({
                            "probe": probe,
                            "canDirectPlay": can_direct_play,
                            "progress": progress,
                            "hwEncoder": detect_hw_encoder(),
                        }),
                    );
                }
                Err(e) => {
                    write_json_response(
                        &mut stream,
                        "500 Internal Server Error",
                        &cors,
                        &json!({ "error": e }),
                    );
                }
            }
        }
        ("GET", ["api", "media", media_id, "direct"]) => {
            let Some(entry) = lookup_media_entry(media_id) else {
                write_empty_response(&mut stream, "404 Not Found", &cors);
                return;
            };
            let is_download = params
                .get("download")
                .map(|v| v == "1" || v == "true")
                .unwrap_or(false);
            let dl_name = if is_download {
                Some(entry.file_name.as_str())
            } else {
                None
            };
            player::serve_direct_file(
                &mut stream,
                &entry.file_path,
                headers.get("range").map(|s| s.as_str()),
                dl_name,
            );
        }
        ("GET", ["api", "media", media_id, "subtitle", sub_str]) => {
            let Some(entry) = lookup_media_entry(media_id) else {
                write_empty_response(&mut stream, "404 Not Found", &cors);
                return;
            };
            let sub_idx = sub_str.parse::<usize>().unwrap_or(0);
            player::serve_subtitle_vtt(&mut stream, &entry.file_path, sub_idx);
        }
        ("POST", ["api", "media", media_id, "progress"]) => {
            let Some(entry) = lookup_media_entry(media_id) else {
                write_json_response(
                    &mut stream,
                    "404 Not Found",
                    &cors,
                    &json!({ "error": "Média introuvable" }),
                );
                return;
            };
            let Ok(req) = serde_json::from_slice::<ProgressUpdateRequest>(&body_bytes) else {
                write_json_response(
                    &mut stream,
                    "400 Bad Request",
                    &cors,
                    &json!({ "error": "JSON de progression invalide" }),
                );
                return;
            };
            match config::save_video_progress(
                &entry.media_id,
                &entry.category,
                req.position_secs,
                req.duration_secs,
            ) {
                Ok(saved) => {
                    write_json_response(
                        &mut stream,
                        "200 OK",
                        &cors,
                        &json!({ "saved": saved }),
                    );
                }
                Err(e) => {
                    write_json_response(
                        &mut stream,
                        "500 Internal Server Error",
                        &cors,
                        &json!({ "error": e }),
                    );
                }
            }
        }
        ("POST", ["api", "media", media_id, "hls", "start"]) => {
            let Some(entry) = lookup_media_entry(media_id) else {
                write_json_response(
                    &mut stream,
                    "404 Not Found",
                    &cors,
                    &json!({ "error": "Média introuvable" }),
                );
                return;
            };
            let req = serde_json::from_slice::<HlsStartRequest>(&body_bytes).unwrap_or(
                HlsStartRequest {
                    quality: "720p".to_string(),
                    audio_idx: 0,
                    start_sec: 0.0,
                },
            );
            match start_hls_transcode_session(&entry, &req) {
                Ok((session_id, encoder)) => {
                    let playlist_url = format!(
                        "/api/hls/{}/index.m3u8?auth={}",
                        session_id, provided_token
                    );
                    write_json_response(
                        &mut stream,
                        "200 OK",
                        &cors,
                        &json!({
                            "sessionId": session_id,
                            "playlistUrl": playlist_url,
                            "startOffsetSec": req.start_sec.max(0.0),
                            "quality": req.quality,
                            "encoder": encoder,
                        }),
                    );
                }
                Err(e) => {
                    write_json_response(
                        &mut stream,
                        "500 Internal Server Error",
                        &cors,
                        &json!({ "error": e }),
                    );
                }
            }
        }
        ("GET", ["api", "hls", session_id, file_name]) => {
            if !is_safe_hls_filename(file_name) {
                write_empty_response(&mut stream, "400 Bad Request", &cors);
                return;
            }
            serve_hls_asset(
                &mut stream,
                session_id,
                file_name,
                &provided_token,
                &cors,
            );
        }
        ("DELETE", ["api", "hls", session_id]) => {
            stop_hls_session(session_id);
            write_json_response(&mut stream, "200 OK", &cors, &json!({ "stopped": true }));
        }
        ("GET", ["api", "games"]) => {
            let entries = ensure_games_loaded(false);
            let items = build_remote_games_list(&entries);
            write_json_response(&mut stream, "200 OK", &cors, &json!({ "items": items }));
        }
        ("POST", ["api", "games", "rescan"]) => {
            let entries = ensure_games_loaded(true);
            let items = build_remote_games_list(&entries);
            write_json_response(&mut stream, "200 OK", &cors, &json!({ "items": items }));
        }
        ("GET", ["api", "games", "uninstalled"]) => {
            let entries = ensure_uninstalled_loaded(false);
            let items = build_remote_uninstalled_list(&entries);
            write_json_response(&mut stream, "200 OK", &cors, &json!({ "items": items }));
        }
        ("POST", ["api", "games", "uninstalled", "rescan"]) => {
            let entries = ensure_uninstalled_loaded(true);
            let items = build_remote_uninstalled_list(&entries);
            write_json_response(&mut stream, "200 OK", &cors, &json!({ "items": items }));
        }
        ("POST", ["api", "games", "uninstalled", app_id, "install"]) => {
            if !is_safe_steam_app_id(app_id) {
                write_json_response(
                    &mut stream,
                    "400 Bad Request",
                    &cors,
                    &json!({ "error": "Identifiant Steam invalide" }),
                );
                return;
            }
            let uri = format!("steam://install/{}", app_id);
            match games::launch_game(&uri, "uri") {
                Ok(()) => {
                    write_json_response(
                        &mut stream,
                        "200 OK",
                        &cors,
                        &json!({ "ok": true, "appId": app_id }),
                    );
                }
                Err(e) => {
                    write_json_response(
                        &mut stream,
                        "500 Internal Server Error",
                        &cors,
                        &json!({ "error": e }),
                    );
                }
            }
        }
        ("GET", ["api", "games", "uninstalled", app_id, "progress"]) => {
            if !is_safe_steam_app_id(app_id) {
                write_json_response(
                    &mut stream,
                    "400 Bad Request",
                    &cors,
                    &json!({ "error": "Identifiant Steam invalide" }),
                );
                return;
            }
            let prog = games::get_steam_install_progress(app_id);
            write_json_response(&mut stream, "200 OK", &cors, &json!(prog));
        }
        ("GET", ["api", "games", raw_game_id, "cover"]) => {
            let game_id = url_decode(raw_game_id);
            let Some(entry) = lookup_game_entry(&game_id) else {
                write_empty_response(&mut stream, "404 Not Found", &cors);
                return;
            };
            serve_game_cover(&mut stream, &entry, &cors);
        }
        ("POST", ["api", "games", raw_game_id, "launch"]) => {
            let game_id = url_decode(raw_game_id);
            let Some(entry) = lookup_game_entry(&game_id) else {
                write_json_response(
                    &mut stream,
                    "404 Not Found",
                    &cors,
                    &json!({ "error": "Jeu introuvable dans la bibliothèque PC" }),
                );
                return;
            };
            let _req: LaunchGameRequest =
                serde_json::from_slice(&body_bytes).unwrap_or(LaunchGameRequest {
                    cloud_mode: false,
                });

            let cloud_status = cloud::detect_cloud_status();

            match games::launch_game(&entry.launch_target, &entry.launch_type) {
                Ok(()) => {
                    write_json_response(
                        &mut stream,
                        "200 OK",
                        &cors,
                        &json!({
                            "ok": true,
                            "gameId": entry.id,
                            "gameName": entry.name,
                            "cloud": cloud_status,
                        }),
                    );
                }
                Err(e) => {
                    write_json_response(
                        &mut stream,
                        "500 Internal Server Error",
                        &cors,
                        &json!({ "error": e }),
                    );
                }
            }
        }
        ("GET", ["api", "cloud", "status"]) => {
            let status = cloud::detect_cloud_status();
            write_json_response(&mut stream, "200 OK", &cors, &json!(status));
        }
        ("POST", ["api", "cloud", "offer"]) => {
            let req: cloud::CloudOfferRequest = match serde_json::from_slice(&body_bytes) {
                Ok(r) => r,
                Err(_) => {
                    write_json_response(
                        &mut stream,
                        "400 Bad Request",
                        &cors,
                        &json!({ "error": "Offre WebRTC SDP invalide" }),
                    );
                    return;
                }
            };
            match cloud::start_webrtc_session(req) {
                Ok(ans) => {
                    write_json_response(&mut stream, "200 OK", &cors, &json!(ans));
                }
                Err(e) => {
                    write_json_response(
                        &mut stream,
                        "500 Internal Server Error",
                        &cors,
                        &json!({ "error": e }),
                    );
                }
            }
        }
        ("DELETE", ["api", "cloud", "session", session_id]) => {
            let stopped = cloud::stop_session(session_id);
            write_json_response(&mut stream, "200 OK", &cors, &json!({ "stopped": stopped }));
        }
        ("GET", ["api", "gamemode", "status"]) => {
            let status = crate::gamemode::get_status();
            write_json_response(&mut stream, "200 OK", &cors, &json!(status));
        }
        ("POST", ["api", "gamemode", "toggle"]) => {
            let enable = serde_json::from_slice::<serde_json::Value>(&body_bytes)
                .ok()
                .and_then(|v| v.get("enable").and_then(|b| b.as_bool()))
                .unwrap_or(!crate::gamemode::get_status().active);
            let status = if enable {
                crate::gamemode::enable_game_mode(false, false)
            } else {
                crate::gamemode::disable_game_mode(false)
            };
            write_json_response(&mut stream, "200 OK", &cors, &json!(status));
        }
        _ => {
            write_json_response(
                &mut stream,
                "404 Not Found",
                &cors,
                &json!({ "error": "Route API introuvable" }),
            );
        }
    }
}

fn serve_game_cover(stream: &mut TcpStream, entry: &GameEntry, cors: &str) {
    let Some(cover_path) = entry.cover_path.as_deref() else {
        write_empty_response(stream, "404 Not Found", cors);
        return;
    };
    let path = std::path::Path::new(cover_path);
    let Ok(bytes) = fs::read(path) else {
        write_empty_response(stream, "404 Not Found", cors);
        return;
    };
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    let content_type = match ext.as_str() {
        "png" => "image/png",
        "webp" => "image/webp",
        "gif" => "image/gif",
        _ => "image/jpeg",
    };
    let headers = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: {}\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: {}\r\nCache-Control: public, max-age=86400\r\nConnection: close\r\n\r\n",
        content_type,
        bytes.len(),
        cors
    );
    if stream.write_all(headers.as_bytes()).is_ok() {
        let _ = stream.write_all(&bytes);
    }
}

fn serve_media_thumbnail(stream: &mut TcpStream, entry: &MovieEntry, cors: &str) {
    let thumb_path = movies::thumb_file_for_path(&entry.file_path);
    if !thumb_path.exists() {
        let _slot = ThumbSlot::acquire();
        let _ = fs::create_dir_all(movies::get_thumbs_cache_dir());
        if thumb_path.exists() {
            // another request produced it while we were waiting for a slot
        } else if let Some(ffmpeg) = player::find_binary("ffmpeg") {
            let out_str = thumb_path.to_string_lossy().to_string();
            let ok = Command::new(&ffmpeg)
                .args([
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-ss",
                    "00:00:03",
                    "-i",
                    &entry.file_path,
                    "-frames:v",
                    "1",
                    "-vf",
                    "scale=480:-1",
                    "-q:v",
                    "4",
                    "-y",
                    &out_str,
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status()
                .map(|s| s.success())
                .unwrap_or(false);

            if !ok || !thumb_path.exists() {
                let _ = Command::new(&ffmpeg)
                    .args([
                        "-hide_banner",
                        "-loglevel",
                        "error",
                        "-i",
                        &entry.file_path,
                        "-frames:v",
                        "1",
                        "-vf",
                        "scale=480:-1",
                        "-q:v",
                        "4",
                        "-y",
                        &out_str,
                    ])
                    .creation_flags(CREATE_NO_WINDOW)
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .status();
            }
        }
    }

    let Ok(bytes) = fs::read(&thumb_path) else {
        write_empty_response(stream, "404 Not Found", cors);
        return;
    };
    let headers = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: image/jpeg\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: {}\r\nCache-Control: public, max-age=86400\r\nConnection: close\r\n\r\n",
        bytes.len(),
        cors
    );
    if stream.write_all(headers.as_bytes()).is_ok() {
        let _ = stream.write_all(&bytes);
    }
}

fn stop_hls_session(session_id: &str) {
    let removed = hls_sessions()
        .lock()
        .ok()
        .and_then(|mut map| map.remove(session_id));
    if let Some(mut s) = removed {
        if let Some(mut c) = s.child.take() {
            let _ = c.kill();
            let _ = c.wait();
        }
        let _ = fs::remove_dir_all(&s.dir);
    }
}

fn start_hls_transcode_session(
    entry: &MovieEntry,
    req: &HlsStartRequest,
) -> Result<(String, String), String> {
    let ffmpeg = player::find_binary("ffmpeg")
        .ok_or_else(|| "FFmpeg est introuvable sur le PC.".to_string())?;

    // Evict older sessions if at capacity (and stop any previous session for the same media)
    let mut to_kill: Vec<HlsSession> = Vec::new();
    if let Ok(mut map) = hls_sessions().lock() {
        let same_media: Vec<String> = map
            .iter()
            .filter(|(_, s)| s.media_id == entry.media_id)
            .map(|(k, _)| k.clone())
            .collect();
        for k in same_media {
            if let Some(s) = map.remove(&k) {
                to_kill.push(s);
            }
        }
        while map.len() >= MAX_HLS_SESSIONS {
            let oldest_key = map
                .iter()
                .min_by_key(|(_, s)| s.last_access)
                .map(|(k, _)| k.clone());
            if let Some(k) = oldest_key {
                if let Some(s) = map.remove(&k) {
                    to_kill.push(s);
                }
            } else {
                break;
            }
        }
    }
    for mut s in to_kill {
        if let Some(mut c) = s.child.take() {
            let _ = c.kill();
            let _ = c.wait();
        }
        let _ = fs::remove_dir_all(&s.dir);
    }

    let session_id = generate_secure_token(8);
    let session_dir = std::env::temp_dir().join("monhub-hls").join(&session_id);
    fs::create_dir_all(&session_dir)
        .map_err(|e| format!("Impossible de créer le dossier HLS: {}", e))?;

    let seg_pattern = session_dir.join("seg_%05d.ts");
    let playlist_path = session_dir.join("index.m3u8");
    let quality = req.quality.to_lowercase();
    let hw_enc = detect_hw_encoder();

    let mut cmd = Command::new(&ffmpeg);
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.args(["-hide_banner", "-loglevel", "error"]);
    if req.start_sec > 0.5 {
        cmd.args(["-ss", &format!("{:.2}", req.start_sec)]);
    }
    cmd.args([
        "-i",
        &entry.file_path,
        "-map",
        "0:v:0",
        "-map",
        &format!("0:a:{}?", req.audio_idx),
        "-sn",
    ]);

    let chosen_encoder: String;
    if quality == "copy" || quality == "original" {
        chosen_encoder = "copy".to_string();
        cmd.args([
            "-c:v", "copy", "-c:a", "aac", "-ac", "2", "-b:a", "192k",
        ]);
    } else {
        let (max_h, bitrate, maxrate, bufsize, audio_br) = match quality.as_str() {
            "1080p" => (1080, "8000k", "9200k", "16000k", "192k"),
            "480p" => (480, "1500k", "1900k", "3000k", "96k"),
            _ => (720, "3500k", "4200k", "7000k", "128k"), // 720p default
        };
        let vf = format!("scale=-2:'min({},ih)'", max_h);
        cmd.args(["-vf", &vf, "-pix_fmt", "yuv420p"]);

        chosen_encoder = hw_enc.to_string();
        match hw_enc {
            "h264_nvenc" => {
                cmd.args([
                    "-c:v", "h264_nvenc", "-preset", "p4", "-tune", "ll", "-rc", "vbr", "-cq",
                    "23", "-b:v", bitrate, "-maxrate", maxrate, "-bufsize", bufsize,
                ]);
            }
            "h264_qsv" => {
                cmd.args([
                    "-c:v", "h264_qsv", "-preset", "veryfast", "-b:v", bitrate, "-maxrate",
                    maxrate, "-bufsize", bufsize,
                ]);
            }
            "h264_amf" => {
                cmd.args([
                    "-c:v", "h264_amf", "-quality", "speed", "-b:v", bitrate, "-maxrate",
                    maxrate, "-bufsize", bufsize,
                ]);
            }
            _ => {
                cmd.args([
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-b:v", bitrate,
                    "-maxrate", maxrate, "-bufsize", bufsize,
                ]);
            }
        }
        cmd.args([
            "-g", "96", "-keyint_min", "48", "-sc_threshold", "0", "-c:a", "aac", "-ac", "2",
            "-b:a", audio_br,
        ]);
    }

    cmd.args([
        "-f",
        "hls",
        "-hls_time",
        "4",
        "-hls_list_size",
        "0",
        "-hls_playlist_type",
        "event",
        "-hls_flags",
        "independent_segments+temp_file",
        "-hls_segment_filename",
        &seg_pattern.to_string_lossy(),
        &playlist_path.to_string_lossy(),
    ]);
    cmd.stdout(Stdio::null()).stderr(Stdio::null());

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Impossible de démarrer FFmpeg HLS: {}", e))?;

    // Wait up to 8s until first segment is written into index.m3u8
    let start_wait = Instant::now();
    let mut ready = false;
    while start_wait.elapsed() < Duration::from_secs(8) {
        if let Ok(content) = fs::read_to_string(&playlist_path) {
            if content.contains(".ts") {
                ready = true;
                break;
            }
        }
        if let Ok(Some(_)) = child.try_wait() {
            break;
        }
        thread::sleep(Duration::from_millis(60));
    }

    if !ready {
        let _ = child.kill();
        let _ = child.wait();
        let _ = fs::remove_dir_all(&session_dir);
        return Err(
            "Le transcodage FFmpeg n'a pas pu produire de flux HLS pour cette vidéo.".to_string(),
        );
    }

    let session = HlsSession {
        id: session_id.clone(),
        media_id: entry.media_id.clone(),
        dir: session_dir,
        child: Some(child),
        last_access: Instant::now(),
    };
    if let Ok(mut map) = hls_sessions().lock() {
        map.insert(session.id.clone(), session);
    }

    Ok((session_id, chosen_encoder))
}

fn serve_hls_asset(
    stream: &mut TcpStream,
    session_id: &str,
    file_name: &str,
    token: &str,
    cors: &str,
) {
    let dir = {
        let Ok(mut map) = hls_sessions().lock() else {
            write_empty_response(stream, "500 Internal Server Error", cors);
            return;
        };
        let Some(sess) = map.get_mut(session_id) else {
            write_empty_response(stream, "404 Not Found", cors);
            return;
        };
        sess.last_access = Instant::now();
        sess.dir.clone()
    };

    let target = dir.join(file_name);

    // Wait briefly (up to 3s) if the next .ts segment is still being atomically finalized by FFmpeg
    let wait_start = Instant::now();
    while !target.exists() && wait_start.elapsed() < Duration::from_secs(3) {
        thread::sleep(Duration::from_millis(50));
    }

    if !target.exists() {
        write_empty_response(stream, "404 Not Found", cors);
        return;
    }

    if file_name == "index.m3u8" {
        let Ok(raw) = fs::read_to_string(&target) else {
            write_empty_response(stream, "404 Not Found", cors);
            return;
        };
        // Append ?auth=<token> to segment filenames so native/hls.js requests authorize seamlessly
        let rewritten: String = raw
            .lines()
            .map(|line| {
                let trimmed = line.trim();
                if trimmed.ends_with(".ts") && !trimmed.contains('?') {
                    format!("{}?auth={}", trimmed, token)
                } else {
                    line.to_string()
                }
            })
            .collect::<Vec<_>>()
            .join("\n")
            + "\n";
        let headers = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/vnd.apple.mpegurl\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: {}\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n",
            rewritten.len(),
            cors
        );
        if stream.write_all(headers.as_bytes()).is_ok() {
            let _ = stream.write_all(rewritten.as_bytes());
        }
    } else {
        let Ok(bytes) = fs::read(&target) else {
            write_empty_response(stream, "404 Not Found", cors);
            return;
        };
        let headers = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: video/mp2t\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: {}\r\nCache-Control: public, max-age=300\r\nConnection: close\r\n\r\n",
            bytes.len(),
            cors
        );
        if stream.write_all(headers.as_bytes()).is_ok() {
            let _ = stream.write_all(&bytes);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hls_filename_validation_blocks_path_traversal() {
        assert!(is_safe_hls_filename("index.m3u8"));
        assert!(is_safe_hls_filename("seg_00000.ts"));
        assert!(is_safe_hls_filename("seg_12345.ts"));
        assert!(!is_safe_hls_filename("../config.json"));
        assert!(!is_safe_hls_filename("..\\config.json"));
        assert!(!is_safe_hls_filename("seg_00001.ts/../../etc"));
        assert!(!is_safe_hls_filename("other.m3u8"));
        assert!(!is_safe_hls_filename("seg_.ts"));
    }

    #[test]
    fn constant_time_token_comparison_rejects_empty_and_mismatches() {
        assert!(!constant_time_eq("", ""));
        assert!(!constant_time_eq("abc", "abcd"));
        assert!(!constant_time_eq("abc1", "abc2"));
        assert!(constant_time_eq("deadbeef01234567", "deadbeef01234567"));
    }

    #[test]
    fn secure_token_has_expected_hex_length() {
        let t1 = generate_secure_token(32);
        let t2 = generate_secure_token(32);
        assert_eq!(t1.len(), 64);
        assert_ne!(t1, t2);
        assert!(t1.chars().all(|c| c.is_ascii_hexdigit()));
    }

    #[test]
    fn query_parser_decodes_percent_encoding() {
        let q = parse_query("auth=abc%20123&download=1");
        assert_eq!(q.get("auth").map(String::as_str), Some("abc 123"));
        assert_eq!(q.get("download").map(String::as_str), Some("1"));
    }

    #[test]
    fn steam_app_id_validation_only_allows_digits() {
        assert!(is_safe_steam_app_id("730"));
        assert!(is_safe_steam_app_id("1172470"));
        assert!(!is_safe_steam_app_id(""));
        assert!(!is_safe_steam_app_id("730/../etc"));
        assert!(!is_safe_steam_app_id("steam:730"));
        assert!(!is_safe_steam_app_id("1234567890123"));
    }

    #[test]
    fn live_http_server_enforces_auth_and_serves_ping_and_blocks_traversal() {
        let _cfg = ensure_auth_token_initialized();
        let token = config::load_config().remote_server.auth_token;
        let test_port = 39481u16;
        start_server_on_port(test_port).expect("companion server must bind test port");
        thread::sleep(Duration::from_millis(120));

        // 1. Unauthenticated request -> 401 Unauthorized
        let mut s1 = TcpStream::connect(("127.0.0.1", test_port)).unwrap();
        s1.write_all(b"GET /api/ping HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n")
            .unwrap();
        let mut r1 = String::new();
        s1.read_to_string(&mut r1).unwrap();
        assert!(r1.starts_with("HTTP/1.1 401"), "expected 401, got: {}", r1);

        // 2. Authenticated /api/ping -> 200 OK with JSON payload
        let mut s2 = TcpStream::connect(("127.0.0.1", test_port)).unwrap();
        let req2 = format!(
            "GET /api/ping HTTP/1.1\r\nHost: 127.0.0.1\r\nAuthorization: Bearer {}\r\n\r\n",
            token
        );
        s2.write_all(req2.as_bytes()).unwrap();
        let mut r2 = String::new();
        s2.read_to_string(&mut r2).unwrap();
        assert!(r2.starts_with("HTTP/1.1 200"), "expected 200, got: {}", r2);
        assert!(r2.contains("\"ok\":true"), "missing ok:true in {}", r2);

        // 3. Path traversal on /api/hls/:sessionId/:file -> 400 Bad Request
        let mut s3 = TcpStream::connect(("127.0.0.1", test_port)).unwrap();
        let req3 = format!(
            "GET /api/hls/sess1/.. HTTP/1.1\r\nHost: 127.0.0.1\r\nAuthorization: Bearer {}\r\n\r\n",
            token
        );
        s3.write_all(req3.as_bytes()).unwrap();
        let mut r3 = String::new();
        s3.read_to_string(&mut r3).unwrap();
        assert!(r3.starts_with("HTTP/1.1 400"), "expected 400, got: {}", r3);

        stop_server();
    }
}
