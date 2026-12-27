# MonHub Mobile — Phase 1 Design Document
**Date**: 2026-12-27
**Scope**: Mobile App Core Architecture (Touch + Gamepad) + PC Companion Remote Server (QR Pairing & Tailscale/LAN) + Adaptive Video/Movies/Clips Streaming

---

## 1. Intent & Why

The user wants a real installable **Android `.apk` companion app** (**MonHub Mobile**) paired with **MonHub Launcher (Windows PC)** that works seamlessly both **at home on Wi-Fi** and **away from home on 4G/5G or external Wi-Fi**.

Rather than a bare remote-control panel, MonHub Mobile must feel like an interactive, enjoyable pocket extension of the PC launcher, designed from day one for both **smooth touch ergonomics (portrait & landscape)** and **full Bluetooth gamepad navigation** (D-Pad / analog stick / A-B / bumpers).

The complete vision spans 3 incremental phases:
- **Phase 1 (this design)**: Core mobile app architecture (touch + gamepad shell), PC Companion HTTP server with QR pairing & automatic LAN/Tailscale switching, and **full high-quality streaming of PC Movies, Videos, and Game Captures/Clips** (Direct Play in Wi-Fi + FFmpeg adaptive/selectable transcoding for 4G/5G).
- **Phase 2 (future)**: Remote Mod Manager (browse profiles, toggle mods, Vanilla/Modded switch, upload/install mods, edit configs) + Mobile-adapted Three.js 3D Vinyl Turntable controlling Spotify/Deezer on PC.
- **Phase 3 (future)**: Interactive Games Library (remote launch, live Steam download progress) + Personal Cloud Gaming (PC Sunshine integration + 1-tap Moonlight stream launch with Bluetooth controller).

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals (Phase 1)
1. **Real Android `.apk` deliverable** built cleanly via **Capacitor** + **GitHub Actions** (`ubuntu-latest` with Android SDK preinstalled) and attached directly to `v*` **GitHub Releases** (plus `workflow_dispatch` manual builds) so the user can download and install `MonHub-Mobile.apk` in 1 tap on Android without installing Android Studio/SDK on Windows.
2. **Always-available PC Companion Server (System Tray + Autostart)**: Closing MonHub PC with `X` minimizes to the **Windows System Tray** (menu: *Ouvrir MonHub*, *État serveur mobile*, *Quitter MonHub*) so the companion server stays online while away from home, plus an optional **"Démarrer avec Windows"** toggle (`HKCU\...\Run`).
3. **Zero-friction pairing & dual-network roaming**: Scan a QR code inside MonHub PC Settings (or paste pairing code). Automatically connect via **Local LAN** when on home Wi-Fi (maximum speed) and **Tailscale VPN** (`100.x.y.z`, already installed on PC) when on 4G/5G or external Wi-Fi — zero router port forwarding.
4. **High-reliability, high-quality video streaming**:
   - **Direct Play** (`206 Partial Content` HTTP Range) for native MP4/WebM over fast connections (0% quality loss, instant seek).
   - **FFmpeg HLS Live Transcoding** (`1080p`, `720p`, `480p`, plus `Auto` fallback) for MKV/AVI/unsupported audio (AC3/DTS/5.1) or constrained 4G/5G connections, with hardware encoder detection (`h264_nvenc` / `h264_qsv` / `h264_amf`) and automatic `libx264` fallback.
   - Multi-audio track switching, WebVTT subtitle track support, and **cross-device PC ↔ Android resume playback** — tracked **exclusively for Movies (`category === "movie"`) and long videos (`>= 5 min`)**, never for short clips.
5. **All 3 PC media categories organized cleanly**: Mirrors MonHub PC's exact 3-way categorization — **Films & Séries** (`movie`), **Captures & Clips** (`capture`, grouped by canonical game folders like Valorant, GTA V, Rocket League, sorted newest first), and **Autres vidéos** (`other`, e.g. drone / Filmora / misc videos) — plus a **Télécharger / Partager** action on clips & other videos.
6. **First-class Touch + Bluetooth Gamepad UX**:
   - Adaptive layout: **Bottom Tab Bar** in portrait (thumb-friendly), **Left Navigation Rail** in landscape/gamepad mode (Switch / Steam Deck feel).
   - Full HTML5 Gamepad API navigation (D-Pad/Stick spatial focus, A confirm, B back, LB/RB tab switch or `-10s/+10s` seek, LT/RT `-30s/+30s` seek, Y quality/audio menu).
   - Touch video gestures: tap HUD toggle, double-tap left/right `-10s/+10s`, auto-landscape fullscreen rotation.
