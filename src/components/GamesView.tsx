import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowDownAZ,
  Calendar,
  Clock,
  Dices,
  Disc3,
  Eye,
  EyeOff,
  FolderOpen,
  Gamepad2,
  HardDrive,
  ImagePlus,
  LayoutGrid,
  Library,
  Play,
  Plus,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { api } from "../api";
import {
  CASE_INTERIOR_THEME,
  GameCaseBookletShell,
  GameCaseDiscTray,
  GameCaseOpenHD,
  GameLaunchCurtain,
  type OpenCaseBounds,
} from "./GameCaseInterior";
import { GameRouletteModal } from "./GameRouletteModal";
import { PlatformLogo } from "./PlatformLogos";
import { UninstalledGamesShelf } from "./UninstalledBox";
import type {
  BoxSizePreset,
  GameEntry,
  ItemCategory,
  ModGameProfile,
  PlatformType,
  UninstalledGame,
} from "../types";

interface GamesViewProps {
  games: GameEntry[];
  uninstalledGames: UninstalledGame[];
  modProfiles: ModGameProfile[];
  searchQuery: string;
  loading: boolean;
  fetchingCovers: boolean;
  hiddenCount: number;
  boxSize?: BoxSizePreset;
  onSpotlightCoverChange?: (coverUrl: string | null) => void;
  onLaunchGame: (game: GameEntry) => void;
  onInstallUninstalledGame: (game: UninstalledGame) => void;
  onUninstalledNameResolved: (appId: string, name: string) => void;
  onInstallCompleted: () => void;
  onOpenGameMods: (section: "nexus" | "curseforge", profileId?: string) => void;
  onAddManualGame: (name: string, exePath: string, coverPath?: string) => Promise<void>;
  onRemoveManualGame: (id: string) => Promise<void>;
  onToggleCategory: (game: GameEntry) => Promise<void>;
  onHideItem: (game: GameEntry) => Promise<void>;
  onRestoreHidden: () => Promise<void>;
}

const PLATFORM_META: Record<
  PlatformType,
  {
    label: string;
    short: string;
    edition: string;
    badge: string;
    stripe: string;
    shellBg: string;
    shellBorder: string;
    spineTopBg: string;
    spineTopText: string;
    headerBg: string;
    headerText: string;
    gradient: string;
  }
> = {
  steam: {
    label: "Steam",
    short: "STEAM",
    edition: "STEAM",
    badge: "bg-sky-500/20 text-sky-300 ring-sky-500/30",
    stripe: "from-[#1b2838] via-[#171a21] to-[#0f1620]",
    shellBg: "bg-[#152232]",
    shellBorder: "border-[#3c6084]/60",
    spineTopBg: "bg-gradient-to-b from-[#233952] to-[#162333]",
    spineTopText: "text-sky-100",
    headerBg: "bg-gradient-to-r from-[#171a21] via-[#1b2838] to-[#171a21]",
    headerText: "text-white",
    gradient: "from-[#1b2838] via-[#121923] to-[#0a0e14]",
  },
  xbox: {
    label: "Xbox",
    short: "XBOX",
    edition: "XBOX",
    badge: "bg-emerald-500/20 text-emerald-300 ring-emerald-500/30",
    stripe: "from-[#107C10] via-[#0e6b0e] to-[#094e09]",
    shellBg: "bg-[#0f6e0f]",
    shellBorder: "border-[#28a828]/70",
    spineTopBg: "bg-gradient-to-b from-[#e5e7eb] to-[#cbd5e1]",
    spineTopText: "text-[#0f510f]",
    headerBg: "bg-gradient-to-r from-[#107C10] via-[#138913] to-[#0e6b0e]",
    headerText: "text-white",
    gradient: "from-[#0c4a0c] via-[#0a2310] to-[#071109]",
  },
  epic: {
    label: "Epic Games",
    short: "EPIC",
    edition: "EPIC GAMES",
    badge: "bg-slate-200/15 text-slate-200 ring-white/20",
    stripe: "from-[#27272a] via-[#18181b] to-[#09090b]",
    shellBg: "bg-[#1c1c20]",
    shellBorder: "border-zinc-400/45",
    spineTopBg: "bg-gradient-to-b from-[#27272a] to-[#141417]",
    spineTopText: "text-white",
    headerBg: "bg-gradient-to-r from-[#18181b] via-[#27272a] to-[#18181b]",
    headerText: "text-white",
    gradient: "from-zinc-800 via-zinc-900 to-zinc-950",
  },
  ubisoft: {
    label: "Ubisoft",
    short: "UBISOFT",
    edition: "UBISOFT",
    badge: "bg-blue-500/20 text-blue-300 ring-blue-500/30",
    stripe: "from-[#0057e7] via-[#0040b0] to-[#002875]",
    shellBg: "bg-[#0d2d6b]",
    shellBorder: "border-[#3b82f6]/55",
    spineTopBg: "bg-gradient-to-b from-[#0b4ec2] to-[#073182]",
    spineTopText: "text-white",
    headerBg: "bg-gradient-to-r from-[#062a70] via-[#0a44b0] to-[#062a70]",
    headerText: "text-white",
    gradient: "from-blue-950 via-slate-900 to-slate-950",
  },
  battlenet: {
    label: "Battle.net",
    short: "B.NET",
    edition: "BATTLE.NET",
    badge: "bg-cyan-500/20 text-cyan-300 ring-cyan-500/30",
    stripe: "from-[#0074e0] via-[#0055a8] to-[#003366]",
    shellBg: "bg-[#0c2748]",
    shellBorder: "border-[#38bdf8]/50",
    spineTopBg: "bg-gradient-to-b from-[#0284c7] to-[#075985]",
    spineTopText: "text-white",
    headerBg: "bg-gradient-to-r from-[#082f49] via-[#0369a1] to-[#082f49]",
    headerText: "text-white",
    gradient: "from-sky-950 via-slate-900 to-slate-950",
  },
  windows: {
    label: "Windows",
    short: "WIN",
    edition: "WINDOWS",
    badge: "bg-amber-500/20 text-amber-300 ring-amber-500/30",
    stripe: "from-amber-600 via-amber-700 to-amber-900",
    shellBg: "bg-[#292018]",
    shellBorder: "border-amber-400/40",
    spineTopBg: "bg-gradient-to-b from-amber-600 to-amber-800",
    spineTopText: "text-white",
    headerBg: "bg-gradient-to-r from-amber-800 via-amber-700 to-amber-800",
    headerText: "text-white",
    gradient: "from-amber-950/70 via-slate-900 to-slate-950",
  },
  manual: {
    label: "Manuels",
    short: "PC",
    edition: "PC EDITION",
    badge: "bg-violet-500/20 text-violet-300 ring-violet-500/30",
    stripe: "from-slate-700 via-slate-800 to-slate-950",
    shellBg: "bg-[#1e1b2e]",
    shellBorder: "border-violet-400/45",
    spineTopBg: "bg-gradient-to-b from-violet-700 to-indigo-900",
    spineTopText: "text-white",
    headerBg: "bg-gradient-to-r from-slate-900 via-violet-950 to-slate-900",
    headerText: "text-white",
    gradient: "from-violet-950 via-slate-900 to-slate-950",
  },
};

