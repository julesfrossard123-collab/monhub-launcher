import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Clock,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Gamepad2,
  HardDrive,
  Loader2,
  Monitor,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { RemoteApiClient } from "../api/remoteClient";
import {
  checkMoonlightInstalled,
  openMoonlightApp,
  type MoonlightCheckResult,
} from "../plugins/cloudLauncher";
import type {
  CloudGamingStatus,
  ConnectionRoute,
  RemoteGameItem,
  RemoteUninstalledGameItem,
  SteamInstallProgress,
} from "../types";

interface GamesTabProps {
  client: RemoteApiClient | null;
  route: ConnectionRoute;
  gamepadConnected: boolean;
  onModalStateChange?: (open: boolean, closeFn?: () => void) => void;
}

const PLATFORM_LABELS: Record<string, string> = {
  steam: "Steam",
  epic: "Epic",
  ubisoft: "Ubisoft",
  xbox: "Xbox",
  battlenet: "Battle.net",
  windows: "Windows",
  manual: "Manuel",
};

function formatPlaytime(minutes?: number | null): string | null {
  if (!minutes || minutes <= 0) return null;
  if (minutes < 60) return `${minutes} min`;
  const h = Math.round((minutes / 60) * 10) / 10;
  return `${h.toString().replace(".", ",")} h`;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 Mo";
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} Go`;
  return `${Math.round(bytes / (1024 * 1024))} Mo`;
}

export function GamesTab({
  client,
  route,
  gamepadConnected,
  onModalStateChange,
}: GamesTabProps) {
  const [subTab, setSubTab] = useState<"installed" | "uninstalled">("installed");
  const [games, setGames] = useState<RemoteGameItem[]>([]);
  const [uninstalled, setUninstalled] = useState<RemoteUninstalledGameItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [rescanning, setRescanning] = useState(false);
  const [search, setSearch] = useState("");
  const [platformFilter, setPlatformFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"playtime" | "name">("playtime");

  const [cloudStatus, setCloudStatus] = useState<CloudGamingStatus | null>(null);
  const [startingCloud, setStartingCloud] = useState(false);
  const [moonlightInfo, setMoonlightInfo] = useState<MoonlightCheckResult>({ installed: false });

  const [selectedGame, setSelectedGame] = useState<RemoteGameItem | null>(null);
  const [launchingMode, setLaunchingMode] = useState<"cloud" | "pc" | null>(null);
  const [bannerMessage, setBannerMessage] = useState<{ text: string; isError?: boolean } | null>(
    null
  );
  const [copiedHost, setCopiedHost] = useState(false);

  // Track active Steam remote downloads (appId -> progress)
  const [trackedInstalls, setTrackedInstalls] = useState<Record<string, SteamInstallProgress>>({});

  const showToast = useCallback((text: string, isError = false) => {
    setBannerMessage({ text, isError });
    window.setTimeout(() => {
      setBannerMessage((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  // Notify parent App when modal is open so gamepad B button closes it cleanly
  useEffect(() => {
    if (selectedGame) {
      onModalStateChange?.(true, () => setSelectedGame(null));
    } else {
      onModalStateChange?.(false, undefined);
    }
  }, [selectedGame, onModalStateChange]);

  const loadAll = useCallback(async () => {
    if (!client) return;
    setLoading(true);
    try {
      const [gList, cloud, ml] = await Promise.all([
        client.getGames(),
        client.getCloudStatus().catch(() => null),
        checkMoonlightInstalled(),
      ]);
      setGames(gList);
      setCloudStatus(cloud);
      setMoonlightInfo(ml);
    } catch (err) {
      showToast(`Erreur chargement jeux : ${err instanceof Error ? err.message : String(err)}`, true);
    } finally {
      setLoading(false);
    }
  }, [client, showToast]);

  const loadUninstalled = useCallback(async () => {
    if (!client) return;
    setLoading(true);
    try {
      const list = await client.getUninstalledGames();
      setUninstalled(list);
    } catch (err) {
      showToast(
        `Erreur jeux Steam non installés : ${err instanceof Error ? err.message : String(err)}`,
        true
      );
    } finally {
      setLoading(false);
    }
  }, [client, showToast]);

  useEffect(() => {
    if (client) {
      loadAll();
    }
  }, [client, loadAll]);

  useEffect(() => {
    if (client && subTab === "uninstalled" && uninstalled.length === 0) {
      loadUninstalled();
    }
  }, [client, subTab, uninstalled.length, loadUninstalled]);

  // Poll live Steam install progress every 1.2s for any active remote install
  const trackedAppIds = useMemo(
    () =>
      Object.entries(trackedInstalls)
        .filter(([, p]) => p.status !== "installed")
        .map(([id]) => id),
    [trackedInstalls]
  );

  useEffect(() => {
    if (!client || trackedAppIds.length === 0) return;
    const interval = window.setInterval(async () => {
      for (const appId of trackedAppIds) {
        try {
          const prog = await client.getSteamInstallProgress(appId);
          setTrackedInstalls((prev) => ({ ...prev, [appId]: prog }));
          if (prog.status === "installed") {
            showToast("Téléchargement Steam terminé sur ton PC ! Actualisation...");
            const refreshed = await client.rescanGames().catch(() => null);
            if (refreshed) setGames(refreshed);
          }
        } catch {
          // ignore transient poll errors
        }
      }
    }, 1200);
    return () => window.clearInterval(interval);
  }, [client, trackedAppIds, showToast]);

  const handleRescan = async () => {
    if (!client || rescanning) return;
    setRescanning(true);
    try {
      if (subTab === "installed") {
        const [gList, cloud, ml] = await Promise.all([
          client.rescanGames(),
          client.getCloudStatus().catch(() => null),
          checkMoonlightInstalled(),
        ]);
        setGames(gList);
        setCloudStatus(cloud);
        setMoonlightInfo(ml);
      } else {
        const uList = await client.rescanUninstalledGames();
        setUninstalled(uList);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setRescanning(false);
    }
  };

  const handleStartSunshine = async () => {
    if (!client || startingCloud) return;
    setStartingCloud(true);
    try {
      const next = await client.startCloudHost();
      setCloudStatus(next);
      showToast(
        next.running
          ? `${next.provider === "apollo" ? "Apollo" : "Sunshine"} démarré sur ton PC !`
          : "Démarrage demandé sur le PC..."
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setStartingCloud(false);
    }
  };

  const handleOpenMoonlight = async () => {
    const res = await openMoonlightApp();
    if (!res.installed) {
      showToast("Play Store ouvert pour installer Moonlight (gratuit).");
    }
  };

  const preferredHostIp =
    route === "tailscale"
      ? cloudStatus?.tailscaleIp || cloudStatus?.lanIp || null
      : cloudStatus?.lanIp || cloudStatus?.tailscaleIp || null;

  const handleCopyHostIp = async () => {
    if (!preferredHostIp) return;
    try {
      await navigator.clipboard.writeText(preferredHostIp);
      setCopiedHost(true);
      showToast(`IP hôte (${preferredHostIp}) copiée pour Moonlight !`);
      window.setTimeout(() => setCopiedHost(false), 2000);
    } catch {
      showToast(`Adresse hôte Moonlight : ${preferredHostIp}`);
    }
  };

  const handleLaunchGame = async (game: RemoteGameItem, cloudMode: boolean) => {
    if (!client || launchingMode) return;
    setLaunchingMode(cloudMode ? "cloud" : "pc");
    try {
      const res = await client.launchGame(game.gameId, cloudMode);
      setCloudStatus(res.cloud);
      if (cloudMode) {
        if (!res.cloud.installed) {
          showToast(
            `${game.name} lancé sur le PC ! Installe Sunshine dans MonHub PC (Paramètres) pour le streamer dans Moonlight.`,
            true
          );
          setSelectedGame(null);
          return;
        }
        showToast(`${game.name} lancé sur le PC — ouverture de Moonlight...`);
        setSelectedGame(null);
        window.setTimeout(async () => {
          const ml = await openMoonlightApp();
          if (!ml.installed) {
            showToast("Installe Moonlight depuis le Play Store pour streamer le jeu !");
          }
        }, 650);
      } else {
        showToast(`${game.name} lancé sur l'écran de ton PC !`);
        setSelectedGame(null);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setLaunchingMode(null);
    }
  };

  const handleTriggerSteamInstall = async (item: RemoteUninstalledGameItem) => {
    if (!client) return;
    try {
      await client.installSteamGame(item.appId);
      setTrackedInstalls((prev) => ({
        ...prev,
        [item.appId]: {
          appId: item.appId,
          status: "downloading",
          percent: 0,
          bytesDownloaded: 0,
          bytesTotal: 0,
          speedBytesPerSec: 0,
        },
      }));
      showToast(`Installation Steam demandée sur le PC pour ${item.name} !`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const availablePlatforms = useMemo(() => {
    const set = new Set<string>();
    for (const g of games) set.add(g.platform);
    return Array.from(set).sort();
  }, [games]);

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    return games
      .filter((g) => {
        if (platformFilter !== "all" && g.platform !== platformFilter) return false;
        if (q && !g.name.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "playtime") {
          const diff = (b.playtimeMinutes || 0) - (a.playtimeMinutes || 0);
          if (diff !== 0) return diff;
        }
        return a.name.localeCompare(b.name, "fr");
      });
  }, [games, platformFilter, search, sortBy]);

  const filteredUninstalled = useMemo(() => {
    const q = search.trim().toLowerCase();
    return uninstalled.filter((g) => !q || g.name.toLowerCase().includes(q));
  }, [uninstalled, search]);

  if (!client) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
        <Cloud className="h-10 w-10 text-slate-500" />
        <p className="text-sm font-bold text-white">PC hors ligne</p>
        <p className="max-w-xs text-xs text-slate-400">
          Reconnecte-toi à ton PC pour parcourir ta bibliothèque de jeux et jouer en Cloud Gaming.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-6">
      {/* Live Toast Notification */}
      {bannerMessage && (
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold ${
            bannerMessage.isError
              ? "border-rose-500/40 bg-rose-500/15 text-rose-200"
              : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
          }`}
        >
          <span>{bannerMessage.text}</span>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="rounded-lg p-1 hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Cloud Gaming Readiness Banner */}
      <section className="rounded-3xl border border-indigo-500/25 bg-gradient-to-br from-indigo-950/50 via-[#101526] to-[#0b0e18] p-4 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/35">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-black text-white">Cloud Gaming PC</h2>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    cloudStatus?.running
                      ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/35"
                      : cloudStatus?.installed
                        ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/35"
                        : "bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/35"
                  }`}
                >
                  {cloudStatus?.running
                    ? `${cloudStatus.provider === "apollo" ? "Apollo" : "Sunshine"} prêt`
                    : cloudStatus?.installed
                      ? `${cloudStatus.provider === "apollo" ? "Apollo" : "Sunshine"} arrêté`
                      : "Sunshine à installer sur PC"}
                </span>
                {gamepadConnected && (
                  <span className="flex items-center gap-1 rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold text-indigo-200">
                    <Gamepad2 className="h-3 w-3" /> Manette prête
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {cloudStatus?.running
                  ? "Clique sur un jeu pour le lancer sur ton PC et le streamer en 60 FPS avec ta manette."
                  : cloudStatus?.installed
                    ? "Démarre Sunshine en un tap pour streamer tes jeux dans Moonlight."
                    : "Ouvre MonHub PC → Paramètres → Application Mobile → Installer Sunshine (1 clic)."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {cloudStatus?.installed && !cloudStatus.running && (
              <button
                type="button"
                data-focusable="true"
                disabled={startingCloud}
                onClick={handleStartSunshine}
                className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white active:scale-95 disabled:opacity-50"
              >
                {startingCloud ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                Démarrer {cloudStatus.provider === "apollo" ? "Apollo" : "Sunshine"}
              </button>
            )}

            <button
              type="button"
              data-focusable="true"
              onClick={handleOpenMoonlight}
              className="flex items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/20 px-3 py-2 text-xs font-bold text-indigo-100 active:scale-95"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {moonlightInfo.installed ? `Ouvrir ${moonlightInfo.appName || "Moonlight"}` : "Installer Moonlight"}
            </button>

            {preferredHostIp && (
              <button
                type="button"
                data-focusable="true"
                onClick={handleCopyHostIp}
                className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 font-mono text-[11px] font-semibold text-slate-200 active:scale-95"
                title="Copier l'IP du PC à saisir une seule fois dans Moonlight"
              >
                {copiedHost ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-slate-400" />
                )}
                {preferredHostIp}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Sub-tabs + Search + Rescan */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 rounded-2xl border border-white/10 bg-white/5 p-1">
          <button
            type="button"
            data-focusable="true"
            onClick={() => setSubTab("installed")}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              subTab === "installed"
                ? "bg-indigo-600 text-white shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Installés ({games.length})
          </button>
          <button
            type="button"
            data-focusable="true"
            onClick={() => setSubTab("uninstalled")}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              subTab === "uninstalled"
                ? "bg-indigo-600 text-white shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Steam non installés{uninstalled.length > 0 ? ` (${uninstalled.length})` : ""}
          </button>
        </div>

        <div className="flex flex-1 items-center justify-end gap-2 sm:flex-initial">
          <div className="relative flex-1 sm:w-52 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un jeu..."
              className="w-full rounded-xl border border-white/10 bg-[#101420] py-2 pl-8 pr-3 text-xs text-white placeholder-slate-500 outline-none focus:border-indigo-400/60"
            />
          </div>

          <button
            type="button"
            data-focusable="true"
            disabled={rescanning}
            onClick={handleRescan}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-200 active:scale-95 disabled:opacity-40"
            title="Actualiser la bibliothèque"
          >
            <RefreshCw className={`h-4 w-4 ${rescanning ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Platform Filter & Sort (Installed only) */}
      {subTab === "installed" && availablePlatforms.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-focusable="true"
              onClick={() => setPlatformFilter("all")}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                platformFilter === "all"
                  ? "bg-white text-slate-950"
                  : "border border-white/10 bg-white/5 text-slate-300"
              }`}
            >
              Tous
            </button>
            {availablePlatforms.map((plat) => (
              <button
                key={plat}
                type="button"
                data-focusable="true"
                onClick={() => setPlatformFilter(plat)}
                className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                  platformFilter === plat
                    ? "bg-indigo-500 text-white"
                    : "border border-white/10 bg-white/5 text-slate-300"
                }`}
              >
                {PLATFORM_LABELS[plat] || plat}
              </button>
            ))}
          </div>

          <button
            type="button"
            data-focusable="true"
            onClick={() => setSortBy((s) => (s === "playtime" ? "name" : "playtime"))}
            className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-semibold text-slate-300"
          >
            Tri : {sortBy === "playtime" ? "Temps de jeu" : "A → Z"}
          </button>
        </div>
      )}

      {/* Loading State */}
      {loading && games.length === 0 && uninstalled.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
          Chargement de ta bibliothèque PC...
        </div>
      ) : subTab === "installed" ? (
        filteredGames.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 py-12 text-center text-xs text-slate-400">
            Aucun jeu trouvé.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {filteredGames.map((game) => {
              const cover = client.getGameCoverUrl(game);
              const pt = formatPlaytime(game.playtimeMinutes);
              return (
                <button
                  key={game.gameId}
                  type="button"
                  data-focusable="true"
                  onClick={() => setSelectedGame(game)}
                  className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#101420] text-left shadow-md transition active:scale-[0.98]"
                >
                  <div className="relative aspect-[2/3] w-full overflow-hidden bg-gradient-to-br from-indigo-950/80 via-slate-900 to-slate-950">
                    {cover ? (
                      <img
                        src={cover}
                        alt={game.name}
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-3 text-center">
                        <Gamepad2 className="h-8 w-8 text-indigo-400/60" />
                        <span className="line-clamp-3 text-xs font-bold text-slate-300">
                          {game.name}
                        </span>
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
                    <span className="absolute left-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-slate-200 backdrop-blur-md">
                      {PLATFORM_LABELS[game.platform] || game.platform}
                    </span>
                    {pt && (
                      <span className="absolute bottom-2 right-2 flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-slate-200 backdrop-blur-md">
                        <Clock className="h-2.5 w-2.5 text-indigo-300" />
                        {pt}
                      </span>
                    )}
                  </div>
                  <div className="p-2.5">
                    <div className="line-clamp-1 text-xs font-bold text-white">{game.name}</div>
                  </div>
                </button>
              );
            })}
          </div>
        )
      ) : (
        /* Uninstalled Steam Games Grid */
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filteredUninstalled.map((item) => {
            const prog = trackedInstalls[item.appId];
            const isDownloading = prog && prog.status !== "installed" && prog.status !== "not_installed";
            return (
              <div
                key={item.appId}
                className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#101420] shadow-md"
              >
                <div className="relative aspect-[2/3] w-full overflow-hidden bg-slate-900">
                  {item.coverUrl ? (
                    <img
                      src={item.coverUrl}
                      alt={item.name}
                      loading="lazy"
                      className="h-full w-full object-cover opacity-80"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center p-3 text-center text-xs font-bold text-slate-400">
                      {item.name}
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/90 to-transparent" />
                  <span className="absolute left-2 top-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[9px] font-black uppercase text-sky-300">
                    Steam
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
                  <div className="line-clamp-2 text-xs font-bold text-white">{item.name}</div>

                  {isDownloading ? (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-bold text-emerald-300">
                        <span>{prog.percent.toFixed(1)} %</span>
                        <span>
                          {prog.bytesTotal > 0
                            ? `${formatBytes(prog.bytesDownloaded)} / ${formatBytes(prog.bytesTotal)}`
                            : "En cours..."}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-emerald-400 transition-all duration-500"
                          style={{ width: `${Math.max(4, Math.min(100, prog.percent))}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => handleTriggerSteamInstall(item)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-600/25 py-2 text-[11px] font-bold text-sky-200 ring-1 ring-sky-500/40 active:scale-95"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Installer sur PC
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Game Action Sheet / Modal (Touch + Bluetooth Gamepad) */}
      {selectedGame && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 backdrop-blur-md sm:items-center"
          onClick={() => !launchingMode && setSelectedGame(null)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-3xl border border-white/15 bg-[#101526] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex gap-4 p-4">
              <div className="h-32 w-24 shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-slate-900 shadow-lg">
                {client.getGameCoverUrl(selectedGame) ? (
                  <img
                    src={client.getGameCoverUrl(selectedGame)!}
                    alt={selectedGame.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <Gamepad2 className="h-7 w-7 text-indigo-400" />
                  </div>
                )}
              </div>

              <div className="flex min-w-0 flex-1 flex-col justify-between">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-block rounded-md bg-indigo-500/20 px-2 py-0.5 text-[10px] font-black uppercase text-indigo-300">
                      {PLATFORM_LABELS[selectedGame.platform] || selectedGame.platform}
                    </span>
                    <h3 className="mt-1 line-clamp-2 text-base font-black text-white">
                      {selectedGame.name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => setSelectedGame(null)}
                    className="rounded-xl bg-white/8 p-1.5 text-slate-300 hover:bg-white/15"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                  {formatPlaytime(selectedGame.playtimeMinutes) && (
                    <span className="flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-indigo-300" />
                      {formatPlaytime(selectedGame.playtimeMinutes)}
                    </span>
                  )}
                  {selectedGame.installDrive && (
                    <span className="flex items-center gap-1">
                      <HardDrive className="h-3.5 w-3.5 text-slate-400" />
                      Disque {selectedGame.installDrive}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2.5 border-t border-white/10 bg-black/25 p-4">
              <button
                type="button"
                data-focusable="true"
                disabled={launchingMode !== null}
                onClick={() => handleLaunchGame(selectedGame, true)}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 py-3.5 text-sm font-black text-white shadow-lg shadow-indigo-600/30 active:scale-[0.98] disabled:opacity-50"
              >
                {launchingMode === "cloud" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Jouer en Cloud (Stream + Manette)
              </button>

              <button
                type="button"
                data-focusable="true"
                disabled={launchingMode !== null}
                onClick={() => handleLaunchGame(selectedGame, false)}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-white/12 bg-white/8 py-3 text-xs font-bold text-slate-200 active:scale-[0.98] disabled:opacity-50"
              >
                {launchingMode === "pc" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Monitor className="h-4 w-4" />
                )}
                Lancer uniquement sur l&apos;écran du PC
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