7. **Future-ready shell**: Clean tabbed architecture housing Phase 1 (**Vidéos**, **PC / Connexion**) alongside clearly structured slots for Phase 2 (**Musique**, **Mods**) and Phase 3 (**Jeux**).

### Non-Goals (Phase 1)
- No game launching, Steam downloads, mod editing, 3D vinyl turntable, or Sunshine/Moonlight cloud gaming in Phase 1 (deferred cleanly to Phases 2 & 3).
- No public cloud relay server, third-party accounts, or Google Play Store publishing (private self-hosted Tailscale + direct APK sideloading).
- No offline full-movie syncing/transcode queue (only direct clip download/share for short clips).

### Anti-Goals (What Would Make Phase 1 Fail)
- **Stuttering/unwatchable MKV or 5G playback** caused by trying to force raw un-transcoded Matroska streams over mobile WebView or leaving zombie FFmpeg processes running on PC.
- **Unusable gamepad focus** (losing focus on modals/players, requiring touch to escape the player, or un-scrollable off-screen focus).
- **Security holes**: exposing arbitrary PC filesystem paths via query strings, or leaving the companion server unauthenticated on the LAN.
- **Breaking MonHub PC**: slowing down desktop startup or touching desktop Tauri builds negatively.

---

## 3. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
|---|---|---|---|
| **1. Capacitor APK (React + TS + Tailwind + Three.js) + Embedded Rust Companion Server** | Dedicated `mobile/` workspace built with React/TS/Vite wrapped in Capacitor Android, talking to an authenticated HTTP/HLS companion server inside `src-tauri/`. Built into `.apk` via GitHub Actions. | Shares React + Three.js skillset/components (critical for Phase 2's 3D Vinyl Turntable); fast iteration; zero Android SDK needed on Windows. Video player uses HTML5 `<video>` + `hls.js` inside Android Chromium WebView (needs HLS for MKV/adaptive bitrate rather than raw Matroska). | **Picked by user** |
| **2. Pure Native Kotlin / Jetpack Compose** | Separate Android Studio project in Kotlin with native ExoPlayer and custom OpenGL/Filament rendering. | Native ExoPlayer & background services, but cannot reuse React UI or Phase 2 Three.js 3D Turntable (2x maintenance + mandatory local Android SDK/NDK). | Rejected |
| **3. Tauri v2 Mobile (Android)** | Compile the existing Tauri repo for `aarch64-linux-android`. | Heavy NDK/Rust cross-compile setup and `#[cfg(target_os = "windows")]` guards across all 10 Windows-specific Rust modules, while the phone needs zero local Rust logic. | Rejected |

---

## 4. Technical Architecture

### 4.1 Repository Layout
```text
c:\project\monhublauncher\
├── src/                          # Existing Desktop React UI:
│   ├── components/SettingsView.tsx     # + "Application Mobile & Serveur Distant" card (QR, Tray, Autostart)
│   ├── components/MoviesView.tsx       # + Synced watch progress bars & "Reprendre" badge on Films
│   └── components/VideoPlayerModal.tsx # + Cross-device resume load/save for Films & videos >= 5 min
├── src-tauri/
│   ├── Cargo.toml                # Enable Tauri `tray-icon` feature for Windows System Tray
│   └── src/
│       ├── lib.rs                # System Tray setup, hide-on-close when tray active, autostart & progress commands
│       ├── remote.rs             # NEW: Companion HTTP API + Auth + Tailscale/LAN IP + HLS session manager
│       ├── player.rs             # Existing desktop media server (shared probe/subtitle/ffmpeg helpers)
│       ├── movies.rs             # Existing media scanner + deterministic mediaId + thumbnail cache
│       └── models.rs             # Extended AppConfig with RemoteServerConfig + VideoProgress map
├── mobile/                       # NEW: Isolated Capacitor + React + TS + Tailwind v4 Android project
│   ├── package.json
│   ├── capacitor.config.ts
│   ├── android/                  # Generated Capacitor Android Gradle project (cleartext LAN/Tailscale allowed)
│   └── src/
│       ├── api/remoteClient.ts   # Dual-endpoint (LAN + Tailscale) racing client + Bearer auth
│       ├── hooks/useMobileGamepad.ts
│       ├── components/
│       │   ├── AppShell.tsx      # Adaptive Portrait BottomBar / Landscape LeftRail + PC status pill
│       │   ├── PairingScreen.tsx # QR scanner (jsQR) + manual URL/token form + connection tester
│       │   ├── VideosTab.tsx     # Continue Watching + 3 segments: Films / Captures & Clips / Autres vidéos
│       │   ├── MobilePlayer.tsx  # Direct Play + hls.js adaptive player (touch gestures + gamepad + audio/subs)
│       │   ├── PcStatusTab.tsx   # PC drives, LAN/Tailscale latency, quality defaults, re-pair/disconnect
│       │   └── ComingSoonTab.tsx # Clean roadmap slots for Musique 3D, Mods, Jeux & Cloud
│       └── App.tsx
└── .github/workflows/
    ├── release.yml               # Extended with `publish-android` job attaching MonHub-Mobile.apk to v* Releases
    └── build-android.yml         # Standalone manual workflow_dispatch build (with persistent signing secret support)
```

### 4.2 PC Companion Server (`src-tauri/src/remote.rs`)

#### Lifecycle, System Tray & Configuration (`RemoteServerConfig` in `config.json`)
- `enabled: bool` (default `false` until user toggles it ON in **Paramètres → Application Mobile**; once enabled, starts automatically on MonHub PC launch).
- `port: u16` (default `38420`, binds `0.0.0.0:<port>`).
- `authToken: String` (32-byte hex secret generated on first enable; regeneratable via 1-click "Révoquer / Nouveau QR code").
- `minimizeToTray: bool` (default `true` whenever `enabled` is true; user-decided):
  - Enable `tray-icon` feature on `tauri` in `src-tauri/Cargo.toml`.
  - When user clicks the window close button (`X` -> `WindowEvent::CloseRequested`), if `remote.enabled && remote.minimize_to_tray`, intercept close (`api.prevent_close()`), save window state, and `win.hide()` instead of exiting!
  - Tray icon left-click / double-click restores & focuses the main window; right-click menu offers **Ouvrir MonHub**, status label (**Serveur mobile actif :38420**), and **Quitter MonHub** (which cleanly shuts down active FFmpeg HLS sessions and calls `app.exit(0)`).
- `autoStartWindows: bool` (default `false`, toggleable in **Paramètres → Application Mobile**):
  - Manages `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\MonHubLauncher` pointing to `"<exe_path>" --minimized` (no admin rights required); when launched with `--minimized` and `minimizeToTray` is enabled, starts directly in the System Tray with the companion server running!
- `videoProgress: HashMap<String, VideoWatchProgress>` (`positionSecs`, `durationSecs`, `updatedAt`) persisted in `config.json` (backend-owned, preserved across frontend `save_app_config` calls!):
  - **Cross-Device Sync Rules (user-decided)**:
    - Shared between **Desktop** (`VideoPlayerModal.tsx` / `MoviesView.tsx` via Tauri commands `get_video_progress` / `set_video_progress`) and **Mobile** (`POST /api/media/:id/progress`) using the exact same deterministic `mediaId`.
    - **Movies-only filter**: Only persisted when `category == "movie"` OR `durationSecs >= 300.0` (5+ minutes). Short game clips (`capture` / `< 5 min`) are intentionally never saved to resume history.
    - Auto-clears progress when `< 15s` watched or `>= 95%` completed.
- **Windows Firewall**: Display a clear one-click helper / status note in PC Settings (or automatic `netsh advfirewall` check/guidance) so Windows Defender Firewall permits incoming LAN/Tailscale connections on port `38420`.

#### Network Discovery & QR Pairing Payload
- PC command `get_remote_pairing_info()` returns:
  - `enabled`, `port`, `pcName` (`COMPUTERNAME`), `authToken`
  - `lanUrl`: auto-detected non-loopback, non-Tailscale private IPv4 (`192.168.x.x` / `10.x.x.x` / `172.16-31.x.x`)
  - `tailscaleUrl`: auto-detected via `tailscale ip -4` (e.g. `http://100.x.y.z:38420`), plus `tailscaleConnected: bool`
  - `qrPayload`: compact JSON string `{ "v": 1, "name": "...", "lanUrl": "...", "tailscaleUrl": "...", "token": "..." }` rendered as an inline SVG QR code right in MonHub PC Settings (using a tiny local JS QR generator library like `qrcode` — zero external API calls!).

#### Security Model
- Every `/api/*` endpoint checks `Authorization: Bearer <token>` OR `?auth=<token>` (for `<video>`, `<img>`, `<track>`, and HLS segment URLs).
- **Opaque Media IDs**: Every scanned `MovieEntry` gets a deterministic `mediaId` (16-hex-char hash of its canonical lowercase file path, matching `movies.rs` thumbnail naming). A synchronized in-memory `HashMap<String, MovieEntry>` maps `mediaId -> MovieEntry`. No client-supplied filesystem path is ever opened or passed to FFmpeg.
- CORS headers restricted cleanly to Capacitor origins (`https://localhost`, `http://localhost`, `capacitor://localhost`) plus local dev origin.

#### HTTP API Endpoints (Phase 1)
| Method & Path | Purpose |
|---|---|
| `GET /api/ping` | Auth check + PC name + server version + `ffmpegAvailable` + `hwEncoder` |
| `GET /api/status` | PC drives (`get_drives_info`), media counts, active transcode status |
| `GET /api/media` | Full list of all 3 PC categories (`movie`, `capture`, `other`) with opaque `mediaId`, `category`, `group`, `title`, `sizeMb`, `createdAt`, `hasThumb`, and synced `progress` (for movies / long videos) |
| `POST /api/media/rescan` | Triggers fresh `movies::scan_movies()` + returns updated catalog |
| `GET /api/media/:id/thumb` | Serves cached JPEG thumbnail (extracts on-demand via FFmpeg if missing!) |
| `GET /api/media/:id/probe` | Runs `probe_media_tracks` -> returns duration, video codec, audio tracks, subtitle tracks, `canDirectPlay` |
| `GET /api/media/:id/direct` | Direct Play file stream with full `206 Partial Content` HTTP Range support (and optional `?download=1` `Content-Disposition: attachment` for saving/sharing clips) |
| `POST /api/media/:id/hls/start` | Starts a managed FFmpeg HLS transcode session (`quality`: `1080p`\|`720p`\|`480p`\|`copy`, `audioIdx`, `startSec`) -> returns `{ sessionId, playlistUrl, startOffsetSec }` |
| `GET /api/hls/:sessionId/:file` | Serves live `.m3u8` manifest and `.ts` segments (waits briefly if requested segment is still finalizing) |
| `DELETE /api/hls/:sessionId` | Cleanly kills FFmpeg & removes session temp directory |
| `GET /api/media/:id/subtitle/:subIdx` | Serves WebVTT subtitle track via FFmpeg |
| `POST /api/media/:id/progress` | Persists watch position `{ positionSecs, durationSecs }` |

### 4.3 Video Streaming & Adaptive Quality Pipeline

To guarantee **zero quality loss on good Wi-Fi** AND **reliable smooth playback on weak 4G/5G**:

1. **Probe First**: When the user opens a movie or clip, mobile calls `GET /api/media/:id/probe`.
2. **Mode Selection**:
   - **Quality = `Auto` (default)**:
     - On **LAN (`lanUrl`)**: picks **Direct Play** if MP4/WebM + H.264/HEVC/VP9 + AAC/Opus stereo (0% transcode, instant seek, 100% original bitrate!). If MKV/AVI/DTS/AC3/multi-audio, picks **HLS Remux (`copy` video + AAC 192k audio)** — still **100% original video quality** with near-zero CPU usage!
     - On **Tailscale (`tailscaleUrl`)**: checks `navigator.connection?.downlink` (if available) and defaults to **1080p (6–8 Mbps)** on strong Wi-Fi/5G or **720p (3.5 Mbps)** on weaker 4G, with automatic 1-step downgrade option / toast if repeated stalls occur.
   - **Manual Quality Override (always available inside player)**:
     - `Original (Direct / Remux)`
     - `1080p HD (8 Mbps)`
     - `720p Fluide (3.5 Mbps)`
     - `480p Éco 4G (1.5 Mbps)`
3. **Hardware Encoder Selection (Auto-detected once at startup)**:
   - Probes FFmpeg encoders in order: `h264_nvenc` (NVIDIA) → `h264_qsv` (Intel) → `h264_amf` (AMD) → `libx264 -preset veryfast` (CPU fallback).
   - HLS parameters: 4-second segments (`-hls_time 4 -hls_list_size 0 -hls_playlist_type event -g 96 -sc_threshold 0`), AAC stereo audio (`192k` for 1080p/copy, `128k` for 720p/480p), pixel format `yuv420p` for universal Android hardware decoding.
4. **Seeking & Session Hygiene**:
   - In Direct Play: native `<video>` HTTP Range seeking (instant).
   - In HLS: seeking within already-transcoded range is instant in `hls.js`; seeking beyond the transcoded frontier automatically restarts the HLS session cleanly at `startSec` and displays the true global timeline (`startOffsetSec + video.currentTime`).
   - **Single active session slot** (or max 2 with LRU eviction) + background reaper thread killing any FFmpeg session idle for >90 seconds and deleting `%TEMP%\monhub-hls\<sessionId>`.

### 4.4 Mobile UI & Input Architecture (`mobile/`)

- **Visual Identity**: Dark glassmorphic aesthetic matching MonHub PC (`#080a0f` deep background, Indigo/Violet default accent, sharp readable typography, smooth transitions).
- **Adaptive Shell**:
  - Portrait (`< 720px` or `height > width`): compact top bar + scrollable content + sticky **Bottom Navigation Bar** (5 tabs: `Vidéos`, `Jeux`, `Musique`, `Mods`, `PC`).
  - Landscape (`width >= 720px` and `width > height`): **Left Navigation Rail** + generous horizontal movie/clip grid (ideal for holding a phone with a Backbone/Kishi/Bluetooth controller!).
- **Dual Input Engine**:
  - **Touch**: 48px+ minimum tap targets, pull-to-refresh / refresh button, swipe-friendly carousels ("Reprendre la lecture"), double-tap left/right seek in player, fullscreen landscape lock (`@capacitor/screen-orientation`).
  - **Bluetooth Gamepad (`useMobileGamepad.ts`)**:
    - Spatial directional navigation (`Up/Down/Left/Right` via D-Pad or left stick) computing nearest focusable element (`[data-focusable="true"]`) with smooth `scrollIntoView`.
    - `A` = click/toggle play-pause, `B` = back/close player, `LB/RB` = switch tabs (or `-10s/+10s` in player), `LT/RT` = `-30s/+30s` in player, `Y` = open quality/audio/subtitles sheet.
    - Automatically hides gamepad focus ring when user taps the screen, and re-shows it the instant a controller button is pressed!
- **Videos Tab (`VideosTab.tsx`)**:
  - **Reprendre la lecture** horizontal carousel (movies & long videos `>= 5 min` with synced PC/Android progress between 15s and 95%, showing resume progress bar).
  - 3-way segment toggle mirroring MonHub PC exactly: **Films** (`movie`), **Captures & Clips** (`capture`), and **Autres vidéos** (`other`, e.g. drone / Filmora / misc videos) + instant search bar.
  - **Films**: 2-column (portrait) / 4–5 column (landscape) poster/thumbnail cards with file size, format badge, and synced watch progress bar.
  - **Captures & Clips**: Canonical game folders list (Valorant, GTA V, Rocket League, Non classés...) → tapping a game opens its clips sorted newest-first, with play + download/share button.
  - **Autres vidéos**: Grid/list sorted newest-first with play + download/share button.

---

## 5. Architect Calls & Decisions Left to the Builder

### Calls Made During Spec Review (For User Check)
1. **All 3 Video Categories Exposed (`movie`, `capture`, `other`)**: Mobile mirrors MonHub PC's 3-category classification so drone, Filmora, and miscellaneous videos in `Autres vidéos` are never hidden on Android.
2. **Direct 1-Tap GitHub Release APK Attachment**: `release.yml` runs a second job `publish-android` on `v*` tags after `publish-windows` to attach `MonHub-Mobile.apk` directly onto the GitHub Release (while `updater.rs` on Windows filters strictly for `.exe`/`.msi`, so desktop updates are unaffected). A standalone `workflow_dispatch` workflow (`build-android.yml`) allows manual APK builds anytime.
3. **Persistent APK Signing for Seamless Updates**: CI workflows check optional GitHub Actions Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) so releases keep the same signing key (allowing in-place Android upgrades without wiping pairing/settings), falling back cleanly to a debug keystore when secrets are not yet configured.

### Left to the Builder
- Exact Rust HTTP router implementation inside `remote.rs` (extending the existing zero-dependency `TcpListener` pattern from `player.rs`, or adding lightweight `tiny_http` — keeping Cargo compile time fast).
- Exact Tailwind utility classes, icon choices (`lucide-react`), and micro-animations inside `mobile/src/`.

---

## 6. Verification Plan (Phase 1)

1. **PC Backend**: `cargo check` / `cargo test` passes with 0 errors; `get_remote_pairing_info` returns valid LAN + Tailscale URLs; `GET /api/ping` rejects missing/wrong token with `401` and returns `200` with valid token; `GET /api/media/:id/direct` serves `206 Partial Content`; `POST /api/media/:id/hls/start` produces playable `.m3u8` + `.ts` segments via FFmpeg and cleans up on `DELETE`.
2. **Mobile App**: `npx tsc --noEmit` & `npm run build` inside `mobile/` pass with 0 errors; live verification in browser + mobile viewport (touch + gamepad navigation, pairing flow, movie/clip streaming, quality switching).
3. **Android APK**: `.github/workflows/build-android.yml` produces a valid signed `MonHub-Mobile.apk` ready to sideload on Android.
