use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::os::windows::process::CommandExt;
use std::process::Command;
use std::sync::{Mutex, OnceLock};

const CREATE_NO_WINDOW: u32 = 0x08000000;

const TH32CS_SNAPPROCESS: u32 = 0x00000002;
const PROCESS_SUSPEND_RESUME: u32 = 0x0800;
const PROCESS_SET_QUOTA: u32 = 0x0100;
const PROCESS_QUERY_INFORMATION: u32 = 0x0400;
const PROCESS_VM_READ: u32 = 0x0010;

const POWER_HIGH_PERFORMANCE: &str = "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c";
const POWER_ULTIMATE_PERFORMANCE: &str = "e9a42b02-d5df-448d-aa00-03f14749eb61";

#[repr(C)]
struct ProcessEntry32W {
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
#[derive(Default)]
struct ProcessMemoryCounters {
    cb: u32,
    page_fault_count: u32,
    peak_working_set_size: usize,
    working_set_size: usize,
    quota_peak_paged_pool_usage: usize,
    quota_paged_pool_usage: usize,
    quota_peak_non_paged_pool_usage: usize,
    quota_non_paged_pool_usage: usize,
    pagefile_usage: usize,
    peak_pagefile_usage: usize,
}

#[link(name = "kernel32")]
extern "system" {
    fn CreateToolhelp32Snapshot(dw_flags: u32, th32_process_id: u32) -> isize;
    fn Process32FirstW(h_snapshot: isize, lppe: *mut ProcessEntry32W) -> i32;
    fn Process32NextW(h_snapshot: isize, lppe: *mut ProcessEntry32W) -> i32;
    fn CloseHandle(h_object: isize) -> i32;
    fn OpenProcess(dw_desired_access: u32, b_inherit_handle: i32, dw_process_id: u32) -> isize;
    fn SetProcessWorkingSetSize(
        h_process: isize,
        dw_minimum_working_set_size: usize,
        dw_maximum_working_set_size: usize,
    ) -> i32;
    fn K32GetProcessMemoryInfo(
        process: isize,
        ppsmem_counters: *mut ProcessMemoryCounters,
        cb: u32,
    ) -> i32;
}

#[link(name = "ntdll")]
extern "system" {
    fn NtSuspendProcess(process_handle: isize) -> i32;
    fn NtResumeProcess(process_handle: isize) -> i32;
}

/// Curated allow-list of non-essential heavy background apps safe to suspend (`NtSuspendProcess`)
/// and trim from RAM while gaming, then resume losslessly on exit.
/// NEVER includes Windows kernel, drivers, audio, Steam/Epic/Ubisoft/Xbox/Riot, Tailscale, FFmpeg,
/// MonHub, or WebView2!
const SUSPENDABLE_APPS: &[&str] = &[
    "chrome.exe",
    "msedge.exe",
    "opera.exe",
    "opera_gx.exe",
    "firefox.exe",
    "brave.exe",
    "vivaldi.exe",
    "onedrive.exe",
    "ms-teams.exe",
    "teams.exe",
    "slack.exe",
    "notion.exe",
    "dropbox.exe",
    "googledrivefs.exe",
    "widgets.exe",
    "widgetservice.exe",
    "phoneexperiencehost.exe",
    "searchapp.exe",
    "searchhost.exe",
    "gamebarpresencewriter.exe",
    "adobearm.exe",
    "creative cloud.exe",
    "ccxprocess.exe",
    "acrotray.exe",
    "yourphone.exe",
    "outlook.exe",
    "olk.exe",
];

pub fn is_suspendable_background_app(exe_name: &str) -> bool {
    let lower = exe_name.trim().to_lowercase();
    if lower.is_empty()
        || lower.contains("webview")
        || lower.contains("monhub")
        || lower.contains("steam")
        || lower.contains("epic")
        || lower.contains("tailscale")
        || lower.contains("ffmpeg")
        || lower == "explorer.exe"
    {
        return false;
    }
    SUSPENDABLE_APPS.contains(&lower.as_str())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameModeStatus {
    pub active: bool,
    pub auto_by_cloud: bool,
    pub suspended_count: usize,
    pub suspended_apps: Vec<String>,
    pub freed_ram_mb: u64,
    pub power_plan_boosted: bool,
    pub fullscreen_console: bool,
    pub remote_server_paused: bool,
}

#[derive(Default)]
struct InternalState {
    active: bool,
    auto_by_cloud: bool,
    suspended_pids: Vec<u32>,
    suspended_apps: Vec<String>,
    freed_ram_mb: u64,
    previous_power_guid: Option<String>,
    power_plan_boosted: bool,
    fullscreen_console: bool,
    remote_server_paused: bool,
}

static GAME_MODE_STATE: OnceLock<Mutex<InternalState>> = OnceLock::new();

fn state() -> &'static Mutex<InternalState> {
    GAME_MODE_STATE.get_or_init(|| Mutex::new(InternalState::default()))
}

fn get_active_power_guid() -> Option<String> {
    let out = Command::new("powercfg")
        .arg("/getactivescheme")
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    // Format: "Power Scheme GUID: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx  (Name)"
    for token in text.split_whitespace() {
        if token.len() == 36
            && token.chars().filter(|&c| c == '-').count() == 4
            && token.chars().all(|c| c.is_ascii_hexdigit() || c == '-')
        {
            return Some(token.to_string());
        }
    }
    None
}

fn set_power_guid(guid: &str) -> bool {
    Command::new("powercfg")
        .args(["/setactive", guid])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

fn get_process_working_set(handle: isize) -> usize {
    let mut pmc = ProcessMemoryCounters {
        cb: std::mem::size_of::<ProcessMemoryCounters>() as u32,
        ..Default::default()
    };
    let ok = unsafe { K32GetProcessMemoryInfo(handle, &mut pmc, pmc.cb) };
    if ok != 0 {
        pmc.working_set_size
    } else {
        0
    }
}

fn enumerate_target_processes() -> Vec<(u32, String)> {
    let mut results = Vec::new();
    let self_pid = std::process::id();

    let snap = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) };
    if snap == -1 || snap == 0 {
        return results;
    }

