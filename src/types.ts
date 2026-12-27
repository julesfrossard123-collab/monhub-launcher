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

export interface SteamInstallProgress {
  appId: string;
  status: "not_installed" | "downloading" | "staging" | "paused" | "installed";
  percent: number;
  bytesDownloaded: number;
  bytesTotal: number;
  speedBytesPerSec: number;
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

export interface DriveInfo {
  drive: string;
  freeGb: number;
  totalGb: number;
  usedPercent: number;
}

export interface AppConfig {
  browserId: string;
  theme?: string;
  accentColor?: string;
  customBgPath?: string | null;
  bgBlur?: number;
  bgDim?: number;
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
  steamApiKey?: string | null;
  steamId?: string | null;
  musicService?: "spotify" | "deezer";
  savedMusicPlaylists?: SavedMusicPlaylist[];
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

export interface FreeGameOffer {
  id: string;
  title: string;
  description: string;
  store: string;
  imageUrl?: string | null;
  claimUrl: string;
  status: "active" | "upcoming";
  originalPrice?: string | null;
  endDate?: string | null;
}

export interface SteamFriend {
  steamId: string;
  personaName: string;
  avatarUrl: string;
  personaState: number;
  gameExtraInfo?: string | null;
  gameId?: string | null;
  profileUrl: string;
  lastLogoff?: number | null;
}

export interface ModEntry {
  id: string;
  name: string;
  fileName: string;
  path: string;
  enabled: boolean;
  isDir: boolean;
  sizeBytes: number;
  version?: string | null;
  thumbnailUrl?: string | null;
  websiteUrl?: string | null;
}

export interface ModGameProfile {
  id: string;
  gameName: string;
  kind: "gtav" | "folder";
  source: "nexus" | "curseforge" | "custom";
  rootPath: string;
  backupPath: string;
  activeCount: number;
  disabledCount: number;
  isVanilla: boolean;
  mods: ModEntry[];
  nexusDomain?: string | null;
  mcVersion?: string | null;
  modLoader?: string | null;
  coverUrl?: string | null;
}

export interface NexusModPreview {
  modId: number;
  name: string;
  summary: string;
  author: string;
  pictureUrl?: string | null;
  endorsements: number;
  downloads: number;
  version: string;
  modUrl: string;
}

export interface SavedMusicPlaylist {
  id: string;
  service: "spotify" | "deezer";
  kind: "playlist" | "album" | "track" | "artist";
  itemId: string;
  title: string;
  coverUrl?: string | null;
  embedUrl: string;
  externalUrl: string;
}

export interface MusicAppStatus {
  spotifyInstalled: boolean;
  spotifyPath?: string | null;
  spotifyRunning: boolean;
  deezerInstalled: boolean;
  deezerPath?: string | null;
  deezerRunning: boolean;
}

export interface MusicNowPlaying {
  title: string;
  artist: string;
  album: string;
  source: "spotify" | "deezer" | "monhub" | "other";
  isPlaying: boolean;
  thumbnailDataUrl?: string | null;
  positionSecs: number;
  durationSecs: number;
  deviceName?: string | null;
  trackUri?: string | null;
  shuffleState?: boolean;
  repeatState?: "off" | "context" | "track";
  volumePercent?: number | null;
}

export interface SpotifyAuthStatus {
  connected: boolean;
  clientId?: string | null;
  displayName?: string | null;
  product?: string | null;
  avatarUrl?: string | null;
}

export interface MusicCollectionItem {
  id: string;
  service: "spotify" | "deezer";
  kind: "liked" | "playlist" | "album";
  title: string;
  subtitle: string;
  coverUrl?: string | null;
  trackCount: number;
  uri: string;
  externalUrl: string;
}

export interface SpotifyLibraryData {
  likedCount: number;
  playlists: MusicCollectionItem[];
  albums: MusicCollectionItem[];
}

export interface MusicCollectionTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  coverUrl?: string | null;
  durationSecs: number;
  uri: string;
  contextUri?: string | null;
  externalUrl: string;
}

export interface MusicTrackItem {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumId?: string | null;
  durationSecs: number;
  coverUrl?: string | null;
  previewUrl?: string | null;
  deezerUrl: string;
  spotifySearchUrl: string;
}

export type ActiveTab =
  | "games"
  | "mods"
  | "free"
  | "friends"
  | "movies"
  | "music"
  | "opera"
  | "settings";
