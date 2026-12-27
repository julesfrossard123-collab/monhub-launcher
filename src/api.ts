import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  AppConfig,
  DetectedTools,
  GameEntry,
  MediaProbeResult,
  MovieEntry,
  UninstalledGame,
  UpdateCheckResult,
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
};