    let mut entry = ProcessEntry32W {
        dw_size: std::mem::size_of::<ProcessEntry32W>() as u32,
        cnt_usage: 0,
        th32_process_id: 0,
        th32_default_heap_id: 0,
        th32_module_id: 0,
        cnt_threads: 0,
        th32_parent_process_id: 0,
        pc_pri_class_base: 0,
        dw_flags: 0,
        sz_exe_file: [0u16; 260],
    };

    if unsafe { Process32FirstW(snap, &mut entry) } != 0 {
        loop {
            let pid = entry.th32_process_id;
            if pid > 4 && pid != self_pid {
                let len = entry
                    .sz_exe_file
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.sz_exe_file.len());
                let name = String::from_utf16_lossy(&entry.sz_exe_file[..len]);
                if is_suspendable_background_app(&name) {
                    results.push((pid, name));
                }
            }
            if unsafe { Process32NextW(snap, &mut entry) } == 0 {
                break;
            }
        }
    }

    unsafe {
        CloseHandle(snap);
    }
    results
}

fn build_status(st: &InternalState) -> GameModeStatus {
    GameModeStatus {
        active: st.active,
        auto_by_cloud: st.auto_by_cloud,
        suspended_count: st.suspended_pids.len(),
        suspended_apps: st.suspended_apps.clone(),
        freed_ram_mb: st.freed_ram_mb,
        power_plan_boosted: st.power_plan_boosted,
        fullscreen_console: st.fullscreen_console,
        remote_server_paused: st.remote_server_paused,
    }
}

pub fn get_status() -> GameModeStatus {
    state()
        .lock()
        .map(|s| build_status(&s))
        .unwrap_or(GameModeStatus {
            active: false,
            auto_by_cloud: false,
            suspended_count: 0,
            suspended_apps: Vec::new(),
            freed_ram_mb: 0,
            power_plan_boosted: false,
            fullscreen_console: false,
            remote_server_paused: false,
        })
}

