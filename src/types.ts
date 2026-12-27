export type PlatformType =
  | "steam"
  | "epic"
  | "ubisoft"
  | "xbox"
  | "battlenet"
  | "windows"
  | "manual";
export type ItemCategory = "game" | "software";

export interface GameEntry {
  id: string;
  name: string;
  platform: PlatformType;
  category: ItemCategory;
  launchTarget: string;
  launchType: "uri" | "exe";
  installDir?: string | null;
  installDrive?: string | null;
  playtimeMinutes?: number | null;
  lastPlayed?: number | null;
  coverPath?: string | null;
  coverUrl?: string | null;
  isManual: boolean;
}

export interface UninstalledGame {
  id: string;
  appId: string;
  name: string;
  platform: PlatformType;
  installUri: string;
  playtimeMinutes?: number | null;
  lastPlayed?: number | null;
  coverPath?: string | null;
  coverUrl?: string | null;
  nameResolved: boolean;
}

export interface ManualGame {
  id: string;
  name: string;
  exePath: string;
  coverPath?: string | null;
}

export interface OperaBookmark {
  id: string;
  title: string;
  url: string;
  color?: string | null;
}

export type MediaCategory = "movie" | "capture" | "other";

export interface MovieEntry {
  id: string;
  title: string;
  fileName: string;
  filePath: string;
  folderName: string;
  drive: string;
  category: MediaCategory;
  gameGroup?: string | null;
  thumbPath?: string | null;
  extension: string;
  sizeBytes: number;
  modifiedTs: number;
}

export interface DetectedBrowser {
  id: string;
  name: string;
  exePath?: string | null;
  installed: boolean;
}

export interface AppConfig {
  browserId: string;
  operaGxPath?: string | null;
  vlcPath?: string | null;
  movieFolders: string[];
  manualGames: ManualGame[];
  operaBookmarks: OperaBookmark[];
  categoryOverrides?: Record<string, ItemCategory>;
  coverCache?: Record<string, string>;
  hiddenItems?: string[];
  feedbackWebhookUrl?: string | null;
  updateManifestUrl?: string | null;
  v020SurpriseShown?: boolean;
}

export interface DetectedTools {
  operaGxPath?: string | null;
  vlcPath?: string | null;
  browsers?: DetectedBrowser[];
}

export interface AudioTrackInfo {
  audioIndex: number;
  language: string;
  title: string;
  codec: string;
  channels: number;
}

export interface SubtitleTrackInfo {
  subIndex: number;
  language: string;
  title: string;
  codec: string;
  isText: boolean;
}

export interface MediaProbeResult {
  durationSecs: number;
  videoCodec: string;
  audioTracks: AudioTrackInfo[];
  subtitleTracks: SubtitleTrackInfo[];
  needsRemux: boolean;
  ffmpegAvailable: boolean;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseNotes: string;
  downloadUrl?: string | null;
}

export type ActiveTab = "games" | "opera" | "movies" | "settings";
