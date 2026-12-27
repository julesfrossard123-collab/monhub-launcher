import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  Calendar,
  CheckCircle2,
  Clock,
  Disc3,
  Download,
  Loader2,
  Play,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../api";
import {
  CASE_INTERIOR_THEME,
  GameCaseBookletShell,
  GameLaunchCurtain,
  type OpenCaseBounds,
} from "./GameCaseInterior";
import { PlatformLogo } from "./PlatformLogos";
import type { BoxSizePreset, GameEntry, SteamInstallProgress, UninstalledGame } from "../types";

function formatPlaytime(minutes?: number | null): string {
  if (!minutes || minutes <= 0) return "Jamais joué";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 && h < 20 ? `${h} h ${m} min` : `${Math.round(minutes / 60)} h`;
}

function formatLastPlayed(ts?: number | null): string {
  if (!ts || ts <= 0) return "Aucune";
  try {
    return new Date(ts * 1000).toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return "Inconnue";
  }
}

function formatGigabytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 Mo";
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2).replace(".", ",")} Go`;
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(0)} Mo`;
}

function formatSpeed(bytesPerSec: number): string {
  if (!bytesPerSec || bytesPerSec < 1024) return "";
  const mbps = bytesPerSec / (1024 * 1024);
  if (mbps >= 1) return `${mbps.toFixed(1).replace(".", ",")} Mo/s`;
  const kbps = bytesPerSec / 1024;
  return `${Math.round(kbps)} Ko/s`;
}

function formatPercent(pct: number): string {
  if (pct >= 100) return "100 %";
  if (pct <= 0) return "0 %";
  return `${pct.toFixed(1).replace(".", ",")} %`;
}

function getUninstalledCoverCandidates(game: UninstalledGame): string[] {
  const localSrc = api.toAssetUrl(game.coverPath);
  const list: string[] = [];
  if (localSrc) list.push(localSrc);
  if (game.coverUrl) {
    list.push(
      game.coverUrl,
      `https://cdn.cloudflare.steamstatic.com/steam/apps/${game.appId}/library_600x900.jpg`,
      `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${game.appId}/header.jpg`,
      `https://cdn.cloudflare.steamstatic.com/steam/apps/${game.appId}/header.jpg`
    );
  }
  return list;
}

function UninstalledCover({ game }: { game: UninstalledGame }) {
  const candidates = useMemo(() => getUninstalledCoverCandidates(game), [game]);
  const [idx, setIdx] = useState(0);
  useEffect(() => setIdx(0), [candidates]);

  const src = candidates[idx];
  if (!src) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#1b2838] to-[#0a0e14] p-3 text-center">
        <PlatformLogo platform={game.platform} className="mb-2 h-8 w-8 text-sky-400/40" />
        <span className="line-clamp-3 text-xs font-bold text-slate-300">{game.name}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={game.name}
      loading="lazy"
      onError={() => setIdx((p) => p + 1)}
      className="h-full w-full object-cover"
    />
  );
}

function toGameEntryShim(game: UninstalledGame): GameEntry {
  return {
    id: game.id,
    name: game.name,
    platform: game.platform,
    category: "game",
    launchTarget: `steam://rungameid/${game.appId}`,
    launchType: "uri",
    isManual: false,
    playtimeMinutes: game.playtimeMinutes,
    lastPlayed: game.lastPlayed,
  };
}

/**
 * Inside-right disc tray mounted inside the 3D shelf box during the opening/closing swing.
 * Reflects the exact current fill percentage (blank ghost -> live clockwise fill -> full color)
 * so the Hero Swap to UninstalledCaseOpenHD is completely seamless with zero flash!
 */