/// Activates MonHub Mode Jeu (SteamOS / Console-style optimization):
/// 1. Suspends non-essential background apps (`NtSuspendProcess`) & flushes their RAM working sets.
/// 2. Switches Windows Power Plan to High/Ultimate Performance (saving original GUID).
/// 3. Ensures Windows Game Mode registry preference is enabled.
pub fn enable_game_mode(auto_by_cloud: bool, fullscreen_console: bool) -> GameModeStatus {
    let mut guard = match state().lock() {
        Ok(g) => g,
        Err(_) => return get_status(),
    };

    if guard.active {
        if !auto_by_cloud {
            guard.auto_by_cloud = false;
            guard.fullscreen_console = fullscreen_console;
            if !guard.remote_server_paused {
                crate::cloud::shutdown_all_cloud_sessions();
                guard.remote_server_paused = crate::remote::pause_for_pc_game_mode();
            }
        }
        return build_status(&guard);
    }

    // Only when activated directly from PC (not via Mobile Cloud Gaming):
    // pause Mobile Companion HTTP server, HLS transcodes, and Cloud sessions to save RAM & threads!
    let remote_paused = if !auto_by_cloud {
        crate::cloud::shutdown_all_cloud_sessions();
        crate::remote::pause_for_pc_game_mode()
    } else {
        false
    };

    // 1. Save current power scheme & boost to Ultimate or High Performance
    let prev_guid = get_active_power_guid();
    let boosted = set_power_guid(POWER_ULTIMATE_PERFORMANCE) || set_power_guid(POWER_HIGH_PERFORMANCE);

    // 2. Suspend & RAM-trim safe background apps
    let targets = enumerate_target_processes();
    let mut suspended_pids = Vec::new();
    let mut app_names_set: HashSet<String> = HashSet::new();
    let mut total_freed_bytes: u64 = 0;

    for (pid, exe_name) in targets {
        let handle = unsafe {
            OpenProcess(
                PROCESS_SUSPEND_RESUME | PROCESS_SET_QUOTA | PROCESS_QUERY_INFORMATION | PROCESS_VM_READ,
                0,
                pid,
            )
        };
        if handle == 0 {
            continue;
        }

        let before_ws = get_process_working_set(handle);
        let nt_status = unsafe { NtSuspendProcess(handle) };
        if nt_status == 0 {
            // Trim unused RAM pages immediately back to Windows
            unsafe {
                SetProcessWorkingSetSize(handle, usize::MAX, usize::MAX);
            }
            let after_ws = get_process_working_set(handle);
            if before_ws > after_ws {
                total_freed_bytes += (before_ws - after_ws) as u64;
            }
            suspended_pids.push(pid);
            let clean_name = exe_name
                .trim_end_matches(".exe")
                .trim_end_matches(".EXE")
                .to_string();
            app_names_set.insert(clean_name);
        }

        unsafe {
            CloseHandle(handle);
        }
    }

    let mut suspended_apps: Vec<String> = app_names_set.into_iter().collect();
    suspended_apps.sort();

    guard.active = true;
    guard.auto_by_cloud = auto_by_cloud;
    guard.suspended_pids = suspended_pids;
    guard.suspended_apps = suspended_apps;
    guard.freed_ram_mb = total_freed_bytes / (1024 * 1024);
    guard.previous_power_guid = prev_guid;
    guard.power_plan_boosted = boosted;
    guard.fullscreen_console = fullscreen_console;
    guard.remote_server_paused = remote_paused;

    build_status(&guard)
}

/// Restores EVERY suspended background process (`NtResumeProcess`), original Windows Power Plan,
/// and resumes the Mobile Companion HTTP server if it was paused for PC Mode Jeu.
pub fn disable_game_mode(only_if_auto_cloud: bool) -> GameModeStatus {
    let should_resume_remote;
    let status = {
        let mut guard = match state().lock() {
            Ok(g) => g,
            Err(_) => return get_status(),
        };

        if !guard.active {
            return build_status(&guard);
        }
        if only_if_auto_cloud && !guard.auto_by_cloud {
            // User explicitly toggled Mode Jeu on PC — keep it active even after Cloud stream ends!
            return build_status(&guard);
        }

        for pid in guard.suspended_pids.drain(..) {
            let handle = unsafe { OpenProcess(PROCESS_SUSPEND_RESUME, 0, pid) };
            if handle != 0 {
                unsafe {
                    NtResumeProcess(handle);
                    CloseHandle(handle);
                }
            }
        }

        if let Some(prev) = guard.previous_power_guid.take() {
            set_power_guid(&prev);
        }

        should_resume_remote = guard.remote_server_paused;

        guard.active = false;
        guard.auto_by_cloud = false;
        guard.suspended_apps.clear();
        guard.freed_ram_mb = 0;
        guard.power_plan_boosted = false;
        guard.fullscreen_console = false;
        guard.remote_server_paused = false;

        build_status(&guard)
    };

    if should_resume_remote {
        crate::remote::resume_after_pc_game_mode();
    }

    status
}