const SHELF_PLATFORM_ORDER: PlatformType[] = [
  "steam",
  "xbox",
  "epic",
  "ubisoft",
  "battlenet",
  "manual",
  "windows",
];

function formatPlaytime(minutes?: number | null): string {
  if (!minutes || minutes <= 0) return "Non suivi";
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;
  return hours >= 10 ? `${Math.round(hours)} h` : `${hours.toFixed(1)} h`;
}

function formatLastPlayed(ts?: number | null): string {
  if (!ts || ts <= 0) return "Inconnue";
  try {
    return new Date(ts * 1000).toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "Inconnue";
  }
}

function getCoverCandidates(game: GameEntry): string[] {
  const localSrc = api.toAssetUrl(game.coverPath);
  const list: string[] = [];
  if (localSrc) list.push(localSrc);
  if (game.coverUrl) {
    list.push(game.coverUrl);
    const steamMatch = game.coverUrl.match(/\/steam\/apps\/(\d+)\//);
    if (steamMatch) {
      const appId = steamMatch[1];
      list.push(
        `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/library_600x900.jpg`,
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`,
        `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`,
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/capsule_616x353.jpg`
      );
    }
  }
  return list;
}

function GameCover({
  game,
  compact = false,
  className = "",
}: {
  game: GameEntry;
  compact?: boolean;
  className?: string;
}) {
  const candidates = useMemo(() => getCoverCandidates(game), [game]);
  const [srcIndex, setSrcIndex] = useState(0);

  useEffect(() => {
    setSrcIndex(0);
  }, [candidates]);

  const currentSrc = candidates[srcIndex];
  const isExtractedIcon =
    srcIndex === 0 &&
    Boolean(game.coverPath) &&
    (game.coverPath!.includes("\\icons\\") || game.coverPath!.includes("/icons/"));

  if (!currentSrc) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center p-3 text-center">
        {game.category === "software" ? (
          <Wrench className={`${compact ? "h-7 w-7" : "h-10 w-10"} mb-2 text-amber-300/35`} />
        ) : (
          <Gamepad2 className={`${compact ? "h-7 w-7" : "h-10 w-10"} mb-2 text-white/25`} />
        )}
        <span className={`${compact ? "text-[11px]" : "text-sm"} line-clamp-3 font-bold text-white/85`}>
          {game.name}
        </span>
      </div>
    );
  }

  if (isExtractedIcon) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-4 text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.06] shadow-xl backdrop-blur-md transition-transform duration-300 group-hover:scale-110">
          <img
            src={currentSrc}
            alt={game.name}
            loading="lazy"
            onError={() => setSrcIndex((prev) => prev + 1)}
            className="h-12 w-12 object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.6)]"
          />
        </div>
        <span className="line-clamp-2 text-xs font-semibold text-white/80">{game.name}</span>
      </div>
    );
  }

  return (
    <img
      src={currentSrc}
      alt={game.name}
      loading="lazy"
      onError={() => setSrcIndex((prev) => prev + 1)}
      className={`h-full w-full object-cover transition-transform duration-300 ${className}`}
    />
  );
}

type SortMode = "az" | "za" | "playtime";
type ViewMode = "shelf" | "grid";

