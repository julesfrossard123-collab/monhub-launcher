import type {
  CloudGamingStatus,
  CloudOfferResponse,
  ConnectionState,
  HlsStartResponse,
  LaunchGameResponse,
  MediaProbeResponse,
  PairingProfile,
  PcStatusResponse,
  RemoteGameItem,
  RemoteMediaItem,
  RemoteUninstalledGameItem,
  SteamInstallProgress,
  StreamQuality,
  VideoWatchProgress,
} from "../types";

const STORAGE_KEY = "monhub_mobile_pairing_v1";

export function loadPairingProfile(): PairingProfile | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.token !== "string" || !parsed.token) return null;
    return {
      pcName: typeof parsed.pcName === "string" && parsed.pcName ? parsed.pcName : "MonHub PC",
      lanUrl: normalizeUrl(parsed.lanUrl),
      tailscaleUrl: normalizeUrl(parsed.tailscaleUrl),
      token: parsed.token.trim(),
      defaultQuality: isQuality(parsed.defaultQuality) ? parsed.defaultQuality : "auto",
    };
  } catch {
    return null;
  }
}

export function savePairingProfile(profile: PairingProfile | null) {
  if (!profile) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
}

function isQuality(val: unknown): val is StreamQuality {
  return val === "auto" || val === "original" || val === "1080p" || val === "720p" || val === "480p";
}

export function normalizeUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  let cleaned = raw.trim().replace(/\/+$/, "");
  if (!cleaned) return null;
  if (!/^https?:\/\//i.test(cleaned)) {
    cleaned = `http://${cleaned}`;
  }
  return cleaned;
}

export function parseQrPairingPayload(raw: string): PairingProfile | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed.token !== "string" || parsed.token.length < 16) {
      return null;
    }
    const lanUrl = normalizeUrl(parsed.lanUrl);
    const tailscaleUrl = normalizeUrl(parsed.tailscaleUrl);
    if (!lanUrl && !tailscaleUrl) return null;
    return {
      pcName: typeof parsed.name === "string" && parsed.name ? parsed.name : "MonHub PC",
      lanUrl,
      tailscaleUrl,
      token: parsed.token.trim(),
      defaultQuality: "auto",
    };
  } catch {
    return null;
  }
}

interface PingOutcome {
  ok: true;
  baseUrl: string;
  route: "lan" | "tailscale";
  latencyMs: number;
  pcName: string;
  ffmpegAvailable: boolean;
  hwEncoder: string;
}