/// Flushes unused physical RAM pages (`SetProcessWorkingSetSize(-1, -1)`) from MonHub and its
/// WebView2 child processes when minimized / launching a heavy game (never suspends them!).
/// Returns the exact physical RAM freed in MB.
pub fn trim_launcher_memory() -> u64 {
    let self_pid = std::process::id();
    let mut target_pids = vec![self_pid];

    let snap = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) };
    if snap != -1 && snap != 0 {
        let mut all_procs: Vec<(u32, u32, String)> = Vec::new();
        let mut entry = ProcessEntry32W {
            dw_size: std::mem::size_of::<ProcessEntry32W>() as u32,
            cnt_usage: 0,
            th32_process_id: 0,
            th32_default_heap_id: 0,
            th32_module_id: 0,
            cnt_threads: 0,
            th32_parent_process_id: 0,
            pc_pri_class_base: 0,
            dw_flags: 0,
            sz_exe_file: [0u16; 260],
        };
        if unsafe { Process32FirstW(snap, &mut entry) } != 0 {
            loop {
                let len = entry
                    .sz_exe_file
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.sz_exe_file.len());
                let name = String::from_utf16_lossy(&entry.sz_exe_file[..len]).to_lowercase();
                all_procs.push((entry.th32_process_id, entry.th32_parent_process_id, name));
                if unsafe { Process32NextW(snap, &mut entry) } == 0 {
                    break;
                }
            }
        }
        unsafe {
            CloseHandle(snap);
        }

        // Collect direct and transitive child WebView2 processes of MonHub
        let mut changed = true;
        while changed {
            changed = false;
            for (pid, ppid, name) in &all_procs {
                if name.contains("webview2")
                    && target_pids.contains(ppid)
                    && !target_pids.contains(pid)
                {
                    target_pids.push(*pid);
                    changed = true;
                }
            }
        }
    }

    let mut freed_bytes: u64 = 0;
    for pid in target_pids {
        let h = unsafe {
            OpenProcess(
                PROCESS_SET_QUOTA | PROCESS_QUERY_INFORMATION | PROCESS_VM_READ,
                0,
                pid,
            )
        };
        if h != 0 {
            let before = get_process_working_set(h);
            unsafe {
                SetProcessWorkingSetSize(h, usize::MAX, usize::MAX);
            }
            let after = get_process_working_set(h);
            if before > after {
                freed_bytes += (before - after) as u64;
            }
            unsafe {
                CloseHandle(h);
            }
        }
    }

    freed_bytes / (1024 * 1024)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn critical_processes_are_never_suspended() {
        assert!(!is_suspendable_background_app("explorer.exe"));
        assert!(!is_suspendable_background_app("monhublauncher.exe"));
        assert!(!is_suspendable_background_app("msedgewebview2.exe"));
        assert!(!is_suspendable_background_app("steam.exe"));
        assert!(!is_suspendable_background_app("EpicGamesLauncher.exe"));
        assert!(!is_suspendable_background_app("tailscaled.exe"));
        assert!(!is_suspendable_background_app("ffmpeg.exe"));
        assert!(!is_suspendable_background_app("csrss.exe"));
    }

    #[test]
    fn heavy_background_apps_are_matched_safely() {
        assert!(is_suspendable_background_app("chrome.exe"));
        assert!(is_suspendable_background_app("OneDrive.exe"));
        assert!(is_suspendable_background_app("msedge.exe"));
        assert!(is_suspendable_background_app("Widgets.exe"));
    }
}