export function GamesView({
  games,
  uninstalledGames,
  modProfiles,
  searchQuery,
  loading,
  fetchingCovers,
  hiddenCount,
  boxSize = "normal",
  onSpotlightCoverChange,
  onLaunchGame,
  onInstallUninstalledGame,
  onUninstalledNameResolved,
  onInstallCompleted,
  onOpenGameMods,
  onAddManualGame,
  onRemoveManualGame,
  onToggleCategory,
  onHideItem,
  onRestoreHidden,
}: GamesViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<
    ItemCategory | "all" | "uninstalled"
  >("game");
  const [selectedPlatform, setSelectedPlatform] = useState<PlatformType | "all">("all");
  const [sortMode, setSortMode] = useState<SortMode>("az");
  const [viewMode, setViewMode] = useState<ViewMode>("shelf");
  const [activeShelfGameId, setActiveShelfGameId] = useState<string | null>(null);
  const [spotlightGameId, setSpotlightGameId] = useState<string | null>(null);
  const [rouletteOpen, setRouletteOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [manualName, setManualName] = useState("");
  const [manualExe, setManualExe] = useState("");
  const [manualCover, setManualCover] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Unified 3D Box + Seamless 1:1 Hi-DPI Hero Swap when fully open!
  type UnifiedCaseStage =
    | "zoomed"
    | "open"
    | "open-hd"
    | "closing-door"
    | "returning"
    | "launching";
  const [activeCase, setActiveCase] = useState<{
    game: GameEntry;
    stage: UnifiedCaseStage;
    dx: number;
    dy: number;
    zoomScale: number;
    halfZoomW: number;
  } | null>(null);
  const [launchCurtainVisible, setLaunchCurtainVisible] = useState(false);
  const [hdBounds, setHdBounds] = useState<OpenCaseBounds | null>(null);
  const [boxesPerRow, setBoxesPerRow] = useState(16);
  const shelfContainerRef = useRef<HTMLDivElement | null>(null);
  const caseTimersRef = useRef<number[]>([]);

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

  const openCaseFromElement = useCallback(
    (game: GameEntry, el?: HTMLElement | null) => {
      if (activeCase && activeCase.stage !== "returning") return;
      clearCaseTimers();
      setLaunchCurtainVisible(false);
      setHdBounds(null);

      const slotEl =
        el || document.querySelector<HTMLElement>(`[data-box-game-id="${CSS.escape(game.id)}"]`);
      const boxEl = slotEl?.querySelector<HTMLElement>(".box-3d");
      const mainEl = (slotEl?.closest("main") || document.querySelector("main")) as HTMLElement | null;

      const slotRect = slotEl?.getBoundingClientRect();
      const mainRect = mainEl?.getBoundingClientRect() || {
        left: 0,
        top: 48,
        width: window.innerWidth,
        height: window.innerHeight - 92,
      };
      const boxW = boxEl?.offsetWidth || 224;
      const boxH = boxEl?.offsetHeight || 318;

      // Grid mode / detached slot fallback: open the unified 1:1 Hi-DPI case directly centered
      if (!slotEl || !slotRect) {
        const targetH = Math.min(mainRect.height * 0.68, 780);
        const singleW = Math.round(targetH * (224 / 318));
        const maxDoubleW = Math.max(360, mainRect.width - 72);
        const width = Math.min(singleW * 2, maxDoubleW);
        const height = Math.round((width / 2) * (318 / 224));
        const left = Math.round(mainRect.left + (mainRect.width - width) / 2);
        const top = Math.round(mainRect.top + (mainRect.height - height) / 2);

        setActiveShelfGameId(game.id);
        setSpotlightGameId(game.id);
        setHdBounds({ left, top, width, height });
        setActiveCase({
          game,
          stage: "open-hd",
          dx: 0,
          dy: 0,
          zoomScale: 1,
          halfZoomW: Math.round(width / 2),
        });
        return;
      }

      const targetCenterX = mainRect.left + mainRect.width / 2;
      const targetCenterY = mainRect.top + mainRect.height / 2;

      // Compute exact steady-state expanded slot center so clicking mid-expansion or via keyboard/roulette never drifts!
      const rootStyle = window.getComputedStyle(document.documentElement);
      const baseBoxD = parseFloat(rootStyle.getPropertyValue("--base-box-d")) || 44;
      const boxScale = parseFloat(rootStyle.getPropertyValue("--box-scale")) || 1;
      const boxD = baseBoxD * boxScale;
      const expandedSlotW = boxW + 40;
      let slotCenterX = slotRect.left + expandedSlotW / 2;
      const rowEl = slotEl.parentElement;
      if (rowEl && rowEl.classList.contains("shelf-perspective")) {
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
      const slotCenterY = slotRect.bottom - boxH / 2;

      const dx = Math.round(targetCenterX - slotCenterX);
      const dy = Math.round(targetCenterY - slotCenterY);
      // Cap both height (prevents vertical clipping during the 3D door swing) and double-spread width!
      const targetH = Math.min(mainRect.height * 0.68, 780);
      const maxHeightScale = targetH / boxH;
      const maxWidthScale = Math.max(0.85, (mainRect.width - 72) / (boxW * 2.06));
      const zoomScale = Number(
        Math.max(1.0, Math.min(2.4, maxHeightScale, maxWidthScale)).toFixed(3)
      );
      const halfZoomW = Math.round((boxW * zoomScale) / 2);

      setActiveShelfGameId(game.id);
      setSpotlightGameId(game.id);
      setActiveCase({ game, stage: "zoomed", dx, dy, zoomScale, halfZoomW });

      const tOpen = window.setTimeout(() => {
        setActiveCase((prev) =>
          prev && prev.game.id === game.id ? { ...prev, stage: "open" } : prev
        );
      }, 360);

      // Instant 1:1 Hero Model Swap once the hinged 3D shelf box finishes opening flat:
      // Hide the scaled shelf box and mount the unified native 1:1 Hi-DPI GameCaseOpenHD at the EXACT pixel bounds!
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
    [activeCase, clearCaseTimers]
  );

  const closeActiveCaseImmediate = useCallback(() => {
    clearCaseTimers();
    resetHdCaseTilt();
    const focused = document.activeElement as HTMLElement | null;
    if (focused && typeof focused.blur === "function") focused.blur();
    setHdBounds(null);
    setLaunchCurtainVisible(false);
    setActiveShelfGameId(null);
    setActiveCase(null);
  }, [clearCaseTimers, resetHdCaseTilt]);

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
    const hasShelfSlot = Boolean(
      document.querySelector(`[data-box-game-id="${CSS.escape(activeCase.game.id)}"]`)
    );
    if (!hasShelfSlot) {
      closeActiveCaseImmediate();
      return;
    }
    const wasHD = activeCase.stage === "open-hd";
    resetHdCaseTilt();
    setActiveShelfGameId(null);

    const startShuttingDoor = () => {
      // Reverse Hero Swap: hide HD model & seamlessly hand back to the shelf 3D box which shuts its lid & glides home!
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
      // Brief 110ms settle so any live mouse tilt levels smoothly to 0deg before the reverse swap!
      const tLevel = window.setTimeout(startShuttingDoor, 110);
      caseTimersRef.current.push(tLevel);
    } else {
      startShuttingDoor();
    }
  }, [activeCase, clearCaseTimers, closeActiveCaseImmediate, resetHdCaseTilt]);

  const launchFromActiveCase = useCallback(() => {
    if (!activeCase || activeCase.stage === "launching") return;
    clearCaseTimers();
    const targetGame = activeCase.game;
    resetHdCaseTilt();

    setActiveCase((prev) => (prev ? { ...prev, stage: "launching" } : null));

    const tFade = window.setTimeout(() => setLaunchCurtainVisible(true), 520);
    const tLaunch = window.setTimeout(() => onLaunchGame(targetGame), 1260);
    const tClose = window.setTimeout(() => {
      setLaunchCurtainVisible(false);
      setHdBounds(null);
      setActiveShelfGameId(null);
      setActiveCase(null);
    }, 1950);
    caseTimersRef.current.push(tFade, tLaunch, tClose);
  }, [activeCase, clearCaseTimers, onLaunchGame, resetHdCaseTilt]);

  // Escape key & live mouse-tracking tilt on the SINGLE unified 1:1 HD opened box (0 React re-renders!)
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
      const hdRy = nx * 5.0;
      const hdRx = -ny * 4.0;
      const gx = Math.round((e.clientX / window.innerWidth) * 100);
      const gy = Math.round((e.clientY / window.innerHeight) * 100);
      hdEl.style.setProperty("--hd-ry", `${hdRy.toFixed(2)}deg`);
      hdEl.style.setProperty("--hd-rx", `${hdRx.toFixed(2)}deg`);
      hdEl.style.setProperty("--mx", nx.toFixed(3));
      hdEl.style.setProperty("--my", ny.toFixed(3));
      hdEl.style.setProperty("--glare-x", `${gx}%`);
      hdEl.style.setProperty("--glare-y", `${gy}%`);
    };

    window.addEventListener("mousemove", onMove);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousemove", onMove);
    };
  }, [activeCase, closeActiveCase]);

  useEffect(() => () => clearCaseTimers(), [clearCaseTimers]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  const categoryCounts = useMemo(() => {
    let gameCount = 0;
    let softwareCount = 0;
    for (const item of games) {
      if (item.category === "software") softwareCount++;
      else gameCount++;
    }
    return { game: gameCount, software: softwareCount, all: games.length };
  }, [games]);

  const categoryItems = useMemo(() => {
    if (selectedCategory === "all") return games;
    return games.filter((g) => g.category === selectedCategory);
  }, [games, selectedCategory]);

  const effectiveViewMode: ViewMode = selectedCategory === "software" ? "grid" : viewMode;

  const platformCounts = useMemo(() => {
    const map: Record<string, number> = {
      all: categoryItems.length,
      steam: 0,
      epic: 0,
      ubisoft: 0,
      xbox: 0,
      battlenet: 0,
      windows: 0,
      manual: 0,
    };
    for (const g of categoryItems) {
      map[g.platform] = (map[g.platform] || 0) + 1;
    }
    return map;
  }, [categoryItems]);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = categoryItems.filter((g) => {
      const matchesPlatform =
        effectiveViewMode === "shelf" ||
        selectedPlatform === "all" ||
        g.platform === selectedPlatform;
      const matchesQuery = !q || g.name.toLowerCase().includes(q);
      return matchesPlatform && matchesQuery;
    });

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
  }, [categoryItems, effectiveViewMode, selectedPlatform, searchQuery, sortMode]);

  const spotlightGame = useMemo(() => {
    if (filteredGames.length === 0) return null;
    const targetId = activeShelfGameId || spotlightGameId;
    return (targetId ? filteredGames.find((g) => g.id === targetId) : null) || filteredGames[0];
  }, [filteredGames, activeShelfGameId, spotlightGameId]);

  useEffect(() => {
    if (!onSpotlightCoverChange) return;
    if (!spotlightGame) {
      onSpotlightCoverChange(null);
      return;
    }
    const candidates = getCoverCandidates(spotlightGame);
    onSpotlightCoverChange(candidates[0] ?? null);
  }, [spotlightGame, onSpotlightCoverChange]);

  useEffect(() => {
    return () => {
      onSpotlightCoverChange?.(null);
    };
  }, [onSpotlightCoverChange]);

  // One dedicated shelf level per platform!
  const platformShelves = useMemo(() => {
    const groups: { platform: PlatformType; games: GameEntry[] }[] = [];
    for (const platform of SHELF_PLATFORM_ORDER) {
      const items = filteredGames.filter((g) => g.platform === platform);
      if (items.length > 0) {
        groups.push({ platform, games: items });
      }
    }
    return groups;
  }, [filteredGames]);

  // Compute exact number of boxes fitting on a single non-wrapping shelf row (with room for +1 hovered expanded box)
  const hasVisibleShelf =
    selectedCategory !== "uninstalled" &&
    !loading &&
    effectiveViewMode === "shelf" &&
    filteredGames.length > 0;

  useEffect(() => {
    if (!hasVisibleShelf) return;
    const el = shelfContainerRef.current;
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
  }, [hasVisibleShelf, boxSize]);

  const handleSpinRoulette = () => {
    if (filteredGames.length < 2) return;
    setRouletteOpen(true);
  };

  const handleOpenGameFromRoulette = useCallback(
    (game: GameEntry) => {
      setRouletteOpen(false);
      window.setTimeout(() => {
        const el = document.querySelector<HTMLElement>(
          `[data-box-game-id="${CSS.escape(game.id)}"]`
        );
        if (el) {
          el.scrollIntoView({ behavior: "instant" as ScrollBehavior, block: "center" });
        }
        openCaseFromElement(game, el);
      }, 40);
    },
    [openCaseFromElement]
  );

  const handlePickExe = async () => {
    const path = await api.pickExecutable("Sélectionner l'exécutable (.exe)");
    if (path) {
      setManualExe(path);
      if (!manualName.trim()) {
        const parts = path.split(/[\\/]/);
        const file = parts[parts.length - 1] || "";
        setManualName(file.replace(/\.exe$/i, ""));
      }
    }
  };

  const handlePickCover = async () => {
    const path = await api.pickImage();
    if (path) setManualCover(path);
  };

  const handleSubmitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim() || !manualExe.trim()) return;
    setSubmitting(true);
    try {
      await onAddManualGame(manualName.trim(), manualExe.trim(), manualCover.trim() || undefined);
      setManualName("");
      setManualExe("");
      setManualCover("");
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const platformFilters: { id: PlatformType | "all"; label: string }[] = [
    { id: "all", label: "Toutes" },
    { id: "steam", label: "Steam" },
    { id: "xbox", label: "Xbox" },
    { id: "epic", label: "Epic" },
    { id: "ubisoft", label: "Ubisoft" },
    { id: "battlenet", label: "Battle.net" },
    { id: "windows", label: "Windows" },
    { id: "manual", label: "Manuels" },
  ];

  const cycleSort = () => {
    setSortMode((prev) =>
      prev === "az" ? "playtime" : prev === "playtime" ? "za" : "az"
    );
  };

  const sortLabel: Record<SortMode, string> = {
    az: "A → Z",
    za: "Z → A",
    playtime: "Temps de jeu",
  };

  return (
    <div className="flex h-full flex-col">
      {/* Category Tabs + Actions */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-2xl border border-white/8 bg-[#121622] p-1">
          <button
            onClick={() => setSelectedCategory("game")}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              selectedCategory === "game"
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/25"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Gamepad2 className="h-3.5 w-3.5" />
            Jeux vidéo
            <span className="rounded-md bg-black/25 px-1.5 py-0.5 text-[10px]">
              {categoryCounts.game}
            </span>
          </button>

          <button
            onClick={() => setSelectedCategory("uninstalled")}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              selectedCategory === "uninstalled"
                ? "bg-sky-600 text-white shadow-md shadow-sky-600/25"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            Non installés
            <span className="rounded-md bg-black/25 px-1.5 py-0.5 text-[10px]">
              {uninstalledGames.length}
            </span>
          </button>

          <button
            onClick={() => setSelectedCategory("software")}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              selectedCategory === "software"
                ? "bg-amber-500 text-slate-950 shadow-md shadow-amber-500/25"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            Logiciels &amp; Apps
            <span className="rounded-md bg-black/20 px-1.5 py-0.5 text-[10px]">
              {categoryCounts.software}
            </span>
          </button>

          <button
            onClick={() => setSelectedCategory("all")}
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              selectedCategory === "all"
                ? "bg-white/15 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Tous
            <span className="rounded-md bg-black/25 px-1.5 py-0.5 text-[10px]">
              {categoryCounts.all}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {fetchingCovers && (
            <span className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-[11px] font-medium text-indigo-300">
              Chargement des visuels...
            </span>
          )}

          {selectedCategory !== "software" &&
            selectedCategory !== "uninstalled" &&
            filteredGames.length >= 2 && (
            <button
              onClick={handleSpinRoulette}
              title="Lancer la roulette 3D de boîtes de jeux"
              className="flex items-center gap-1.5 rounded-xl border border-fuchsia-500/35 bg-fuchsia-500/15 px-3 py-2 text-xs font-bold text-fuchsia-200 transition hover:bg-fuchsia-500/25 hover:text-white"
            >
              <Dices className="h-3.5 w-3.5" />
              Au hasard
            </button>
          )}

          {selectedCategory !== "software" && (
            <div className="inline-flex rounded-xl border border-white/10 bg-[#121622] p-0.5">
              <button
                onClick={() => setViewMode("shelf")}
                title="Vue Étagère 3D par plateforme"
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  viewMode === "shelf"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Library className="h-3.5 w-3.5" />
                Étagère
              </button>
              <button
                onClick={() => setViewMode("grid")}
                title="Vue Grille"
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  viewMode === "grid"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Grille
              </button>
            </div>
          )}

          {hiddenCount > 0 && (
            <button
              onClick={onRestoreHidden}
              title="Restaurer tous les éléments masqués"
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#121622] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <Eye className="h-3.5 w-3.5 text-slate-400" />
              Masqués ({hiddenCount})
            </button>
          )}

          <button
            onClick={cycleSort}
            title="Changer l'ordre de tri"
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#121622] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <ArrowDownAZ className="h-3.5 w-3.5 text-indigo-400" />
            {sortLabel[sortMode]}
          </button>

          <button
            onClick={() => setModalOpen(true)}
            className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            Ajouter (.exe)
          </button>
        </div>
      </div>

      {/* Platform Filter Pills: ONLY shown in Grid mode for installed items */}
      {selectedCategory !== "uninstalled" && effectiveViewMode === "grid" && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          {platformFilters
            .filter((f) => f.id === "all" || (platformCounts[f.id] ?? 0) > 0)
            .map((f) => {
              const active = selectedPlatform === f.id;
              return (
                <button
                  key={f.id}
                  onClick={() => setSelectedPlatform(f.id)}
                  className={`flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-white/15 text-white ring-1 ring-white/20"
                      : "bg-white/5 text-slate-400 hover:bg-white/10 hover:text-slate-200"
                  }`}
                >
                  {f.label}
                  <span className="rounded-md bg-black/30 px-1.5 py-0.5 text-[10px] text-slate-300">
                    {platformCounts[f.id] ?? 0}
                  </span>
                </button>
              );
            })}
        </div>
      )}

      {/* Content */}
      {selectedCategory === "uninstalled" ? (
        <UninstalledGamesShelf
          games={uninstalledGames}
          searchQuery={searchQuery}
          sortMode={sortMode}
          viewMode={viewMode}
          boxSize={boxSize}
          onInstallGame={onInstallUninstalledGame}
          onNameResolved={onUninstalledNameResolved}
          onInstallCompleted={onInstallCompleted}
        />
      ) : loading ? (
        <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
          Analyse des bibliothèques...
        </div>
      ) : filteredGames.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-10 text-center">
          {selectedCategory === "software" ? (
            <Wrench className="mb-3 h-10 w-10 text-slate-600" />
          ) : (
            <Gamepad2 className="mb-3 h-10 w-10 text-slate-600" />
          )}
          <p className="text-base font-semibold text-slate-200">
            {selectedCategory === "software"
              ? "Aucun logiciel dans cette catégorie"
              : "Aucun jeu trouvé"}
          </p>
        </div>
      ) : effectiveViewMode === "shelf" ? (
        <div className="flex flex-col gap-6 pb-12">
          {/* Spotlight Inspector Bar for the pulled-out game box */}
          {spotlightGame && (
            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-r from-[#141929] via-[#101420] to-[#0d1019] p-4 shadow-2xl">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                {/* Full Cover Preview */}
                <div
                  className={`h-40 w-28 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-gradient-to-br shadow-2xl ${
                    (PLATFORM_META[spotlightGame.platform] || PLATFORM_META.manual).gradient
                  }`}
                >
                  <GameCover game={spotlightGame} />
                </div>

                {/* Details */}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-lg px-2.5 py-0.5 text-[11px] font-bold ring-1 ${
                        (PLATFORM_META[spotlightGame.platform] || PLATFORM_META.manual).badge
                      }`}
                    >
                      {(PLATFORM_META[spotlightGame.platform] || PLATFORM_META.manual).label}
                    </span>
                    {spotlightGame.installDrive && (
                      <span className="flex items-center gap-1 rounded-lg bg-white/8 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                        <HardDrive className="h-3 w-3 text-indigo-400" />
                        Disque {spotlightGame.installDrive}
                      </span>
                    )}
                  </div>

                  <h3 className="mt-2 truncate text-xl font-extrabold tracking-tight text-white">
                    {spotlightGame.name}
                  </h3>

                  <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-300">
                    <span className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-indigo-400" />
                      <span className="text-slate-400">Temps de jeu :</span>
                      <strong className="text-white">
                        {formatPlaytime(spotlightGame.playtimeMinutes)}
                      </strong>
                    </span>

                    {spotlightGame.lastPlayed && (
                      <span className="flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-indigo-400" />
                        <span className="text-slate-400">Dernière session :</span>
                        <strong className="text-white">
                          {formatLastPlayed(spotlightGame.lastPlayed)}
                        </strong>
                      </span>
                    )}
                  </div>

                  {spotlightGame.installDir && (
                    <p
                      className="mt-2 truncate text-[11px] text-slate-500"
                      title={spotlightGame.installDir}
                    >
                      {spotlightGame.installDir}
                    </p>
                  )}
                </div>

                {/* Read-Only Hint (All launch & management actions live inside the opened 3D game case) */}
                <div className="hidden shrink-0 items-center gap-2 rounded-xl border border-white/8 bg-white/[0.03] px-3.5 py-2 text-[11px] font-medium text-slate-400 md:flex">
                  <Disc3 className="h-4 w-4 text-indigo-400" />
                  <span>Clique sur la boîte pour ouvrir</span>
                </div>
              </div>
            </div>
          )}

          {/* One Dedicated Realistic Retail Bookcase Shelf Per Platform (chunked into non-wrapping rows with wooden planks!) */}
          <div ref={shelfContainerRef} className="space-y-8 pt-1">
            {platformShelves.map(({ platform, games: shelfGames }) => {
              const shelfMeta = PLATFORM_META[platform] || PLATFORM_META.manual;
              const rows: GameEntry[][] = [];
              for (let i = 0; i < shelfGames.length; i += boxesPerRow) {
                rows.push(shelfGames.slice(i, i + boxesPerRow));
              }

              return (
                <section
                  key={platform}
                  className="shelf-cabinet relative rounded-2xl border border-white/10"
                >
                  {rows.map((rowGames, rowIdx) => {
                    const isFirstRow = rowIdx === 0;
                    const isLastRow = rowIdx === rows.length - 1;

                    return (
                      <div key={`${platform}-row-${rowIdx}`} className="relative">
                        {/* Realistic Overhead Showcase LED Strip illuminating the tops of the retail cases on every tier */}
                        <div className="shelf-led-bar pointer-events-none absolute inset-x-10 top-0 h-[2px] rounded-full opacity-80" />
                        <div
                          className={`pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-white/[0.06] via-white/[0.015] to-transparent ${
                            isFirstRow ? "rounded-t-2xl" : ""
                          }`}
                        />

                        {/* Single non-wrapping row sized to fit +1 hovered box -> zero end-of-line wrap flicker & every row rests on wood! */}
                        <div
                          className="shelf-perspective flex flex-nowrap items-end gap-x-[2px] px-6 pb-0 pt-7"
                          onMouseLeave={() => {
                            if (!activeCase) setActiveShelfGameId(null);
                          }}
                        >
                          {rowGames.map((game) => {
                      const meta = PLATFORM_META[game.platform] || PLATFORM_META.manual;
                      const isActive = activeShelfGameId === game.id;
                      const isThisCase = activeCase?.game.id === game.id;
                      const caseStage = isThisCase ? activeCase.stage : undefined;
                      const isSwappedToHD =
                        isThisCase && (caseStage === "open-hd" || caseStage === "launching");
                      const isDoorOpen =
                        caseStage === "open" || caseStage === "open-hd" || caseStage === "launching";
                      const isDoorClosing = caseStage === "closing-door" || caseStage === "returning";
                      const coverPreview = getCoverCandidates(game)[0];
                      const isXbox = game.platform === "xbox";

                      // Exact 3D transform for THIS shelf .box-3d while zooming, opening, or closing!
                      let boxInlineTransform: string | undefined;
                      if (isThisCase && activeCase) {
                        const { dx, dy, zoomScale, halfZoomW } = activeCase;
                        if (caseStage === "zoomed") {
                          boxInlineTransform = `translate3d(${dx}px, ${dy}px, 50px) scale(${zoomScale}) rotateX(0deg) rotateY(10deg)`;
                        } else if (caseStage === "open" || caseStage === "open-hd" || caseStage === "launching") {
                          boxInlineTransform = `translate3d(${dx + halfZoomW}px, ${dy}px, 60px) scale(${zoomScale}) rotateX(0deg) rotateY(0deg)`;
                        } else if (caseStage === "closing-door") {
                          boxInlineTransform = `translate3d(${dx}px, ${dy}px, 50px) scale(${zoomScale}) rotateX(0deg) rotateY(0deg)`;
                        }
                        // For "returning": leave undefined so CSS glides THIS EXACT BOX directly back to its natural resting vertical spine!
                      }

                      // Center 3D camera vanishing point dead-on the opened box in viewport center!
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
                          data-active-box={isActive && !activeCase ? "true" : "false"}
                          data-case-stage={
                            caseStage === "open-hd" ? "open" : caseStage
                          }
                          data-box-game-id={game.id}
                          style={
                            slotPerspectiveOrigin
                              ? { perspectiveOrigin: slotPerspectiveOrigin }
                              : undefined
                          }
                          onMouseEnter={() => {
                            if (!activeCase) {
                              setActiveShelfGameId(game.id);
                              setSpotlightGameId(game.id);
                            }
                          }}
                          onMouseMove={(e) => {
                            if (activeCase) return;
                            const rect = e.currentTarget.getBoundingClientRect();
                            const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
                            const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
                            const ry = 14 + nx * 12;
                            const rx = 2 - ny * 8;
                            const gx = Math.round(((e.clientX - rect.left) / rect.width) * 100);
                            const gy = Math.round(((e.clientY - rect.top) / rect.height) * 100);
                            e.currentTarget.style.setProperty("--ry", `${ry.toFixed(1)}deg`);
                            e.currentTarget.style.setProperty("--rx", `${rx.toFixed(1)}deg`);
                            e.currentTarget.style.setProperty("--gx", `${gx}%`);
                            e.currentTarget.style.setProperty("--gy", `${gy}%`);
                          }}
                          onMouseLeave={(e) => {
                            if (activeCase) return;
                            e.currentTarget.style.setProperty("--ry", "14deg");
                            e.currentTarget.style.setProperty("--rx", "2deg");
                            e.currentTarget.style.setProperty("--gx", "24%");
                            e.currentTarget.style.setProperty("--gy", "20%");
                          }}
                          onFocus={() => {
                            if (!activeCase) {
                              setActiveShelfGameId(game.id);
                              setSpotlightGameId(game.id);
                            }
                          }}
                          onClick={(e) => {
                            if (!activeCase) openCaseFromElement(game, e.currentTarget);
                          }}
                          onKeyDown={(e) => {
                            if (!activeCase && (e.key === "Enter" || e.key === " ")) {
                              e.preventDefault();
                              openCaseFromElement(game, e.currentTarget);
                            }
                          }}
                          className={`box-slot cursor-pointer ${isSwappedToHD ? "pointer-events-none opacity-0" : ""}`}
                        >
                          <div
                            className="box-3d"
                            style={boxInlineTransform ? { transform: boxInlineTransform } : undefined}
                          >
                            {/* === SPINE (Tranche réaliste de boîte magasin — même objet du début à la fin!) === */}
                            <div
                              className={`box-face box-spine relative flex flex-col overflow-hidden rounded-[2px] border shadow-[inset_3px_0_5px_rgba(255,255,255,0.22),inset_-3px_0_8px_rgba(0,0,0,0.85)] ${meta.shellBorder} ${meta.shellBg}`}
                            >
                              {/* Translucent top plastic rim */}
                              <div className={`h-[4px] w-full shrink-0 opacity-90 ${meta.shellBg}`} />

                              {/* Paper spine insert */}
                              <div className="relative flex flex-1 flex-col overflow-hidden mx-[1.5px] mb-[3px] rounded-[1px] bg-[#11151f]">
                                {/* Cover mood bleed on spine */}
                                {coverPreview && (
                                  <img
                                    src={coverPreview}
                                    alt=""
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-0 h-full w-full scale-150 object-cover opacity-35 blur-[2px]"
                                  />
                                )}
                                <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/20 via-black/45 to-black/80" />

                                {/* Official Retail Spine Header (Xbox grey/green band, Steam/Epic/Ubisoft logo) */}
                                <div
                                  className={`relative z-10 flex h-12 shrink-0 flex-col items-center justify-center gap-0.5 border-b border-black/30 px-0.5 2xl:h-14 ${meta.spineTopBg} ${meta.spineTopText}`}
                                >
                                  <PlatformLogo platform={game.platform} className="h-4 w-4 2xl:h-5 2xl:w-5" />
                                  <span className="text-[6.5px] font-black tracking-widest 2xl:text-[8px]">
                                    {meta.short}
                                  </span>
                                </div>

                                {/* Vertical Printed Spine Title */}
                                <div className="relative z-10 flex flex-1 items-center justify-center overflow-hidden px-1 py-3">
                                  <span className="spine-title max-h-full truncate text-xs font-extrabold tracking-wide text-white drop-shadow-[0_1px_3px_rgba(0,0,0,1)] 2xl:text-sm">
                                    {game.name}
                                  </span>
                                </div>

                                {/* Bottom Retail Disc/Publisher Stamp */}
                                <div className="relative z-10 flex h-7 shrink-0 flex-col items-center justify-center border-t border-white/10 bg-black/55">
                                  <Disc3 className="h-2.5 w-2.5 text-white/55" />
                                </div>
                              </div>

                              {/* Realistic cellophane spine specular crease */}
                              <div className="pointer-events-none absolute inset-y-0 left-[2px] z-20 w-[1.5px] bg-white/30" />
                              <div className="pointer-events-none absolute inset-y-0 right-[2px] z-20 w-[1.5px] bg-black/65" />
                            </div>

                            {/* === HINGED FRONT COVER DOOR (Même couverture qui pivote en 3D à l'ouverture!) === */}
                            <div
                              className={`box-front-hinge ${
                                isDoorOpen
                                  ? "box-front-hinge-open"
                                  : isDoorClosing
                                    ? "box-front-hinge-closing"
                                    : ""
                              }`}
                            >
                              <div
                                className={`box-face box-front polycarbonate-shell flex flex-col overflow-hidden rounded-r-[11px] rounded-l-[2px] border-[1.5px] ${meta.shellBorder} ${meta.shellBg}`}
                              >
                                {/* Molded translucent plastic outer rim */}
                                <div className="relative flex h-full w-full flex-col pt-[6px] pr-[6px] pb-[6px] pl-[2px]">
                                  <div className="pointer-events-none absolute inset-x-0 top-0 h-[6px] bg-gradient-to-b from-white/38 via-white/10 to-transparent" />
                                  <div className="pointer-events-none absolute right-[1px] top-1/2 z-30 h-10 w-[4px] -translate-y-1/2 rounded-l-full bg-black/55 shadow-[inset_1px_0_1px_rgba(255,255,255,0.3)]" />

                                  {/* Inner Retail Printed Cover Sleeve */}
                                  <div className="relative flex h-full w-full flex-col overflow-hidden rounded-r-[7px] rounded-l-[1px] bg-[#0b0e15] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]">
                                    <div
                                      className={`relative z-10 flex shrink-0 items-center justify-between px-2.5 ${
                                        isXbox
                                          ? "h-8 border-b-[2px] border-[#9bf00b]/50"
                                          : "h-7 border-b border-white/15"
                                      } ${meta.headerBg} ${meta.headerText}`}
                                    >
                                      <span className="flex items-center gap-1.5 text-[10px] font-black tracking-wider drop-shadow-sm">
                                        <PlatformLogo
                                          platform={game.platform}
                                          className={isXbox ? "h-4 w-4" : "h-3.5 w-3.5"}
                                        />
                                        <span>{meta.edition}</span>
                                      </span>
                                      {isXbox ? (
                                        <span className="rounded-sm bg-black/30 px-1 py-[1px] text-[6.5px] font-bold tracking-wider text-emerald-100">
                                          SERIES X • PC
                                        </span>
                                      ) : (
                                        <span className="text-[7px] font-bold tracking-widest opacity-70">
                                          PC
                                        </span>
                                      )}
                                      <div className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-white/35" />
                                    </div>

                                    {/* Full Unobstructed Retail Cover Artwork */}
                                    <div
                                      className={`relative flex-1 overflow-hidden bg-gradient-to-br ${meta.gradient}`}
                                    >
                                      <GameCover game={game} compact />

                                      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/65 to-transparent px-3 pb-2.5 pt-10">
                                        <p className="line-clamp-2 text-xs font-extrabold leading-tight text-white drop-shadow-[0_1px_3px_rgba(0,0,0,1)] 2xl:text-sm">
                                          {game.name}
                                        </p>
                                        <div className="mt-1.5 flex items-center justify-between">
                                          <span className="flex h-4 items-center justify-center rounded-[2px] border border-white/45 bg-black/75 px-1.5 text-[7px] font-black leading-none text-white shadow">
                                            PC
                                          </span>
                                          <PlatformLogo
                                            platform={game.platform}
                                            className="h-3.5 w-3.5 text-white/85 drop-shadow"
                                          />
                                        </div>
                                      </div>

                                      <div className="pointer-events-none absolute inset-y-0 left-0 w-3.5 bg-gradient-to-r from-black/60 via-white/10 to-transparent" />
                                      <div className="pointer-events-none absolute inset-y-0 left-[6px] w-[1px] bg-white/25" />
                                      <div className="plastic-gloss pointer-events-none absolute inset-0" />
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {/* Physical Inside-Left Plastic Shell & Glossy Paper Backing */}
                              {isThisCase && <GameCaseBookletShell game={game} />}
                            </div>

                            {/* === INSIDE RIGHT TRAY + BLU-RAY DISC (during opening/closing swing) === */}
                            {isThisCase && (
                              <GameCaseDiscTray
                                game={game}
                                coverSrc={coverPreview}
                                isOpen={isDoorOpen}
                              />
                            )}

                            {/* === TOP, BOTTOM, BACK & RIGHT MOLDED PLASTIC CASE EDGES === */}
                            <div
                              className={`box-face box-top rounded-r-[6px] border border-white/25 shadow-[inset_0_2px_6px_rgba(255,255,255,0.38)] ${meta.shellBg}`}
                            />
                            <div
                              className={`box-face box-bottom rounded-r-[6px] border border-white/10 shadow-inner ${meta.shellBg}`}
                            />
                            <div
                              className={`box-face box-back rounded-l-[10px] border border-white/10 ${meta.shellBg}`}
                            />
                            <div
                              className={`box-face box-right flex flex-col items-center justify-between py-6 rounded-[2px] border border-white/25 shadow-[inset_0_0_8px_rgba(0,0,0,0.75)] ${meta.shellBg}`}
                            >
                              <div className="h-3 w-[3px] rounded-full bg-white/30" />
                              {/* Molded retail thumb-open indent */}
                              <div className="h-14 w-2.5 rounded-full border border-white/20 bg-black/55 shadow-[inset_0_2px_4px_rgba(0,0,0,0.9)]" />
                              <div className="h-3 w-[3px] rounded-full bg-white/30" />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                        </div>

                        {/* Realistic Dark Wood Store Shelf Plank beneath EVERY row */}
                        {isLastRow ? (
                          <div className="shelf-wood-plank relative flex h-8 w-full items-center justify-between rounded-b-2xl border-t border-white/15 px-5">
                            <div className="flex items-center gap-2.5">
                              <span
                                className="flex h-5 w-5 items-center justify-center rounded-md border border-white/15 bg-black/50 text-white shadow-inner"
                              >
                                <PlatformLogo platform={platform} className="h-3.5 w-3.5" />
                              </span>
                              <span className="text-xs font-extrabold uppercase tracking-[0.18em] text-slate-200 drop-shadow">
                                {shelfMeta.label}
                              </span>
                              <span className="rounded bg-black/45 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                                {shelfGames.length} {shelfGames.length > 1 ? "boîtes" : "boîte"}
                              </span>
                            </div>
                            <span className="text-[10px] font-medium text-slate-400">
                              Clique sur une boîte pour l&apos;ouvrir en 3D
                            </span>
                          </div>
                        ) : (
                          <div className="shelf-wood-plank relative flex h-5 w-full items-center justify-between border-y border-white/12 px-5">
                            <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-slate-400/80">
                              {shelfMeta.label} • Rangée {rowIdx + 1}/{rows.length}
                            </span>
                            <span className="text-[9px] font-medium text-slate-500">
                              {rowGames.length} {rowGames.length > 1 ? "boîtes" : "boîte"}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        /* Classic Grid View (used for Logiciels & Apps or when user toggles Grille) */
        <div className="grid grid-cols-2 gap-4 pb-6 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
          {filteredGames.map((game) => {
            const meta = PLATFORM_META[game.platform] || PLATFORM_META.manual;

            return (
              <div
                key={game.id}
                tabIndex={0}
                role="button"
                data-gamepad-focusable="true"
                onClick={() => onLaunchGame(game)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onLaunchGame(game);
                  }
                }}
                className="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-white/8 bg-[#121622] transition-all duration-200 hover:-translate-y-1 hover:border-indigo-500/40 hover:shadow-xl hover:shadow-indigo-950/50 focus:-translate-y-1"
              >
                <div
                  className={`relative aspect-[2/3] w-full overflow-hidden bg-gradient-to-br ${meta.gradient}`}
                >
                  <GameCover game={game} />

                  <span
                    className={`absolute left-2.5 top-2.5 rounded-lg px-2 py-0.5 text-[10px] font-semibold backdrop-blur-md ring-1 ${meta.badge}`}
                  >
                    {meta.label}
                  </span>

                  <div className="absolute right-2 top-2 z-30 flex items-center gap-1 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
                    <button
                      data-gamepad-ignore="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleCategory(game);
                      }}
                      title={
                        game.category === "software"
                          ? "Remettre cet élément dans Jeux vidéo"
                          : "Déplacer cet élément dans Logiciels & Apps"
                      }
                      className="flex items-center gap-1 rounded-lg bg-black/80 px-2 py-1 text-[10px] font-bold text-amber-200 ring-1 ring-white/15 backdrop-blur-md transition hover:bg-amber-500 hover:text-slate-950"
                    >
                      {game.category === "software" ? (
                        <>
                          <Gamepad2 className="h-3 w-3" />
                          <span>→ Jeux</span>
                        </>
                      ) : (
                        <>
                          <Wrench className="h-3 w-3" />
                          <span>→ Logiciels</span>
                        </>
                      )}
                    </button>

                    <button
                      data-gamepad-ignore="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        onHideItem(game);
                      }}
                      title="Masquer cet élément"
                      className="rounded-lg bg-black/70 p-1.5 text-slate-300 backdrop-blur-md transition hover:bg-slate-700 hover:text-white"
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                    </button>

                    {game.isManual && (
                      <button
                        data-gamepad-ignore="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveManualGame(game.id);
                        }}
                        title="Retirer cet ajout manuel"
                        className="rounded-lg bg-black/70 p-1.5 text-slate-300 backdrop-blur-md transition hover:bg-rose-600 hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="pointer-events-none absolute inset-0 z-10 flex items-end bg-gradient-to-t from-black/85 via-black/20 to-transparent p-3 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus:opacity-100">
                    <span className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 py-2.5 text-xs font-bold text-white shadow-lg shadow-indigo-500/30 transition hover:bg-indigo-400">
                      <Play className="h-3.5 w-3.5 fill-current" />
                      {game.category === "software" ? "Lancer" : "Jouer"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                  <p className="truncate text-xs font-semibold text-slate-100" title={game.name}>
                    {game.name}
                  </p>
                  {game.playtimeMinutes ? (
                    <span className="shrink-0 text-[10px] font-medium text-slate-400">
                      {formatPlaytime(game.playtimeMinutes)}
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Manual Game Modal */}
      {modalOpen && (
        <div
          data-gamepad-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#121622] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-white">Ajouter un jeu ou logiciel</h2>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitManual} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Exécutable (.exe) *
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={manualExe}
                    onChange={(e) => setManualExe(e.target.value)}
                    placeholder="C:\Jeux\MonJeu\game.exe"
                    className="flex-1 rounded-xl border border-white/10 bg-[#0a0d14] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handlePickExe}
                    className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/15"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    Parcourir
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Nom *</label>
                <input
                  type="text"
                  required
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Ex: Cyberpunk 2077"
                  className="w-full rounded-xl border border-white/10 bg-[#0a0d14] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Jaquette / Image (optionnel — recherchée automatiquement si vide)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualCover}
                    onChange={(e) => setManualCover(e.target.value)}
                    placeholder="Chemin vers une image (.jpg, .png)"
                    className="flex-1 rounded-xl border border-white/10 bg-[#0a0d14] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handlePickCover}
                    className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/15"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    Image
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/5"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submitting || !manualName.trim() || !manualExe.trim()}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {submitting ? "Ajout..." : "Ajouter"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Studio Backdrop & Seamless 1:1 Hi-DPI Hero-Swap Opened Box */}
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
                (CASE_INTERIOR_THEME[activeCase.game.platform] || CASE_INTERIOR_THEME.manual)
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

          {/* UNIFIED 1:1 NATIVE HI-DPI OPENED BOX (Hero Swap: replaces shelf box as ONE solid razor-sharp 3D object!) */}
          {hdBounds && (activeCase.stage === "open-hd" || activeCase.stage === "launching") && (
            <GameCaseOpenHD
              game={activeCase.game}
              coverSrc={getCoverCandidates(activeCase.game)[0]}
              bounds={hdBounds}
              modProfiles={modProfiles}
              launching={activeCase.stage === "launching"}
              onLaunch={launchFromActiveCase}
              onCloseImmediate={closeActiveCaseImmediate}
              onCloseAnimated={closeActiveCase}
              onOpenGameMods={onOpenGameMods}
              onToggleCategory={onToggleCategory}
              onHideItem={onHideItem}
              onRemoveManualGame={onRemoveManualGame}
            />
          )}

          <GameLaunchCurtain game={activeCase.game} visible={launchCurtainVisible} />
        </div>
      )}

      {/* 3D Top-Down Circular Game Box Roulette */}
      {rouletteOpen && filteredGames.length >= 2 && (
        <GameRouletteModal
          games={filteredGames}
          onClose={() => setRouletteOpen(false)}
          onOpenGameCase={handleOpenGameFromRoulette}
          onLaunchGame={onLaunchGame}
        />
      )}
    </div>
  );
}