function UninstalledDiscTray({
  game,
  coverSrc,
  isOpen,
  fillPercent,
}: {
  game: UninstalledGame;
  coverSrc?: string;
  isOpen: boolean;
  fillPercent: number;
}) {
  const theme = CASE_INTERIOR_THEME[game.platform] || CASE_INTERIOR_THEME.steam;
  const clamped = Math.max(0, Math.min(100, fillPercent));
  const fillDeg = (clamped / 100) * 360;
  const conicMask =
    clamped <= 0
      ? "conic-gradient(transparent 0deg, transparent 360deg)"
      : clamped >= 100
        ? "conic-gradient(#000 0deg, #000 360deg)"
        : `conic-gradient(#000 0deg, #000 ${fillDeg.toFixed(1)}deg, transparent ${(fillDeg + 1.5).toFixed(1)}deg)`;

  return (
    <div
      data-open-right-half="true"
      onClick={(e) => e.stopPropagation()}
      className={`box-face box-tray-inside relative flex flex-col items-center justify-center overflow-hidden rounded-r-[11px] rounded-l-none border-[1.5px] border-l-0 p-3 shadow-[inset_14px_0_20px_rgba(0,0,0,0.72)] ${theme.shellInner} ${theme.shellBorder}`}
    >
      <div className="pointer-events-none absolute inset-y-0 left-0 z-30 w-2 bg-gradient-to-r from-black/80 via-black/30 to-transparent" />
      <div
        className={`pointer-events-none absolute inset-0 z-20 bg-gradient-to-r from-black/85 via-black/45 to-transparent transition-opacity duration-600 ${
          isOpen ? "opacity-0" : "opacity-100"
        }`}
      />
      <div className="pointer-events-none absolute inset-1.5 rounded-lg border border-white/[0.08]" />
      <div className="pointer-events-none absolute left-1.5 top-1/2 h-10 w-3.5 -translate-y-1/2 rounded-r-full border-y border-r border-white/10 bg-black/45 shadow-inner" />
      <div className="pointer-events-none absolute right-1.5 top-1/2 h-10 w-3.5 -translate-y-1/2 rounded-l-full border-y border-l border-white/10 bg-black/45 shadow-inner" />

      <div className="relative z-10 flex aspect-square w-[84%] items-center justify-center rounded-full border border-white/15 bg-black/55 shadow-[inset_0_8px_18px_rgba(0,0,0,0.95),0_1px_0_rgba(255,255,255,0.16)]">
        <div className="relative flex aspect-square w-[94%] items-center justify-center overflow-hidden rounded-full shadow-[0_10px_24px_rgba(0,0,0,0.92),0_0_0_1px_rgba(255,255,255,0.2)]">
          <div
            className={`optical-disc-inner relative flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#0d111a] ${
              isOpen ? "optical-disc-aligned" : ""
            }`}
          >
            {/* Unburned blank ghost disc base */}
            {coverSrc && (
              <img
                src={coverSrc}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-22 grayscale contrast-125"
              />
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-900/55 via-slate-950/65 to-black/85" />
            <div className="disc-microgrooves pointer-events-none absolute inset-0 rounded-full opacity-80" />
            <div className="pointer-events-none absolute inset-0 rounded-full border-[2.5px] border-white/15" />

            {/* Live burned color sector if already downloading or installed */}
            {clamped > 0 && (
              <div
                className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
                style={{ WebkitMaskImage: conicMask, maskImage: conicMask }}
              >
                {coverSrc ? (
                  <img
                    src={coverSrc}
                    alt={game.name}
                    className="h-full w-full scale-105 object-cover"
                  />
                ) : (
                  <div
                    className="h-full w-full"
                    style={{
                      background: `radial-gradient(circle at 35% 30%, ${theme.discAccent}99, #0f172a 75%)`,
                    }}
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/80" />
                <div className="disc-microgrooves absolute inset-0 rounded-full" />
                <div className="disc-holo absolute inset-0 rounded-full" />
                <div className="disc-specular-streak absolute inset-0 rounded-full" />
                <div className="absolute inset-0 rounded-full border-[2.5px] border-white/35" />
              </div>
            )}
          </div>

          <div className="pointer-events-none absolute z-10 flex h-[32%] w-[32%] items-center justify-center rounded-full border border-white/40 bg-gradient-to-br from-white/40 via-slate-300/20 to-black/55 shadow-[inset_0_0_10px_rgba(255,255,255,0.5)]">
            <div className="flex h-[74%] w-[74%] items-center justify-center rounded-full border border-white/30 bg-gradient-to-tr from-slate-900/90 via-slate-700/70 to-slate-950/90 shadow-inner">
              <div className="relative flex h-[66%] w-[66%] items-center justify-center rounded-full border border-white/25 bg-gradient-to-b from-zinc-600 via-zinc-800 to-zinc-950 shadow-[inset_0_1px_2px_rgba(255,255,255,0.35),0_2px_6px_rgba(0,0,0,0.95)]">
                <div className="h-[38%] w-[38%] rounded-full border border-white/20 bg-black/85 shadow-inner" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * UNIFIED 1:1 NATIVE HI-DPI OPENED BOX FOR AN UNINSTALLED GAME (Hero Model Swap!)
 * Replaces the shelf 3D box at the exact pixel coordinates the instant it finishes opening,
 * with a LIVE CLOCKWISE-FILLING OPTICAL BLU-RAY DISC synced to Steam's real download progress!
 */
function UninstalledCaseOpenHD({
  game,
  bounds,
  launching,
  initialFillPercent,
  onInstallGame,
  onLaunchInstalled,
  onInstallCompleted,
  onProgressChange,
}: {
  game: UninstalledGame;
  bounds: OpenCaseBounds;
  launching: boolean;
  initialFillPercent: number;
  onInstallGame: (game: UninstalledGame) => void;
  onLaunchInstalled: () => void;
  onInstallCompleted?: () => void;
  onProgressChange: (appId: string, percent: number) => void;
}) {
  const theme = CASE_INTERIOR_THEME[game.platform] || CASE_INTERIOR_THEME.steam;
  const candidates = useMemo(() => getUninstalledCoverCandidates(game), [game]);
  const [coverIdx, setCoverIdx] = useState(0);
  const coverSrc = candidates[coverIdx];

  const [progress, setProgress] = useState<SteamInstallProgress>({
    appId: game.appId,
    status: initialFillPercent >= 100 ? "installed" : initialFillPercent > 0 ? "downloading" : "not_installed",
    percent: initialFillPercent,
    bytesDownloaded: 0,
    bytesTotal: 0,
    speedBytesPerSec: 0,
  });
  const [installTriggered, setInstallTriggered] = useState(false);
  const notifiedCompleteRef = useRef(false);

  // Poll live Steam installation progress (immediately + every 800ms while this box is open!)
  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await api.getSteamInstallProgress(game.appId);
        if (cancelled) return;
        setProgress(res);
        const pct = res.status === "installed" ? 100 : Math.max(0, Math.min(100, res.percent));
        onProgressChange(game.appId, pct);
        if (res.status === "installed" && !notifiedCompleteRef.current) {
          notifiedCompleteRef.current = true;
          onInstallCompleted?.();
        }
      } catch {
        // ignore transient errors
      }
    };

    poll();
    const interval = window.setInterval(poll, 800);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [game.appId, onInstallCompleted, onProgressChange]);

  const handleTriggerInstall = () => {
    setInstallTriggered(true);
    onInstallGame(game);
  };

  const isInstalled = progress.status === "installed";
  const isDownloading = progress.status === "downloading" || progress.status === "staging";
  const isPaused = progress.status === "paused";
  const fillPercent = isInstalled ? 100 : Math.max(0, Math.min(100, progress.percent));
  const fillDeg = (fillPercent / 100) * 360;
  const speedText = isDownloading ? formatSpeed(progress.speedBytesPerSec) : "";

  const conicMask =
    fillPercent <= 0
      ? "conic-gradient(transparent 0deg, transparent 360deg)"
      : fillPercent >= 100
        ? "conic-gradient(#000 0deg, #000 360deg)"
        : `conic-gradient(#000 0deg, #000 ${fillDeg.toFixed(1)}deg, transparent ${(fillDeg + 1.5).toFixed(1)}deg)`;

  return (
    <div
      data-hd-case="true"
      onClick={(e) => e.stopPropagation()}
      className="hd-case-stage fixed z-[65]"
      style={{
        left: `${bounds.left}px`,
        top: `${bounds.top}px`,
        width: `${bounds.width}px`,
        height: `${bounds.height}px`,
      }}
    >
      <div
        className={`hd-case-body grid grid-cols-2 overflow-hidden rounded-[22px] border-[3px] shadow-[0_36px_80px_rgba(0,0,0,0.92)] ${theme.shellBorder} ${
          launching ? "hd-case-launching" : ""
        }`}
      >
        {/* ============================================================== */}
        {/* LEFT HALF: Molded Plastic Shell + Clips + Install Booklet      */}
        {/* ============================================================== */}
        <div
          className={`relative flex flex-col overflow-hidden p-5 shadow-[inset_-24px_0_36px_rgba(0,0,0,0.72),inset_2px_2px_2px_rgba(255,255,255,0.22)] ${theme.shellInner}`}
        >
          <div className="pointer-events-none absolute inset-3 rounded-xl border border-white/[0.09]" />
          <div className="pointer-events-none absolute left-1.5 top-20 h-9 w-1.5 rounded-full bg-white/18" />
          <div className="pointer-events-none absolute bottom-20 left-1.5 h-9 w-1.5 rounded-full bg-white/18" />
          <div className="pointer-events-none absolute inset-y-0 right-0 z-30 w-3 bg-gradient-to-l from-black/80 via-black/35 to-transparent" />
          <div
            className={`pointer-events-none absolute right-2 top-[22%] z-30 h-16 w-5 rounded-l-lg border shadow-[-4px_4px_12px_rgba(0,0,0,0.75)] ${theme.clipColor}`}
          />
          <div
            className={`pointer-events-none absolute bottom-[22%] right-2 z-30 h-16 w-5 rounded-l-lg border shadow-[-4px_4px_12px_rgba(0,0,0,0.75)] ${theme.clipColor}`}
          />

          <div className="relative z-10 flex h-full flex-col justify-between overflow-hidden rounded-xl border border-white/15 bg-gradient-to-b from-[#151b2b] via-[#0e1320] to-[#080b13] p-5 shadow-[0_14px_34px_rgba(0,0,0,0.85),-3px_0_0_rgba(255,255,255,0.14),-6px_0_0_rgba(255,255,255,0.06)] 2xl:p-6">
            <div className="case-live-glare pointer-events-none absolute inset-0 z-20" />

            <div className="hd-booklet-fade relative z-10 flex h-full flex-col justify-between">
              <div className="space-y-4">
                {/* Header */}
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white ring-1 ring-white/15">
                      <PlatformLogo platform={game.platform} className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">
                        Boîte en réserve
                      </p>
                      <p className="text-sm font-bold text-white">{theme.label}</p>
                    </div>
                  </div>

                  {/* Live Install Status Badge */}
                  <span
                    className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-bold ${
                      isInstalled
                        ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-200"
                        : isDownloading
                          ? "border-sky-400/40 bg-sky-500/20 text-sky-200"
                          : isPaused
                            ? "border-amber-400/40 bg-amber-500/20 text-amber-200"
                            : "border-white/12 bg-white/5 text-slate-300"
                    }`}
                  >
                    {isInstalled ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        Installé ✓
                      </>
                    ) : isDownloading ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                        {progress.status === "staging" ? "Finalisation" : "Téléchargement"}{" "}
                        {formatPercent(fillPercent)}
                      </>
                    ) : isPaused ? (
                      <>
                        <Archive className="h-3.5 w-3.5 text-amber-400" />
                        En pause • {formatPercent(fillPercent)}
                      </>
                    ) : (
                      <>
                        <Archive className="h-3.5 w-3.5 text-amber-400" />
                        Non installé
                      </>
                    )}
                  </span>
                </div>

                {/* Title + Mini Cover */}
                <div className="flex items-center gap-3.5">
                  {coverSrc && (
                    <img
                      src={coverSrc}
                      alt={game.name}
                      onError={() => {
                        if (coverIdx + 1 < candidates.length) setCoverIdx((i) => i + 1);
                      }}
                      className="h-24 w-16 shrink-0 rounded-lg object-cover shadow-lg ring-1 ring-white/20"
                    />
                  )}
                  <div className="min-w-0">
                    <h2 className="line-clamp-2 text-xl font-black leading-tight text-white 2xl:text-2xl">
                      {game.name}
                    </h2>
                    <p className="mt-1 text-[11px] font-bold uppercase tracking-wider text-sky-300/80">
                      Steam AppID #{game.appId}
                    </p>
                  </div>
                </div>

                {/* Playtime & Last Session */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                      <Clock className="h-3.5 w-3.5 text-indigo-400" />
                      Temps de jeu passé
                    </div>
                    <p className="mt-1 text-base font-extrabold text-white">
                      {formatPlaytime(game.playtimeMinutes)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                      <Calendar className="h-3.5 w-3.5 text-emerald-400" />
                      Dernière session
                    </div>
                    <p className="mt-1 truncate text-sm font-extrabold text-white">
                      {formatLastPlayed(game.lastPlayed)}
                    </p>
                  </div>
                </div>

                {/* Live Download Progress Panel */}
                <div className="rounded-xl border border-white/10 bg-black/40 p-4">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-300">
                      {isInstalled
                        ? "Disque gravé & prêt à jouer !"
                        : isDownloading
                          ? progress.status === "staging"
                            ? "Installation sur le disque..."
                            : "Téléchargement Steam en direct..."
                          : isPaused
                            ? "Téléchargement en pause sur Steam"
                            : installTriggered
                              ? "En attente de confirmation dans Steam..."
                              : "Disque vierge — prêt pour l'installation"}
                    </span>
                    <span
                      className={
                        isInstalled
                          ? "text-emerald-300"
                          : isDownloading
                            ? "text-sky-300"
                            : isPaused
                              ? "text-amber-300"
                              : "text-slate-400"
                      }
                    >
                      {formatPercent(fillPercent)}
                    </span>
                  </div>

                  <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full transition-all duration-700 ${
                        isInstalled
                          ? "bg-gradient-to-r from-emerald-500 to-teal-400"
                          : isPaused
                            ? "bg-gradient-to-r from-amber-500 to-orange-400"
                            : "bg-gradient-to-r from-sky-500 via-indigo-500 to-cyan-400"
                      }`}
                      style={{ width: `${fillPercent}%` }}
                    />
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span>
                      {progress.bytesTotal > 0
                        ? `${formatGigabytes(progress.bytesDownloaded)} / ${formatGigabytes(progress.bytesTotal)}`
                        : isInstalled
                          ? "Ton jeu apparaîtra aussi sur ton étagère principale."
                          : "Dès que Steam lance le téléchargement, le disque à droite se remplit en temps réel !"}
                    </span>
                    {speedText && (
                      <span className="shrink-0 font-bold text-sky-300">{speedText}</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Bottom Primary Action */}
              <div className="space-y-2.5 pt-3">
                {isInstalled ? (
                  <button
                    type="button"
                    autoFocus
                    data-gamepad-focusable="true"
                    disabled={launching}
                    onClick={onLaunchInstalled}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 px-4 py-3.5 text-sm font-black uppercase tracking-wider text-white shadow-xl shadow-emerald-600/35 transition hover:brightness-110 active:scale-[0.98]"
                  >
                    {launching ? (
                      <>
                        <Disc3 className="h-4 w-4 animate-spin" />
                        Lecture du disque...
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4 fill-current" />
                        Lancer le jeu
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    autoFocus
                    data-gamepad-focusable="true"
                    onClick={handleTriggerInstall}
                    className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-sm font-black uppercase tracking-wider text-white shadow-xl transition active:scale-[0.98] ${
                      isDownloading
                        ? "bg-gradient-to-r from-sky-600/80 to-indigo-600/80 shadow-sky-600/25 hover:brightness-110"
                        : "bg-gradient-to-r from-sky-500 to-indigo-600 shadow-sky-600/35 hover:brightness-110"
                    }`}
                  >
                    {isDownloading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Téléchargement en cours ({formatPercent(fillPercent)})
                      </>
                    ) : isPaused ? (
                      <>
                        <Download className="h-4 w-4" />
                        Reprendre sur Steam ({formatPercent(fillPercent)})
                      </>
                    ) : (
                      <>
                        <Download className="h-4 w-4" />
                        Installer sur Steam
                      </>
                    )}
                  </button>
                )}

                <div className="flex items-center justify-between border-t border-white/8 pt-2 text-[9px] font-bold tracking-[0.22em] text-slate-500">
                  <span>MONHUB STORAGE ARCHIVE</span>
                  <span>SYNCHRO STEAM LIVE</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ============================================================== */}
        {/* RIGHT HALF: Molded Disc Tray + LIVE FILLING OPTICAL BLU-RAY DISC */}
        {/* ============================================================== */}
        <div
          className={`relative flex flex-col items-center justify-center overflow-hidden p-5 shadow-[inset_24px_0_36px_rgba(0,0,0,0.72),inset_-2px_2px_2px_rgba(255,255,255,0.22)] ${theme.shellInner}`}
        >
          <div className="pointer-events-none absolute inset-y-0 left-0 z-30 w-4 bg-gradient-to-r from-black/85 via-black/35 to-transparent" />
          <div className="case-live-glare pointer-events-none absolute inset-0 z-20" />
          <div className="pointer-events-none absolute inset-3 rounded-xl border border-white/[0.09]" />

          <div className="pointer-events-none absolute top-5 flex items-center gap-1.5 opacity-60">
            <PlatformLogo platform={game.platform} className="h-4 w-4 text-white" />
            <span className="text-[10px] font-black uppercase tracking-[0.22em] text-white">
              {isInstalled ? theme.edition : "DISQUE EN ATTENTE D'INSTALLATION"}
            </span>
          </div>

          <div className="pointer-events-none absolute left-3 top-1/2 h-20 w-7 -translate-y-1/2 rounded-r-full border-y border-r border-white/10 bg-black/45 shadow-inner" />
          <div className="pointer-events-none absolute right-3 top-1/2 h-20 w-7 -translate-y-1/2 rounded-l-full border-y border-l border-white/10 bg-black/45 shadow-inner" />

          <div
            className="relative z-10 flex aspect-square w-[84%] items-center justify-center rounded-full border border-white/15 bg-black/55 transition-shadow duration-700"
            style={{
              boxShadow: launching
                ? `inset 0 12px 32px rgba(0,0,0,0.95), 0 0 75px 16px #22c55e99, 0 0 0 2px #22c55e`
                : isDownloading
                  ? `inset 0 12px 32px rgba(0,0,0,0.95), 0 0 44px 6px ${theme.discAccent}55`
                  : "inset 0 12px 32px rgba(0,0,0,0.95), 0 1px 0 rgba(255,255,255,0.16)",
            }}
          >
            {(isDownloading || isPaused || isInstalled) && fillPercent > 0 && (
              <div
                className="pointer-events-none absolute -inset-1 rounded-full transition-all duration-700"
                style={{
                  background: `conic-gradient(${
                    isInstalled ? "#22c55e" : isPaused ? "#f59e0b" : "#38bdf8"
                  } 0deg, ${isInstalled ? "#34d399" : isPaused ? "#fb923c" : "#818cf8"} ${fillDeg.toFixed(1)}deg, rgba(255,255,255,0.06) ${fillDeg.toFixed(1)}deg)`,
                  WebkitMaskImage:
                    "radial-gradient(closest-side, transparent 96%, black 97%, black 100%)",
                  maskImage:
                    "radial-gradient(closest-side, transparent 96%, black 97%, black 100%)",
                }}
              />
            )}

            <button
              type="button"
              data-gamepad-focusable="true"
              onClick={isInstalled ? onLaunchInstalled : handleTriggerInstall}
              title={
                isInstalled
                  ? `Cliquer sur le disque pour lancer ${game.name}`
                  : `Cliquer pour installer ${game.name} via Steam`
              }
              className={`group relative flex aspect-square w-[94%] cursor-pointer items-center justify-center overflow-hidden rounded-full shadow-[0_16px_42px_rgba(0,0,0,0.92),0_0_0_1px_rgba(255,255,255,0.2)] transition-transform duration-300 hover:scale-[1.03] ${
                launching ? "disc-launching" : ""
              }`}
            >
              {/* LAYER 1 — UNBURNED BLANK GHOST DISC */}
              <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#0d111a]">
                {coverSrc && (
                  <img
                    src={coverSrc}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-22 grayscale contrast-125"
                  />
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-900/55 via-slate-950/65 to-black/85" />
                <div className="disc-microgrooves pointer-events-none absolute inset-0 rounded-full opacity-80" />
                <div className="pointer-events-none absolute inset-0 rounded-full border-[4px] border-white/15" />

                {fillPercent < 100 && (
                  <div className="pointer-events-none absolute bottom-8 max-w-[74%] px-2 text-center">
                    <p className="line-clamp-2 text-xs font-black uppercase tracking-wide text-white/45">
                      {game.name}
                    </p>
                    <p className="mt-0.5 text-[8px] font-bold tracking-[0.22em] text-sky-300/60">
                      {isDownloading
                        ? `GRAVURE ${formatPercent(fillPercent)}`
                        : isPaused
                          ? `EN PAUSE • ${formatPercent(fillPercent)}`
                          : "DISQUE VIERGE • NON INSTALLÉ"}
                    </p>
                  </div>
                )}
              </div>

              {/* LAYER 2 — LIVE PROGRESSIVE COLOR & HOLOGRAPHIC FILL (0% -> 100% CLOCKWISE!) */}
              <div
                className="pointer-events-none absolute inset-0 overflow-hidden rounded-full transition-all duration-700"
                style={{
                  WebkitMaskImage: conicMask,
                  maskImage: conicMask,
                }}
              >
                {coverSrc ? (
                  <img
                    src={coverSrc}
                    alt={game.name}
                    className="h-full w-full scale-105 object-cover"
                  />
                ) : (
                  <div
                    className="h-full w-full"
                    style={{
                      background: `radial-gradient(circle at 35% 30%, ${theme.discAccent}99, #0f172a 75%)`,
                    }}
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/80" />
                <div className="disc-microgrooves absolute inset-0 rounded-full" />
                <div className="disc-holo absolute inset-0 rounded-full" />
                <div className="disc-specular-streak absolute inset-0 rounded-full" />
                <div className="absolute inset-0 rounded-full border-[4px] border-white/35 shadow-[inset_0_0_16px_rgba(255,255,255,0.5)]" />

                <div className="absolute left-1/2 top-6 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/15 bg-black/72 px-3 py-1 shadow-md">
                  <PlatformLogo platform={game.platform} className="h-3.5 w-3.5 text-white" />
                  <span className="text-[9px] font-black uppercase tracking-[0.18em] text-white">
                    {theme.label}
                  </span>
                </div>

                <div className="absolute bottom-7 left-1/2 w-[74%] -translate-x-1/2 px-2 text-center">
                  <p className="line-clamp-2 text-xs font-black uppercase tracking-wide text-white drop-shadow-[0_2px_4px_rgba(0,0,0,1)]">
                    {game.name}
                  </p>
                  <p className="mt-0.5 text-[8px] font-bold tracking-[0.22em] text-white/75">
                    BLU-RAY PC • MONHUB COLLECTOR
                  </p>
                </div>
              </div>

              {/* LAYER 3 — GLOWING LASER-WRITE BEAM WHILE DOWNLOADING */}
              {isDownloading && fillPercent > 0 && fillPercent < 100 && (
                <div
                  className="pointer-events-none absolute inset-0 transition-transform duration-700"
                  style={{ transform: `rotate(${fillDeg.toFixed(1)}deg)` }}
                >
                  <div className="mx-auto h-1/2 w-[3px] rounded-full bg-gradient-to-t from-cyan-400 via-sky-300 to-white shadow-[0_0_18px_4px_rgba(56,189,248,0.95)]" />
                </div>
              )}

              {/* Metallic Mirror Clamping Ring + Molded Center Rosette Hub */}
              <div className="pointer-events-none absolute z-10 flex h-[32%] w-[32%] items-center justify-center rounded-full border-2 border-white/40 bg-gradient-to-br from-white/40 via-slate-300/20 to-black/55 shadow-[inset_0_0_16px_rgba(255,255,255,0.5)]">
                <div className="flex h-[74%] w-[74%] items-center justify-center rounded-full border border-white/30 bg-gradient-to-tr from-slate-900/90 via-slate-700/70 to-slate-950/90 shadow-inner">
                  <div className="relative flex h-[66%] w-[66%] items-center justify-center rounded-full border border-white/25 bg-gradient-to-b from-zinc-600 via-zinc-800 to-zinc-950 shadow-[inset_0_2px_4px_rgba(255,255,255,0.35),0_4px_10px_rgba(0,0,0,0.95)]">
                    {isDownloading || isPaused ? (
                      <span
                        className={`text-[10px] font-black ${
                          isPaused ? "text-amber-300" : "text-sky-300"
                        }`}
                      >
                        {Math.floor(fillPercent)}%
                      </span>
                    ) : (
                      <div className="h-[38%] w-[38%] rounded-full border border-white/20 bg-black/85 shadow-inner" />
                    )}
                    <span className="absolute -top-0.5 h-2.5 w-1 rounded-full bg-white/40" />
                    <span className="absolute -bottom-0.5 h-2.5 w-1 rounded-full bg-white/40" />
                    <span className="absolute -left-0.5 h-1 w-2.5 rounded-full bg-white/40" />
                    <span className="absolute -right-0.5 h-1 w-2.5 rounded-full bg-white/40" />
                  </div>
                </div>
              </div>
            </button>
          </div>

          <div className="pointer-events-none absolute bottom-5 z-10 flex items-center gap-1.5 text-xs font-semibold text-white/80">
            <Sparkles className="h-3.5 w-3.5 text-sky-300" />
            <span>
              {isInstalled
                ? "Disque prêt (100 %) — Clique sur le disque pour lancer !"
                : isDownloading
                  ? `Gravure du disque en direct : ${formatPercent(fillPercent)}${speedText ? ` • ${speedText}` : ""}`
                  : isPaused
                    ? `Téléchargement en pause (${formatPercent(fillPercent)}) — Relance dans Steam`
                    : "Clique sur Installer pour graver le disque via Steam"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

type UnifiedCaseStage =
  | "zoomed"
  | "open"
  | "open-hd"
  | "closing-door"
  | "returning"
  | "launching";

export function UninstalledGamesShelf({
  games,
  searchQuery,
  sortMode,
  viewMode,
  boxSize = "normal",
  onInstallGame,
  onNameResolved,
  onInstallCompleted,
}: {
  games: UninstalledGame[];
  searchQuery: string;
  sortMode: "az" | "za" | "playtime";
  viewMode: "shelf" | "grid";
  boxSize?: BoxSizePreset;
  onInstallGame: (game: UninstalledGame) => void;
  onNameResolved: (appId: string, name: string) => void;
  onInstallCompleted?: () => void;
}) {
  const [visibleLimit, setVisibleLimit] = useState(80);
  const [boxesPerRow, setBoxesPerRow] = useState(16);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Unified 3D Shelf Fly-Out + Hinged Cover Open + 1:1 Hi-DPI Hero Swap + Spine Return!
  const [activeCase, setActiveCase] = useState<{
    game: UninstalledGame;
    rowIdx: number;
    stage: UnifiedCaseStage;
    dx: number;
    dy: number;
    zoomScale: number;
    halfZoomW: number;
  } | null>(null);
  const [hdBounds, setHdBounds] = useState<OpenCaseBounds | null>(null);
  const [launchCurtainVisible, setLaunchCurtainVisible] = useState(false);
  const [fillByAppId, setFillByAppId] = useState<Record<string, number>>({});
  const caseTimersRef = useRef<number[]>([]);

  const handleProgressChange = useCallback((appId: string, percent: number) => {
    setFillByAppId((prev) => (prev[appId] === percent ? prev : { ...prev, [appId]: percent }));
  }, []);

  const clearCaseTimers = useCallback(() => {
    for (const id of caseTimersRef.current) {
      window.clearTimeout(id);
    }
    caseTimersRef.current = [];
  }, []);

  const resetHdCaseTilt = useCallback(() => {
    const hdEl = document.querySelector<HTMLElement>('[data-hd-case="true"]');
    if (hdEl) {
      hdEl.style.setProperty("--hd-rx", "0deg");
      hdEl.style.setProperty("--hd-ry", "0deg");
      hdEl.style.setProperty("--mx", "0");
      hdEl.style.setProperty("--my", "0");
    }
  }, []);

  const openCaseFromShelfElement = useCallback(
    (game: UninstalledGame, rowIdx: number, el?: HTMLElement | null) => {
      if (activeCase && activeCase.stage !== "returning") return;
      clearCaseTimers();
      setLaunchCurtainVisible(false);
      setHdBounds(null);

      // Immediately pre-check Steam install progress so even the opening swing shows live fill if active!
      api
        .getSteamInstallProgress(game.appId)
        .then((res) => {
          const pct = res.status === "installed" ? 100 : Math.max(0, Math.min(100, res.percent));
          handleProgressChange(game.appId, pct);
        })
        .catch(() => {});

      const slotEl =
        el ||
        document.querySelector<HTMLElement>(`[data-uninstalled-box-id="${CSS.escape(game.id)}"]`);
      const boxEl = slotEl?.querySelector<HTMLElement>(".box-3d");
      const mainEl = slotEl?.closest("main") as HTMLElement | null;

      const slotRect = slotEl?.getBoundingClientRect();
      const mainRect = mainEl?.getBoundingClientRect() || {
        left: 0,
        top: 48,
        width: window.innerWidth,
        height: window.innerHeight - 92,
      };
      const boxW = boxEl?.offsetWidth || 224;
      const boxH = boxEl?.offsetHeight || 318;

      const targetCenterX = mainRect.left + mainRect.width / 2;
      const targetCenterY = mainRect.top + mainRect.height / 2;

      // Exact steady-state expanded slot center so clicking mid-expansion or via keyboard never drifts!
      const rootStyle = window.getComputedStyle(document.documentElement);
      const baseBoxD = parseFloat(rootStyle.getPropertyValue("--base-box-d")) || 44;
      const boxScale = parseFloat(rootStyle.getPropertyValue("--box-scale")) || 1;
      const boxD = baseBoxD * boxScale;
      const expandedSlotW = boxW + 40;
      let slotCenterX = slotRect ? slotRect.left + expandedSlotW / 2 : targetCenterX;
      const rowEl = slotEl?.parentElement;
      if (slotEl && rowEl && rowEl.classList.contains("shelf-perspective")) {
        const rowRect = rowEl.getBoundingClientRect();
        const rowStyle = window.getComputedStyle(rowEl);
        const padLeft = parseFloat(rowStyle.paddingLeft) || 24;
        const colGap = parseFloat(rowStyle.columnGap) || 2;
        const slotIndex = Array.prototype.indexOf.call(rowEl.children, slotEl);
        if (slotIndex >= 0) {
          const collapsedSlotW = boxD + 3;
          const steadyLeft =
            rowRect.left + padLeft - rowEl.scrollLeft + slotIndex * (collapsedSlotW + colGap);
          slotCenterX = steadyLeft + expandedSlotW / 2;
        }
      }
      const slotCenterY = slotRect ? slotRect.bottom - boxH / 2 : targetCenterY;

      const dx = Math.round(targetCenterX - slotCenterX);
      const dy = Math.round(targetCenterY - slotCenterY);
      const targetH = Math.min(mainRect.height * 0.68, 780);
      const maxHeightScale = targetH / boxH;
      const maxWidthScale = Math.max(0.85, (mainRect.width - 72) / (boxW * 2.06));
      const zoomScale = Number(
        Math.max(1.0, Math.min(2.4, maxHeightScale, maxWidthScale)).toFixed(3)
      );
      const halfZoomW = Math.round((boxW * zoomScale) / 2);

      setActiveCase({ game, rowIdx, stage: "zoomed", dx, dy, zoomScale, halfZoomW });

      const tOpen = window.setTimeout(() => {
        setActiveCase((prev) =>
          prev && prev.game.id === game.id ? { ...prev, stage: "open" } : prev
        );
      }, 360);

      const tSwapHD = window.setTimeout(() => {
        const leftHalf = document.querySelector<HTMLElement>('[data-open-left-half="true"]');
        const rightHalf = document.querySelector<HTMLElement>('[data-open-right-half="true"]');
        if (leftHalf && rightHalf) {
          const lr = leftHalf.getBoundingClientRect();
          const rr = rightHalf.getBoundingClientRect();
          const top = Math.min(lr.top, rr.top);
          const bottom = Math.max(lr.bottom, rr.bottom);
          const left = lr.left;
          const width = rr.right - lr.left;
          const height = bottom - top;
          if (width > 300 && height > 200) {
            setHdBounds({ left, top, width, height });
            setActiveCase((prev) =>
              prev && prev.game.id === game.id ? { ...prev, stage: "open-hd" } : prev
            );
          }
        }
      }, 1110);

      caseTimersRef.current.push(tOpen, tSwapHD);
    },
    [activeCase, clearCaseTimers, handleProgressChange]
  );

  const openCaseFromGrid = useCallback(
    (game: UninstalledGame) => {
      if (activeCase) return;
      clearCaseTimers();
      setLaunchCurtainVisible(false);
      const mainEl = containerRef.current?.closest("main") as HTMLElement | null;
      const mainRect = mainEl?.getBoundingClientRect() || {
        left: 0,
        top: 48,
        width: window.innerWidth,
        height: window.innerHeight - 92,
      };
      const targetH = Math.min(mainRect.height * 0.68, 780);
      const singleW = Math.round(targetH * (224 / 318));
      const maxDoubleW = Math.max(360, mainRect.width - 72);
      const width = Math.min(singleW * 2, maxDoubleW);
      const height = Math.round((width / 2) * (318 / 224));
      const left = Math.round(mainRect.left + (mainRect.width - width) / 2);
      const top = Math.round(mainRect.top + (mainRect.height - height) / 2);
      setHdBounds({ left, top, width, height });
      setActiveCase({
        game,
        rowIdx: -1,
        stage: "open-hd",
        dx: 0,
        dy: 0,
        zoomScale: 1,
        halfZoomW: 0,
      });
    },
    [activeCase, clearCaseTimers]
  );

  const closeActiveCase = useCallback(() => {
    if (
      !activeCase ||
      activeCase.stage === "closing-door" ||
      activeCase.stage === "returning" ||
      activeCase.stage === "launching"
    ) {
      return;
    }
    clearCaseTimers();
    const focused = document.activeElement as HTMLElement | null;
    if (focused && typeof focused.blur === "function") focused.blur();
    const wasHD = activeCase.stage === "open-hd";
    const fromGrid = activeCase.rowIdx === -1;
    resetHdCaseTilt();

    if (fromGrid) {
      setHdBounds(null);
      setActiveCase(null);
      return;
    }

    const startShuttingDoor = () => {
      setHdBounds(null);
      setActiveCase((prev) => (prev ? { ...prev, stage: "closing-door" } : null));

      const tReturn = window.setTimeout(() => {
        setActiveCase((prev) => (prev ? { ...prev, stage: "returning" } : null));
      }, 320);

      const tDone = window.setTimeout(() => {
        setActiveCase(null);
      }, 810);

      caseTimersRef.current.push(tReturn, tDone);
    };

    if (wasHD) {
      const tLevel = window.setTimeout(startShuttingDoor, 110);
      caseTimersRef.current.push(tLevel);
    } else {
      startShuttingDoor();
    }
  }, [activeCase, clearCaseTimers, resetHdCaseTilt]);

  const launchFromActiveCase = useCallback(() => {
    if (!activeCase || activeCase.stage === "launching") return;
    clearCaseTimers();
    const targetAppId = activeCase.game.appId;
    resetHdCaseTilt();

    setActiveCase((prev) => (prev ? { ...prev, stage: "launching" } : null));

    const tFade = window.setTimeout(() => setLaunchCurtainVisible(true), 520);
    const tLaunch = window.setTimeout(() => {
      api.launchGame(`steam://rungameid/${targetAppId}`, "uri").catch(() => {});
    }, 1260);
    const tClose = window.setTimeout(() => {
      setLaunchCurtainVisible(false);
      setHdBounds(null);
      setActiveCase(null);
    }, 1950);
    caseTimersRef.current.push(tFade, tLaunch, tClose);
  }, [activeCase, clearCaseTimers, resetHdCaseTilt]);

  // Escape key & live mouse-tracking 3D tilt on the unified 1:1 HD opened box (0 React re-renders!)
  useEffect(() => {
    if (!activeCase) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeActiveCase();
      }
    };
    window.addEventListener("keydown", onKey);

    if (activeCase.stage !== "open-hd") {
      return () => window.removeEventListener("keydown", onKey);
    }

    const onMove = (e: MouseEvent) => {
      const hdEl = document.querySelector<HTMLElement>('[data-hd-case="true"]');
      if (!hdEl) return;
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      hdEl.style.setProperty("--hd-ry", `${(nx * 5.0).toFixed(2)}deg`);
      hdEl.style.setProperty("--hd-rx", `${(-ny * 4.0).toFixed(2)}deg`);
      hdEl.style.setProperty("--mx", nx.toFixed(3));
      hdEl.style.setProperty("--my", ny.toFixed(3));
      hdEl.style.setProperty("--glare-x", `${Math.round((e.clientX / window.innerWidth) * 100)}%`);
      hdEl.style.setProperty("--glare-y", `${Math.round((e.clientY / window.innerHeight) * 100)}%`);
    };

    window.addEventListener("mousemove", onMove);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousemove", onMove);
    };
  }, [activeCase, closeActiveCase]);

  useEffect(() => () => clearCaseTimers(), [clearCaseTimers]);

  // Lazily resolve real Steam names when viewing the Non installés category
  useEffect(() => {
    let cancelled = false;
    const unresolved = games.filter((g) => !g.nameResolved).slice(0, 80);
    if (unresolved.length === 0) return;

    (async () => {
      const BATCH = 4;
      for (let i = 0; i < unresolved.length; i += BATCH) {
        if (cancelled) break;
        const slice = unresolved.slice(i, i + BATCH);
        await Promise.all(
          slice.map(async (item) => {
            try {
              const name = await api.resolveSteamAppName(item.appId);
              if (!cancelled && name) {
                onNameResolved(item.appId, name);
              }
            } catch {
              // ignore transient network errors
            }
          })
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [games.length]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = games.filter(
      (g) => !q || g.name.toLowerCase().includes(q) || g.appId.includes(q)
    );
    return [...list].sort((a, b) => {
      if (sortMode === "za") {
        return b.name.toLowerCase().localeCompare(a.name.toLowerCase());
      }
      if (sortMode === "playtime") {
        const diff = (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0);
        return diff !== 0 ? diff : a.name.toLowerCase().localeCompare(b.name.toLowerCase());
      }
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
  }, [games, searchQuery, sortMode]);

  // Compute exact number of boxes that fit cleanly on a single non-wrapping shelf
  // (including space for 1 hovered expanded box) so hovering NEVER wraps or shifts rows below.
  const hasVisibleShelf = filtered.length > 0;
  useEffect(() => {
    if (!hasVisibleShelf) return;
    const el = containerRef.current;
    if (!el) return;
    const recalc = () => {
      const w = el.clientWidth;
      if (w <= 0) return;
      const vw = window.innerWidth;
      const scale = boxSize === "compact" ? 0.84 : boxSize === "large" ? 1.14 : 1;
      const boxW = (vw >= 1900 ? 268 : vw >= 1500 ? 224 : 184) * scale;
      const boxD = (vw >= 1900 ? 52 : vw >= 1500 ? 44 : 36) * scale;
      const spineStep = boxD + 5; // box-d + 3px slot + 2px gap
      const hoveredWidth = boxW + 44; // box-w + 40px + safety margin
      const usable = Math.max(0, w - 56 - hoveredWidth);
      const count = Math.max(3, Math.min(28, Math.floor(usable / spineStep) + 1));
      setBoxesPerRow(count);
    };
    recalc();
    const ro = new ResizeObserver(recalc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasVisibleShelf, viewMode, boxSize]);

  const displayed = useMemo(() => filtered.slice(0, visibleLimit), [filtered, visibleLimit]);

  // Split into independent single-row shelves sized to the screen width so hovering a box
  // NEVER wraps, clips, or reflows ANY shelves below -> zero lag!
  const shelfRows = useMemo(() => {
    const rows: UninstalledGame[][] = [];
    for (let i = 0; i < displayed.length; i += boxesPerRow) {
      rows.push(displayed.slice(i, i + boxesPerRow));
    }
    return rows;
  }, [displayed, boxesPerRow]);

  if (filtered.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-10 text-center">
        <Archive className="mb-3 h-10 w-10 text-slate-600" />
        <p className="text-base font-semibold text-slate-200">Aucun jeu non installé trouvé</p>
        <p className="mt-1 text-xs text-slate-400">
          Les jeux Steam de ta bibliothèque non installés sur ce PC apparaîtront ici.
        </p>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="flex flex-col gap-6 pb-12">
      {viewMode === "shelf" ? (
        <div className="space-y-7 pt-1">
          {shelfRows.map((rowGames, rowIdx) => {
            return (
              <section
                key={rowIdx}
                className="shelf-cabinet relative rounded-2xl border border-white/10"
              >
                <div className="shelf-led-bar pointer-events-none absolute inset-x-10 top-0 h-[2px] rounded-full opacity-75" />
                <div className="pointer-events-none absolute inset-x-0 top-0 h-20 rounded-t-2xl bg-gradient-to-b from-white/[0.05] to-transparent" />

                {/* Single non-wrapping row per shelf sized to fit +1 hovered box -> hovering NEVER shifts rows below AND 3D fly-out rises freely above z-40! */}
                <div className="shelf-perspective flex flex-nowrap items-end gap-x-[2px] px-6 pb-0 pt-7">
                  {rowGames.map((game) => {
                    const coverPreview = getUninstalledCoverCandidates(game)[0];
                    const isThisCase = activeCase?.game.id === game.id;
                    const caseStage = isThisCase ? activeCase.stage : undefined;
                    const isSwappedToHD =
                      isThisCase && (caseStage === "open-hd" || caseStage === "launching");
                    const isDoorOpen =
                      caseStage === "open" || caseStage === "open-hd" || caseStage === "launching";
                    const isDoorClosing =
                      caseStage === "closing-door" || caseStage === "returning";

                    let boxInlineTransform: string | undefined;
                    if (isThisCase && activeCase) {
                      const { dx, dy, zoomScale, halfZoomW } = activeCase;
                      if (caseStage === "zoomed") {
                        boxInlineTransform = `translate3d(${dx}px, ${dy}px, 50px) scale(${zoomScale}) rotateX(0deg) rotateY(10deg)`;
                      } else if (
                        caseStage === "open" ||
                        caseStage === "open-hd" ||
                        caseStage === "launching"
                      ) {
                        boxInlineTransform = `translate3d(${dx + halfZoomW}px, ${dy}px, 60px) scale(${zoomScale}) rotateX(0deg) rotateY(0deg)`;
                      } else if (caseStage === "closing-door") {
                        boxInlineTransform = `translate3d(${dx}px, ${dy}px, 50px) scale(${zoomScale}) rotateX(0deg) rotateY(0deg)`;
                      }
                    }

                    const slotPerspectiveOrigin =
                      isThisCase && activeCase && caseStage !== "returning"
                        ? `calc(50% + ${activeCase.dx}px) calc(50% + ${activeCase.dy}px)`
                        : undefined;

                    return (
                      <div
                        key={game.id}
                        tabIndex={0}
                        role="button"
                        data-gamepad-focusable="true"
                        data-uninstalled-box-id={game.id}
                        data-case-stage={caseStage === "open-hd" ? "open" : caseStage}
                        style={
                          slotPerspectiveOrigin
                            ? { perspectiveOrigin: slotPerspectiveOrigin }
                            : undefined
                        }
                        onMouseMove={(e) => {
                          if (activeCase) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
                          const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
                          e.currentTarget.style.setProperty("--ry", `${(14 + nx * 12).toFixed(1)}deg`);
                          e.currentTarget.style.setProperty("--rx", `${(2 - ny * 8).toFixed(1)}deg`);
                          e.currentTarget.style.setProperty(
                            "--gx",
                            `${Math.round(((e.clientX - rect.left) / rect.width) * 100)}%`
                          );
                          e.currentTarget.style.setProperty(
                            "--gy",
                            `${Math.round(((e.clientY - rect.top) / rect.height) * 100)}%`
                          );
                        }}
                        onMouseLeave={(e) => {
                          if (activeCase) return;
                          e.currentTarget.style.setProperty("--ry", "14deg");
                          e.currentTarget.style.setProperty("--rx", "2deg");
                          e.currentTarget.style.setProperty("--gx", "24%");
                          e.currentTarget.style.setProperty("--gy", "20%");
                        }}
                        onClick={(e) => {
                          if (!activeCase) openCaseFromShelfElement(game, rowIdx, e.currentTarget);
                        }}
                        onKeyDown={(e) => {
                          if (!activeCase && (e.key === "Enter" || e.key === " ")) {
                            e.preventDefault();
                            openCaseFromShelfElement(game, rowIdx, e.currentTarget);
                          }
                        }}
                        className={`box-slot cursor-pointer ${
                          isSwappedToHD ? "pointer-events-none opacity-0" : ""
                        }`}
                      >
                        <div
                          className="box-3d"
                          style={boxInlineTransform ? { transform: boxInlineTransform } : undefined}
                        >
                          {/* Spine */}
                          <div className="box-face box-spine relative flex flex-col overflow-hidden rounded-[2px] border border-[#3c6084]/60 bg-[#152232] shadow-[inset_3px_0_5px_rgba(255,255,255,0.22),inset_-3px_0_8px_rgba(0,0,0,0.85)]">
                            <div className="h-[4px] w-full shrink-0 bg-[#152232] opacity-90" />
                            <div className="relative mx-[1.5px] mb-[3px] flex flex-1 flex-col overflow-hidden rounded-[1px] bg-[#11151f]">
                              {coverPreview && (
                                <img
                                  src={coverPreview}
                                  alt=""
                                  aria-hidden="true"
                                  loading="lazy"
                                  className="pointer-events-none absolute inset-0 h-full w-full scale-150 object-cover opacity-25 grayscale blur-[2px]"
                                />
                              )}
                              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/25 via-black/50 to-black/85" />
                              <div className="relative z-10 flex h-12 shrink-0 flex-col items-center justify-center gap-0.5 border-b border-black/30 bg-gradient-to-b from-[#233952] to-[#162333] px-0.5 text-sky-100 2xl:h-14">
                                <PlatformLogo platform={game.platform} className="h-4 w-4" />
                                <span className="text-[6.5px] font-black tracking-widest">
                                  STEAM
                                </span>
                              </div>
                              <div className="relative z-10 flex flex-1 items-center justify-center overflow-hidden px-1 py-3">
                                <span className="spine-title max-h-full truncate text-xs font-extrabold tracking-wide text-slate-200 drop-shadow-[0_1px_3px_rgba(0,0,0,1)] 2xl:text-sm">
                                  {game.name}
                                </span>
                              </div>
                              <div className="relative z-10 flex h-7 shrink-0 items-center justify-center border-t border-white/10 bg-black/60">
                                <Download className="h-2.5 w-2.5 text-sky-300/75" />
                              </div>
                            </div>
                          </div>

                          {/* Hinged Front Cover Door (same 3D open/close hinge as installed games!) */}
                          <div
                            className={`box-front-hinge ${
                              isDoorOpen
                                ? "box-front-hinge-open"
                                : isDoorClosing
                                  ? "box-front-hinge-closing"
                                  : ""
                            }`}
                          >
                            <div className="box-face box-front polycarbonate-shell flex flex-col overflow-hidden rounded-r-[11px] rounded-l-[2px] border-[1.5px] border-[#3c6084]/60 bg-[#152232]">
                              <div className="relative flex h-full w-full flex-col pb-[6px] pl-[2px] pr-[6px] pt-[6px]">
                                <div className="relative flex h-full w-full flex-col overflow-hidden rounded-r-[7px] rounded-l-[1px] bg-[#0b0e15] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]">
                                  <div className="relative z-10 flex h-7 shrink-0 items-center justify-between border-b border-white/15 bg-gradient-to-r from-[#171a21] via-[#1b2838] to-[#171a21] px-2.5 text-white">
                                    <span className="flex items-center gap-1.5 text-[10px] font-black tracking-wider">
                                      <PlatformLogo platform={game.platform} className="h-3.5 w-3.5" />
                                      <span>STEAM</span>
                                    </span>
                                    <span className="rounded bg-sky-500/25 px-1.5 py-[1px] text-[7px] font-bold text-sky-200">
                                      NON INSTALLÉ
                                    </span>
                                  </div>
                                  <div className="relative flex-1 overflow-hidden bg-gradient-to-br from-[#1b2838] via-[#121923] to-[#0a0e14]">
                                    <UninstalledCover game={game} />
                                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/65 to-transparent px-3 pb-2.5 pt-10">
                                      <p className="line-clamp-2 text-xs font-extrabold leading-tight text-white drop-shadow 2xl:text-sm">
                                        {game.name}
                                      </p>
                                      {game.playtimeMinutes ? (
                                        <p className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-sky-300">
                                          <Clock className="h-2.5 w-2.5" />
                                          {formatPlaytime(game.playtimeMinutes)}
                                        </p>
                                      ) : null}
                                    </div>
                                    <div className="plastic-gloss pointer-events-none absolute inset-0" />
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Physical Inside-Left Plastic Shell during 3D opening/closing swing */}
                            {isThisCase && <GameCaseBookletShell game={toGameEntryShim(game)} />}
                          </div>

                          {/* Physical Inside-Right Disc Tray during 3D opening/closing swing */}
                          {isThisCase && (
                            <UninstalledDiscTray
                              game={game}
                              coverSrc={coverPreview}
                              isOpen={isDoorOpen}
                              fillPercent={fillByAppId[game.appId] ?? 0}
                            />
                          )}

                          {/* Edges */}
                          <div className="box-face box-top rounded-r-[6px] border border-white/20 bg-[#152232]" />
                          <div className="box-face box-bottom rounded-r-[6px] border border-white/10 bg-[#152232]" />
                          <div className="box-face box-back rounded-l-[10px] border border-white/10 bg-[#152232]" />
                          <div className="box-face box-right flex flex-col items-center justify-center rounded-[2px] border border-white/20 bg-[#152232]">
                            <div className="h-12 w-2 rounded-full border border-white/15 bg-black/50" />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="shelf-wood-plank relative flex h-8 w-full items-center justify-between rounded-b-2xl border-t border-white/15 px-5">
                  <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-300">
                    Étagère réserve #{rowIdx + 1} • {rowGames.length} boîtes
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Clique sur une boîte pour l&apos;ouvrir en 3D et installer via Steam
                  </span>
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        /* Fast Grid Mode */
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
          {displayed.map((game) => (
            <div
              key={game.id}
              tabIndex={0}
              role="button"
              data-gamepad-focusable="true"
              onClick={() => openCaseFromGrid(game)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openCaseFromGrid(game);
                }
              }}
              className="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#131826] transition-all duration-200 hover:-translate-y-1 hover:border-sky-400/50 hover:shadow-xl hover:shadow-sky-950/40"
            >
              <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#0e1420]">
                <UninstalledCover game={game} />
                <div className="absolute left-2 top-2 flex items-center gap-1 rounded-lg bg-black/75 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                  <PlatformLogo platform={game.platform} className="h-3 w-3" />
                  Steam
                </div>
                {game.playtimeMinutes ? (
                  <span className="absolute right-2 top-2 flex items-center gap-1 rounded-lg bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200">
                    <Clock className="h-2.5 w-2.5 text-indigo-400" />
                    {formatPlaytime(game.playtimeMinutes)}
                  </span>
                ) : null}
                <div className="pointer-events-none absolute inset-0 flex items-end bg-gradient-to-t from-black/95 via-black/35 to-transparent p-3 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                  <span className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-500 py-2 text-xs font-bold text-white shadow-lg shadow-sky-500/30">
                    <Download className="h-3.5 w-3.5" />
                    Ouvrir la boîte
                  </span>
                </div>
              </div>
              <div className="px-3 py-2.5">
                <p className="truncate text-xs font-semibold text-slate-100" title={game.name}>
                  {game.name}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {filtered.length > visibleLimit && (
        <div className="flex justify-center pt-2">
          <button
            onClick={() => setVisibleLimit((n) => n + 64)}
            className="rounded-xl border border-white/12 bg-[#121622] px-5 py-2.5 text-xs font-bold text-slate-200 transition hover:bg-white/10 hover:text-white"
          >
            Afficher plus ({filtered.length - visibleLimit} jeux restants)
          </button>
        </div>
      )}

      {/* Studio Backdrop & Seamless 1:1 Hi-DPI Hero-Swap Opened Box with Live Filling Optical Disc */}
      {activeCase && (
        <div
          data-gamepad-modal={activeCase.stage !== "returning" ? "true" : undefined}
        >
          <div
            onClick={closeActiveCase}
            className={`fixed inset-0 z-40 transition-opacity duration-350 ${
              activeCase.stage === "zoomed" ||
              activeCase.stage === "open" ||
              activeCase.stage === "open-hd" ||
              activeCase.stage === "launching"
                ? "opacity-100"
                : "pointer-events-none opacity-0"
            }`}
            style={{
              background: `radial-gradient(circle at 50% 48%, ${
                (CASE_INTERIOR_THEME[activeCase.game.platform] || CASE_INTERIOR_THEME.steam)
                  .discAccent
              }28 0%, rgba(5, 7, 13, 0.88) 44%, rgba(2, 4, 9, 0.96) 100%)`,
            }}
          />

          <button
            type="button"
            onClick={closeActiveCase}
            title="Fermer la boîte (Échap / B)"
            className={`fixed right-6 top-16 z-[70] flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0c101b]/90 px-3.5 py-2 text-xs font-semibold text-slate-200 transition duration-200 hover:bg-white/15 hover:text-white ${
              activeCase.stage === "open" || activeCase.stage === "open-hd"
                ? "opacity-100"
                : "pointer-events-none opacity-0"
            }`}
          >
            <X className="h-4 w-4" />
            <span>Refermer</span>
          </button>

          {hdBounds && (activeCase.stage === "open-hd" || activeCase.stage === "launching") && (
            <UninstalledCaseOpenHD
              game={activeCase.game}
              bounds={hdBounds}
              launching={activeCase.stage === "launching"}
              initialFillPercent={fillByAppId[activeCase.game.appId] ?? 0}
              onInstallGame={onInstallGame}
              onLaunchInstalled={launchFromActiveCase}
              onInstallCompleted={onInstallCompleted}
              onProgressChange={handleProgressChange}
            />
          )}

          <GameLaunchCurtain
            game={toGameEntryShim(activeCase.game)}
            visible={launchCurtainVisible}
          />
        </div>
      )}
    </div>
  );
}
