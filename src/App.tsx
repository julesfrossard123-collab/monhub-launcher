import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Compass,
  DownloadCloud,
  Gamepad2,
  HardDrive,
  Heart,
  Loader2,
  Music,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "./api";
import { getBrowserMeta } from "./browsers";
import { AmbientBackdrop } from "./components/AmbientBackdrop";
import { FeedbackModal } from "./components/FeedbackModal";
import { FreeGamesView } from "./components/FreeGamesView";
import { FriendsView } from "./components/FriendsView";
import { GamesView } from "./components/GamesView";
import { ModsView } from "./components/ModsView";
import { MoviesView } from "./components/MoviesView";
import { MusicView } from "./components/MusicView";
import { OperaView } from "./components/OperaView";
import { SettingsView } from "./components/SettingsView";
import { TitleBar } from "./components/TitleBar";
import { VideoPlayerModal } from "./components/VideoPlayerModal";
import { useGamepad } from "./hooks/useGamepad";
import {
  applyAppearanceToDom,
  extractDominantColor,
  resolveAppearance,
} from "./themeEngine";
import type {
  ActiveTab,
  AppConfig,
  AppearanceConfig,
  DetectedTools,
  DriveInfo,
  FreeGameOffer,
  GameEntry,
  GameModeStatus,
  ModEntry,
  ModGameProfile,
  MovieEntry,
  MusicAppStatus,
  MusicNowPlaying,
  SteamFriend,
  UninstalledGame,
  UpdateCheckResult,
  VideoWatchProgress,
} from "./types";

