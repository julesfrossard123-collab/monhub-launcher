export type MobileTab = "videos" | "games" | "music" | "mods" | "pc";
export type MediaCategory = "movie" | "capture" | "other";
export type StreamQuality = "auto" | "original" | "1080p" | "720p" | "480p";
export type ConnectionRoute = "lan" | "tailscale" | "offline";

export interface PairingProfile {
  pcName: string;
  lanUrl: string | null;
  tailscaleUrl: string | null;
  token: string;
  defaultQuality: StreamQuality;
}

export interface VideoWatchProgress {
  positionSecs: number;
  durationSecs: number;
  updatedAt: number;
}

export interface RemoteMediaItem {
  mediaId: string;
  title: string;
  fileName: string;
  folderName: string;
  drive: string;
  category: MediaCategory;
  gameGroup?: string | null;
  extension: string;
  sizeBytes: number;
  modifiedTs: number;
  hasThumb: boolean;
  progress?: VideoWatchProgress | null;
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

export interface MediaProbeResponse {
  probe: {
    durationSecs: number;
    videoCodec: string;
    audioTracks: AudioTrackInfo[];
    subtitleTracks: SubtitleTrackInfo[];
    needsRemux: boolean;
    ffmpegAvailable: boolean;
  };
  canDirectPlay: boolean;
  progress?: VideoWatchProgress | null;
  hwEncoder: string;
}

export interface HlsStartResponse {
  sessionId: string;
  playlistUrl: string;
  startOffsetSec: number;
  quality: string;
  encoder: string;
}

export interface DriveInfo {
  drive: string;
  freeGb: number;
  totalGb: number;
  usedPercent: number;
}

export interface PcStatusResponse {
  pcName: string;
  version: string;
  drives: DriveInfo[];
  counts: {
    movie: number;
    capture: number;
    other: number;
    total: number;
  };
  activeTranscodes: number;
  ffmpegAvailable: boolean;
  hwEncoder: string;
}

export interface ConnectionState {
  route: ConnectionRoute;
  activeBaseUrl: string | null;
  latencyMs: number | null;
  pcName: string;
  ffmpegAvailable: boolean;
  hwEncoder: string;
  error?: string | null;
}

export interface RemoteGameItem {
  gameId: string;
  name: string;
  platform: string;
  installDrive?: string | null;
  playtimeMinutes?: number | null;
  lastPlayed?: number | null;
  hasLocalCover: boolean;
  coverUrl?: string | null;
}

export interface RemoteUninstalledGameItem {
  appId: string;
  name: string;
  platform: string;
  playtimeMinutes?: number | null;
  lastPlayed?: number | null;
  coverUrl?: string | null;
}

export interface SteamInstallProgress {
  appId: string;
  status: "not_installed" | "downloading" | "staging" | "paused" | "installed" | string;
  percent: number;
  bytesDownloaded: number;
  bytesTotal: number;
  speedBytesPerSec: number;
}

export interface CloudGamingStatus {
  ready: boolean;
  engine: string;
  ffmpegAvailable: boolean;
  hwEncoder: string;
  vigemInstalled: boolean;
  activeSessions: number;
  lanIp?: string | null;
  tailscaleIp?: string | null;
  pcName: string;
}

export interface CloudOfferResponse {
  sessionId: string;
  sdp: string;
  encoder: string;
  vigemActive: boolean;
  width: number;
  height: number;
  fps: number;
}

export interface LaunchGameResponse {
  ok: boolean;
  gameId: string;
  gameName: string;
  cloud: CloudGamingStatus;
}
