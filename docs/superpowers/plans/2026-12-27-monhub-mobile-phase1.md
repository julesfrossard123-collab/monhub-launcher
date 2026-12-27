# MonHub Mobile Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Phase 1 MonHub Mobile Android APK (Capacitor + React + TS + Tailwind v4), the embedded Rust PC Companion Server (QR pairing + LAN/Tailscale + Direct Play & FFmpeg HLS adaptive streaming), Windows System Tray keep-alive + autostart, cross-device movie watch-progress sync, and GitHub Actions APK CI.

**Architecture:** The Windows Tauri backend hosts an authenticated HTTP companion server (`remote.rs`) using deterministic opaque `mediaId` hashes (FNV-1a 64-bit), serving all 3 PC video categories (`movie`, `capture`, `other`) via HTTP Range Direct Play or GPU/CPU FFmpeg HLS transcoding, while staying alive in the Windows System Tray on window close. An isolated `mobile/` Capacitor Android workspace pairs via QR code, races LAN vs Tailscale automatically, navigates seamlessly by touch or Bluetooth gamepad, and syncs movie resume positions with Desktop.

**Tech Stack:** Rust (Tauri v2 `tray-icon`, std `TcpListener`, FFmpeg/ffprobe, `winreg`), React 19 + TypeScript + Vite + Tailwind CSS v4, `qrcode` (desktop), Capacitor Android (`@capacitor/core`, `@capacitor/android`, `@capacitor/app`, `@capacitor/screen-orientation`, `@capacitor/status-bar`), `hls.js`, `jsqr`, GitHub Actions (`ubuntu-latest` Android SDK).

**Spec:** `docs/superpowers/specs/2026-12-27-monhub-mobile-phase1-design.md`

## Global Constraints
- Keep existing Desktop Tauri build (`src/`, `src-tauri/`) clean and fast; isolate mobile dependencies inside `mobile/`.
- Never expose raw PC filesystem paths in mobile API parameters; resolve all media strictly via opaque `mediaId` mapped against scanned `MovieEntry` allow-list.
- Every `/api/*` endpoint must reject missing/invalid bearer token with `401 Unauthorized` using constant-time byte comparison.
- Persist watch progress ONLY for `category == "movie"` OR `durationSecs >= 300.0` (never for short clips); auto-clear when `< 15s` or `>= 95%`.
- Preserve backend-owned fields (`window_state`, `cover_cache`, `steam_name_cache`, `saved_music_playlists`, Spotify tokens, `video_progress`, `remote_server`) across frontend `save_app_config` calls.
- Never kill or disturb existing desktop features (3D CSS game shelves, Three.js Vinyl Turntable, Customization Studio).

## Review Focus
1. **Path traversal on HLS file route (`/api/hls/:sessionId/:file`)**: A malformed `../` segment name must be rejected with `400` and never read outside the session temp directory (pinned by Rust unit test in Task 2).
2. **Zombie FFmpeg processes on seek/close/app exit**: Starting a new HLS session or quitting from System Tray must terminate previous FFmpeg child processes and delete temp dirs (pinned by session manager test + shutdown hook in Task 2 & Task 3).
3. **Short clip resume clutter**: Playing a 30s Valorant capture (`category: "capture", duration: 30s`) must NOT write an entry into `video_progress` (pinned by Rust unit test in Task 1).
4. **Tailscale unavailable / offline PC**: When Tailscale is disconnected or PC is unreachable, `get_remote_pairing_info` returns `tailscaleUrl: null` cleanly and Mobile displays an offline status banner with 1-tap retry instead of hanging (pinned in Tasks 2 & 5).
5. **Android hardware Back button & orientation lock**: Pressing Back inside `MobilePlayer` closes the player and unlocks screen orientation instead of killing the APK (pinned in Task 5).

---

### Task 1: PC Models, Deterministic `mediaId`, Watch Progress Filter & Windows Autostart
**Files:**
- Modify: `src-tauri/src/models.rs`
- Modify: `src-tauri/src/movies.rs`
- Modify: `src-tauri/src/config.rs`
- Modify: `src-tauri/src/lib.rs`

**Interfaces:**
- Produces: `RemoteServerConfig`, `VideoWatchProgress`, `RemotePairingInfo` in `models.rs`; `pub fn media_id_for_path(video_path: &str) -> String` in `movies.rs`; `pub fn should_persist_progress(category: &str, duration_secs: f64) -> bool`, `pub fn save_video_progress(...)`, `pub fn get_video_progress_map()`, `pub fn set_windows_autostart(enabled: bool) -> Result<(), String>` in `config.rs`.