async function pingEndpoint(
  baseUrl: string,
  token: string,
  route: "lan" | "tailscale",
  timeoutMs: number
): Promise<PingOutcome> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  const t0 = performance.now();
  try {
    const res = await fetch(`${baseUrl}/api/ping`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (res.status === 401) {
      throw new Error("AUTH_INVALID");
    }
    if (!res.ok) {
      throw new Error(`HTTP_${res.status}`);
    }
    const data = await res.json();
    const latencyMs = Math.max(1, Math.round(performance.now() - t0));
    return {
      ok: true,
      baseUrl,
      route,
      latencyMs,
      pcName: data.pcName || "MonHub PC",
      ffmpegAvailable: Boolean(data.ffmpegAvailable),
      hwEncoder: data.hwEncoder || "none",
    };
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Races Local Wi-Fi LAN (1.6s priority for max bitrate Direct Play) against Tailscale (4.5s for 4G/5G/external Wi-Fi).
 */
export async function connectToPc(profile: PairingProfile): Promise<ConnectionState> {
  // 1. Prefer LAN when available at home (fast 1.6s probe)
  if (profile.lanUrl) {
    try {
      const hit = await pingEndpoint(profile.lanUrl, profile.token, "lan", 1600);
      return {
        route: "lan",
        activeBaseUrl: hit.baseUrl,
        latencyMs: hit.latencyMs,
        pcName: hit.pcName,
        ffmpegAvailable: hit.ffmpegAvailable,
        hwEncoder: hit.hwEncoder,
      };
    } catch (err) {
      if (err instanceof Error && err.message === "AUTH_INVALID") {
        return {
          route: "offline",
          activeBaseUrl: null,
          latencyMs: null,
          pcName: profile.pcName,
          ffmpegAvailable: false,
          hwEncoder: "none",
          error: "Jeton expiré ou révoqué — scanne le nouveau QR code dans MonHub PC.",
        };
      }
      // Otherwise fall through cleanly to Tailscale
    }
  }

  // 2. Try Tailscale VPN (works seamlessly over 4G/5G and external Wi-Fi)
  if (profile.tailscaleUrl) {
    try {
      const hit = await pingEndpoint(profile.tailscaleUrl, profile.token, "tailscale", 4500);
      return {
        route: "tailscale",
        activeBaseUrl: hit.baseUrl,
        latencyMs: hit.latencyMs,
        pcName: hit.pcName,
        ffmpegAvailable: hit.ffmpegAvailable,
        hwEncoder: hit.hwEncoder,
      };
    } catch (err) {
      if (err instanceof Error && err.message === "AUTH_INVALID") {
        return {
          route: "offline",
          activeBaseUrl: null,
          latencyMs: null,
          pcName: profile.pcName,
          ffmpegAvailable: false,
          hwEncoder: "none",
          error: "Jeton expiré ou révoqué — scanne le nouveau QR code dans MonHub PC.",
        };
      }
    }
  }

  return {
    route: "offline",
    activeBaseUrl: null,
    latencyMs: null,
    pcName: profile.pcName,
    ffmpegAvailable: false,
    hwEncoder: "none",
    error:
      "Impossible de joindre le PC. Vérifie que MonHub tourne sur ton PC, que le pare-feu autorise le port, et que Tailscale est actif en 4G/5G.",
  };
}

export class RemoteApiClient {
  constructor(
    public readonly baseUrl: string,
    public readonly token: string
  ) {}

  private authHeaders(): HeadersInit {
    return {
      Authorization: `Bearer ${this.token}`,
      "Content-Type": "application/json",
    };
  }

  private async requestJson<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        ...this.authHeaders(),
        ...(init?.headers || {}),
      },
      cache: "no-store",
    });
    if (!res.ok) {
      let msg = `Erreur HTTP ${res.status}`;
      try {
        const errBody = await res.json();
        if (errBody?.error) msg = errBody.error;
      } catch {
        // ignore parse error
      }
      throw new Error(msg);
    }
    return (await res.json()) as T;
  }

  async getStatus(): Promise<PcStatusResponse> {
    return this.requestJson<PcStatusResponse>("/api/status");
  }

  async getMediaList(): Promise<RemoteMediaItem[]> {
    const data = await this.requestJson<{ items: RemoteMediaItem[] }>("/api/media");
    return data.items || [];
  }

  async rescanMedia(): Promise<RemoteMediaItem[]> {
    const data = await this.requestJson<{ items: RemoteMediaItem[] }>("/api/media/rescan", {
      method: "POST",
    });
    return data.items || [];
  }

  getThumbUrl(mediaId: string): string {
    return `${this.baseUrl}/api/media/${encodeURIComponent(mediaId)}/thumb?auth=${encodeURIComponent(this.token)}`;
  }

  getDirectUrl(mediaId: string, download = false): string {
    return `${this.baseUrl}/api/media/${encodeURIComponent(mediaId)}/direct?auth=${encodeURIComponent(this.token)}${download ? "&download=1" : ""}`;
  }

  getSubtitleUrl(mediaId: string, subIdx: number): string {
    return `${this.baseUrl}/api/media/${encodeURIComponent(mediaId)}/subtitle/${subIdx}?auth=${encodeURIComponent(this.token)}`;
  }

  async probeMedia(mediaId: string): Promise<MediaProbeResponse> {
    return this.requestJson<MediaProbeResponse>(`/api/media/${encodeURIComponent(mediaId)}/probe`);
  }

  async startHlsSession(
    mediaId: string,
    opts: { quality: "copy" | "1080p" | "720p" | "480p"; audioIdx: number; startSec: number }
  ): Promise<HlsStartResponse> {
    return this.requestJson<HlsStartResponse>(
      `/api/media/${encodeURIComponent(mediaId)}/hls/start`,
      {
        method: "POST",
        body: JSON.stringify(opts),
      }
    );
  }

  resolveUrl(relativeOrAbs: string): string {
    if (/^https?:\/\//i.test(relativeOrAbs)) return relativeOrAbs;
    return `${this.baseUrl}${relativeOrAbs.startsWith("/") ? "" : "/"}${relativeOrAbs}`;
  }

  async stopHlsSession(sessionId: string): Promise<void> {
    try {
      await fetch(`${this.baseUrl}/api/hls/${encodeURIComponent(sessionId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${this.token}` },
      });
    } catch {
      // ignore teardown errors
    }
  }

  async saveWatchProgress(
    mediaId: string,
    positionSecs: number,
    durationSecs: number
  ): Promise<VideoWatchProgress | null> {
    const res = await this.requestJson<{ saved: VideoWatchProgress | null }>(
      `/api/media/${encodeURIComponent(mediaId)}/progress`,
      {
        method: "POST",
        body: JSON.stringify({ positionSecs, durationSecs }),
      }
    );
    return res.saved ?? null;
  }

  // === Phase 3: Remote Games Library & Cloud Gaming ===

  async getGames(): Promise<RemoteGameItem[]> {
    const data = await this.requestJson<{ items: RemoteGameItem[] }>("/api/games");
    return data.items || [];
  }

  async rescanGames(): Promise<RemoteGameItem[]> {
    const data = await this.requestJson<{ items: RemoteGameItem[] }>("/api/games/rescan", {
      method: "POST",
    });
    return data.items || [];
  }

  getGameCoverUrl(game: RemoteGameItem): string | null {
    if (game.hasLocalCover) {
      return `${this.baseUrl}/api/games/${encodeURIComponent(game.gameId)}/cover?auth=${encodeURIComponent(this.token)}`;
    }
    return game.coverUrl || null;
  }

  async launchGame(gameId: string, cloudMode: boolean): Promise<LaunchGameResponse> {
    return this.requestJson<LaunchGameResponse>(
      `/api/games/${encodeURIComponent(gameId)}/launch`,
      {
        method: "POST",
        body: JSON.stringify({ cloudMode }),
      }
    );
  }

  async getUninstalledGames(): Promise<RemoteUninstalledGameItem[]> {
    const data = await this.requestJson<{ items: RemoteUninstalledGameItem[] }>(
      "/api/games/uninstalled"
    );
    return data.items || [];
  }

  async rescanUninstalledGames(): Promise<RemoteUninstalledGameItem[]> {
    const data = await this.requestJson<{ items: RemoteUninstalledGameItem[] }>(
      "/api/games/uninstalled/rescan",
      { method: "POST" }
    );
    return data.items || [];
  }

  async installSteamGame(appId: string): Promise<void> {
    await this.requestJson(`/api/games/uninstalled/${encodeURIComponent(appId)}/install`, {
      method: "POST",
    });
  }

  async getSteamInstallProgress(appId: string): Promise<SteamInstallProgress> {
    return this.requestJson<SteamInstallProgress>(
      `/api/games/uninstalled/${encodeURIComponent(appId)}/progress`
    );
  }

  async getCloudStatus(): Promise<CloudGamingStatus> {
    return this.requestJson<CloudGamingStatus>("/api/cloud/status");
  }

  async sendCloudOffer(opts: {
    sdp: string;
    width: number;
    height: number;
    fps: number;
    bitrateKbps: number;
  }): Promise<CloudOfferResponse> {
    return this.requestJson<CloudOfferResponse>("/api/cloud/offer", {
      method: "POST",
      body: JSON.stringify(opts),
    });
  }

  async stopCloudSession(sessionId: string): Promise<void> {
    try {
      await fetch(`${this.baseUrl}/api/cloud/session/${encodeURIComponent(sessionId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${this.token}` },
      });
    } catch {
      // ignore teardown error
    }
  }
}
