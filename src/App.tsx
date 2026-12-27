import { useCallback, useEffect, useState } from "react";
import {
  DownloadCloud,
  Gamepad2,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "./api";
import { getBrowserMeta } from "./browsers";
import { FeedbackModal } from "./components/FeedbackModal";
import { GamesView } from "./components/GamesView";
import { MoviesView } from "./components/MoviesView";
import { OperaView } from "./components/OperaView";
import { SettingsView } from "./components/SettingsView";
import { Sidebar } from "./components/Sidebar";
import { UninstalledBox } from "./components/UninstalledBox";
import { VideoPlayerModal } from "./components/VideoPlayerModal";
import { useGamepad } from "./hooks/useGamepad";
import type {
  ActiveTab,
  AppConfig,
  DetectedTools,
  GameEntry,
  MovieEntry,
  UninstalledGame,
  UpdateCheckResult,
} from "./types";

const TAB_ORDER: ActiveTab[] = ["games", "opera", "movies", "settings"];

const EMPTY_CONFIG: AppConfig = {
  browserId: "opera_gx",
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
  const [games, setGames] = useState<GameEntry[]>([]);
  const [uninstalledGames, setUninstalledGames] = useState<UninstalledGame[]>([]);
  const [movies, setMovies] = useState<MovieEntry[]>([]);
  const [activeVideo, setActiveVideo] = useState<MovieEntry | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [appVersion, setAppVersion] = useState("0.1.0");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<UpdateCheckResult | null>(null);
  const [pendingUpdate, setPendingUpdate] = useState<UpdateCheckResult | null>(null);
  const [surpriseCountdown, setSurpriseCountdown] = useState<number | null>(null);
  const [loadingGames, setLoadingGames] = useState(true);
  const [fetchingCovers, setFetchingCovers] = useState(false);
  const [loadingMovies, setLoadingMovies] = useState(false);
  const [toast, setToast] = useState<{ message: string; isError?: boolean } | null>(null);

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

  const refreshLibraries = useCallback(async () => {
    setLoadingGames(true);
    setLoadingMovies(true);
    try {
      const [cfg, tools, scannedGames, scannedUninstalled, scannedMovies, version] =
        await Promise.all([
          api.getConfig(),
          api.getDetectedTools(),
          api.scanGames(),
          api.scanUninstalledGames(),
          api.scanMovies(),
          api.getAppVersion(),
        ]);
      setConfig(cfg);
      setDetectedTools(tools);
      setGames(scannedGames);
      setUninstalledGames(scannedUninstalled);
      setMovies(scannedMovies);
      setAppVersion(version);
      resolveMissingCovers(scannedGames);

      // One-time 20s surprise on first launch of v0.2.0 (persisted immediately so it NEVER repeats)
      if (version.startsWith("0.2.") && !cfg.v020SurpriseShown) {
        const markedConfig: AppConfig = { ...cfg, v020SurpriseShown: true };
        setConfig(markedConfig);
        api.saveConfig(markedConfig).catch(() => {});
        setSurpriseCountdown(20);
      }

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

  useEffect(() => {
    if (surpriseCountdown === null) return;
    if (surpriseCountdown <= 0) {
      setSurpriseCountdown(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setSurpriseCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [surpriseCountdown]);

  const handleLaunchGame = async (game: GameEntry) => {
    try {
      await api.launchGame(game.launchTarget, game.launchType);
      showToast(`Lancement de ${game.name}...`);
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
      setActiveTab((prev) => TAB_ORDER[(TAB_ORDER.indexOf(prev) + 1) % TAB_ORDER.length]),
    onPrevTab: () =>
      setActiveTab(
        (prev) => TAB_ORDER[(TAB_ORDER.indexOf(prev) - 1 + TAB_ORDER.length) % TAB_ORDER.length]
      ),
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

  const handleSaveConfig = async (nextConfig: AppConfig) => {
    try {
      const updated = await api.saveConfig(nextConfig);
      setConfig(updated);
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

  const headerTitle: Record<ActiveTab, string> = {
    games: "Bibliothèque de Jeux",
    opera: `${activeBrowser.name} & Favoris`,
    movies: "Médiathèque Films & Captures",
    settings: "Paramètres",
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        gamesCount={games.length}
        moviesCount={movies.length}
        bookmarks={config.operaBookmarks}
        browserId={config.browserId}
        onLaunchOpera={handleLaunchOpera}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="flex items-center justify-between gap-4 border-b border-white/8 bg-[#0b0e16]/70 px-6 py-4 backdrop-blur-md">
          <h2 className="text-lg font-bold tracking-tight text-white">
            {headerTitle[activeTab]}
          </h2>

          <div className="flex items-center gap-3">
            {activeTab !== "settings" && (
              <div className="relative w-64 sm:w-80">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher..."
                  className="w-full rounded-xl border border-white/10 bg-[#121622] py-2 pl-10 pr-4 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            )}

            <button
              onClick={() => handleCheckUpdates()}
              disabled={checkingUpdate}
              title={
                availableUpdate
                  ? `Mise à jour v${availableUpdate.latestVersion} disponible !`
                  : "Rechercher une mise à jour"
              }
              className={`relative flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                availableUpdate
                  ? "border-emerald-400/70 bg-emerald-500/25 text-emerald-100 shadow-lg shadow-emerald-500/20 hover:bg-emerald-500/35"
                  : "border-emerald-500/30 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 hover:text-white"
              }`}
            >
              {checkingUpdate ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <DownloadCloud className="h-3.5 w-3.5" />
              )}
              {availableUpdate ? `MàJ v${availableUpdate.latestVersion}` : "Mise à jour"}
              {availableUpdate && (
                <span className="absolute -right-1 -top-1 flex h-3 w-3">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-[#0b0e16]" />
                </span>
              )}
            </button>

            <button
              onClick={() => setFeedbackOpen(true)}
              title="Envoyer un retour, une idée ou signaler un bug"
              className="flex items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/15 px-3 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25 hover:text-white"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Feedback / Bug
            </button>

            <button
              onClick={refreshLibraries}
              title="Actualiser les bibliothèques"
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#121622] px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  loadingGames || loadingMovies ? "animate-spin text-indigo-400" : ""
                }`}
              />
              Actualiser
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 overflow-y-auto px-6 pt-6">
          {activeTab === "games" && (
            <>
              <GamesView
                games={games}
                searchQuery={searchQuery}
                loading={loadingGames}
                fetchingCovers={fetchingCovers}
                hiddenCount={config.hiddenItems?.length ?? 0}
                onLaunchGame={handleLaunchGame}
                onAddManualGame={handleAddManualGame}
                onRemoveManualGame={handleRemoveManualGame}
                onToggleCategory={handleToggleCategory}
                onHideItem={handleHideItem}
                onRestoreHidden={handleRestoreHidden}
              />
              {uninstalledGames.length > 0 && (
                <UninstalledBox
                  games={uninstalledGames}
                  onInstallGame={handleInstallUninstalledGame}
                  onNameResolved={handleUninstalledNameResolved}
                />
              )}
            </>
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
              searchQuery={searchQuery}
              loading={loadingMovies}
              onAddFolder={handleAddMovieFolder}
              onRemoveFolder={handleRemoveMovieFolder}
              onPlayMovie={handlePlayMovie}
              onThumbsExtracted={handleThumbsExtracted}
            />
          )}

          {activeTab === "settings" && (
            <SettingsView
              config={config}
              detectedTools={detectedTools}
              appVersion={appVersion}
              checkingUpdate={checkingUpdate}
              onSaveConfig={handleSaveConfig}
              onCheckUpdates={handleCheckUpdates}
            />
          )}
        </main>
        {/* Controller Status / Legend Bar */}
        <footer className="flex items-center justify-between border-t border-white/8 bg-[#0b0e16]/90 px-6 py-2 text-[11px] text-slate-400 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <Gamepad2
              className={`h-3.5 w-3.5 ${
                gamepad.connected ? "text-emerald-400" : "text-slate-600"
              }`}
            />
            <span className={gamepad.connected ? "font-medium text-emerald-300" : "text-slate-500"}>
              {gamepad.connected
                ? `Manette connectée${gamepad.lastAction ? ` (${gamepad.lastAction})` : ""}`
                : "Mode manette prêt (branche une manette)"}
            </span>
          </div>

          <div className="hidden flex-wrap items-center gap-3 sm:flex">
            <span>
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-200">
                Stick / D-Pad
              </kbd>{" "}
              Naviguer
            </span>
            <span>
              <kbd className="rounded bg-indigo-500/30 px-1.5 py-0.5 text-[10px] font-bold text-indigo-200">
                A
              </kbd>{" "}
              Lancer
            </span>
            <span>
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-200">
                LB / RB
              </kbd>{" "}
              Onglets
            </span>
            <span>
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-200">
                B
              </kbd>{" "}
              Retour
            </span>
            <span>
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-200">
                X
              </kbd>{" "}
              Actualiser
            </span>
            <span>
              <kbd className="rounded bg-rose-500/30 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
                Y
              </kbd>{" "}
              {activeBrowser.shortName}
            </span>
          </div>
        </footer>
      </div>

      {/* One-time v0.2.0 Update Surprise (auto-closes after 20s, never repeats) */}
      {surpriseCountdown !== null && (
        <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-black/95 p-6 backdrop-blur-md">
          <div className="mb-4 flex w-full max-w-4xl items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Sparkles className="h-5 w-5 text-amber-400" />
              <h2 className="text-lg font-extrabold text-white">
                Bienvenue dans la mise à jour v0.2.0 !
              </h2>
            </div>
            <span className="rounded-xl border border-white/15 bg-white/10 px-3 py-1 text-xs font-bold tabular-nums text-amber-300">
              Fermeture automatique dans {surpriseCountdown}s
            </span>
          </div>

          <div className="aspect-video w-full max-w-4xl overflow-hidden rounded-2xl border border-white/15 bg-black shadow-2xl">
            <iframe
              src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&controls=0&rel=0&modestbranding=1"
              title="Mise à jour v0.2.0"
              allow="autoplay; encrypted-media; picture-in-picture"
              className="h-full w-full border-0"
            />
          </div>
        </div>
      )}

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
        systemInfo={`v0.1.0 • Onglet: ${activeTab} • ${games.length} jeux/apps • ${movies.length} vidéos`}
        hasWebhook={Boolean(config.feedbackWebhookUrl)}
        onSubmitted={showToast}
      />

      {/* Built-in Cinema Video Player */}
      {activeVideo && (
        <VideoPlayerModal
          movie={activeVideo}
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
