import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  AppConfig,
  CloudGamingStatus,
  DetectedTools,
  DriveInfo,
  FreeGameOffer,
  GameEntry,
  GameModeStatus,
  MediaProbeResult,
  ModGameProfile,
  MovieEntry,
  MusicAppStatus,
  MusicCollectionTrack,
  MusicNowPlaying,
  MusicTrackItem,
  NexusModPreview,
  RemotePairingInfo,
  SpotifyAuthStatus,
  SpotifyDiscoveryResult,
  SpotifyLibraryData,
  SteamFriend,
  SteamInstallProgress,
  UninstalledGame,
  UpdateCheckResult,
  VideoWatchProgress,
} from "./types";

export const api = {
  getConfig: () => invoke<AppConfig>("get_config"),
  saveConfig: (newConfig: AppConfig) => invoke<AppConfig>("save_app_config", { newConfig }),
  getDetectedTools: () => invoke<DetectedTools>("get_detected_tools"),

  scanGames: () => invoke<GameEntry[]>("scan_games"),
  scanUninstalledGames: () => invoke<UninstalledGame[]>("scan_uninstalled_games"),
  resolveSteamAppName: (appId: string) =>
    invoke<string | null>("resolve_steam_app_name", { appId }),
  addManualGame: (name: string, exePath: string, coverPath?: string) =>
    invoke<AppConfig>("add_manual_game", {
      name,
      exePath,
      coverPath: coverPath || null,
    }),
  removeManualGame: (id: string) => invoke<AppConfig>("remove_manual_game", { id }),
  launchGame: (launchTarget: string, launchType: string) =>
    invoke<void>("launch_game", { launchTarget, launchType }),
  uninstallGame: (
    gameId: string,
    platform: string,
    name: string,
    launchTarget: string,
    installDir?: string | null
  ) =>
    invoke<string>("uninstall_game", {
      gameId,
      platform,
      name,
      launchTarget,
      installDir: installDir || null,
    }),
  getSteamInstallProgress: (appId: string) =>
    invoke<SteamInstallProgress>("get_steam_install_progress", { appId }),
  setItemCategory: (id: string, category: "game" | "software") =>
    invoke<AppConfig>("set_item_category", { id, category }),
  resolveGameCover: (gameId: string, gameName: string) =>
    invoke<string | null>("resolve_game_cover", { gameId, gameName }),
  extractSoftwareIcons: (items: [string, string][]) =>
    invoke<Record<string, string>>("extract_software_icons", { items }),
  hideItem: (id: string) => invoke<AppConfig>("hide_item", { id }),
  restoreHiddenItems: () => invoke<AppConfig>("restore_hidden_items"),

  launchOperaGx: (url?: string) => invoke<void>("launch_opera_gx", { url: url || null }),
  addOperaBookmark: (title: string, url: string, color?: string) =>
    invoke<AppConfig>("add_opera_bookmark", { title, url, color: color || null }),
  removeOperaBookmark: (id: string) => invoke<AppConfig>("remove_opera_bookmark", { id }),

  scanMovies: () => invoke<MovieEntry[]>("scan_movies"),
  addMovieFolder: (folderPath: string) => invoke<AppConfig>("add_movie_folder", { folderPath }),
  removeMovieFolder: (folderPath: string) =>
    invoke<AppConfig>("remove_movie_folder", { folderPath }),
  playMovieVlc: (videoPath: string) => invoke<void>("play_movie_vlc", { videoPath }),
  extractVideoThumbnails: (paths: string[]) =>
    invoke<Record<string, string>>("extract_video_thumbnails", { paths }),
  getMediaServerPort: () => invoke<number>("get_media_server_port"),
  registerMediaFile: (filePath: string) =>
    invoke<string>("register_media_file", { filePath }),
  probeMediaTracks: (videoPath: string) =>
    invoke<MediaProbeResult>("probe_media_tracks", { videoPath }),
  submitFeedback: (
    kind: string,
    author: string,
    title: string,
    message: string,
    systemInfo: string
  ) =>
    invoke<string>("submit_feedback", {
      kind,
      author,
      title,
      message,
      systemInfo,
    }),
  getAppVersion: () => invoke<string>("get_app_version"),
  checkForUpdates: (urlOverride?: string) =>
    invoke<UpdateCheckResult>("check_for_updates", { urlOverride: urlOverride || null }),
  downloadAndInstallUpdate: (downloadUrl: string) =>
    invoke<string>("download_and_install_update", { downloadUrl }),
  getFreeGames: () => invoke<FreeGameOffer[]>("get_free_games"),
  detectSteamId: () => invoke<string | null>("detect_steam_id"),
  getSteamFriends: (apiKey?: string, steamId?: string) =>
    invoke<SteamFriend[]>("get_steam_friends", {
      apiKey: apiKey || null,
      steamId: steamId || null,
    }),
  getDrivesInfo: () => invoke<DriveInfo[]>("get_drives_info"),
  deleteVideoFile: (videoPath: string) =>
    invoke<void>("delete_video_file", { videoPath }),
  scanModProfiles: () => invoke<ModGameProfile[]>("scan_mod_profiles"),
  fetchNexusModsPreview: (domain: string, limit = 6) =>
    invoke<NexusModPreview[]>("fetch_nexus_mods_preview", { domain, limit }),
  toggleSingleMod: (rootPath: string, backupPath: string, fileName: string, enable: boolean) =>
    invoke<void>("toggle_single_mod", { rootPath, backupPath, fileName, enable }),
  setGameVanillaMode: (rootPath: string, backupPath: string, kind: string, vanilla: boolean) =>
    invoke<string>("set_game_vanilla_mode", { rootPath, backupPath, kind, vanilla }),
  addModFile: (rootPath: string, sourcePath: string) =>
    invoke<void>("add_mod_file", { rootPath, sourcePath }),
  addCustomModProfile: (gameName: string, folderPath: string) =>
    invoke<AppConfig>("add_custom_mod_profile", { gameName, folderPath }),
  openFolderInExplorer: (folderPath: string) =>
    invoke<void>("open_folder_in_explorer", { folderPath }),
  deleteSingleMod: (modPath: string) =>
    invoke<void>("delete_single_mod", { modPath }),
  deleteAllMods: (rootPath: string, backupPath: string, kind: string) =>
    invoke<string>("delete_all_mods", { rootPath, backupPath, kind }),

  getMusicAppStatus: () => invoke<MusicAppStatus>("get_music_app_status"),
  getMusicNowPlaying: () => invoke<MusicNowPlaying | null>("get_music_now_playing"),
  sendMusicMediaCommand: (
    action: "play_pause" | "next" | "prev" | "stop" | "vol_up" | "vol_down" | "mute",
    source?: string
  ) => invoke<void>("send_music_media_command", { action, source: source || null }),
  launchMusicApp: (service: "spotify" | "deezer", uri?: string) =>
    invoke<void>("launch_music_app", { service, uri: uri || null }),
  openMusicWebview: (service: "spotify" | "deezer") =>
    invoke<void>("open_music_webview", { service }),
  searchMusicTracks: (query: string) =>
    invoke<MusicTrackItem[]>("search_music_tracks", { query }),
  addMusicPlaylist: (url: string, customTitle?: string) =>
    invoke<AppConfig>("add_music_playlist", {
      url,
      customTitle: customTitle || null,
    }),
  removeMusicPlaylist: (id: string) =>
    invoke<AppConfig>("remove_music_playlist", { id }),
  setMusicService: (service: "spotify" | "deezer") =>
    invoke<AppConfig>("set_music_service", { service }),
  seekMusicPosition: (positionSecs: number) =>
    invoke<void>("seek_music_position", { positionSecs }),
  setMusicShuffle: (enabled: boolean) =>
    invoke<void>("set_music_shuffle", { enabled }),
  setMusicRepeat: (mode: "off" | "context" | "track") =>
    invoke<void>("set_music_repeat", { mode }),
  setMusicVolume: (volumePercent: number) =>
    invoke<void>("set_music_volume", { volumePercent }),
  spotifySmartShuffleBoost: () =>
    invoke<string>("spotify_smart_shuffle_boost"),
  spotifyPlayDiscoveryRadio: (mode: "taste" | "surprise") =>
    invoke<SpotifyDiscoveryResult>("spotify_play_discovery_radio", { mode }),
  spotifyCheckTrackLiked: (trackUri: string) =>
    invoke<boolean>("spotify_check_track_liked", { trackUri }),
  spotifySetTrackLiked: (trackUri: string, liked: boolean) =>
    invoke<boolean>("spotify_set_track_liked", { trackUri, liked }),
  spotifyStartAuth: (clientId: string) =>
    invoke<SpotifyAuthStatus>("spotify_start_auth", { clientId }),
  spotifyCancelAuth: () => invoke<void>("spotify_cancel_auth"),
  spotifyGetAuthStatus: () => invoke<SpotifyAuthStatus>("spotify_get_auth_status"),
  spotifyDisconnect: () => invoke<void>("spotify_disconnect"),
  spotifyGetLibrary: () => invoke<SpotifyLibraryData>("spotify_get_library"),
  spotifyGetCollectionTracks: (kind: string, itemId: string) =>
    invoke<MusicCollectionTrack[]>("spotify_get_collection_tracks", { kind, itemId }),
  spotifyPlayUri: (contextUri?: string | null, trackUri?: string | null) =>
    invoke<string>("spotify_play_uri", {
      contextUri: contextUri || null,
      trackUri: trackUri || null,
    }),
  getDeezerCollectionTracks: (kind: string, itemId: string) =>
    invoke<MusicCollectionTrack[]>("get_deezer_collection_tracks", { kind, itemId }),
  pickModFile: async () => {
    const selected = await open({
      title: "Sélectionner un fichier mod (.zip, .jar, .asi, .dll, .pak)",
      multiple: false,
      filters: [{ name: "Mods", extensions: ["zip", "jar", "asi", "dll", "pak", "esp", "esm", "rpf"] }],
    });
    return typeof selected === "string" ? selected : null;
  },

  pickExecutable: async (title = "Sélectionner un fichier .exe") => {
    const selected = await open({
      title,
      multiple: false,
      filters: [{ name: "Exécutables Windows", extensions: ["exe"] }],
    });
    return typeof selected === "string" ? selected : null;
  },

  pickImage: async () => {
    const selected = await open({
      title: "Choisir une image de jaquette",
      multiple: false,
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp"] }],
    });
    return typeof selected === "string" ? selected : null;
  },

  pickBackgroundMedia: async () => {
    const selected = await open({
      title: "Choisir un fond d'écran (Image, GIF ou Vidéo animée)",
      multiple: false,
      filters: [
        {
          name: "Images, GIF & Vidéos",
          extensions: ["png", "jpg", "jpeg", "webp", "gif", "mp4", "webm"],
        },
      ],
    });
    return typeof selected === "string" ? selected : null;
  },

  pickFolder: async (title = "Sélectionner un dossier de films") => {
    const selected = await open({
      title,
      directory: true,
      multiple: false,
    });
    return typeof selected === "string" ? selected : null;
  },

  toAssetUrl: (path?: string | null) => {
    if (!path) return null;
    try {
      return convertFileSrc(path);
    } catch {
      return null;
    }
  },

  // Mobile Companion Server & Cross-Device Watch Progress
  getRemotePairingInfo: () => invoke<RemotePairingInfo>("get_remote_pairing_info"),
  setRemoteServerSettings: (
    enabled: boolean,
    port: number,
    minimizeToTray: boolean,
    autoStartWindows: boolean
  ) =>
    invoke<RemotePairingInfo>("set_remote_server_settings", {
      enabled,
      port,
      minimizeToTray,
      autoStartWindows,
    }),
  regenerateRemoteToken: () => invoke<RemotePairingInfo>("regenerate_remote_token"),
  configureRemoteFirewall: (port: number) =>
    invoke<string>("configure_remote_firewall", { port }),
  getCloudGamingStatus: () => invoke<CloudGamingStatus>("get_cloud_gaming_status"),
  installVigemDriver: () => invoke<string>("install_vigem_driver"),
  getGameModeStatus: () => invoke<GameModeStatus>("get_game_mode_status"),
  toggleGameMode: (enable: boolean, fullscreenConsole = true) =>
    invoke<GameModeStatus>("toggle_game_mode", { enable, fullscreenConsole }),
  trimLauncherMemory: () => invoke<number>("trim_launcher_memory"),
  getVideoProgressMap: () => invoke<Record<string, VideoWatchProgress>>("get_video_progress_map"),
  saveVideoProgress: (
    mediaId: string,
    category: string,
    positionSecs: number,
    durationSecs: number
  ) =>
    invoke<VideoWatchProgress | null>("save_video_progress", {
      mediaId,
      category,
      positionSecs,
      durationSecs,
    }),
};