- [ ] **Step 1:** Add `RemoteServerConfig`, `VideoWatchProgress`, `RemotePairingInfo` structs and `remote_server` / `video_progress` fields (with `#[serde(default)]`) to `AppConfig` in `src-tauri/src/models.rs`.
- [ ] **Step 2:** Add deterministic 64-bit FNV-1a `pub fn media_id_for_path(video_path: &str) -> String` in `src-tauri/src/movies.rs` (also add `pub media_id: String` on `MovieEntry`).
- [ ] **Step 3:** Implement `should_persist_progress`, `save_video_progress`, `get_video_progress_map`, and `set_windows_autostart` (HKCU `Run`) in `src-tauri/src/config.rs` with unit tests verifying movies-only filtering (`movie` kept, 30s `capture` rejected, >=95% cleared, <15s cleared) and deterministic `media_id_for_path`.
- [ ] **Step 4:** Preserve `remote_server` and `video_progress` inside `save_app_config` in `src-tauri/src/lib.rs`.
- [ ] **Step 5:** Run `cargo test` inside `src-tauri/` and confirm PASS.

---

### Task 2: PC Companion HTTP Server (`remote.rs`) + Direct Play & Managed FFmpeg HLS Transcoder
**Files:**
- Modify: `src-tauri/src/player.rs` (make `find_binary`, `serve_direct_file`, `serve_subtitle_vtt` `pub(crate)`)
- Create: `src-tauri/src/remote.rs`
- Modify: `src-tauri/src/lib.rs` (register `mod remote;` + Tauri commands for remote server & progress)

**Interfaces:**
- Consumes: `movies::scan_movies`, `movies::media_id_for_path`, `movies::extract_video_thumbnails`, `player::probe_media_tracks`, `player::find_binary`, `player::serve_direct_file`, `player::serve_subtitle_vtt`, `config::get_drives_info`, `config::save_video_progress`.
- Produces: `remote::start_if_enabled()`, `remote::set_remote_config(...)`, `remote::regenerate_token()`, `remote::get_pairing_info()`, `remote::shutdown_all_hls_sessions()`, `remote::configure_firewall_rule(port)`.

- [ ] **Step 1:** Expose `pub(crate) fn find_binary`, `pub(crate) fn serve_direct_file`, `pub(crate) fn serve_subtitle_vtt` (adding optional `download_name: Option<&str>` to `serve_direct_file`) in `src-tauri/src/player.rs`.
- [ ] **Step 2:** Implement `src-tauri/src/remote.rs` with:
  - CSPRNG 32-byte hex token generation (`bcrypt.dll` `BCryptGenRandom` with fallback).
  - Constant-time auth validation (`Authorization: Bearer` or `?auth=`).
  - Automatic LAN IPv4 + Tailscale IPv4 (`tailscale ip -4`) detection.
  - All Phase 1 endpoints (`/api/ping`, `/api/status`, `/api/media`, `/api/media/rescan`, `/api/media/:id/thumb`, `/api/media/:id/probe`, `/api/media/:id/direct`, `/api/media/:id/hls/start`, `/api/hls/:sessionId/:file`, `DELETE /api/hls/:sessionId`, `/api/media/:id/subtitle/:subIdx`, `POST /api/media/:id/progress`).
  - Managed FFmpeg HLS transcode sessions (`copy`/`1080p`/`720p`/`480p`, hardware encoder detection `h264_nvenc`/`h264_qsv`/`h264_amf`/`libx264`, LRU max-2 eviction, 90s idle reaper, strict filename validation allowing only `index.m3u8` and `seg_NNNNN.ts`).
- [ ] **Step 3:** Add Rust unit tests in `remote.rs` verifying constant-time token check, HLS filename traversal rejection (`../`, `index.m3u8`, `seg_00001.ts`), and `parse_query` URL decoding.
- [ ] **Step 4:** Wire Tauri commands in `src-tauri/src/lib.rs` and run `cargo test` -> PASS.

---

### Task 3: Windows System Tray, Desktop QR Pairing UI & Cross-Device Watch Progress Sync
**Files:**
- Modify: `src-tauri/Cargo.toml` (enable `tray-icon` feature on `tauri`)
- Modify: `src-tauri/src/lib.rs` (TrayIconBuilder, `--minimized`, close-to-tray, clean FFmpeg shutdown on Quit)
- Modify: `package.json` (add `qrcode` + `@types/qrcode` for offline SVG QR code)
- Modify: `src/types.ts`, `src/api.ts`
- Modify: `src/components/SettingsView.tsx` (add "Application Mobile & Serveur Distant" card with QR code, LAN/Tailscale URLs, Tray & Autostart toggles, Firewall helper)
- Modify: `src/components/VideoPlayerModal.tsx` & `src/components/MoviesView.tsx` & `src/App.tsx` (synced movie resume load/save + progress bar on film cards)

- [ ] **Step 1:** Enable `tray-icon` in `src-tauri/Cargo.toml` and wire Windows System Tray + hide-on-close + `--minimized` + clean quit shutdown in `src-tauri/src/lib.rs`.
- [ ] **Step 2:** Install `qrcode` and `@types/qrcode` in root workspace and add TS types + `api` wrappers for remote server & watch progress.
- [ ] **Step 3:** Add the **Application Mobile & Serveur Distant** card inside `src/components/SettingsView.tsx` with real-time SVG QR code, LAN/Tailscale badges, Tray/Autostart toggles, Firewall 1-click button, and token regeneration.
- [ ] **Step 4:** Wire synced watch progress into `src/components/VideoPlayerModal.tsx` (restore position on open for movies / `>= 5 min`, save throttled every 10s + on pause + on close) and `src/components/MoviesView.tsx` (progress bar & "Reprendre" badge on Films).
- [ ] **Step 5:** Run `cargo check` in `src-tauri/` and `npx tsc --noEmit` in root -> PASS.

