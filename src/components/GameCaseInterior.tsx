import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Clock,
  Disc3,
  EyeOff,
  FolderOpen,
  Gamepad2,
  HardDrive,
  Layers,
  Play,
  Sparkles,
  Trash2,
  Wrench,
} from "lucide-react";
import { api } from "../api";
import { PlatformLogo } from "./PlatformLogos";
import type { GameEntry, ModGameProfile, PlatformType } from "../types";

export const CASE_INTERIOR_THEME: Record<
  PlatformType,
  {
    label: string;
    edition: string;
    shellInner: string;
    shellBorder: string;
    discAccent: string;
    clipColor: string;
  }
> = {
  steam: {
    label: "Steam",
    edition: "STEAM PC EDITION",
    shellInner: "bg-gradient-to-br from-[#17283d] via-[#0f1a29] to-[#090f18]",
    shellBorder: "border-[#4b7db3]/75",
    discAccent: "#38bdf8",
    clipColor: "bg-gradient-to-r from-[#2c4769] to-[#1b2e47] border-[#6196cc]/55",
  },
  xbox: {
    label: "Xbox",
    edition: "XBOX SERIES X • PC",
    shellInner: "bg-gradient-to-br from-[#117611] via-[#0b520b] to-[#063106]",
    shellBorder: "border-[#45d945]/80",
    discAccent: "#22c55e",
    clipColor: "bg-gradient-to-r from-[#1c991c] to-[#106610] border-[#6ee76e]/55",
  },
  epic: {
    label: "Epic Games",
    edition: "EPIC GAMES EDITION",
    shellInner: "bg-gradient-to-br from-[#24242b] via-[#15151a] to-[#0a0a0d]",
    shellBorder: "border-zinc-400/55",
    discAccent: "#e4e4e7",
    clipColor: "bg-gradient-to-r from-[#3b3b44] to-[#232329] border-zinc-400/45",
  },
  ubisoft: {
    label: "Ubisoft",
    edition: "UBISOFT CONNECT",
    shellInner: "bg-gradient-to-br from-[#103d94] via-[#08255c] to-[#051638]",
    shellBorder: "border-[#5494ff]/70",
    discAccent: "#60a5fa",
    clipColor: "bg-gradient-to-r from-[#1b50b5] to-[#0e3278] border-blue-400/50",
  },
  battlenet: {
    label: "Battle.net",
    edition: "BATTLE.NET EDITION",
    shellInner: "bg-gradient-to-br from-[#0e3e73] via-[#082647] to-[#05172b]",
    shellBorder: "border-[#4cc3ff]/65",
    discAccent: "#38bdf8",
    clipColor: "bg-gradient-to-r from-[#175796] to-[#0d3763] border-sky-400/45",
  },
  windows: {
    label: "Windows",
    edition: "WINDOWS EDITION",
    shellInner: "bg-gradient-to-br from-[#332618] via-[#1d150e] to-[#110c08]",
    shellBorder: "border-amber-400/55",
    discAccent: "#fbbf24",
    clipColor: "bg-gradient-to-r from-amber-800 to-amber-950 border-amber-400/45",
  },
  manual: {
    label: "PC",
    edition: "PC COLLECTOR DISC",
    shellInner: "bg-gradient-to-br from-[#261e42] via-[#161128] to-[#0c0917]",
    shellBorder: "border-violet-400/60",
    discAccent: "#a78bfa",
    clipColor: "bg-gradient-to-r from-[#3f316b] to-[#261d45] border-violet-400/45",
  },
};

function formatPlaytime(minutes?: number | null): string {
  if (!minutes || minutes <= 0) return "Non suivi";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 && h < 20 ? `${h} h ${m} min` : `${Math.round(minutes / 60)} h`;
}

