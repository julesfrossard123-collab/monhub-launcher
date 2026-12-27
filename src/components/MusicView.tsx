import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Dices,
  Disc3,
  Heart,
  Link2,
  ListMusic,
  Loader2,
  LogOut,
  Plus,
  Radio,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../api";
import { VinylGatefoldModal } from "./VinylGatefoldModal";
import { VinylTurntable } from "./VinylTurntable";
import type {
  MusicAppStatus,
  MusicCollectionItem,
  MusicCollectionTrack,
  MusicNowPlaying,
  SavedMusicPlaylist,
  SpotifyAuthStatus,
  SpotifyLibraryData,
} from "../types";

interface MusicViewProps {
  service: "spotify" | "deezer";
  savedPlaylists: SavedMusicPlaylist[];
  appStatus: MusicAppStatus;
  nowPlaying: MusicNowPlaying | null;
  smartShuffleActive: boolean;
  currentTrackLiked: boolean;
  togglingLike: boolean;
  searchQuery: string;
  onSelectService: (service: "spotify" | "deezer") => Promise<void>;
  onAddPlaylist: (url: string, customTitle?: string) => Promise<void>;
  onRemovePlaylist: (id: string) => Promise<void>;
  onMediaCommand: (
    action: "play_pause" | "next" | "prev" | "vol_up" | "vol_down" | "mute"
  ) => void;
  onCycleShuffle: () => void;
  onCycleRepeat: (next: "off" | "context" | "track") => void;
  onSetVolume: (percent: number) => void;
  onSeekMusic: (positionSecs: number) => void;
  onToggleLikeTrack: () => Promise<boolean | null>;
  onLaunchApp: (service: "spotify" | "deezer", uri?: string) => void;
  onRefreshStatus: () => void;
  onRefreshConfig?: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
  gameModeActive?: boolean;
}

const SPOTIFY_REDIRECT_URI = "http://127.0.0.1:43821/callback";

function SpotifyLogo({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2zm4.586 14.424a.622.622 0 0 1-.857.207c-2.348-1.435-5.304-1.76-8.785-.964a.623.623 0 1 1-.277-1.215c3.809-.87 7.076-.496 9.712 1.115a.623.623 0 0 1 .207.857zm1.224-2.723a.78.78 0 0 1-1.072.257c-2.687-1.652-6.785-2.131-9.965-1.166a.78.78 0 1 1-.452-1.493c3.632-1.102 8.147-.568 11.233 1.33a.78.78 0 0 1 .256 1.072zm.105-2.835c-3.223-1.914-8.54-2.09-11.618-1.156a.935.935 0 1 1-.543-1.79c3.532-1.072 9.404-.865 13.115 1.338a.935.935 0 0 1-.954 1.608z" />
    </svg>
  );
}

function DeezerLogo({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
    </svg>
  );
}

const STARTER_VINYLS: MusicCollectionItem[] = [
  {
    id: "37i9dQZF1DWWQRwui0ExPn",
    service: "spotify",
    kind: "playlist",
    title: "Lofi Beats",
    subtitle: "Spotify • Ambiance chill",
    coverUrl: null,
    trackCount: 0,
    uri: "spotify:playlist:37i9dQZF1DWWQRwui0ExPn",
    externalUrl: "https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn",
  },
  {
    id: "37i9dQZF1DXdfOcg1fm0VG",
    service: "spotify",
    kind: "playlist",
    title: "Power Gaming",
    subtitle: "Spotify • Tryhard & FPS",
    coverUrl: null,
    trackCount: 0,
    uri: "spotify:playlist:37i9dQZF1DXdfOcg1fm0VG",
    externalUrl: "https://open.spotify.com/playlist/37i9dQZF1DXdfOcg1fm0VG",
  },
  {
    id: "37i9dQZF1DXdLEN7aqioXM",
    service: "spotify",
    kind: "playlist",
    title: "Synthwave / Retro",
    subtitle: "Spotify • Cyberpunk",
    coverUrl: null,
    trackCount: 0,
    uri: "spotify:playlist:37i9dQZF1DXdLEN7aqioXM",
    externalUrl: "https://open.spotify.com/playlist/37i9dQZF1DXdLEN7aqioXM",
  },
  {
    id: "37i9dQZF1DWWY64wDtewQt",
    service: "spotify",
    kind: "playlist",
    title: "Phonk",
    subtitle: "Spotify • Drift & énergie",
    coverUrl: null,
    trackCount: 0,
    uri: "spotify:playlist:37i9dQZF1DWWY64wDtewQt",
    externalUrl: "https://open.spotify.com/playlist/37i9dQZF1DWWY64wDtewQt",
  },
  {
    id: "1109890291",
    service: "deezer",
    kind: "playlist",
    title: "Top France",
    subtitle: "Deezer • Classement live",
    coverUrl: null,
    trackCount: 0,
    uri: "https://www.deezer.com/fr/playlist/1109890291",
    externalUrl: "https://www.deezer.com/fr/playlist/1109890291",
  },
  {
    id: "6682665064",
    service: "deezer",
    kind: "playlist",
    title: "Gaming & Esports",
    subtitle: "Deezer • Compétition",
    coverUrl: null,
    trackCount: 0,
    uri: "https://www.deezer.com/fr/playlist/6682665064",
    externalUrl: "https://www.deezer.com/fr/playlist/6682665064",
  },
];

