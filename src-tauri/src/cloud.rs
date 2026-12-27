use crate::player;
use crate::remote;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::io::Write;
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::Duration;
use tokio::net::UdpSocket as TokioUdpSocket;
use webrtc::api::interceptor_registry::register_default_interceptors;
use webrtc::api::media_engine::{MediaEngine, MIME_TYPE_H264, MIME_TYPE_OPUS};
use webrtc::api::APIBuilder;
use webrtc::data_channel::data_channel_message::DataChannelMessage;
use webrtc::data_channel::RTCDataChannel;
use webrtc::ice_transport::ice_server::RTCIceServer;
use webrtc::interceptor::registry::Registry;
use webrtc::peer_connection::configuration::RTCConfiguration;
use webrtc::peer_connection::peer_connection_state::RTCPeerConnectionState;
use webrtc::peer_connection::sdp::session_description::RTCSessionDescription;
use webrtc::peer_connection::RTCPeerConnection;
use webrtc::rtp_transceiver::rtp_codec::RTCRtpCodecCapability;
use webrtc::track::track_local::track_local_static_rtp::TrackLocalStaticRTP;
use webrtc::track::track_local::{TrackLocal, TrackLocalWriter};

const CREATE_NO_WINDOW: u32 = 0x08000000;

// === Win32 SendInput FFI for Mouse & Keyboard control from Mobile ===
#[repr(C)]
#[derive(Clone, Copy)]
struct MouseInput {
    dx: i32,
    dy: i32,
    mouse_data: u32,
    dw_flags: u32,
    time: u32,
    dw_extra_info: usize,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct KeybdInput {
    w_vk: u16,
    w_scan: u16,
    dw_flags: u32,
    time: u32,
    dw_extra_info: usize,
}

#[repr(C)]
#[derive(Clone, Copy)]
union InputUnion {
    mi: MouseInput,
    ki: KeybdInput,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct WinInput {
    r#type: u32,
    u: InputUnion,
}

#[link(name = "user32")]
extern "system" {
    fn SendInput(c_inputs: u32, p_inputs: *const WinInput, cb_size: i32) -> u32;
}

const INPUT_MOUSE: u32 = 0;
const INPUT_KEYBOARD: u32 = 1;
const MOUSEEVENTF_MOVE: u32 = 0x0001;
const MOUSEEVENTF_LEFTDOWN: u32 = 0x0002;
const MOUSEEVENTF_LEFTUP: u32 = 0x0004;
const MOUSEEVENTF_RIGHTDOWN: u32 = 0x0008;
const MOUSEEVENTF_RIGHTUP: u32 = 0x0010;
const MOUSEEVENTF_ABSOLUTE: u32 = 0x8000;
const KEYEVENTF_KEYUP: u32 = 0x0002;

fn inject_mouse_abs(x_norm: f64, y_norm: f64) {
    let dx = (x_norm.clamp(0.0, 1.0) * 65535.0).round() as i32;
    let dy = (y_norm.clamp(0.0, 1.0) * 65535.0).round() as i32;
    let inp = WinInput {
        r#type: INPUT_MOUSE,
        u: InputUnion {
            mi: MouseInput {
                dx,
                dy,
                mouse_data: 0,
                dw_flags: MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE,
                time: 0,
                dw_extra_info: 0,
            },
        },
    };
    unsafe {
        SendInput(1, &inp, std::mem::size_of::<WinInput>() as i32);
    }
}

fn inject_mouse_button(btn: &str, down: bool) {
    let flag = match (btn, down) {
        ("right", true) => MOUSEEVENTF_RIGHTDOWN,
        ("right", false) => MOUSEEVENTF_RIGHTUP,
        (_, true) => MOUSEEVENTF_LEFTDOWN,
        (_, false) => MOUSEEVENTF_LEFTUP,
    };
    let inp = WinInput {
        r#type: INPUT_MOUSE,
        u: InputUnion {
            mi: MouseInput {
                dx: 0,
                dy: 0,
                mouse_data: 0,
                dw_flags: flag,
                time: 0,
                dw_extra_info: 0,
            },
        },
    };
    unsafe {
        SendInput(1, &inp, std::mem::size_of::<WinInput>() as i32);
    }
}

fn inject_key(vk: u16, down: bool) {
    if vk == 0 || vk > 0xFE {
        return;
    }
    let inp = WinInput {
        r#type: INPUT_KEYBOARD,
        u: InputUnion {
            ki: KeybdInput {
                w_vk: vk,
                w_scan: 0,
                dw_flags: if down { 0 } else { KEYEVENTF_KEYUP },
                time: 0,
                dw_extra_info: 0,
            },
        },
    };
    unsafe {
        SendInput(1, &inp, std::mem::size_of::<WinInput>() as i32);
    }
}

// === Public Models ===

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudGamingStatus {
    pub ready: bool,
    pub engine: String, // "monhub-native"
    pub ffmpeg_available: bool,
    pub hw_encoder: String,
    pub vigem_installed: bool,
    pub active_sessions: usize,
    pub lan_ip: Option<String>,
    pub tailscale_ip: Option<String>,
    pub pc_name: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudOfferRequest {
    pub sdp: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub fps: Option<u32>,
    pub bitrate_kbps: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudOfferResponse {
    pub session_id: String,
    pub sdp: String,
    pub encoder: String,
    pub vigem_active: bool,
    pub width: u32,
    pub height: u32,
    pub fps: u32,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "t")]
enum MobileInputPacket {
    #[serde(rename = "gp")]
    Gamepad {
        b: u16,
        lx: i16,
        ly: i16,
        rx: i16,
        ry: i16,
        lt: u8,
        rt: u8,
    },
    #[serde(rename = "mouse_move")]
    MouseMove { x: f64, y: f64 },
    #[serde(rename = "mouse_btn")]
    MouseBtn { btn: String, down: bool },
    #[serde(rename = "key")]
    Key { vk: u16, down: bool },
}

struct CloudSession {
    stop_flag: Arc<AtomicBool>,
    video_child: Arc<Mutex<Option<Child>>>,
    audio_child: Arc<Mutex<Option<Child>>>,
    peer: Arc<RTCPeerConnection>,
}

impl CloudSession {
    fn shutdown(&self) {
        self.stop_flag.store(true, Ordering::SeqCst);
        if let Ok(mut guard) = self.video_child.lock() {
            if let Some(mut child) = guard.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
        if let Ok(mut guard) = self.audio_child.lock() {
            if let Some(mut child) = guard.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
        let peer = self.peer.clone();
        cloud_rt().spawn(async move {
            let _ = peer.close().await;
        });
    }
}

static CLOUD_RT: OnceLock<tokio::runtime::Runtime> = OnceLock::new();
static ACTIVE_SESSIONS: OnceLock<Mutex<HashMap<String, Arc<CloudSession>>>> = OnceLock::new();

fn cloud_rt() -> &'static tokio::runtime::Runtime {
    CLOUD_RT.get_or_init(|| {
        tokio::runtime::Builder::new_multi_thread()
            .worker_threads(4)
            .enable_all()
            .build()
            .expect("failed to build MonHub Cloud Tokio runtime")
    })
}

fn sessions_map() -> &'static Mutex<HashMap<String, Arc<CloudSession>>> {
    ACTIVE_SESSIONS.get_or_init(|| Mutex::new(HashMap::new()))
}

pub fn is_vigem_bus_installed() -> bool {
    let driver_paths = [
        r"C:\Program Files\Nefarius Software Solutions\ViGEm Bus Driver",
        r"C:\Windows\System32\drivers\ViGEmBus.sys",
    ];
    if driver_paths.iter().any(|p| Path::new(p).exists()) {
        return true;
    }
    if let Ok(out) = Command::new("sc")
        .args(["query", "ViGEmBus"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        if out.status.success() {
            let s = String::from_utf8_lossy(&out.stdout).to_lowercase();
            return s.contains("running") || s.contains("stopped") || s.contains("vigembus");
        }
    }
    false
}

pub fn detect_cloud_status() -> CloudGamingStatus {
    let ffmpeg_available = player::find_binary("ffmpeg").is_some();
    let hw_encoder = if ffmpeg_available {
        remote::detect_hw_encoder().to_string()
    } else {
        "none".to_string()
    };
    let active_sessions = sessions_map().lock().map(|m| m.len()).unwrap_or(0);
    let pc_name = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "MonHub PC".to_string());

    CloudGamingStatus {
        ready: ffmpeg_available,
        engine: "monhub-native".to_string(),
        ffmpeg_available,
        hw_encoder,
        vigem_installed: is_vigem_bus_installed(),
        active_sessions,
        lan_ip: remote::detect_lan_ip(),
        tailscale_ip: remote::detect_tailscale_ip(),
        pc_name,
    }
}

pub fn install_vigem_driver() -> Result<String, String> {
    if is_vigem_bus_installed() {
        return Ok("Le pilote manette virtuelle ViGEmBus est déjà installé sur ce PC.".to_string());
    }

    let ps_script = "Write-Host '=== Installation du pilote manette virtuelle ViGEmBus (MonHub Cloud) ===' -ForegroundColor Cyan; \
winget install --id Nefarius.ViGEmBus -e --accept-package-agreements --accept-source-agreements; \
Write-Host ''; Write-Host 'Installation terminée ! Clique sur Actualiser dans MonHub PC.' -ForegroundColor Green; \
Pause";

    match Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_script])
        .spawn()
    {
        Ok(_) => Ok(
            "Installation du pilote ViGEmBus lancée via winget (accepte la fenêtre Windows)."
                .to_string(),
        ),
        Err(_) => {
            let _ = Command::new("cmd")
                .args([
                    "/C",
                    "start",
                    "",
                    "https://github.com/nefarius/ViGEmBus/releases/latest",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
            Ok("Page officielle ViGEmBus ouverte dans ton navigateur.".to_string())
        }
    }
}

pub fn stop_session(session_id: &str) -> bool {
    let removed = sessions_map()
        .lock()
        .ok()
        .and_then(|mut m| m.remove(session_id));
    if let Some(sess) = removed {
        sess.shutdown();
        crate::gamemode::disable_game_mode(true);
        true
    } else {
        false
    }
}

pub fn shutdown_all_cloud_sessions() {
    let all: Vec<Arc<CloudSession>> = sessions_map()
        .lock()
        .ok()
        .map(|mut m| m.drain().map(|(_, v)| v).collect())
        .unwrap_or_default();
    let had_any = !all.is_empty();
    for s in all {
        s.shutdown();
    }
    if had_any {
        crate::gamemode::disable_game_mode(true);
    }
}

fn build_video_ffmpeg_args(
    use_ddagrab: bool,
    encoder: &str,
    width: u32,
    height: u32,
    fps: u32,
    bitrate_kbps: u32,
    rtp_port: u16,
) -> Vec<String> {
    let mut args: Vec<String> = vec![
        "-hide_banner".into(),
        "-loglevel".into(),
        "error".into(),
    ];

    if use_ddagrab {
        args.extend([
            "-f".into(),
            "lavfi".into(),
            "-i".into(),
            format!("ddagrab=framerate={}:draw_mouse=1", fps),
            "-vf".into(),
            format!(
                "hwdownload,format=bgra,scale={}:{}:flags=fast_bilinear,format=yuv420p",
                width, height
            ),
        ]);
    } else {
        args.extend([
            "-f".into(),
            "gdigrab".into(),
            "-framerate".into(),
            fps.to_string(),
            "-draw_mouse".into(),
            "1".into(),
            "-i".into(),
            "desktop".into(),
            "-vf".into(),
            format!("scale={}:{}:flags=fast_bilinear,format=yuv420p", width, height),
        ]);
    }

    let br = format!("{}k", bitrate_kbps);
    let buf = format!("{}k", (bitrate_kbps / 2).max(1500));
    let gop = fps.to_string();

    match encoder {
        "h264_nvenc" => {
            args.extend([
                "-c:v".into(),
                "h264_nvenc".into(),
                "-preset".into(),
                "p1".into(),
                "-tune".into(),
                "ull".into(),
                "-rc".into(),
                "cbr".into(),
                "-b:v".into(),
                br.clone(),
                "-maxrate".into(),
                br,
                "-bufsize".into(),
                buf,
                "-g".into(),
                gop,
                "-bf".into(),
                "0".into(),
                "-profile:v".into(),
                "baseline".into(),
            ]);
        }
        "h264_amf" => {
            args.extend([
                "-c:v".into(),
                "h264_amf".into(),
                "-usage".into(),
                "ultralowlatency".into(),
                "-quality".into(),
                "speed".into(),
                "-rc".into(),
                "cbr".into(),
                "-b:v".into(),
                br.clone(),
                "-maxrate".into(),
                br,
                "-bufsize".into(),
                buf,
                "-g".into(),
                gop,
                "-bf".into(),
                "0".into(),
                "-profile:v".into(),
                "constrained_baseline".into(),
            ]);
        }
        "h264_qsv" => {
            args.extend([
                "-c:v".into(),
                "h264_qsv".into(),
                "-preset".into(),
                "veryfast".into(),
                "-low_power".into(),
                "1".into(),
                "-b:v".into(),
                br.clone(),
                "-maxrate".into(),
                br,
                "-bufsize".into(),
                buf,
                "-g".into(),
                gop,
                "-bf".into(),
                "0".into(),
                "-profile:v".into(),
                "baseline".into(),
            ]);
        }
        _ => {
            args.extend([
                "-c:v".into(),
                "libx264".into(),
                "-preset".into(),
                "ultrafast".into(),
                "-tune".into(),
                "zerolatency".into(),
                "-b:v".into(),
                br.clone(),
                "-maxrate".into(),
                br,
                "-bufsize".into(),
                buf,
                "-g".into(),
                gop,
                "-bf".into(),
                "0".into(),
                "-profile:v".into(),
                "baseline".into(),
            ]);
        }
    }

    args.extend([
        "-an".into(),
        "-payload_type".into(),
        "96".into(),
        "-f".into(),
        "rtp".into(),
        format!("rtp://127.0.0.1:{}?pkt_size=1200", rtp_port),
    ]);

    args
}

fn spawn_video_ffmpeg(
    ffmpeg_bin: &str,
    encoder: &str,
    width: u32,
    height: u32,
    fps: u32,
    bitrate_kbps: u32,
    rtp_port: u16,
) -> Result<Child, String> {
    // 1. Try DXGI Desktop Duplication (ddagrab) first — GPU zero-copy, captures fullscreen games!
    let dda_args = build_video_ffmpeg_args(true, encoder, width, height, fps, bitrate_kbps, rtp_port);
    if let Ok(mut child) = Command::new(ffmpeg_bin)
        .args(&dda_args)
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
    {
        thread::sleep(Duration::from_millis(280));
        if child.try_wait().ok().flatten().is_none() {
            return Ok(child);
        }
    }

    // 2. Fallback to gdigrab with same encoder
    let gdi_args = build_video_ffmpeg_args(false, encoder, width, height, fps, bitrate_kbps, rtp_port);
    if let Ok(mut child) = Command::new(ffmpeg_bin)
        .args(&gdi_args)
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
    {
        thread::sleep(Duration::from_millis(250));
        if child.try_wait().ok().flatten().is_none() {
            return Ok(child);
        }
    }

    // 3. Last resort: gdigrab + software libx264 zerolatency
    let sw_args = build_video_ffmpeg_args(false, "libx264", width, height, fps, bitrate_kbps, rtp_port);
    Command::new(ffmpeg_bin)
        .args(&sw_args)
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Impossible de démarrer la capture écran FFmpeg : {}", e))
}

fn spawn_wasapi_opus_pipeline(
    ffmpeg_bin: String,
    rtp_port: u16,
    stop_flag: Arc<AtomicBool>,
    audio_child_slot: Arc<Mutex<Option<Child>>>,
) {
    thread::spawn(move || {
        if wasapi::initialize_mta().is_err() {
            return;
        }
        let Ok(device) = wasapi::get_default_device(&wasapi::Direction::Render) else {
            return;
        };
        let Ok(mut audio_client) = device.get_iaudioclient() else {
            return;
        };

        let desired_format = wasapi::WaveFormat::new(
            16,
            16,
            &wasapi::SampleType::Int,
            48_000,
            2,
            None,
        );
        let Ok((_def_time, min_time)) = audio_client.get_periods() else {
            return;
        };
        if audio_client
            .initialize_client(
                &desired_format,
                min_time,
                &wasapi::Direction::Capture,
                &wasapi::ShareMode::Shared,
                true, // autoconvert to 48kHz 16-bit stereo!
            )
            .is_err()
        {
            return;
        }
        let Ok(h_event) = audio_client.set_get_eventhandle() else {
            return;
        };
        let Ok(capture_client) = audio_client.get_audiocaptureclient() else {
            return;
        };

        let Ok(mut child) = Command::new(&ffmpeg_bin)
            .args([
                "-hide_banner",
                "-loglevel",
                "error",
                "-f",
                "s16le",
                "-ar",
                "48000",
                "-ac",
                "2",
                "-i",
                "pipe:0",
                "-c:a",
                "libopus",
                "-b:a",
                "128k",
                "-application",
                "lowdelay",
                "-frame_duration",
                "20",
                "-payload_type",
                "111",
                "-f",
                "rtp",
                &format!("rtp://127.0.0.1:{}", rtp_port),
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
        else {
            return;
        };

        let Some(mut stdin) = child.stdin.take() else {
            let _ = child.kill();
            return;
        };

        if let Ok(mut guard) = audio_child_slot.lock() {
            *guard = Some(child);
        }

        if audio_client.start_stream().is_err() {
            return;
        }

        let mut sample_queue: VecDeque<u8> = VecDeque::with_capacity(16_384);
        while !stop_flag.load(Ordering::Relaxed) {
            let _ = h_event.wait_for_event(50);
            if stop_flag.load(Ordering::Relaxed) {
                break;
            }
            if capture_client.read_from_device_to_deque(&mut sample_queue).is_ok()
                && !sample_queue.is_empty()
            {
                let (a, b) = sample_queue.as_slices();
                if (!a.is_empty() && stdin.write_all(a).is_err())
                    || (!b.is_empty() && stdin.write_all(b).is_err())
                {
                    break;
                }
                sample_queue.clear();
            }
        }

        let _ = audio_client.stop_stream();
    });
}

fn attach_input_channel(
    dc: Arc<RTCDataChannel>,
    stop_flag: Arc<AtomicBool>,
    vigem_holder: Arc<Mutex<Option<vigem_client::Xbox360Wired<vigem_client::Client>>>>,
) {
    dc.on_message(Box::new(move |msg: DataChannelMessage| {
        let stop = stop_flag.clone();
        let vigem = vigem_holder.clone();
        Box::pin(async move {
            if stop.load(Ordering::Relaxed) {
                return;
            }
            let Ok(text) = std::str::from_utf8(&msg.data) else {
                return;
            };
            let Ok(pkt) = serde_json::from_str::<MobileInputPacket>(text) else {
                return;
            };
            match pkt {
                MobileInputPacket::Gamepad {
                    b,
                    lx,
                    ly,
                    rx,
                    ry,
                    lt,
                    rt,
                } => {
                    if let Ok(mut guard) = vigem.lock() {
                        if let Some(target) = guard.as_mut() {
                            let gp = vigem_client::XGamepad {
                                buttons: vigem_client::XButtons { raw: b },
                                left_trigger: lt,
                                right_trigger: rt,
                                thumb_lx: lx,
                                thumb_ly: ly,
                                thumb_rx: rx,
                                thumb_ry: ry,
                            };
                            let _ = target.update(&gp);
                        }
                    }
                }
                MobileInputPacket::MouseMove { x, y } => {
                    inject_mouse_abs(x, y);
                }
                MobileInputPacket::MouseBtn { btn, down } => {
                    inject_mouse_button(&btn, down);
                }
                MobileInputPacket::Key { vk, down } => {
                    inject_key(vk, down);
                }
            }
        })
    }));
}

fn try_create_virtual_gamepad() -> Option<vigem_client::Xbox360Wired<vigem_client::Client>> {
    let client = vigem_client::Client::connect().ok()?;
    let id = vigem_client::TargetId::XBOX360_WIRED;
    let mut target = vigem_client::Xbox360Wired::new(client, id);
    target.plugin().ok()?;
    target.wait_ready().ok()?;
    Some(target)
}

pub fn start_webrtc_session(req: CloudOfferRequest) -> Result<CloudOfferResponse, String> {
    let Some(ffmpeg_bin) = player::find_binary("ffmpeg") else {
        return Err("FFmpeg est introuvable sur ce PC — requis pour MonHub Cloud.".to_string());
    };

    // Only 1 active Cloud Gaming stream at a time to protect GPU & controller state
    shutdown_all_cloud_sessions();

    // Automatically activate Mode Jeu (freeze background apps + trim RAM + High Performance power plan)
    // for maximum FPS during Cloud Gaming! Restored automatically when the stream ends.
    let _ = crate::gamemode::enable_game_mode(true, false);

    let width = req.width.unwrap_or(1280).clamp(640, 1920) & !1;
    let height = req.height.unwrap_or(720).clamp(360, 1080) & !1;
    let fps = req.fps.unwrap_or(60).clamp(24, 60);
    let bitrate_kbps = req.bitrate_kbps.unwrap_or(8000).clamp(2000, 24000);
    let encoder = remote::detect_hw_encoder().to_string();

    cloud_rt().block_on(async move {
        let mut m = MediaEngine::default();
        m.register_default_codecs()
            .map_err(|e| format!("Erreur codecs WebRTC : {}", e))?;

        let mut registry = Registry::new();
        registry = register_default_interceptors(registry, &mut m)
            .map_err(|e| format!("Erreur interceptors WebRTC : {}", e))?;

        let api = APIBuilder::new()
            .with_media_engine(m)
            .with_interceptor_registry(registry)
            .build();

        let rtc_config = RTCConfiguration {
            ice_servers: vec![RTCIceServer {
                urls: vec!["stun:stun.l.google.com:19302".to_string()],
                ..Default::default()
            }],
            ..Default::default()
        };

        let peer = Arc::new(
            api.new_peer_connection(rtc_config)
                .await
                .map_err(|e| format!("Erreur création PeerConnection : {}", e))?,
        );

        let video_track = Arc::new(TrackLocalStaticRTP::new(
            RTCRtpCodecCapability {
                mime_type: MIME_TYPE_H264.to_owned(),
                clock_rate: 90_000,
                channels: 0,
                sdp_fmtp_line: "level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f".to_owned(),
                rtcp_feedback: vec![],
            },
            "monhub-video".to_owned(),
            "monhub-cloud".to_owned(),
        ));

        let audio_track = Arc::new(TrackLocalStaticRTP::new(
            RTCRtpCodecCapability {
                mime_type: MIME_TYPE_OPUS.to_owned(),
                clock_rate: 48_000,
                channels: 2,
                sdp_fmtp_line: "minptime=10;useinbandfec=1".to_owned(),
                rtcp_feedback: vec![],
            },
            "monhub-audio".to_owned(),
            "monhub-cloud".to_owned(),
        ));

        peer.add_track(Arc::clone(&video_track) as Arc<dyn TrackLocal + Send + Sync>)
            .await
            .map_err(|e| format!("Erreur ajout piste vidéo : {}", e))?;

        peer.add_track(Arc::clone(&audio_track) as Arc<dyn TrackLocal + Send + Sync>)
            .await
            .map_err(|e| format!("Erreur ajout piste audio : {}", e))?;

        let stop_flag = Arc::new(AtomicBool::new(false));
        let virtual_gp = try_create_virtual_gamepad();
        let vigem_active = virtual_gp.is_some();
        let vigem_holder = Arc::new(Mutex::new(virtual_gp));

        // Attach input DataChannel listener (controller + mouse + keyboard)
        {
            let stop_dc = stop_flag.clone();
            let vigem_dc = vigem_holder.clone();
            peer.on_data_channel(Box::new(move |dc: Arc<RTCDataChannel>| {
                attach_input_channel(dc, stop_dc.clone(), vigem_dc.clone());
                Box::pin(async {})
            }));
        }

        // Bind local UDP sockets for FFmpeg RTP ingest
        let video_udp = TokioUdpSocket::bind("127.0.0.1:0")
            .await
            .map_err(|e| format!("Erreur socket UDP vidéo : {}", e))?;
        let video_port = video_udp
            .local_addr()
            .map_err(|e| format!("Erreur port UDP vidéo : {}", e))?
            .port();

        let audio_udp = TokioUdpSocket::bind("127.0.0.1:0")
            .await
            .map_err(|e| format!("Erreur socket UDP audio : {}", e))?;
        let audio_port = audio_udp
            .local_addr()
            .map_err(|e| format!("Erreur port UDP audio : {}", e))?
            .port();

        // Parse and apply remote offer SDP
        let offer = RTCSessionDescription::offer(req.sdp)
            .map_err(|e| format!("Offre WebRTC SDP invalide : {}", e))?;
        peer.set_remote_description(offer)
            .await
            .map_err(|e| format!("Erreur setRemoteDescription : {}", e))?;

        let answer = peer
            .create_answer(None)
            .await
            .map_err(|e| format!("Erreur createAnswer : {}", e))?;

        let mut gather_complete = peer.gathering_complete_promise().await;
        peer.set_local_description(answer)
            .await
            .map_err(|e| format!("Erreur setLocalDescription : {}", e))?;

        // Wait up to 2.5s for ICE candidates gathering
        let _ = tokio::time::timeout(Duration::from_millis(2500), gather_complete.recv()).await;

        let local_desc = peer
            .local_description()
            .await
            .ok_or_else(|| "Réponse SDP locale introuvable".to_string())?;

        // Start FFmpeg GPU screen capture + RTP stream
        let v_child = spawn_video_ffmpeg(
            &ffmpeg_bin,
            &encoder,
            width,
            height,
            fps,
            bitrate_kbps,
            video_port,
        )?;
        let video_child_slot = Arc::new(Mutex::new(Some(v_child)));
        let audio_child_slot = Arc::new(Mutex::new(None));

        // Start WASAPI Loopback -> Opus RTP stream (non-fatal if no audio device)
        spawn_wasapi_opus_pipeline(
            ffmpeg_bin.clone(),
            audio_port,
            stop_flag.clone(),
            audio_child_slot.clone(),
        );

        // Forward video RTP packets from localhost UDP into WebRTC video track
        {
            let stop_v = stop_flag.clone();
            let v_track = video_track.clone();
            tokio::spawn(async move {
                let mut buf = vec![0u8; 2048];
                while !stop_v.load(Ordering::Relaxed) {
                    match tokio::time::timeout(
                        Duration::from_millis(250),
                        video_udp.recv(&mut buf),
                    )
                    .await
                    {
                        Ok(Ok(n)) if n > 0 => {
                            let _ = v_track.write(&buf[..n]).await;
                        }
                        Ok(Err(_)) => break,
                        _ => {}
                    }
                }
            });
        }

        // Forward audio RTP packets from localhost UDP into WebRTC audio track
        {
            let stop_a = stop_flag.clone();
            let a_track = audio_track.clone();
            tokio::spawn(async move {
                let mut buf = vec![0u8; 2048];
                while !stop_a.load(Ordering::Relaxed) {
                    match tokio::time::timeout(
                        Duration::from_millis(250),
                        audio_udp.recv(&mut buf),
                    )
                    .await
                    {
                        Ok(Ok(n)) if n > 0 => {
                            let _ = a_track.write(&buf[..n]).await;
                        }
                        Ok(Err(_)) => break,
                        _ => {}
                    }
                }
            });
        }

        let session_id = remote::generate_secure_token(12);
        let session = Arc::new(CloudSession {
            stop_flag: stop_flag.clone(),
            video_child: video_child_slot,
            audio_child: audio_child_slot,
            peer: peer.clone(),
        });

        // Auto-cleanup when mobile client disconnects
        {
            let sid = session_id.clone();
            let vigem_cleanup = vigem_holder.clone();
            peer.on_peer_connection_state_change(Box::new(move |state: RTCPeerConnectionState| {
                let sid_inner = sid.clone();
                let vigem_inner = vigem_cleanup.clone();
                Box::pin(async move {
                    if matches!(
                        state,
                        RTCPeerConnectionState::Failed
                            | RTCPeerConnectionState::Closed
                            | RTCPeerConnectionState::Disconnected
                    ) {
                        if let Ok(mut g) = vigem_inner.lock() {
                            *g = None; // Unplug virtual Xbox controller cleanly
                        }
                        stop_session(&sid_inner);
                    }
                })
            }));
        }

        if let Ok(mut map) = sessions_map().lock() {
            map.insert(session_id.clone(), session);
        }

        Ok(CloudOfferResponse {
            session_id,
            sdp: local_desc.sdp,
            encoder,
            vigem_active,
            width,
            height,
            fps,
        })
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detect_cloud_status_reports_native_monhub_engine() {
        let status = detect_cloud_status();
        assert_eq!(status.engine, "monhub-native");
        assert!(!status.pc_name.is_empty());
    }
}