const EMPTY_CONFIG: AppConfig = {
  browserId: "opera_gx",
  theme: "obsidian",
  accentColor: "indigo",
  customBgPath: null,
  bgBlur: 6,
  bgDim: 62,
  operaGxPath: null,
  vlcPath: null,
  movieFolders: [],
  manualGames: [],
  operaBookmarks: [],
};

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("games");
  const [searchQuery, setSearchQuery] = useState("");
  const [config, setConfig] = useState<AppConfig>(EMPTY_CONFIG);
  const [detectedTools, setDetectedTools] = useState<DetectedTools>({});
  const [drives, setDrives] = useState<DriveInfo[]>([]);
  const [games, setGames] = useState<GameEntry[]>([]);
  const [modProfiles, setModProfiles] = useState<ModGameProfile[]>([]);
  const [modNavTarget, setModNavTarget] = useState<{
    section: "nexus" | "curseforge";
    profileId?: string;
  } | null>(null);
  const [uninstalledGames, setUninstalledGames] = useState<UninstalledGame[]>([]);
  const [freeOffers, setFreeOffers] = useState<FreeGameOffer[]>([]);
  const [loadingFree, setLoadingFree] = useState(false);
  const [steamFriends, setSteamFriends] = useState<SteamFriend[]>([]);
  const [loadingFriends, setLoadingFriends] = useState(false);
  const [friendsError, setFriendsError] = useState<string | null>(null);
  const [movies, setMovies] = useState<MovieEntry[]>([]);
  const [videoProgress, setVideoProgress] = useState<Record<string, VideoWatchProgress>>({});
  const [musicAppStatus, setMusicAppStatus] = useState<MusicAppStatus>({
    spotifyInstalled: false,
    spotifyRunning: false,
    deezerInstalled: false,
    deezerRunning: false,
  });
  const [nowPlaying, setNowPlaying] = useState<MusicNowPlaying | null>(null);
  const [smartShuffleActive, setSmartShuffleActive] = useState(false);
  const [currentTrackLiked, setCurrentTrackLiked] = useState(false);
  const [togglingLike, setTogglingLike] = useState(false);
  const [activeVideo, setActiveVideo] = useState<MovieEntry | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [appVersion, setAppVersion] = useState("0.1.0");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<UpdateCheckResult | null>(null);
  const [pendingUpdate, setPendingUpdate] = useState<UpdateCheckResult | null>(null);
  const [loadingGames, setLoadingGames] = useState(true);
  const [fetchingCovers, setFetchingCovers] = useState(false);
  const [loadingMovies, setLoadingMovies] = useState(false);
  const [toast, setToast] = useState<{ message: string; isError?: boolean } | null>(null);
  const [previewAppearance, setPreviewAppearance] = useState<AppearanceConfig | null>(null);
  const [chameleonHex, setChameleonHex] = useState<string | null>(null);
  const [spotlightCoverUrl, setSpotlightCoverUrl] = useState<string | null>(null);
  const [gameMode, setGameMode] = useState<GameModeStatus>({
    active: false,
    autoByCloud: false,
    suspendedCount: 0,
    suspendedApps: [],
    freedRamMb: 0,
    powerPlanBoosted: false,
    fullscreenConsole: false,
  });
  const [togglingGameMode, setTogglingGameMode] = useState(false);
  const startupAppliedRef = useRef(false);

  const savedAppearance = useMemo(() => resolveAppearance(config), [config]);
  const liveAppearance = previewAppearance ?? savedAppearance;

  const visibleTabOrder = useMemo<ActiveTab[]>(() => {
    const hiddenSet = new Set<ActiveTab>(liveAppearance.hiddenTabs);
    const nav = liveAppearance.tabOrder.filter((t) => t === "games" || !hiddenSet.has(t));
    return [...nav, "settings"];
  }, [liveAppearance.tabOrder, liveAppearance.hiddenTabs]);

  // Clear any unsaved live appearance preview cleanly when leaving Settings
  useEffect(() => {
    if (activeTab !== "settings") {
      setPreviewAppearance(null);
    }
  }, [activeTab]);

  // Mode Caméléon: extract vibrant accent from active artwork (paused in Mode Jeu to save CPU/canvas)
  useEffect(() => {
    if (!liveAppearance.chameleonMode || gameMode.active) {
      setChameleonHex(null);
      return;
    }
    const sourceUrl =
      activeTab === "music"
        ? nowPlaying?.thumbnailDataUrl || spotlightCoverUrl
        : activeTab === "games"
          ? spotlightCoverUrl || nowPlaying?.thumbnailDataUrl
          : nowPlaying?.thumbnailDataUrl || spotlightCoverUrl;
    if (!sourceUrl) {
      setChameleonHex(null);
      return;
    }
    let cancelled = false;
    extractDominantColor(sourceUrl).then((hex) => {
      if (!cancelled) setChameleonHex(hex);
    });
    return () => {
      cancelled = true;
    };
  }, [
    liveAppearance.chameleonMode,
    gameMode.active,
    activeTab,
    spotlightCoverUrl,
    nowPlaying?.thumbnailDataUrl,
  ]);

  // Apply live appearance & dynamic Tailwind v4 RGB accent ramp to DOM
  useEffect(() => {
    applyAppearanceToDom(liveAppearance, chameleonHex);
  }, [liveAppearance, chameleonHex]);

  const showToast = useCallback((message: string, isError = false) => {
    setToast({ message, isError });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3500);
  }, []);

  const resolveMissingCovers = useCallback(async (items: GameEntry[]) => {
    const missingGames = items.filter(
      (g) => g.category === "game" && !g.coverPath && !g.coverUrl
    );
    const missingIcons = items
      .filter((g) => (g.platform === "windows" || g.platform === "manual") && !g.coverPath)
      .map((g) => [g.id, g.launchTarget] as [string, string]);

    if (missingGames.length === 0 && missingIcons.length === 0) return;

    setFetchingCovers(true);
    try {
      // 1. Extract native Windows icons in a single fast batch
      if (missingIcons.length > 0) {
        try {
          const extracted = await api.extractSoftwareIcons(missingIcons);
          const keys = Object.keys(extracted);
          if (keys.length > 0) {
            setGames((prev) =>
              prev.map((g) =>
                extracted[g.id] ? { ...g, coverPath: extracted[g.id] } : g
              )
            );
          }
        } catch {
          // ignore icon extraction errors
        }
      }

      // 2. Fetch online HD posters for games missing covers
      const BATCH_SIZE = 3;
      for (let i = 0; i < missingGames.length; i += BATCH_SIZE) {
        const batch = missingGames.slice(i, i + BATCH_SIZE);
        const results = await Promise.all(
          batch.map(async (item) => {
            try {
              const url = await api.resolveGameCover(item.id, item.name);
              return { id: item.id, url };
            } catch {
              return { id: item.id, url: null };
            }
          })
        );

        const found = results.filter((r) => Boolean(r.url));
        if (found.length > 0) {
          setGames((prev) =>
            prev.map((g) => {
              const hit = found.find((f) => f.id === g.id);
              return hit && hit.url ? { ...g, coverUrl: hit.url } : g;
            })
          );
        }
      }
    } finally {
      setFetchingCovers(false);
    }
  }, []);

  const refreshFreeGames = useCallback(async () => {
    setLoadingFree(true);
    try {
      const offers = await api.getFreeGames();
      setFreeOffers(offers);
    } catch {
      // ignore offline errors silently
    } finally {
      setLoadingFree(false);
    }
  }, []);

  const refreshFriends = useCallback(async (apiKey?: string, steamId?: string) => {
    setLoadingFriends(true);
    setFriendsError(null);
    try {
      const list = await api.getSteamFriends(apiKey, steamId);
      setSteamFriends(list);
    } catch (err) {
      setFriendsError(String(err));
    } finally {
      setLoadingFriends(false);
    }
  }, []);

  const refreshModProfiles = useCallback(async () => {
    try {
      const list = await api.scanModProfiles();
      setModProfiles(list);
    } catch {
      // ignore
    }
  }, []);

  const refreshLibraries = useCallback(async () => {
    setLoadingGames(true);
    setLoadingMovies(true);
    try {
      const [
        cfg,
        tools,
        scannedGames,
        scannedUninstalled,
        scannedMovies,
        version,
        driveList,
        musicApps,
        progressMap,
      ] = await Promise.all([
        api.getConfig(),
        api.getDetectedTools(),
        api.scanGames(),
        api.scanUninstalledGames(),
        api.scanMovies(),
        api.getAppVersion(),
        api.getDrivesInfo().catch(() => [] as DriveInfo[]),
        api.getMusicAppStatus().catch(() => ({
          spotifyInstalled: false,
          spotifyRunning: false,
          deezerInstalled: false,
          deezerRunning: false,
        })),
        api.getVideoProgressMap().catch(() => ({} as Record<string, VideoWatchProgress>)),
      ]);
      setConfig(cfg);
      if (!startupAppliedRef.current) {
        startupAppliedRef.current = true;
        const resolved = resolveAppearance(cfg);
        if (resolved.startupTab && resolved.startupTab !== "games") {
          setActiveTab(resolved.startupTab);
        }
      }
      setDetectedTools(tools);
      setDrives(driveList);
      setMusicAppStatus(musicApps);
      setGames(scannedGames);
      setUninstalledGames(scannedUninstalled);
      setMovies(scannedMovies);
      setVideoProgress(progressMap);
      setAppVersion(version);
      resolveMissingCovers(scannedGames);

      // Stagger secondary background tab scans slightly so startup stays snappy & low-CPU
      window.setTimeout(() => {
        refreshFreeGames();
        refreshModProfiles();
        refreshFriends(cfg.steamApiKey || undefined, cfg.steamId || undefined);
      }, 1500);

      // Silent background update check at startup (uses configured URL or default GitHub Releases)
      api
        .checkForUpdates(cfg.updateManifestUrl || undefined)
        .then((res) => {
          if (res.updateAvailable) {
            setAvailableUpdate(res);
          }
        })
        .catch(() => {
          // stay silent on startup network errors
        });
    } catch (err) {
      showToast(`Erreur lors du chargement : ${String(err)}`, true);
    } finally {
      setLoadingGames(false);
      setLoadingMovies(false);
    }
  }, [showToast, resolveMissingCovers]);

  useEffect(() => {
    refreshLibraries();
  }, [refreshLibraries]);

  // Poll live Windows media session + running apps (with inFlight guard so PowerShell never piles up)
  const refreshMusicNow = useCallback(async () => {
    try {
      const [np, st] = await Promise.all([
        api.getMusicNowPlaying(),
        api.getMusicAppStatus(),
      ]);
      setNowPlaying(np);
      setMusicAppStatus(st);
    } catch {
      // ignore transient errors
    }
  }, []);

  // Pause all CSS animations when hidden/minimized to tray (drops idle GPU to ~0%)
  useEffect(() => {
    const syncVisibilityClass = () => {
      document.body.classList.toggle("window-hidden", document.hidden);
    };
    syncVisibilityClass();
    document.addEventListener("visibilitychange", syncVisibilityClass);
    return () => document.removeEventListener("visibilitychange", syncVisibilityClass);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    const poll = async () => {
      // Never poll music or spawn processes when hidden in Tray, or in Mode Jeu outside Music tab!
      if (inFlight || document.hidden || (gameMode.active && activeTab !== "music")) return;
      inFlight = true;
      try {
        const [np, st] = await Promise.all([
          api.getMusicNowPlaying(),
          api.getMusicAppStatus(),
        ]);
        if (!cancelled) {
          setNowPlaying(np);
          setMusicAppStatus(st);
        }
      } catch {
        // ignore transient errors
      } finally {
        inFlight = false;
      }
    };
    poll();
    const onVis = () => {
      if (!document.hidden) poll();
    };
    document.addEventListener("visibilitychange", onVis);
    const interval = window.setInterval(poll, activeTab === "music" ? 3000 : 8000);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVis);
      window.clearInterval(interval);
    };
  }, [activeTab, gameMode.active]);

  const handleSeekMusic = async (positionSecs: number) => {
    try {
      await api.seekMusicPosition(positionSecs);
      window.setTimeout(refreshMusicNow, 400);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  useEffect(() => {
    if (!nowPlaying) return;
    if (!nowPlaying.shuffleState && smartShuffleActive) {
      setSmartShuffleActive(false);
    } else if (nowPlaying.smartShuffleState === true && !smartShuffleActive) {
      setSmartShuffleActive(true);
    }
  }, [nowPlaying?.shuffleState, nowPlaying?.smartShuffleState, smartShuffleActive]);

  useEffect(() => {
    const uri = nowPlaying?.trackUri;
    if (!uri || !uri.startsWith("spotify:track:")) {
      setCurrentTrackLiked(false);
      return;
    }
    let cancelled = false;
    api
      .spotifyCheckTrackLiked(uri)
      .then((liked) => {
        if (!cancelled) setCurrentTrackLiked(liked);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [nowPlaying?.trackUri]);

  const handleToggleLikeCurrentTrack = useCallback(async (): Promise<boolean | null> => {
    const uri = nowPlaying?.trackUri;
    if (!uri || !uri.startsWith("spotify:track:") || togglingLike) return null;
    const nextLiked = !currentTrackLiked;
    setTogglingLike(true);
    setCurrentTrackLiked(nextLiked);
    try {
      const saved = await api.spotifySetTrackLiked(uri, nextLiked);
      setCurrentTrackLiked(saved);
      showToast(
        saved
          ? `« ${nowPlaying?.title || "Titre"} » ajouté à tes Titres Likés ❤️`
          : `« ${nowPlaying?.title || "Titre"} » retiré de tes Titres Likés`
      );
      return saved;
    } catch (err) {
      setCurrentTrackLiked(!nextLiked);
      showToast(String(err), true);
      return null;
    } finally {
      setTogglingLike(false);
    }
  }, [nowPlaying?.trackUri, nowPlaying?.title, currentTrackLiked, togglingLike, showToast]);

  const handleCycleMusicShuffle = async () => {
    const prevShuffle = Boolean(nowPlaying?.shuffleState);
    const prevSmart = smartShuffleActive;
    if (!prevShuffle) {
      // Off -> Standard Shuffle
      setSmartShuffleActive(false);
      setNowPlaying((prev) => (prev ? { ...prev, shuffleState: true } : prev));
      try {
        await api.setMusicShuffle(true);
        showToast("Lecture aléatoire activée");
        window.setTimeout(refreshMusicNow, 350);
      } catch (err) {
        setSmartShuffleActive(prevSmart);
        setNowPlaying((prev) => (prev ? { ...prev, shuffleState: prevShuffle } : prev));
        showToast(String(err), true);
        refreshMusicNow();
      }
    } else if (!prevSmart) {
      // Standard Shuffle -> Smart Shuffle Boost ✨ (queues 4 discovery tracks on Spotify PC;
      // note: Spotify Web API has no write endpoint to toggle Spotify's native Smart Shuffle icon)
      setSmartShuffleActive(true);
      setNowPlaying((prev) => (prev ? { ...prev, shuffleState: true } : prev));
      try {
        const msg = await api.spotifySmartShuffleBoost();
        showToast(msg);
        window.setTimeout(refreshMusicNow, 450);
      } catch (err) {
        setSmartShuffleActive(prevSmart);
        setNowPlaying((prev) => (prev ? { ...prev, shuffleState: prevShuffle } : prev));
        showToast(String(err), true);
        refreshMusicNow();
      }
    } else {
      // Smart Shuffle -> Off
      setSmartShuffleActive(false);
      setNowPlaying((prev) =>
        prev ? { ...prev, shuffleState: false, smartShuffleState: false } : prev
      );
      try {
        await api.setMusicShuffle(false);
        showToast("Lecture aléatoire désactivée");
        window.setTimeout(refreshMusicNow, 350);
      } catch (err) {
        setSmartShuffleActive(prevSmart);
        setNowPlaying((prev) => (prev ? { ...prev, shuffleState: prevShuffle } : prev));
        showToast(String(err), true);
        refreshMusicNow();
      }
    }
  };

  const handleCycleMusicRepeat = async (next: "off" | "context" | "track") => {
    const prevRepeat = nowPlaying?.repeatState;
    setNowPlaying((prev) => (prev ? { ...prev, repeatState: next } : prev));
    try {
      await api.setMusicRepeat(next);
      window.setTimeout(refreshMusicNow, 350);
    } catch (err) {
      setNowPlaying((prev) => (prev ? { ...prev, repeatState: prevRepeat } : prev));
      showToast(String(err), true);
      refreshMusicNow();
    }
  };

  const handleSetMusicVolume = async (percent: number) => {
    const prevVol = nowPlaying?.volumePercent;
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    setNowPlaying((prev) => (prev ? { ...prev, volumePercent: clamped } : prev));
    try {
      await api.setMusicVolume(clamped);
    } catch (err) {
      setNowPlaying((prev) => (prev ? { ...prev, volumePercent: prevVol } : prev));
      showToast(String(err), true);
      refreshMusicNow();
    }
  };

  const handleSelectMusicService = async (service: "spotify" | "deezer") => {
    try {
      const updated = await api.setMusicService(service);
      setConfig(updated);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleAddMusicPlaylist = async (url: string, customTitle?: string) => {
    try {
      const updated = await api.addMusicPlaylist(url, customTitle);
      setConfig(updated);
      showToast("Playlist ajoutée à ton hub Musique !");
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleRemoveMusicPlaylist = async (id: string) => {
    try {
      const updated = await api.removeMusicPlaylist(id);
      setConfig(updated);
      showToast("Playlist retirée.");
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleMusicMediaCommand = async (
    action: "play_pause" | "next" | "prev" | "vol_up" | "vol_down" | "mute"
  ) => {
    try {
      await api.sendMusicMediaCommand(action, nowPlaying?.source);
      window.setTimeout(() => {
        api
          .getMusicNowPlaying()
          .then(setNowPlaying)
          .catch(() => {});
      }, 280);
      window.setTimeout(() => {
        api
          .getMusicNowPlaying()
          .then(setNowPlaying)
          .catch(() => {});
      }, 750);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleLaunchMusicApp = async (service: "spotify" | "deezer", uri?: string) => {
    try {
      await api.launchMusicApp(service, uri);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  // Silently re-sync installed & uninstalled games whenever the user returns to MonHub
  // (e.g. right after uninstalling or installing a game in Steam / Epic / Windows Settings!)
  useEffect(() => {
    let lastSync = Date.now();
    const onFocus = async () => {
      const now = Date.now();
      if (now - lastSync < 2500) return;
      lastSync = now;
      try {
        const [scannedGames, scannedUninstalled, driveList, progressMap, gmStatus] =
          await Promise.all([
            api.scanGames(),
            api.scanUninstalledGames(),
            api.getDrivesInfo().catch(() => [] as DriveInfo[]),
            api.getVideoProgressMap().catch(() => ({} as Record<string, VideoWatchProgress>)),
            api.getGameModeStatus().catch(() => null),
          ]);
        setGames(scannedGames);
        setUninstalledGames(scannedUninstalled);
        setDrives(driveList);
        setVideoProgress(progressMap);
        if (gmStatus) setGameMode(gmStatus);
        resolveMissingCovers(scannedGames);
      } catch {
        // stay silent on focus refresh
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [resolveMissingCovers]);

  const handleLaunchGame = async (game: GameEntry) => {
    try {
      await api.launchGame(game.launchTarget, game.launchType);
      showToast(`Lancement de ${game.name}...`);
      // In PC Mode Jeu: keep 3D game box animations active right up until the game launches,
      // then auto-minimize MonHub so `document.hidden` freezes ALL CSS/3D animations (0% GPU/CPU while playing)!
      if (gameMode.active && !gameMode.autoByCloud) {
        window.setTimeout(() => {
          getCurrentWindow()
            .minimize()
            .then(() => {
              window.setTimeout(() => {
                api.trimLauncherMemory().catch(() => {});
              }, 350);
            })
            .catch(() => {});
        }, 850);
      }
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleInstallUninstalledGame = async (game: UninstalledGame) => {
    try {
      await api.launchGame(game.installUri, "uri");
      showToast(`Ouverture de l'installation de ${game.name} sur Steam...`);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleUninstalledNameResolved = useCallback((appId: string, name: string) => {
    setUninstalledGames((prev) =>
      prev.map((g) => (g.appId === appId ? { ...g, name, nameResolved: true } : g))
    );
  }, []);

  const handleAddManualGame = async (name: string, exePath: string, coverPath?: string) => {
    try {
      const updated = await api.addManualGame(name, exePath, coverPath);
      setConfig(updated);
      const scannedGames = await api.scanGames();
      setGames(scannedGames);
      resolveMissingCovers(scannedGames);
      showToast(`${name} ajouté à la bibliothèque.`);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleToggleCategory = async (game: GameEntry) => {
    const nextCategory = game.category === "software" ? "game" : "software";
    try {
      const updated = await api.setItemCategory(game.id, nextCategory);
      setConfig(updated);
      setGames((prev) =>
        prev.map((g) => (g.id === game.id ? { ...g, category: nextCategory } : g))
      );
      showToast(
        nextCategory === "software"
          ? `${game.name} déplacé dans Logiciels & Apps.`
          : `${game.name} déplacé dans Jeux vidéo.`
      );
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleHideItem = async (game: GameEntry) => {
    try {
      const updated = await api.hideItem(game.id);
      setConfig(updated);
      setGames((prev) => prev.filter((g) => g.id !== game.id));
      showToast(`${game.name} masqué.`);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleRestoreHidden = async () => {
    try {
      const updated = await api.restoreHiddenItems();
      setConfig(updated);
      const scannedGames = await api.scanGames();
      setGames(scannedGames);
      resolveMissingCovers(scannedGames);
      showToast("Éléments masqués restaurés.");
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleRemoveManualGame = async (id: string) => {
    try {
      const updated = await api.removeManualGame(id);
      setConfig(updated);
      const scannedGames = await api.scanGames();
      setGames(scannedGames);
      showToast("Jeu manuel retiré.");
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const activeBrowser = getBrowserMeta(config.browserId);

  const handleLaunchOpera = useCallback(
    async (url?: string) => {
      try {
        await api.launchOperaGx(url);
        showToast(
          url ? `Ouverture dans ${activeBrowser.shortName}...` : `Lancement de ${activeBrowser.shortName}...`
        );
      } catch (err) {
        showToast(String(err), true);
      }
    },
    [showToast, activeBrowser.shortName]
  );

  const handleSelectBrowser = async (nextBrowserId: string) => {
    await handleSaveConfig({
      ...config,
      browserId: nextBrowserId,
      operaGxPath: null,
    });
  };

  const gamepad = useGamepad({
    onNextTab: () =>
      setActiveTab((prev) => {
        const idx = visibleTabOrder.indexOf(prev);
        return visibleTabOrder[(idx + 1 + visibleTabOrder.length) % visibleTabOrder.length];
      }),
    onPrevTab: () =>
      setActiveTab((prev) => {
        const idx = visibleTabOrder.indexOf(prev);
        return visibleTabOrder[(idx - 1 + visibleTabOrder.length) % visibleTabOrder.length];
      }),
    onRefresh: refreshLibraries,
    onLaunchOpera: () => handleLaunchOpera(),
  });

  const handleAddBookmark = async (title: string, url: string, color?: string) => {
    try {
      const updated = await api.addOperaBookmark(title, url, color);
      setConfig(updated);
      showToast(`Favori "${title}" ajouté.`);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleRemoveBookmark = async (id: string) => {
    try {
      const updated = await api.removeOperaBookmark(id);
      setConfig(updated);
      showToast("Favori supprimé.");
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleAddMovieFolder = async (folder: string) => {
    try {
      const updated = await api.addMovieFolder(folder);
      setConfig(updated);
      setLoadingMovies(true);
      const scannedMovies = await api.scanMovies();
      setMovies(scannedMovies);
      showToast("Dossier ajouté et scanné.");
    } catch (err) {
      showToast(String(err), true);
    } finally {
      setLoadingMovies(false);
    }
  };

  const handleRemoveMovieFolder = async (folder: string) => {
    try {
      const updated = await api.removeMovieFolder(folder);
      setConfig(updated);
      const scannedMovies = await api.scanMovies();
      setMovies(scannedMovies);
      showToast("Dossier retiré.");
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handlePlayMovie = (movie: MovieEntry) => {
    setActiveVideo(movie);
  };

  const handleOpenInVlc = async (movie: MovieEntry) => {
    try {
      await api.playMovieVlc(movie.filePath);
      showToast(`Lecture de "${movie.title}" dans VLC...`);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleThumbsExtracted = useCallback((thumbMap: Record<string, string>) => {
    setMovies((prev) =>
      prev.map((m) => (thumbMap[m.filePath] ? { ...m, thumbPath: thumbMap[m.filePath] } : m))
    );
  }, []);

  const handleDeleteVideo = async (movie: MovieEntry) => {
    try {
      await api.deleteVideoFile(movie.filePath);
      setMovies((prev) => prev.filter((m) => m.id !== movie.id));
      api.getDrivesInfo().then(setDrives).catch(() => {});
      showToast(`Clip "${movie.title}" supprimé.`);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const refreshConfig = useCallback(async () => {
    try {
      const latest = await api.getConfig();
      setConfig(latest);
    } catch {
      // ignore transient config refresh errors
    }
  }, []);

  const handleSaveConfig = async (nextConfig: AppConfig) => {
    try {
      const syncedNext: AppConfig = nextConfig.appearance
        ? {
            ...nextConfig,
            customBgPath: nextConfig.appearance.bgMediaPath ?? null,
            bgBlur: nextConfig.appearance.bgBlur,
            bgDim: nextConfig.appearance.bgDim,
          }
        : nextConfig;
      // Strip backend-owned fields so stale frontend snapshots never overwrite tokens/caches/windowState
      const sanitized = { ...(syncedNext as unknown as Record<string, unknown>) };
      delete sanitized.windowState;
      delete sanitized.coverCache;
      delete sanitized.steamNameCache;
      delete sanitized.spotifyClientId;
      delete sanitized.spotifyAccessToken;
      delete sanitized.spotifyRefreshToken;
      delete sanitized.spotifyTokenExpiresAt;
      delete sanitized.remoteServer;
      delete sanitized.videoProgress;
      const updated = await api.saveConfig(sanitized as unknown as AppConfig);
      setConfig(updated);
      setPreviewAppearance(null);
      showToast("Paramètres enregistrés.");
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleCheckUpdates = async (urlOverride?: string) => {
    if (!urlOverride && availableUpdate) {
      setPendingUpdate(availableUpdate);
      return;
    }
    setCheckingUpdate(true);
    try {
      const res = await api.checkForUpdates(urlOverride);
      if (res.updateAvailable) {
        setAvailableUpdate(res);
        setPendingUpdate(res);
      } else {
        setAvailableUpdate(null);
        showToast(`MonHub Launcher est à jour (v${res.currentVersion}).`);
      }
    } catch (err) {
      showToast(String(err), true);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleInstallUpdate = async () => {
    if (!pendingUpdate?.downloadUrl) {
      showToast("Aucun lien d'installateur (.exe/.msi) trouvé dans cette release.", true);
      return;
    }
    setInstallingUpdate(true);
    try {
      const msg = await api.downloadAndInstallUpdate(pendingUpdate.downloadUrl);
      showToast(msg);
      setPendingUpdate(null);
    } catch (err) {
      showToast(String(err), true);
    } finally {
      setInstallingUpdate(false);
    }
  };

  const handleSaveSteamCreds = async (steamApiKey: string, steamId: string) => {
    await handleSaveConfig({
      ...config,
      steamApiKey,
      steamId: steamId || null,
    });
    await refreshFriends(steamApiKey, steamId);
  };

  const handleOpenSteamChat = async (steamId: string) => {
    try {
      await api.launchGame(`steam://friends/message/${steamId}`, "uri");
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleToggleSingleMod = async (profile: ModGameProfile, mod: ModEntry) => {
    try {
      await api.toggleSingleMod(profile.rootPath, profile.backupPath, mod.fileName, !mod.enabled);
      await refreshModProfiles();
      showToast(`${mod.name} ${mod.enabled ? "désactivé" : "activé"}.`);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleSetVanillaMode = async (profile: ModGameProfile, vanilla: boolean) => {
    try {
      const msg = await api.setGameVanillaMode(
        profile.rootPath,
        profile.backupPath,
        profile.kind,
        vanilla
      );
      await refreshModProfiles();
      showToast(msg);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleAddModFile = async (profile: ModGameProfile, sourcePath: string) => {
    try {
      await api.addModFile(profile.rootPath, sourcePath);
      await refreshModProfiles();
      showToast("Mod ajouté !");
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleAddCustomModProfile = async (gameName: string, folderPath: string) => {
    try {
      const updated = await api.addCustomModProfile(gameName, folderPath);
      setConfig(updated);
      await refreshModProfiles();
      showToast(`Profil mods "${gameName}" ajouté.`);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleDeleteSingleMod = async (mod: ModEntry) => {
    try {
      await api.deleteSingleMod(mod.path);
      await refreshModProfiles();
      showToast(`"${mod.name}" désinstallé définitivement.`);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleOpenGameMods = (section: "nexus" | "curseforge", profileId?: string) => {
    setModNavTarget({ section, profileId });
    setActiveTab("mods");
  };

  const handleDeleteAllMods = async (profile: ModGameProfile) => {
    try {
      const msg = await api.deleteAllMods(profile.rootPath, profile.backupPath, profile.kind);
      await refreshModProfiles();
      showToast(msg);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleToggleGameMode = useCallback(async () => {
    if (togglingGameMode) return;
    const nextEnable = !gameMode.active;
    setTogglingGameMode(true);
    try {
      const next = await api.toggleGameMode(nextEnable, true);
      setGameMode(next);
      if (next.active) {
        const parts: string[] = [];
        if (next.suspendedCount > 0) {
          parts.push(`${next.suspendedCount} processus gelés`);
        }
        if (next.freedRamMb > 0) {
          parts.push(`${next.freedRamMb} Mo libérés`);
        }
        if (next.powerPlanBoosted) {
          parts.push("Performances élevées");
        }
        if (next.remoteServerPaused) {
          parts.push("serveur mobile en pause");
        }
        showToast(
          `Mode Jeu activé${parts.length > 0 ? ` : ${parts.join(" • ")}` : " (plein écran console)"} !`
        );
      } else {
        showToast(
          "Mode Jeu désactivé — apps, profil Windows, animations 3D et serveur mobile restaurés."
        );
      }
    } catch (err) {
      showToast(`Erreur Mode Jeu : ${String(err)}`, true);
    } finally {
      setTogglingGameMode(false);
    }
  }, [gameMode.active, togglingGameMode, showToast]);

  const onlineFriendsCount = steamFriends.filter(
    (f) => f.personaState > 0 || Boolean(f.gameExtraInfo)
  ).length;

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden">
      {/* Living Ambient Backdrop: Image / GIF / Video Wallpaper + Animated Effects (effects paused in Mode Jeu) */}
      <AmbientBackdrop appearance={liveAppearance} gameModeActive={gameMode.active} />

      {/* Frameless Integrated Custom TitleBar & Top Navigation */}
      <TitleBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onRefresh={refreshLibraries}
        refreshing={loadingGames || loadingMovies}
        browserId={config.browserId}
        gamesCount={games.length}
        freeGamesCount={freeOffers.filter((o) => o.status === "active").length}
        onlineFriendsCount={onlineFriendsCount}
        moviesCount={movies.length}
        hasUpdateAvailable={Boolean(availableUpdate)}
        tabOrder={liveAppearance.tabOrder}
        hiddenTabs={liveAppearance.hiddenTabs}
        gameMode={gameMode}
        togglingGameMode={togglingGameMode}
        onToggleGameMode={handleToggleGameMode}
      />

      {/* Full-Width Main Content */}
      <main className="flex-1 overflow-y-auto px-6 pt-5">
        {activeTab === "games" && (
          <GamesView
            games={games}
            uninstalledGames={uninstalledGames}
            modProfiles={modProfiles}
            searchQuery={searchQuery}
            loading={loadingGames}
            fetchingCovers={fetchingCovers}
            hiddenCount={config.hiddenItems?.length ?? 0}
            boxSize={liveAppearance.boxSize}
            onSpotlightCoverChange={setSpotlightCoverUrl}
            onLaunchGame={handleLaunchGame}
            onInstallUninstalledGame={handleInstallUninstalledGame}
            onUninstalledNameResolved={handleUninstalledNameResolved}
            onInstallCompleted={refreshLibraries}
            onOpenGameMods={handleOpenGameMods}
            onAddManualGame={handleAddManualGame}
            onRemoveManualGame={handleRemoveManualGame}
            onToggleCategory={handleToggleCategory}
            onHideItem={handleHideItem}
            onRestoreHidden={handleRestoreHidden}
          />
        )}

        {activeTab === "mods" && (
          <ModsView
            profiles={modProfiles}
            initialSelection={modNavTarget}
            searchQuery={searchQuery}
            onRefresh={refreshModProfiles}
            onToggleSingleMod={handleToggleSingleMod}
            onSetVanillaMode={handleSetVanillaMode}
            onAddModFile={handleAddModFile}
            onAddCustomProfile={handleAddCustomModProfile}
            onDeleteSingleMod={handleDeleteSingleMod}
            onDeleteAllMods={handleDeleteAllMods}
            onOpenUrl={(url) => handleLaunchOpera(url)}
          />
        )}

        {activeTab === "free" && (
          <FreeGamesView
            offers={freeOffers}
            loading={loadingFree}
            searchQuery={searchQuery}
            browserName={activeBrowser.shortName}
            onRefresh={refreshFreeGames}
            onClaimOffer={(offer) => handleLaunchOpera(offer.claimUrl)}
          />
        )}

        {activeTab === "friends" && (
          <FriendsView
            config={config}
            friends={steamFriends}
            loading={loadingFriends}
            error={friendsError}
            searchQuery={searchQuery}
            onRefresh={() => refreshFriends()}
            onSaveSteamCreds={handleSaveSteamCreds}
            onOpenChat={handleOpenSteamChat}
            onOpenUrl={(url) => handleLaunchOpera(url)}
          />
        )}

        {activeTab === "opera" && (
          <OperaView
            bookmarks={config.operaBookmarks}
            searchQuery={searchQuery}
            browserId={config.browserId}
            detectedBrowsers={detectedTools.browsers || []}
            onSelectBrowser={handleSelectBrowser}
            onLaunchOpera={handleLaunchOpera}
            onAddBookmark={handleAddBookmark}
            onRemoveBookmark={handleRemoveBookmark}
          />
        )}

        {activeTab === "movies" && (
          <MoviesView
            movies={movies}
            folders={config.movieFolders}
            videoProgress={videoProgress}
            searchQuery={searchQuery}
            loading={loadingMovies}
            onAddFolder={handleAddMovieFolder}
            onRemoveFolder={handleRemoveMovieFolder}
            onPlayMovie={handlePlayMovie}
            onThumbsExtracted={handleThumbsExtracted}
            onDeleteVideo={handleDeleteVideo}
          />
        )}

        {activeTab === "music" && (
          <MusicView
            service={config.musicService || "spotify"}
            savedPlaylists={config.savedMusicPlaylists || []}
            appStatus={musicAppStatus}
            nowPlaying={nowPlaying}
            smartShuffleActive={smartShuffleActive}
            currentTrackLiked={currentTrackLiked}
            togglingLike={togglingLike}
            searchQuery={searchQuery}
            onSelectService={handleSelectMusicService}
            onAddPlaylist={handleAddMusicPlaylist}
            onRemovePlaylist={handleRemoveMusicPlaylist}
            onMediaCommand={handleMusicMediaCommand}
            onCycleShuffle={handleCycleMusicShuffle}
            onCycleRepeat={handleCycleMusicRepeat}
            onSetVolume={handleSetMusicVolume}
            onSeekMusic={handleSeekMusic}
            onToggleLikeTrack={handleToggleLikeCurrentTrack}
            onLaunchApp={handleLaunchMusicApp}
            onRefreshStatus={refreshMusicNow}
            onRefreshConfig={refreshConfig}
            onNotify={showToast}
            gameModeActive={gameMode.active}
          />
        )}

        {activeTab === "settings" && (
          <SettingsView
            config={config}
            savedAppearance={savedAppearance}
            detectedTools={detectedTools}
            appVersion={appVersion}
            checkingUpdate={checkingUpdate}
            hasUpdateAvailable={Boolean(availableUpdate)}
            onPreviewAppearance={setPreviewAppearance}
            onSaveConfig={handleSaveConfig}
            onCheckUpdates={handleCheckUpdates}
            onOpenFeedback={() => setFeedbackOpen(true)}
            onNotify={showToast}
          />
        )}
      </main>

      {/* Sleek Bottom Dock: Quick Browser + Live SSD Storage + Controller Status */}
      <footer className="z-20 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#0a0d16]/85 px-5 py-2 text-[11px] text-slate-400 backdrop-blur-xl">
        {/* Quick Browser + Top Favorites */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleLaunchOpera()}
            className={`flex items-center gap-1.5 rounded-lg bg-gradient-to-r px-2.5 py-1 text-[11px] font-bold text-white shadow transition hover:brightness-110 ${activeBrowser.buttonBg}`}
          >
            <Compass className="h-3 w-3" />
            {activeBrowser.shortName}
          </button>

          {config.operaBookmarks.slice(0, 3).map((bm) => (
            <button
              key={bm.id}
              onClick={() => handleLaunchOpera(bm.url)}
              className="hidden items-center gap-1.5 rounded-lg bg-white/5 px-2 py-1 text-[11px] text-slate-300 transition hover:bg-white/12 hover:text-white md:flex"
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: bm.color || "#818cf8" }}
              />
              {bm.title}
            </button>
          ))}
        </div>

        {/* Persistent Compact Live Now-Playing Mini-Player (Spotify / Deezer) */}
        {nowPlaying && (
          <div className="relative flex max-w-[340px] items-center gap-2 overflow-hidden rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1 pb-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("music")}
              title="Ouvrir la platine vinyle 3D"
              className="flex min-w-0 items-center gap-2 text-left transition hover:text-white"
            >
              {nowPlaying.thumbnailDataUrl ? (
                <img
                  src={nowPlaying.thumbnailDataUrl}
                  alt=""
                  className="h-5 w-5 shrink-0 rounded-full object-cover ring-1 ring-white/20"
                />
              ) : (
                <Music className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              )}
              <span className="truncate text-[11px] font-semibold text-slate-200">
                {nowPlaying.title}
                {nowPlaying.artist ? ` — ${nowPlaying.artist}` : ""}
              </span>
            </button>
            <div className="flex shrink-0 items-center gap-0.5 border-l border-white/10 pl-1.5">
              {nowPlaying.trackUri?.startsWith("spotify:track:") && (
                <button
                  type="button"
                  disabled={togglingLike}
                  onClick={() => handleToggleLikeCurrentTrack()}
                  title={
                    currentTrackLiked
                      ? "Retirer des Titres Likés Spotify"
                      : "Ajouter aux Titres Likés Spotify ❤️"
                  }
                  className={`rounded p-1 transition disabled:opacity-50 ${
                    currentTrackLiked
                      ? "text-[#1DB954] hover:bg-[#1DB954]/15"
                      : "text-slate-400 hover:bg-white/10 hover:text-rose-300"
                  }`}
                >
                  <Heart className={`h-3 w-3 ${currentTrackLiked ? "fill-current" : ""}`} />
                </button>
              )}
              <button
                type="button"
                onClick={() => handleMusicMediaCommand("prev")}
                title="Précédent"
                className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <SkipBack className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => handleMusicMediaCommand("play_pause")}
                title="Lecture / Pause"
                className="rounded p-1 text-white hover:bg-white/15"
              >
                {nowPlaying.isPlaying ? (
                  <Pause className="h-3 w-3 fill-current" />
                ) : (
                  <Play className="h-3 w-3 fill-current" />
                )}
              </button>
              <button
                type="button"
                onClick={() => handleMusicMediaCommand("next")}
                title="Suivant"
                className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <SkipForward className="h-3 w-3" />
              </button>
            </div>
            {nowPlaying.durationSecs > 0 && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-white/10">
                <div
                  className="h-full transition-all duration-700"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.max(0, (nowPlaying.positionSecs / nowPlaying.durationSecs) * 100)
                    ).toFixed(1)}%`,
                    backgroundColor:
                      nowPlaying.source === "spotify"
                        ? "#1DB954"
                        : nowPlaying.source === "deezer"
                          ? "#A238FF"
                          : "#818cf8",
                  }}
                />
              </div>
            )}
          </div>
        )}

        {/* Live SSD / HDD Storage Pills */}
        {drives.length > 0 && (
          <div className="hidden items-center gap-3 xl:flex">
            {drives.slice(0, 3).map((d) => (
              <span key={d.drive} className="flex items-center gap-1 text-[10px] text-slate-400">
                <HardDrive className="h-3 w-3 text-slate-500" />
                <strong className="text-slate-200">{d.drive}</strong>
                <span>{d.freeGb} Go libres</span>
              </span>
            ))}
          </div>
        )}

        {/* Controller Status */}
        <div className="flex items-center gap-2">
          <Gamepad2
            className={`h-3.5 w-3.5 ${gamepad.connected ? "text-emerald-400" : "text-slate-600"}`}
          />
          <span className={gamepad.connected ? "font-medium text-emerald-300" : "text-slate-500"}>
            {gamepad.connected
              ? `Manette${gamepad.lastAction ? ` (${gamepad.lastAction})` : ""}`
              : "Manette prête"}
          </span>
        </div>
      </footer>

      {/* Update Available Confirmation Modal */}
      {pendingUpdate && (
        <div
          data-gamepad-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-emerald-500/30 bg-[#121622] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/30">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">Mise à jour disponible !</h2>
                  <p className="text-xs text-emerald-300">
                    v{pendingUpdate.currentVersion} → v{pendingUpdate.latestVersion}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setPendingUpdate(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-5 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-xl border border-white/8 bg-[#0a0d14] p-3.5 text-xs text-slate-300">
              {pendingUpdate.releaseNotes}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingUpdate(null)}
                className="rounded-xl px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/5"
              >
                Plus tard
              </button>
              <button
                type="button"
                disabled={installingUpdate || !pendingUpdate.downloadUrl}
                onClick={handleInstallUpdate}
                className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-emerald-600/25 hover:bg-emerald-500 disabled:opacity-50"
              >
                {installingUpdate ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <DownloadCloud className="h-3.5 w-3.5" />
                )}
                {installingUpdate ? "Téléchargement..." : "Télécharger et installer"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Feedback & Bug Report Modal */}
      <FeedbackModal
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        systemInfo={`v${appVersion} • Onglet: ${activeTab} • ${games.length} jeux/apps • ${movies.length} vidéos`}
        hasWebhook={Boolean(config.feedbackWebhookUrl)}
        onSubmitted={showToast}
      />

      {/* Built-in Cinema Video Player */}
      {activeVideo && (
        <VideoPlayerModal
          movie={activeVideo}
          initialProgress={activeVideo.mediaId ? videoProgress[activeVideo.mediaId] : null}
          onProgressSaved={(mediaId, prog) => {
            setVideoProgress((prev) => {
              const next = { ...prev };
              if (prog) next[mediaId] = prog;
              else delete next[mediaId];
              return next;
            });
          }}
          onClose={() => setActiveVideo(null)}
          onOpenVlc={handleOpenInVlc}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 rounded-xl border px-4 py-3 text-xs font-semibold shadow-2xl backdrop-blur-xl ${
            toast.isError
              ? "border-rose-500/40 bg-rose-950/90 text-rose-200"
              : "border-indigo-500/40 bg-[#151a2b]/95 text-slate-100"
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default App;