export function MusicView({
  savedPlaylists,
  appStatus,
  nowPlaying,
  smartShuffleActive,
  currentTrackLiked,
  togglingLike,
  searchQuery,
  onAddPlaylist,
  onRemovePlaylist,
  onMediaCommand,
  onCycleShuffle,
  onCycleRepeat,
  onSetVolume,
  onSeekMusic,
  onToggleLikeTrack,
  onLaunchApp,
  onRefreshStatus,
  onRefreshConfig,
  onNotify,
  gameModeActive = false,
}: MusicViewProps) {
  // Spotify OAuth & Library state
  const [auth, setAuth] = useState<SpotifyAuthStatus>({ connected: false });
  const [library, setLibrary] = useState<SpotifyLibraryData | null>(null);
  const [loadingLib, setLoadingLib] = useState(false);

  // Connect Spotify modal
  const [connectOpen, setConnectOpen] = useState(false);
  const [clientIdInput, setClientIdInput] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [copiedUri, setCopiedUri] = useState(false);

  // Shelf navigation & inline pin link toggle
  const [shelfTab, setShelfTab] = useState<"playlists" | "albums" | "liked">("playlists");
  const [showPinInput, setShowPinInput] = useState(false);
  const [pinUrl, setPinUrl] = useState("");
  const [pinning, setPinning] = useState(false);

  // 3D Hinged Gatefold Vinyl Jacket Modal state
  const [selectedVinyl, setSelectedVinyl] = useState<MusicCollectionItem | null>(null);
  const [tracks, setTracks] = useState<MusicCollectionTrack[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(false);
  const [tracksError, setTracksError] = useState<string | null>(null);

  // 3D Vinyl Drop / Eject Ritual on the central turntable
  const [vinylTransitionPhase, setVinylTransitionPhase] = useState<"idle" | "ejecting" | "dropping">("idle");
  const [droppingVinylCover, setDroppingVinylCover] = useState<string | null>(null);
  const [activeCollectionId, setActiveCollectionId] = useState<string | null>(null);
  const [discoveryLoadingMode, setDiscoveryLoadingMode] = useState<"taste" | "surprise" | null>(null);
  const [activeDiscoveryThemes, setActiveDiscoveryThemes] = useState<{
    mode: "taste" | "surprise";
    themes: string[];
  } | null>(null);
  const ritualTimersRef = useRef<number[]>([]);

  const clearRitualTimers = useCallback(() => {
    for (const id of ritualTimersRef.current) window.clearTimeout(id);
    ritualTimersRef.current = [];
  }, []);

  useEffect(() => () => clearRitualTimers(), [clearRitualTimers]);

  const triggerVinylDropRitual = useCallback(
    (coverUrl?: string | null, collectionId?: string | null) => {
      clearRitualTimers();
      if (collectionId) setActiveCollectionId(collectionId);

      const startDrop = () => {
        setDroppingVinylCover(coverUrl || null);
        setVinylTransitionPhase("dropping");
        const tDone = window.setTimeout(() => {
          setVinylTransitionPhase("idle");
        }, 880);
        // Keep pending cover as fallback until Spotify poll confirms the new track (max 3.8s)
        const tClearCover = window.setTimeout(() => {
          setDroppingVinylCover(null);
        }, 3800);
        ritualTimersRef.current.push(tDone, tClearCover);
      };

      if (nowPlaying || vinylTransitionPhase === "dropping") {
        setVinylTransitionPhase("ejecting");
        const tDrop = window.setTimeout(startDrop, 320);
        ritualTimersRef.current.push(tDrop);
      } else {
        startDrop();
      }
    },
    [clearRitualTimers, nowPlaying, vinylTransitionPhase]
  );

  // Release pending drop cover smoothly the instant Spotify/SMTC switches to a new track
  const prevTrackIdentityRef = useRef<string>(
    nowPlaying ? `${nowPlaying.trackUri || ""}|${nowPlaying.title}|${nowPlaying.artist}` : ""
  );
  useEffect(() => {
    const identity = nowPlaying
      ? `${nowPlaying.trackUri || ""}|${nowPlaying.title}|${nowPlaying.artist}`
      : "";
    if (identity && identity !== prevTrackIdentityRef.current) {
      prevTrackIdentityRef.current = identity;
      if (vinylTransitionPhase === "idle") {
        setDroppingVinylCover(null);
      }
    } else if (!identity) {
      prevTrackIdentityRef.current = "";
    }
  }, [nowPlaying?.trackUri, nowPlaying?.title, nowPlaying?.artist, vinylTransitionPhase]);

  // Smooth local timeline interpolation (250ms tick between backend polls)
  const [displayPosSecs, setDisplayPosSecs] = useState(nowPlaying?.positionSecs || 0);
  const anchorRef = useRef<{ pos: number; ts: number; trackKey: string }>({
    pos: nowPlaying?.positionSecs || 0,
    ts: Date.now(),
    trackKey: nowPlaying ? `${nowPlaying.title}|${nowPlaying.artist}` : "",
  });

  useEffect(() => {
    const key = nowPlaying ? `${nowPlaying.title}|${nowPlaying.artist}` : "";
    const pos = nowPlaying?.positionSecs || 0;
    anchorRef.current = { pos, ts: Date.now(), trackKey: key };
    setDisplayPosSecs(pos);
  }, [nowPlaying?.title, nowPlaying?.artist, nowPlaying?.positionSecs, nowPlaying?.isPlaying]);

  useEffect(() => {
    if (!nowPlaying?.isPlaying) return;
    const timer = window.setInterval(() => {
      const elapsed = (Date.now() - anchorRef.current.ts) / 1000;
      const next = anchorRef.current.pos + Math.max(0, elapsed);
      const maxDur = nowPlaying.durationSecs || 0;
      setDisplayPosSecs(maxDur > 0 ? Math.min(maxDur, next) : next);
    }, 250);
    return () => window.clearInterval(timer);
  }, [nowPlaying?.isPlaying, nowPlaying?.durationSecs]);

  const handleSeek = (secs: number) => {
    const key = nowPlaying ? `${nowPlaying.title}|${nowPlaying.artist}` : "";
    anchorRef.current = { pos: secs, ts: Date.now(), trackKey: key };
    setDisplayPosSecs(secs);
    onSeekMusic(secs);
  };

  // Load Spotify auth status & library on mount
  const loadSpotifyLibrary = useCallback(async () => {
    setLoadingLib(true);
    try {
      const data = await api.spotifyGetLibrary();
      setLibrary(data);
    } catch (err) {
      onNotify(String(err), true);
    } finally {
      setLoadingLib(false);
    }
  }, [onNotify]);

  useEffect(() => {
    api
      .spotifyGetAuthStatus()
      .then((status) => {
        setAuth(status);
        if (status.clientId) setClientIdInput(status.clientId);
        if (status.connected) {
          loadSpotifyLibrary();
        }
      })
      .catch(() => {});
  }, [loadSpotifyLibrary]);

  const handleConnectSpotify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientIdInput.trim() || connecting) return;
    setConnecting(true);
    setConnectError(null);
    try {
      const status = await api.spotifyStartAuth(clientIdInput.trim());
      setAuth(status);
      if (status.connected) {
        setConnectOpen(false);
        onRefreshConfig?.();
        onNotify(`Spotify connecté (${status.displayName || "compte lié"}) !`);
        loadSpotifyLibrary();
      } else {
        setConnectError("Connexion terminée mais profil Spotify inaccessible.");
      }
    } catch (err) {
      setConnectError(String(err));
    } finally {
      setConnecting(false);
    }
  };

  const handleCloseConnectModal = () => {
    if (connecting) {
      api.spotifyCancelAuth().catch(() => {});
      setConnecting(false);
    }
    setConnectOpen(false);
  };

  const handleDisconnectSpotify = async () => {
    try {
      await api.spotifyDisconnect();
      setAuth((prev) => ({
        connected: false,
        clientId: prev.clientId,
      }));
      setLibrary(null);
      setSelectedVinyl(null);
      setTracks([]);
      onRefreshConfig?.();
      onNotify("Compte Spotify déconnecté.");
    } catch (err) {
      onNotify(String(err), true);
    }
  };

  const handleCopyRedirectUri = () => {
    navigator.clipboard?.writeText(SPOTIFY_REDIRECT_URI).catch(() => {});
    setCopiedUri(true);
    window.setTimeout(() => setCopiedUri(false), 2000);
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinUrl.trim() || pinning) return;
    setPinning(true);
    try {
      await onAddPlaylist(pinUrl.trim());
      setPinUrl("");
      setShowPinInput(false);
    } finally {
      setPinning(false);
    }
  };

  const likedVinyl: MusicCollectionItem = useMemo(
    () => ({
      id: "liked",
      service: "spotify",
      kind: "liked",
      title: "Titres Likés",
      subtitle: "Collection Spotify Collector",
      coverUrl: null,
      trackCount: library?.likedCount || 0,
      uri: "spotify:collection:tracks",
      externalUrl: "https://open.spotify.com/collection/tracks",
    }),
    [library?.likedCount]
  );

  const pinnedAsVinyls: MusicCollectionItem[] = useMemo(
    () =>
      savedPlaylists.map((p) => ({
        id: p.itemId,
        service: p.service,
        kind: p.kind === "album" ? "album" : "playlist",
        title: p.title,
        subtitle: `${p.service === "spotify" ? "Spotify" : "Deezer"} • Épinglé`,
        coverUrl: p.coverUrl || null,
        trackCount: 0,
        uri: p.service === "spotify" ? `spotify:${p.kind}:${p.itemId}` : p.externalUrl,
        externalUrl: p.externalUrl,
      })),
    [savedPlaylists]
  );

  const playlistVinyls = useMemo(() => {
    const map = new Map<string, MusicCollectionItem>();
    for (const v of pinnedAsVinyls.filter((x) => x.kind === "playlist")) {
      map.set(`${v.service}:${v.id}`, v);
    }
    if (library) {
      for (const v of library.playlists) {
        map.set(`${v.service}:${v.id}`, v);
      }
    } else if (map.size === 0) {
      for (const v of STARTER_VINYLS) {
        map.set(`${v.service}:${v.id}`, v);
      }
    }
    const q = searchQuery.trim().toLowerCase();
    return Array.from(map.values()).filter(
      (v) =>
        !q ||
        v.title.toLowerCase().includes(q) ||
        v.subtitle.toLowerCase().includes(q)
    );
  }, [library, pinnedAsVinyls, searchQuery]);

  const albumVinyls = useMemo(() => {
    const map = new Map<string, MusicCollectionItem>();
    for (const v of pinnedAsVinyls.filter((x) => x.kind === "album")) {
      map.set(`${v.service}:${v.id}`, v);
    }
    if (library) {
      for (const v of library.albums) {
        map.set(`${v.service}:${v.id}`, v);
      }
    }
    const q = searchQuery.trim().toLowerCase();
    return Array.from(map.values()).filter(
      (v) =>
        !q ||
        v.title.toLowerCase().includes(q) ||
        v.subtitle.toLowerCase().includes(q)
    );
  }, [library, pinnedAsVinyls, searchQuery]);

  // Open a vinyl sleeve in the 3D Hinged Gatefold Modal & load its real tracks!
  const openVinylSleeve = useCallback(
    async (item: MusicCollectionItem) => {
      setSelectedVinyl(item);
      setTracks([]);
      setTracksError(null);

      if (item.service === "spotify") {
        if (!auth.connected) {
          setTracksError(
            "Connecte ton compte Spotify pour parcourir les pistes dans la pochette et les lancer sur ta platine !"
          );
          return;
        }
        setLoadingTracks(true);
        try {
          const list = await api.spotifyGetCollectionTracks(item.kind, item.id);
          setTracks(list);
        } catch (err) {
          setTracksError(String(err));
        } finally {
          setLoadingTracks(false);
        }
      } else {
        setLoadingTracks(true);
        try {
          const list = await api.getDeezerCollectionTracks(item.kind, item.id);
          setTracks(list);
        } catch (err) {
          setTracksError(String(err));
        } finally {
          setLoadingTracks(false);
        }
      }
    },
    [auth.connected]
  );

  const handleStartDiscoveryRadio = async (mode: "taste" | "surprise") => {
    if (discoveryLoadingMode) return;
    if (!auth.connected) {
      setConnectOpen(true);
      onNotify("Connecte ton compte Spotify pour lancer la Radio Aléatoire Découverte !");
      return;
    }
    setDiscoveryLoadingMode(mode);
    try {
      const res = await api.spotifyPlayDiscoveryRadio(mode);
      triggerVinylDropRitual(res.firstCoverUrl || null, `spotify:discovery:${mode}`);
      setActiveDiscoveryThemes({ mode: res.mode, themes: res.themes });
      onNotify(res.message);
      window.setTimeout(onRefreshStatus, 650);
      window.setTimeout(onRefreshStatus, 1600);
    } catch (err) {
      onNotify(String(err), true);
    } finally {
      setDiscoveryLoadingMode(null);
    }
  };

  const handleToggleLikeWithLibrarySync = async () => {
    const result = await onToggleLikeTrack();
    if (result === true) {
      setLibrary((prev) => (prev ? { ...prev, likedCount: prev.likedCount + 1 } : prev));
    } else if (result === false) {
      setLibrary((prev) =>
        prev ? { ...prev, likedCount: Math.max(0, prev.likedCount - 1) } : prev
      );
    }
  };

  const handlePlayCollection = async (item: MusicCollectionItem) => {
    const coverHint =
      item.coverUrl ||
      (selectedVinyl?.id === item.id ? tracks[0]?.coverUrl || null : null);
    triggerVinylDropRitual(coverHint, `${item.service}:${item.id}`);
    if (item.service === "spotify") {
      if (auth.connected) {
        try {
          const msg = await api.spotifyPlayUri(item.uri, null);
          onNotify(msg);
          window.setTimeout(onRefreshStatus, 650);
          window.setTimeout(onRefreshStatus, 1500);
        } catch (err) {
          onNotify(String(err), true);
        }
      } else {
        onLaunchApp("spotify", item.uri);
      }
    } else {
      onLaunchApp("deezer", item.externalUrl);
    }
  };

  const handlePlayTrack = async (track: MusicCollectionTrack) => {
    if (!selectedVinyl) return;
    triggerVinylDropRitual(
      track.coverUrl || selectedVinyl.coverUrl,
      `${selectedVinyl.service}:${selectedVinyl.id}`
    );
    if (selectedVinyl.service === "spotify") {
      if (auth.connected) {
        try {
          const msg = await api.spotifyPlayUri(track.contextUri || null, track.uri);
          onNotify(msg);
          window.setTimeout(onRefreshStatus, 650);
          window.setTimeout(onRefreshStatus, 1500);
        } catch (err) {
          onNotify(String(err), true);
        }
      } else {
        onLaunchApp("spotify", track.uri);
      }
    } else {
      onLaunchApp("deezer", track.externalUrl);
    }
  };

  const activeShelfItems =
    shelfTab === "albums"
      ? albumVinyls
      : shelfTab === "liked"
        ? auth.connected
          ? [likedVinyl]
          : []
        : playlistVinyls;

  const isPinned = (item: MusicCollectionItem) =>
    savedPlaylists.some((p) => p.service === item.service && p.itemId === item.id);

  const isItemOnDeck = (item: MusicCollectionItem) => {
    if (activeCollectionId === `${item.service}:${item.id}`) return true;
    if (
      item.kind === "album" &&
      nowPlaying?.album &&
      nowPlaying.album.toLowerCase() === item.title.toLowerCase()
    ) {
      return true;
    }
    return false;
  };

  const handleSleeveMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    e.currentTarget.style.setProperty("--ry", `${(nx * 13).toFixed(1)}deg`);
    e.currentTarget.style.setProperty("--rx", `${(-ny * 10).toFixed(1)}deg`);
    e.currentTarget.style.setProperty(
      "--gx",
      `${Math.round(((e.clientX - rect.left) / rect.width) * 100)}%`
    );
    e.currentTarget.style.setProperty(
      "--gy",
      `${Math.round(((e.clientY - rect.top) / rect.height) * 100)}%`
    );
  };

  const handleSleeveMouseLeave = (e: React.MouseEvent<HTMLDivElement>) => {
    e.currentTarget.style.setProperty("--ry", "0deg");
    e.currentTarget.style.setProperty("--rx", "0deg");
  };

  return (
    <div className="relative flex flex-col gap-5 pb-12">
      {/* Dynamic Ambient Listening Room Aura synced to current album cover! (Disabled in Mode Jeu) */}
      {!gameModeActive && nowPlaying?.thumbnailDataUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 overflow-hidden opacity-28 transition-opacity duration-1000"
        >
          <img
            src={nowPlaying.thumbnailDataUrl}
            alt=""
            className="h-full w-full scale-125 object-cover blur-[70px]"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(ellipse 75% 65% at 50% 32%, rgba(7,9,16,0.45) 0%, rgba(7,9,16,0.92) 78%)",
            }}
          />
        </div>
      )}

      {/* ==================================================================== */}
      {/* SLIM TOP BAR: Live PC App Detection + Spotify OAuth Account          */}
      {/* ==================================================================== */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onLaunchApp("spotify")}
            className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-[11px] font-bold transition ${
              appStatus.spotifyRunning
                ? "border-[#1DB954]/45 bg-[#1DB954]/15 text-emerald-200 hover:bg-[#1DB954]/25"
                : "border-white/10 bg-[#121622] text-slate-300 hover:border-[#1DB954]/40 hover:text-white"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                appStatus.spotifyRunning ? "animate-pulse bg-[#1DB954]" : "bg-slate-600"
              }`}
            />
            <SpotifyLogo className="h-3.5 w-3.5 text-[#1DB954]" />
            <span>
              {appStatus.spotifyRunning ? "Spotify PC ouvert" : "Lancer Spotify PC"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onLaunchApp("deezer")}
            className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-[11px] font-bold transition ${
              appStatus.deezerRunning
                ? "border-[#A238FF]/45 bg-[#A238FF]/15 text-purple-200 hover:bg-[#A238FF]/25"
                : "border-white/10 bg-[#121622] text-slate-300 hover:border-[#A238FF]/40 hover:text-white"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                appStatus.deezerRunning ? "animate-pulse bg-[#A238FF]" : "bg-slate-600"
              }`}
            />
            <DeezerLogo className="h-3.5 w-3.5 text-[#A238FF]" />
            <span>
              {appStatus.deezerRunning ? "Deezer PC ouvert" : "Lancer Deezer"}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {auth.connected ? (
            <>
              <div className="flex items-center gap-2 rounded-xl border border-[#1DB954]/35 bg-[#1DB954]/10 px-2.5 py-1">
                {auth.avatarUrl ? (
                  <img
                    src={auth.avatarUrl}
                    alt={auth.displayName || "Spotify"}
                    className="h-5 w-5 rounded-full object-cover ring-1 ring-[#1DB954]/50"
                  />
                ) : (
                  <SpotifyLogo className="h-3.5 w-3.5 text-[#1DB954]" />
                )}
                <span className="text-[11px] font-bold text-white">
                  {auth.displayName || "Spotify"}
                </span>
                <span className="rounded bg-black/40 px-1.5 py-[1px] text-[9px] font-black uppercase text-emerald-300">
                  {auth.product === "premium" ? "Premium" : "Gratuit"}
                </span>
              </div>

              <button
                type="button"
                onClick={loadSpotifyLibrary}
                disabled={loadingLib}
                title="Rafraîchir ma bibliothèque Spotify"
                className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/15 hover:text-white"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingLib ? "animate-spin text-[#1DB954]" : ""}`}
                />
              </button>

              <button
                type="button"
                onClick={handleDisconnectSpotify}
                title="Déconnecter le compte Spotify"
                className="flex h-8 items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 text-[11px] font-semibold text-slate-300 transition hover:bg-rose-500/20 hover:text-rose-200"
              >
                <LogOut className="h-3 w-3" />
                Déconnecter
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConnectOpen(true)}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#1DB954] to-emerald-600 px-3.5 py-1.5 text-[11px] font-black text-slate-950 shadow-lg shadow-[#1DB954]/30 transition hover:brightness-110 active:scale-[0.98]"
            >
              <SpotifyLogo className="h-3.5 w-3.5" />
              Connecter mon compte Spotify
            </button>
          )}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* ZERO-SETUP INSTANT RANDOM DISCOVERY RADIO BAR                        */}
      {/* ==================================================================== */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-gradient-to-r from-[#111626]/90 via-[#151324]/90 to-[#111626]/90 px-4 py-2.5 shadow-lg backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-400/12 text-amber-300 shadow-inner">
            <Radio
              className={`h-4 w-4 ${discoveryLoadingMode ? "animate-pulse" : ""}`}
            />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-xs font-black uppercase tracking-[0.14em] text-white">
                Radio Aléatoire & Découverte
              </p>
              {activeDiscoveryThemes && activeDiscoveryThemes.themes.length > 0 && (
                <span className="hidden truncate rounded-md border border-white/10 bg-black/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 sm:inline-block">
                  Mix : {activeDiscoveryThemes.themes.join(" • ")}
                </span>
              )}
            </div>
            <p className="truncate text-[11px] text-slate-400">
              Lance 40 titres au hasard sans choisir d&apos;album — dans tes styles ou en exploration libre
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-gamepad-focusable="true"
            disabled={discoveryLoadingMode !== null}
            onClick={() => handleStartDiscoveryRadio("taste")}
            title="Analyse tes artistes et titres likés pour lancer 40 découvertes inédites dans tes styles préférés"
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#1DB954] to-emerald-500 px-3.5 py-2 text-xs font-black text-slate-950 shadow-lg shadow-[#1DB954]/25 transition hover:brightness-110 active:scale-95 disabled:opacity-60"
          >
            {discoveryLoadingMode === "taste" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>Dans mes goûts</span>
          </button>

          <button
            type="button"
            data-gamepad-focusable="true"
            disabled={discoveryLoadingMode !== null}
            onClick={() => handleStartDiscoveryRadio("surprise")}
            title="Tire 3 styles musicaux au hasard (Synthwave, Jazz Funk, City Pop, Afrobeats…) et lance 40 titres inédits"
            className="flex items-center gap-1.5 rounded-xl border border-fuchsia-400/40 bg-gradient-to-r from-fuchsia-600/25 via-purple-600/25 to-amber-500/25 px-3.5 py-2 text-xs font-black text-fuchsia-100 shadow-lg shadow-fuchsia-600/15 transition hover:border-fuchsia-300/65 hover:brightness-125 active:scale-95 disabled:opacity-60"
          >
            {discoveryLoadingMode === "surprise" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Dices className="h-3.5 w-3.5" />
            )}
            <span>Nouveaux styles</span>
          </button>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* CENTERPIECE: MASSIVE 3D STUDIO REFERENCE MK-IV TURNTABLE             */}
      {/* ==================================================================== */}
      <VinylTurntable
        nowPlaying={nowPlaying}
        displayPosSecs={displayPosSecs}
        spotifyRunning={appStatus.spotifyRunning}
        deezerRunning={appStatus.deezerRunning}
        smartShuffleActive={smartShuffleActive}
        currentTrackLiked={currentTrackLiked}
        togglingLike={togglingLike}
        droppingVinylCover={droppingVinylCover}
        vinylTransitionPhase={vinylTransitionPhase}
        onMediaCommand={onMediaCommand}
        onCycleShuffle={onCycleShuffle}
        onCycleRepeat={onCycleRepeat}
        onSetVolume={onSetVolume}
        onSeek={handleSeek}
        onToggleLike={handleToggleLikeWithLibrarySync}
        onLaunchApp={(svc) => onLaunchApp(svc)}
        gameModeActive={gameModeActive}
      />

      {/* ==================================================================== */}
      {/* COMPACT RECORD-STORE 3D VINYL SHELVES                                */}
      {/* ==================================================================== */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
        <div className="inline-flex rounded-2xl border border-white/10 bg-[#121622] p-1">
          <button
            type="button"
            onClick={() => setShelfTab("playlists")}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
              shelfTab === "playlists"
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/25"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <ListMusic className="h-3.5 w-3.5" />
            Playlists
            <span className="rounded bg-black/25 px-1.5 py-0.5 text-[10px]">
              {playlistVinyls.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShelfTab("albums")}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
              shelfTab === "albums"
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/25"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Disc3 className="h-3.5 w-3.5" />
            Albums
            <span className="rounded bg-black/25 px-1.5 py-0.5 text-[10px]">
              {albumVinyls.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShelfTab("liked")}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
              shelfTab === "liked"
                ? "bg-amber-500 text-slate-950 shadow-md shadow-amber-500/25"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Heart className="h-3.5 w-3.5" />
            Titres Likés
            {library?.likedCount ? (
              <span className="rounded bg-black/20 px-1.5 py-0.5 text-[10px]">
                {library.likedCount}
              </span>
            ) : null}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowPinInput((v) => !v)}
          className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#121622] px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:bg-white/10 hover:text-white"
        >
          <Plus className="h-3.5 w-3.5 text-indigo-400" />
          Épingler un lien
        </button>
      </div>

      {showPinInput && (
        <form
          onSubmit={handlePinSubmit}
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-[#121622] p-2.5"
        >
          <div className="relative min-w-[240px] flex-1">
            <Link2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={pinUrl}
              onChange={(e) => setPinUrl(e.target.value)}
              placeholder="Colle un lien Spotify ou Deezer (playlist / album) à ajouter sur l'étagère..."
              className="w-full rounded-xl border border-white/10 bg-[#0a0d14] py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={pinning || !pinUrl.trim()}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            {pinning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            Ajouter le vinyle
          </button>
        </form>
      )}

      {/* Compact Wooden 3D Vinyl Showcase Shelf */}
      <section className="shelf-cabinet relative rounded-2xl border border-white/10">
        <div className="shelf-led-bar pointer-events-none absolute inset-x-10 top-0 h-[2px] rounded-full opacity-75" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-20 rounded-t-2xl bg-gradient-to-b from-white/[0.05] to-transparent" />

        {loadingLib ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-[#1DB954]" />
            Synchronisation de tes vinyles Spotify...
          </div>
        ) : activeShelfItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <Disc3 className="mb-2.5 h-9 w-9 text-slate-600" />
            <p className="text-sm font-bold text-slate-200">
              {shelfTab === "liked" && !auth.connected
                ? "Connecte ton compte Spotify pour débloquer le vinyle collector de tes Titres Likés"
                : shelfTab === "albums" && !auth.connected
                  ? "Connecte ton compte Spotify (ou épingle un album) pour remplir cette étagère"
                  : "Aucun vinyle sur cette étagère"}
            </p>
            {!auth.connected && (
              <button
                type="button"
                onClick={() => setConnectOpen(true)}
                className="mt-3 flex items-center gap-2 rounded-xl bg-[#1DB954] px-4 py-2 text-xs font-black text-slate-950 shadow-lg shadow-[#1DB954]/25 hover:brightness-110"
              >
                <SpotifyLogo className="h-4 w-4" />
                Connecter mon compte Spotify
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-x-8 gap-y-7 px-6 py-7 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-8">
            {activeShelfItems.map((item) => {
              const onDeck = isItemOnDeck(item);
              const isLiked = item.kind === "liked";
              const pinned = isPinned(item);

              return (
                <div
                  key={`${item.service}-${item.kind}-${item.id}`}
                  data-selected={onDeck ? "true" : "false"}
                  onMouseMove={handleSleeveMouseMove}
                  onMouseLeave={handleSleeveMouseLeave}
                  onClick={() => openVinylSleeve(item)}
                  className={`vinyl-sleeve-card group relative cursor-pointer pr-5 hover:z-30 focus-within:z-30 ${
                    onDeck ? "z-10" : "z-0"
                  }`}
                >
                  <div className="vinyl-sleeve-inner relative aspect-square w-full">
                    {/* Peeking Black 12" Vinyl Disc (hidden when this exact record is spinning on deck!) */}
                    {!onDeck && (
                      <div className="vinyl-sleeve-disc pointer-events-none absolute inset-[4%] z-0 flex items-center justify-center overflow-hidden rounded-full border border-white/15 bg-[#09090d] shadow-[0_12px_26px_rgba(0,0,0,0.88)]">
                        <div className="vinyl-grooves absolute inset-0 rounded-full" />
                        <div
                          className="relative flex h-[34%] w-[34%] items-center justify-center overflow-hidden rounded-full border border-black/80"
                          style={{
                            background: isLiked
                              ? "#eab308"
                              : item.service === "spotify"
                                ? "#1DB954"
                                : "#A238FF",
                          }}
                        >
                          {item.coverUrl && (
                            <img
                              src={item.coverUrl}
                              alt=""
                              loading="lazy"
                              className="h-full w-full object-cover opacity-90"
                            />
                          )}
                        </div>
                        <div className="absolute h-[7%] w-[7%] rounded-full bg-[#090b10] ring-1 ring-white/25" />
                      </div>
                    )}

                    {/* 3D Cardboard LP Sleeve (lifted cleanly ahead of peeking disc in Z!) */}
                    <div
                      className={`vinyl-sleeve-cover relative z-10 flex h-full w-full flex-col overflow-hidden rounded-md border shadow-[0_18px_36px_rgba(0,0,0,0.88),inset_3px_0_0_rgba(255,255,255,0.22),inset_4px_0_6px_rgba(0,0,0,0.55)] transition ${
                        onDeck
                          ? "border-[#1DB954] ring-2 ring-[#1DB954]/55"
                          : "border-white/15 group-hover:border-white/40"
                      }`}
                    >
                      {isLiked ? (
                        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-amber-400 via-yellow-500 to-amber-800 p-2 text-center text-slate-950">
                          <Heart className="mb-1 h-10 w-10 fill-current drop-shadow" />
                          <span className="text-[8px] font-black uppercase tracking-[0.18em]">
                            Collector Gold
                          </span>
                          <span className="mt-0.5 text-xs font-black">Titres Likés</span>
                        </div>
                      ) : item.coverUrl ? (
                        <img
                          src={item.coverUrl}
                          alt={item.title}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div
                          className={`flex h-full w-full flex-col items-center justify-center p-3 text-center ${
                            item.service === "spotify"
                              ? "bg-gradient-to-br from-[#1DB954]/45 via-emerald-950 to-[#090c14]"
                              : "bg-gradient-to-br from-[#A238FF]/45 via-purple-950 to-[#090c14]"
                          }`}
                        >
                          {item.service === "spotify" ? (
                            <SpotifyLogo className="mb-1.5 h-8 w-8 text-emerald-200/85" />
                          ) : (
                            <DeezerLogo className="mb-1.5 h-8 w-8 text-purple-200/85" />
                          )}
                          <span className="line-clamp-2 text-[11px] font-black text-white">
                            {item.title}
                          </span>
                        </div>
                      )}

                      {/* Left cardboard spine crease highlight */}
                      <div className="pointer-events-none absolute inset-y-0 left-[4px] w-[1px] bg-white/25" />

                      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/65 to-transparent px-2 pb-2 pt-7">
                        <p className="truncate text-[11px] font-extrabold text-white drop-shadow">
                          {item.title}
                        </p>
                        <p className="truncate text-[9px] text-slate-300/85">
                          {item.trackCount > 0 ? `${item.trackCount} pistes` : item.subtitle}
                        </p>
                      </div>

                      {onDeck ? (
                        <span className="absolute left-1.5 top-1.5 flex items-center gap-1 rounded bg-[#1DB954] px-1.5 py-0.5 text-[7.5px] font-black uppercase tracking-wider text-slate-950 shadow">
                          <Disc3 className="h-2.5 w-2.5 animate-spin" />
                          Platine
                        </span>
                      ) : (
                        <span className="absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-md bg-black/75 backdrop-blur-md">
                          {item.service === "spotify" ? (
                            <SpotifyLogo className="h-3 w-3 text-[#1DB954]" />
                          ) : (
                            <DeezerLogo className="h-3 w-3 text-[#A238FF]" />
                          )}
                        </span>
                      )}

                      {pinned && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const found = savedPlaylists.find(
                              (p) => p.service === item.service && p.itemId === item.id
                            );
                            if (found) onRemovePlaylist(found.id);
                          }}
                          title="Retirer de l'étagère"
                          className="absolute right-1.5 top-1.5 z-20 flex h-5 w-5 items-center justify-center rounded-md bg-black/75 text-slate-300 opacity-0 transition hover:bg-rose-600 hover:text-white group-hover:opacity-100"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}

                      <div className="vinyl-sleeve-gloss pointer-events-none absolute inset-0" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="shelf-wood-plank relative flex h-8 w-full items-center justify-between rounded-b-2xl border-t border-white/15 px-5">
          <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-300">
            Étagère Vinyles • {activeShelfItems.length}{" "}
            {activeShelfItems.length > 1 ? "pochettes" : "pochette"}
          </span>
          <span className="text-[10px] text-slate-400">
            Clique sur une pochette pour l&apos;ouvrir en 3D Gatefold et poser le disque
          </span>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* TRUE 3D HINGED GATEFOLD VINYL JACKET MODAL                           */}
      {/* ==================================================================== */}
      {selectedVinyl && (
        <VinylGatefoldModal
          vinyl={selectedVinyl}
          tracks={tracks}
          loadingTracks={loadingTracks}
          tracksError={tracksError}
          nowPlaying={nowPlaying}
          spotifyConnected={auth.connected}
          searchQuery={searchQuery}
          onClose={() => setSelectedVinyl(null)}
          onPlayCollection={handlePlayCollection}
          onPlayTrack={handlePlayTrack}
          onOpenExternal={() =>
            onLaunchApp(selectedVinyl.service, selectedVinyl.externalUrl)
          }
          onOpenConnectSpotify={() => setConnectOpen(true)}
        />
      )}

      {/* ==================================================================== */}
      {/* SPOTIFY OAUTH 2.0 PKCE SETUP MODAL                                   */}
      {/* ==================================================================== */}
      {connectOpen && (
        <div
          data-gamepad-modal="true"
          onClick={handleCloseConnectModal}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-[#1DB954]/35 bg-[#101420] p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1DB954]/20 text-[#1DB954]">
                  <SpotifyLogo className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-black text-white">
                    Connecter mon compte Spotify
                  </h2>
                  <p className="text-xs text-slate-400">
                    Connexion OAuth sécurisée PKCE — une seule fois
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseConnectModal}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ol className="mb-4 space-y-2.5 rounded-xl border border-white/10 bg-black/35 p-4 text-xs text-slate-300">
              <li className="flex items-start gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1DB954]/20 text-[10px] font-black text-[#1DB954]">
                  1
                </span>
                <span>
                  Crée une app gratuite en 30 s sur{" "}
                  <button
                    type="button"
                    onClick={() =>
                      onLaunchApp("spotify", "https://developer.spotify.com/dashboard")
                    }
                    className="font-bold text-[#1DB954] underline"
                  >
                    developer.spotify.com/dashboard
                  </button>
                  .
                </span>
              </li>
              <li className="flex flex-col gap-1.5">
                <div className="flex items-start gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1DB954]/20 text-[10px] font-black text-[#1DB954]">
                    2
                  </span>
                  <span>
                    Dans <strong>Redirect URIs</strong>, ajoute exactement cette adresse :
                  </span>
                </div>
                <div className="ml-7 flex items-center gap-2 rounded-lg border border-white/10 bg-[#0a0d14] px-2.5 py-1.5">
                  <code className="flex-1 truncate font-mono text-[11px] text-emerald-300">
                    {SPOTIFY_REDIRECT_URI}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyRedirectUri}
                    className="flex items-center gap-1 rounded bg-white/10 px-2 py-1 text-[10px] font-bold text-white hover:bg-white/20"
                  >
                    {copiedUri ? (
                      <Check className="h-3 w-3 text-[#1DB954]" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedUri ? "Copié !" : "Copier"}
                  </button>
                </div>
              </li>
              <li className="flex items-start gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#1DB954]/20 text-[10px] font-black text-[#1DB954]">
                  3
                </span>
                <span>
                  Copie ton <strong>Client ID</strong> ci-dessous puis clique sur{" "}
                  <strong>Se connecter</strong>.
                </span>
              </li>
            </ol>

            <form onSubmit={handleConnectSpotify} className="space-y-3">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-300">
                  Client ID Spotify
                </label>
                <input
                  type="text"
                  required
                  value={clientIdInput}
                  onChange={(e) => setClientIdInput(e.target.value)}
                  placeholder="Ex: 8a1f3c2e9d4b..."
                  className="w-full rounded-xl border border-white/12 bg-[#0a0d14] px-3 py-2.5 font-mono text-xs text-white placeholder-slate-500 focus:border-[#1DB954] focus:outline-none"
                />
              </div>

              {connectError && (
                <p className="rounded-xl border border-rose-500/30 bg-rose-500/12 px-3 py-2 text-xs text-rose-200">
                  {connectError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCloseConnectModal}
                  className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/5"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={connecting || !clientIdInput.trim()}
                  className="flex items-center gap-2 rounded-xl bg-[#1DB954] px-5 py-2 text-xs font-black text-slate-950 shadow-lg shadow-[#1DB954]/25 transition hover:brightness-110 disabled:opacity-60"
                >
                  {connecting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      En attente du navigateur...
                    </>
                  ) : (
                    <>
                      <SpotifyLogo className="h-3.5 w-3.5" />
                      Se connecter à Spotify
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