---

### Task 4: Scaffold `mobile/` Capacitor Android Workspace, Dual-Network Client & Gamepad Engine
**Files:**
- Create: `mobile/package.json`, `mobile/tsconfig.json`, `mobile/vite.config.ts`, `mobile/capacitor.config.ts`, `mobile/index.html`, `mobile/src/index.css`, `mobile/src/main.tsx`, `mobile/src/types.ts`
- Create: `mobile/src/api/remoteClient.ts`
- Create: `mobile/src/hooks/useMobileGamepad.ts`
- Generate & configure: `mobile/android/` (`AndroidManifest.xml` permissions + `usesCleartextTraffic="true"` + dark theme)

- [ ] **Step 1:** Create `mobile/` config files and install dependencies (`react`, `react-dom`, `lucide-react`, `hls.js`, `jsqr`, `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/app`, `@capacitor/screen-orientation`, `@capacitor/status-bar`, `tailwindcss`, `@tailwindcss/vite`, `typescript`, `vite`).
- [ ] **Step 2:** Implement `mobile/src/types.ts` and `mobile/src/api/remoteClient.ts` (persisted pairing profile, LAN 1.5s vs Tailscale 4s connection racing, Bearer auth, latency measurement, all Phase 1 endpoints).
- [ ] **Step 3:** Implement `mobile/src/hooks/useMobileGamepad.ts` (spatial D-Pad/stick focus on `[data-focusable="true"]`, A/B/Y/LB/RB/LT/RT bindings, automatic focus-ring toggle between touch and gamepad).
- [ ] **Step 4:** Run `npx cap add android` inside `mobile/` and configure `mobile/android/app/src/main/AndroidManifest.xml` (`INTERNET`, `CAMERA`, `usesCleartextTraffic="true"`).

---

### Task 5: Build Mobile Adaptive Shell, QR Pairing Screen, 3-Category Videos Tab & Adaptive Mobile Player
**Files:**
- Create: `mobile/src/components/AppShell.tsx`
- Create: `mobile/src/components/PairingScreen.tsx`
- Create: `mobile/src/components/VideosTab.tsx`
- Create: `mobile/src/components/MobilePlayer.tsx`
- Create: `mobile/src/components/PcStatusTab.tsx`
- Create: `mobile/src/components/ComingSoonTab.tsx`
- Create: `mobile/src/App.tsx`

- [ ] **Step 1:** Build `AppShell.tsx` (responsive Portrait Bottom Bar + Landscape Left Rail, top status pill showing `Wi-Fi Local` / `Tailscale` / `Hors ligne` + ms latency, gamepad-compatible tab switching).
- [ ] **Step 2:** Build `PairingScreen.tsx` (live `getUserMedia` + `jsQR` camera scanner + paste QR JSON / manual URL + token entry + live connection test).
- [ ] **Step 3:** Build `VideosTab.tsx` ("Reprendre la lecture" carousel for movies, 3 segments `Films` / `Captures & Clips` / `Autres vidéos`, canonical game folders drill-down for Captures, search, sort, rescan, direct clip download/share).
- [ ] **Step 4:** Build `MobilePlayer.tsx` (Direct Play + `hls.js` adaptive FFmpeg HLS playback, `Auto`/`Original`/`1080p`/`720p`/`480p` quality switcher, stall-triggered downgrade hint, audio & WebVTT subtitle pickers, double-tap seek `-10s/+10s`, gamepad playback controls, landscape lock on Capacitor, Android Back button handler, synced movies-only progress saving).
- [ ] **Step 5:** Build `PcStatusTab.tsx`, `ComingSoonTab.tsx`, and wire everything in `mobile/src/App.tsx`.
- [ ] **Step 6:** Run `npx tsc --noEmit` and `npm run build` + `npx cap sync android` inside `mobile/` -> PASS.

---

### Task 6: Android APK GitHub Actions CI & End-to-End Verification
**Files:**
- Create: `.github/workflows/build-android.yml`
- Modify: `.github/workflows/release.yml` (add `publish-android` job attaching `MonHub-Mobile.apk` on `v*` tags)

- [ ] **Step 1:** Create `.github/workflows/build-android.yml` (manual `workflow_dispatch`, Java 21 + Node 22 + Android SDK, optional persistent keystore secrets with debug signing fallback, uploads `MonHub-Mobile.apk`).
- [ ] **Step 2:** Add `publish-android` job (`needs: publish-windows`) to `.github/workflows/release.yml` to attach `MonHub-Mobile.apk` directly to the GitHub Release via `gh release upload --clobber`.
- [ ] **Step 3:** Run full verification suite: `cargo test` (`src-tauri`), `npx tsc --noEmit` (desktop & mobile), `npm run build` (`mobile/`), plus live HTTP & FFmpeg HLS smoke verification against the running MonHub PC Companion Server.