function formatLastPlayed(ts?: number | null): string {
  if (!ts || ts <= 0) return "Non suivie";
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

export interface OpenCaseBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Inside-left plastic shell mounted inside the 3D shelf box during the opening/closing swing.
 * Matches the left half of GameCaseOpenHD pixel-for-pixel so the Hero Swap is completely invisible!
 */
export function GameCaseBookletShell({ game }: { game: GameEntry }) {
  const theme = CASE_INTERIOR_THEME[game.platform] || CASE_INTERIOR_THEME.manual;

  return (
    <div
      data-open-left-half="true"
      onClick={(e) => e.stopPropagation()}
      className={`box-face box-front-inside relative flex flex-col overflow-hidden rounded-l-[11px] rounded-r-none border-[1.5px] border-r-0 p-2.5 shadow-[inset_-14px_0_20px_rgba(0,0,0,0.72)] ${theme.shellInner} ${theme.shellBorder}`}
    >
      <div className="pointer-events-none absolute inset-1.5 rounded-lg border border-white/[0.08]" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-20 w-1.5 bg-gradient-to-l from-black/75 to-transparent" />
      <div
        className={`pointer-events-none absolute right-1 top-[22%] z-30 h-8 w-2.5 rounded-l border shadow-[-2px_2px_6px_rgba(0,0,0,0.75)] ${theme.clipColor}`}
      />
      <div
        className={`pointer-events-none absolute bottom-[22%] right-1 z-30 h-8 w-2.5 rounded-l border shadow-[-2px_2px_6px_rgba(0,0,0,0.75)] ${theme.clipColor}`}
      />
      <div className="relative z-10 h-full w-full overflow-hidden rounded-md border border-white/15 bg-gradient-to-b from-[#151b2b] via-[#0e1320] to-[#080b13] shadow-[0_8px_18px_rgba(0,0,0,0.85),-2px_0_0_rgba(255,255,255,0.14)]" />
    </div>
  );
}

/**
 * Inside-right disc tray mounted inside the 3D shelf box during the opening/closing swing.
 * Matches the right half of GameCaseOpenHD pixel-for-pixel so the Hero Swap is completely invisible!
 */
export function GameCaseDiscTray({
  game,
  coverSrc,
  isOpen,
}: {
  game: GameEntry;
  coverSrc?: string;
  isOpen: boolean;
}) {
  const theme = CASE_INTERIOR_THEME[game.platform] || CASE_INTERIOR_THEME.manual;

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

      <div className="relative z-10 flex aspect-square w-[84%] items-center justify-center rounded-full border border-white/15 bg-black/50 shadow-[inset_0_8px_18px_rgba(0,0,0,0.95),0_1px_0_rgba(255,255,255,0.16)]">
        <div className="relative flex aspect-square w-[94%] items-center justify-center overflow-hidden rounded-full shadow-[0_10px_24px_rgba(0,0,0,0.92),0_0_0_1px_rgba(255,255,255,0.22)]">
          <div
            className={`optical-disc-inner relative flex h-full w-full items-center justify-center overflow-hidden rounded-full ${
              isOpen ? "optical-disc-aligned" : ""
            }`}
          >
            {coverSrc ? (
              <img
                src={coverSrc}
                alt={game.name}
                className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover"
              />
            ) : (
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background: `radial-gradient(circle at 35% 30%, ${theme.discAccent}88, #0f172a 75%)`,
                }}
              />
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/75" />
            <div className="disc-microgrooves pointer-events-none absolute inset-0 rounded-full" />
            <div className="pointer-events-none absolute inset-0 rounded-full border-[2.5px] border-white/30 shadow-[inset_0_0_10px_rgba(255,255,255,0.45)]" />
          </div>
          <div className="disc-holo pointer-events-none absolute inset-0 rounded-full" />
          <div className="disc-specular-streak pointer-events-none absolute inset-0 rounded-full" />
          <div className="pointer-events-none absolute z-10 flex h-[32%] w-[32%] items-center justify-center rounded-full border border-white/45 bg-gradient-to-br from-white/45 via-slate-300/20 to-black/50 shadow-[inset_0_0_10px_rgba(255,255,255,0.6)]">
            <div className="flex h-[74%] w-[74%] items-center justify-center rounded-full border border-white/35 bg-gradient-to-tr from-slate-900/90 via-slate-700/70 to-slate-950/90 shadow-inner">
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

interface GameCaseOpenHDProps {
  game: GameEntry;
  coverSrc?: string;
  bounds: OpenCaseBounds;
  modProfiles: ModGameProfile[];
  launching: boolean;
  onLaunch: () => void;
  onCloseImmediate: () => void;
  onCloseAnimated: () => void;
  onOpenGameMods: (section: "nexus" | "curseforge", profileId?: string) => void;
  onToggleCategory: (game: GameEntry) => Promise<void>;
  onHideItem: (game: GameEntry) => Promise<void>;
  onRemoveManualGame: (id: string) => Promise<void>;
}

/**
 * UNIFIED 1:1 NATIVE HI-DPI OPENED BOX (Hero Model Swap!)
 * Replaces the shelf 3D box at the exact pixel coordinates the instant it finishes opening.
 * ZERO CSS scale -> 100% razor-sharp native ClearType text, plastic shell, booklet clips,
 * and holographic Blu-ray disc ALL moving together as ONE solid 3D physical object!
 */
export function GameCaseOpenHD({
  game,
  coverSrc,
  bounds,
  modProfiles,
  launching,
  onLaunch,
  onCloseImmediate,
  onCloseAnimated,
  onOpenGameMods,
  onToggleCategory,
  onHideItem,
  onRemoveManualGame,
}: GameCaseOpenHDProps) {
  const theme = CASE_INTERIOR_THEME[game.platform] || CASE_INTERIOR_THEME.manual;
  const [confirmUninstall, setConfirmUninstall] = useState(false);
  const [uninstallStatus, setUninstallStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmUninstall) return;
    const t = window.setTimeout(() => setConfirmUninstall(false), 4500);
    return () => window.clearTimeout(t);
  }, [confirmUninstall]);

  const handleUninstallClick = async () => {
    if (!confirmUninstall) {
      setConfirmUninstall(true);
      return;
    }
    setConfirmUninstall(false);
    try {
      const msg = await api.uninstallGame(
        game.id,
        game.platform,
        game.name,
        game.launchTarget,
        game.installDir
      );
      setUninstallStatus(msg);
    } catch (err) {
      setUninstallStatus(String(err));
    }
  };

  const matchedModInfo = useMemo(() => {
    const norm = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
    const gNorm = norm(game.name);
    const gDir = (game.installDir || "").toLowerCase();

    if (
      gNorm.includes("minecraft") &&
      !gNorm.includes("legends") &&
      !gNorm.includes("dungeons")
    ) {
      const cfList = modProfiles.filter((p) => p.source === "curseforge");
      if (cfList.length > 0) {
        return {
          section: "curseforge" as const,
          profile: cfList[0],
          label: `Mods CurseForge (${cfList.length} profils)`,
          isVanilla: cfList.every((p) => p.isVanilla),
        };
      }
    }

    const found = modProfiles.find((p) => {
      if (p.source === "curseforge") return false;
      const pNorm = norm(p.gameName);
      if (gDir && p.rootPath.toLowerCase().startsWith(gDir)) return true;
      if (pNorm === gNorm) return true;
      if (
        (gNorm.includes("grand theft auto v") || gNorm.includes("gta v")) &&
        p.nexusDomain === "gta5"
      ) {
        return true;
      }
      return pNorm.length >= 4 && (gNorm.includes(pNorm) || pNorm.includes(gNorm));
    });

    if (!found) return null;
    return {
      section: "nexus" as const,
      profile: found,
      label: found.isVanilla
        ? "Gérer les mods (Vanilla ✓)"
        : `Gérer les mods (${found.activeCount} actif${found.activeCount > 1 ? "s" : ""})`,
      isVanilla: found.isVanilla,
    };
  }, [game, modProfiles]);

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
      {/* ONE SINGLE SOLID 1:1 HI-DPI PHYSICAL OPENED CASE (Left Booklet + Hinge + Right Disc Tray) */}
      <div
        className={`hd-case-body grid grid-cols-2 overflow-hidden rounded-[22px] border-[3px] shadow-[0_36px_80px_rgba(0,0,0,0.92)] ${theme.shellBorder} ${
          launching ? "hd-case-launching" : ""
        }`}
      >
        {/* ================================================================ */}
        {/* LEFT HALF: Molded Plastic Shell + Booklet Clips + Razor-Sharp Info */}
        {/* ================================================================ */}
        <div
          className={`relative flex flex-col overflow-hidden p-5 shadow-[inset_-24px_0_36px_rgba(0,0,0,0.72),inset_2px_2px_2px_rgba(255,255,255,0.22)] ${theme.shellInner}`}
        >
          {/* Molded inner plastic rim & left snap clasps */}
          <div className="pointer-events-none absolute inset-3 rounded-xl border border-white/[0.09]" />
          <div className="pointer-events-none absolute left-1.5 top-20 h-9 w-1.5 rounded-full bg-white/18" />
          <div className="pointer-events-none absolute bottom-20 left-1.5 h-9 w-1.5 rounded-full bg-white/18" />

          {/* Center Spine Seam Shading on Right Edge */}
          <div className="pointer-events-none absolute inset-y-0 right-0 z-30 w-3 bg-gradient-to-l from-black/80 via-black/35 to-transparent" />

          {/* Twin 3D Molded Plastic Booklet Retainer Clips (part of the SAME solid case!) */}
          <div
            className={`pointer-events-none absolute right-2 top-[22%] z-30 h-16 w-5 rounded-l-lg border shadow-[-4px_4px_12px_rgba(0,0,0,0.75)] ${theme.clipColor}`}
          />
          <div
            className={`pointer-events-none absolute bottom-[22%] right-2 z-30 h-16 w-5 rounded-l-lg border shadow-[-4px_4px_12px_rgba(0,0,0,0.75)] ${theme.clipColor}`}
          />

          {/* Glossy Paper Game Booklet (1:1 native ClearType text!) */}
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
                        Livret officiel
                      </p>
                      <p className="text-sm font-bold text-white">{theme.label}</p>
                    </div>
                  </div>
                  {game.installDrive && (
                    <span className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-2.5 py-1 text-xs font-bold text-slate-200">
                      <HardDrive className="h-3.5 w-3.5 text-indigo-400" />
                      SSD {game.installDrive}
                    </span>
                  )}
                </div>

                {/* Title + Mini Cover */}
                <div className="flex items-center gap-3.5">
                  {coverSrc && (
                    <img
                      src={coverSrc}
                      alt={game.name}
                      className="h-24 w-16 shrink-0 rounded-lg object-cover shadow-lg ring-1 ring-white/20"
                    />
                  )}
                  <div className="min-w-0">
                    <h2 className="line-clamp-2 text-xl font-black leading-tight text-white 2xl:text-2xl">
                      {game.name}
                    </h2>
                    <p className="mt-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      {game.category === "software"
                        ? "Logiciel / Utilitaire"
                        : "Édition PC installée"}
                    </p>
                  </div>
                </div>

                {/* Stats Grid */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                      <Clock className="h-3.5 w-3.5 text-indigo-400" />
                      Temps de jeu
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

                {/* Install Path */}
                {game.installDir && (
                  <div className="rounded-xl border border-white/8 bg-black/40 px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Dossier d&apos;installation
                      </span>
                      <button
                        type="button"
                        onClick={() => api.openFolderInExplorer(game.installDir!)}
                        className="flex items-center gap-1 text-[11px] font-bold text-indigo-300 hover:text-indigo-200"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        Ouvrir
                      </button>
                    </div>
                    <p
                      className="mt-1 truncate font-mono text-[11px] text-slate-300"
                      title={game.installDir}
                    >
                      {game.installDir}
                    </p>
                  </div>
                )}
              </div>

              {/* Bottom Actions */}
              <div className="space-y-2.5 pt-3">
                <button
                  type="button"
                  autoFocus
                  data-gamepad-focusable="true"
                  disabled={launching}
                  onClick={onLaunch}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3.5 text-sm font-black uppercase tracking-wider text-white shadow-xl shadow-indigo-600/35 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-70"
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

                {/* Direct Mods Manager + Mods Folder Shortcut */}
                {matchedModInfo && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onOpenGameMods(matchedModInfo.section, matchedModInfo.profile.id);
                        onCloseImmediate();
                      }}
                      className={`flex flex-1 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                        matchedModInfo.isVanilla
                          ? "border-emerald-500/30 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/22"
                          : "border-amber-500/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                      }`}
                    >
                      <Layers className="h-3.5 w-3.5" />
                      <span className="truncate">{matchedModInfo.label}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => api.openFolderInExplorer(matchedModInfo.profile.rootPath)}
                      title="Ouvrir le dossier des mods dans l'Explorateur"
                      className="flex items-center justify-center rounded-xl border border-white/10 bg-white/6 px-3 py-2.5 text-slate-300 transition hover:bg-white/15 hover:text-white"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {/* Category Reassign, Hide & Uninstall */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await onToggleCategory(game);
                      onCloseAnimated();
                    }}
                    title={
                      game.category === "software"
                        ? "Remettre cet élément dans Jeux vidéo"
                        : "Déplacer cet élément dans Logiciels & Apps"
                    }
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-2 text-xs font-semibold text-slate-300 transition hover:bg-amber-500/20 hover:text-amber-200"
                  >
                    {game.category === "software" ? (
                      <Gamepad2 className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <Wrench className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span className="truncate">
                      {game.category === "software" ? "→ Jeux" : "→ Logiciels"}
                    </span>
                  </button>

                  {game.isManual ? (
                    <button
                      type="button"
                      onClick={async () => {
                        await onRemoveManualGame(game.id);
                        onCloseImmediate();
                      }}
                      title="Retirer de la liste MonHub"
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-2 text-xs font-semibold text-slate-300 transition hover:bg-rose-500/20 hover:text-rose-200"
                    >
                      <EyeOff className="h-3.5 w-3.5 shrink-0" />
                      Retirer
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        await onHideItem(game);
                        onCloseImmediate();
                      }}
                      title="Masquer du launcher sans désinstaller"
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/15 hover:text-white"
                    >
                      <EyeOff className="h-3.5 w-3.5 shrink-0" />
                      Masquer
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleUninstallClick}
                    title={`Désinstaller ${game.name} de ce PC`}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      confirmUninstall
                        ? "animate-pulse border-rose-400/70 bg-rose-600 text-white shadow-lg shadow-rose-600/35"
                        : "border-rose-500/25 bg-rose-500/12 text-rose-300 hover:bg-rose-500/25 hover:text-white"
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{confirmUninstall ? "Confirmer ?" : "Désinstaller"}</span>
                  </button>
                </div>

                {uninstallStatus && (
                  <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-medium text-rose-200">
                    {uninstallStatus}
                  </p>
                )}

                <div className="flex items-center justify-between border-t border-white/8 pt-2 text-[9px] font-bold tracking-[0.22em] text-slate-500">
                  <span>MONHUB COLLECTOR ARCHIVE</span>
                  <span>PC • 64-BIT</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ================================================================ */}
        {/* RIGHT HALF: Molded Plastic Disc Well + Razor-Sharp Holographic Disc */}
        {/* ================================================================ */}
        <div
          className={`relative flex flex-col items-center justify-center overflow-hidden p-5 shadow-[inset_24px_0_36px_rgba(0,0,0,0.72),inset_-2px_2px_2px_rgba(255,255,255,0.22)] ${theme.shellInner}`}
        >
          {/* Center Spine Seam Shading on Left Edge */}
          <div className="pointer-events-none absolute inset-y-0 left-0 z-30 w-4 bg-gradient-to-r from-black/85 via-black/35 to-transparent" />

          {/* Live studio glare sweep */}
          <div className="case-live-glare pointer-events-none absolute inset-0 z-20" />

          {/* Molded inner rim & right snap clasps */}
          <div className="pointer-events-none absolute inset-3 rounded-xl border border-white/[0.09]" />
          <div className="pointer-events-none absolute right-1.5 top-20 h-9 w-1.5 rounded-full bg-white/20" />
          <div className="pointer-events-none absolute bottom-20 right-1.5 h-9 w-1.5 rounded-full bg-white/20" />

          <div className="pointer-events-none absolute top-5 flex items-center gap-1.5 opacity-60">
            <PlatformLogo platform={game.platform} className="h-4 w-4 text-white" />
            <span className="text-[10px] font-black uppercase tracking-[0.22em] text-white">
              {theme.edition}
            </span>
          </div>

          {/* Finger-eject cutouts */}
          <div className="pointer-events-none absolute left-3 top-1/2 h-20 w-7 -translate-y-1/2 rounded-r-full border-y border-r border-white/10 bg-black/45 shadow-inner" />
          <div className="pointer-events-none absolute right-3 top-1/2 h-20 w-7 -translate-y-1/2 rounded-l-full border-y border-l border-white/10 bg-black/45 shadow-inner" />

          {/* Recessed Circular Molded Disc Well */}
          <div
            className="relative z-10 flex aspect-square w-[84%] items-center justify-center rounded-full border border-white/15 bg-black/50 transition-shadow duration-700"
            style={{
              boxShadow: launching
                ? `inset 0 12px 32px rgba(0,0,0,0.95), 0 0 75px 16px ${theme.discAccent}99, 0 0 0 2px ${theme.discAccent}`
                : "inset 0 12px 32px rgba(0,0,0,0.95), 0 1px 0 rgba(255,255,255,0.16)",
            }}
          >
            <button
              type="button"
              data-gamepad-focusable="true"
              onClick={onLaunch}
              title={`Cliquer sur le disque pour lancer ${game.name}`}
              className={`group relative flex aspect-square w-[94%] cursor-pointer items-center justify-center overflow-hidden rounded-full shadow-[0_16px_42px_rgba(0,0,0,0.92),0_0_0_1px_rgba(255,255,255,0.22)] transition-transform duration-300 hover:scale-[1.035] ${
                launching ? "disc-launching" : ""
              }`}
            >
              {/* Razor-Sharp 1:1 Native Printed Optical Disc Face */}
              <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full">
                {coverSrc ? (
                  <img
                    src={coverSrc}
                    alt={game.name}
                    className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover"
                  />
                ) : (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background: `radial-gradient(circle at 35% 30%, ${theme.discAccent}88, #0f172a 75%)`,
                    }}
                  />
                )}

                <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/80" />
                <div className="disc-microgrooves pointer-events-none absolute inset-0 rounded-full" />
                <div className="pointer-events-none absolute inset-0 rounded-full border-[4px] border-white/30 shadow-[inset_0_0_16px_rgba(255,255,255,0.45)]" />

                <div className="pointer-events-none absolute top-6 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/72 px-3 py-1 shadow-md">
                  <PlatformLogo platform={game.platform} className="h-3.5 w-3.5 text-white" />
                  <span className="text-[9px] font-black uppercase tracking-[0.18em] text-white">
                    {theme.label}
                  </span>
                </div>

                <div className="pointer-events-none absolute bottom-7 max-w-[74%] px-2 text-center">
                  <p className="line-clamp-2 text-xs font-black uppercase tracking-wide text-white drop-shadow-[0_2px_4px_rgba(0,0,0,1)]">
                    {game.name}
                  </p>
                  <p className="mt-0.5 text-[8px] font-bold tracking-[0.22em] text-white/75">
                    BLU-RAY PC • MONHUB COLLECTOR
                  </p>
                </div>
              </div>

              {/* LIVE MOUSE-REACTIVE HOLOGRAPHIC DIFFRACTION & STUDIO SPECULAR SHEEN */}
              <div className="disc-holo pointer-events-none absolute inset-0 rounded-full" />
              <div className="disc-specular-streak pointer-events-none absolute inset-0 rounded-full" />

              {/* Metallic Mirror Clamping Ring + Molded Center Rosette Hub */}
              <div className="pointer-events-none absolute z-10 flex h-[32%] w-[32%] items-center justify-center rounded-full border-2 border-white/45 bg-gradient-to-br from-white/45 via-slate-300/20 to-black/50 shadow-[inset_0_0_16px_rgba(255,255,255,0.6)]">
                <div className="flex h-[74%] w-[74%] items-center justify-center rounded-full border border-white/35 bg-gradient-to-tr from-slate-900/90 via-slate-700/70 to-slate-950/90 shadow-inner">
                  <div className="relative flex h-[66%] w-[66%] items-center justify-center rounded-full border border-white/25 bg-gradient-to-b from-zinc-600 via-zinc-800 to-zinc-950 shadow-[inset_0_2px_4px_rgba(255,255,255,0.35),0_4px_10px_rgba(0,0,0,0.95)]">
                    <div className="h-[38%] w-[38%] rounded-full border border-white/20 bg-black/85 shadow-inner" />
                    <span className="absolute -top-0.5 h-2.5 w-1 rounded-full bg-white/45" />
                    <span className="absolute -bottom-0.5 h-2.5 w-1 rounded-full bg-white/45" />
                    <span className="absolute -left-0.5 h-1 w-2.5 rounded-full bg-white/45" />
                    <span className="absolute -right-0.5 h-1 w-2.5 rounded-full bg-white/45" />
                  </div>
                </div>
              </div>
            </button>
          </div>

          {/* Hint Below Disc */}
          <div className="pointer-events-none absolute bottom-5 z-10 flex items-center gap-1.5 text-xs font-semibold text-white/80">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            <span>
              {launching
                ? "Lancement du jeu en cours..."
                : "Clique sur le disque pour lancer le jeu"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function GameLaunchCurtain({
  game,
  visible,
}: {
  game: GameEntry;
  visible: boolean;
}) {
  const theme = CASE_INTERIOR_THEME[game.platform] || CASE_INTERIOR_THEME.manual;
  return (
    <div
      className={`pointer-events-none fixed inset-0 z-[80] flex flex-col items-center justify-center bg-black transition-opacity duration-700 ease-in ${
        visible ? "opacity-100" : "opacity-0"
      }`}
    >
      <div
        className={`flex flex-col items-center gap-4 transition-all duration-500 ${
          visible ? "scale-100 opacity-100" : "scale-90 opacity-0"
        }`}
      >
        <div
          className="flex h-16 w-16 items-center justify-center rounded-2xl border border-white/15 bg-white/5 text-white"
          style={{ boxShadow: `0 0 40px ${theme.discAccent}66` }}
        >
          <PlatformLogo platform={game.platform} className="h-8 w-8 animate-pulse" />
        </div>
        <div className="text-center">
          <p className="text-[10px] font-black uppercase tracking-[0.28em] text-slate-400">
            Lancement en cours
          </p>
          <p className="mt-1 text-lg font-extrabold text-white">{game.name}</p>
        </div>
      </div>
    </div>
  );
}
