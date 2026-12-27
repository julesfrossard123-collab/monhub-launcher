import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownAZ,
  Calendar,
  Clock,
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
import { PlatformLogo } from "./PlatformLogos";
import type { GameEntry, ItemCategory, PlatformType } from "../types";

interface GamesViewProps {
  games: GameEntry[];
  searchQuery: string;
  loading: boolean;
  fetchingCovers: boolean;
  hiddenCount: number;
  onLaunchGame: (game: GameEntry) => void;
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
  searchQuery,
  loading,
  fetchingCovers,
  hiddenCount,
  onLaunchGame,
  onAddManualGame,
  onRemoveManualGame,
  onToggleCategory,
  onHideItem,
  onRestoreHidden,
}: GamesViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<ItemCategory | "all">("game");
  const [selectedPlatform, setSelectedPlatform] = useState<PlatformType | "all">("all");
  const [sortMode, setSortMode] = useState<SortMode>("az");
  const [viewMode, setViewMode] = useState<ViewMode>("shelf");
  const [activeShelfGameId, setActiveShelfGameId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [manualName, setManualName] = useState("");
  const [manualExe, setManualExe] = useState("");
  const [manualCover, setManualCover] = useState("");
  const [submitting, setSubmitting] = useState(false);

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
    return filteredGames.find((g) => g.id === activeShelfGameId) || filteredGames[0];
  }, [filteredGames, activeShelfGameId]);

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

      {/* Platform Filter Pills: ONLY shown in Grid mode (Shelf mode already has 1 shelf per platform!) */}
      {effectiveViewMode === "grid" && (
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
      {loading ? (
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
                  className={`h-36 w-24 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-gradient-to-br shadow-2xl ${
                    (PLATFORM_META[spotlightGame.platform] || PLATFORM_META.manual).gradient
                  }`}
                >
                  <GameCover game={spotlightGame} compact />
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

                {/* Quick Actions */}
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    onClick={() => onLaunchGame(spotlightGame)}
                    className="flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-xs font-bold text-white shadow-lg shadow-indigo-600/30 transition hover:bg-indigo-500 active:scale-[0.98]"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Jouer
                  </button>

                  <button
                    onClick={() => onToggleCategory(spotlightGame)}
                    title={
                      spotlightGame.category === "software"
                        ? "Déplacer dans Jeux vidéo"
                        : "Déplacer dans Logiciels & Apps"
                    }
                    className="rounded-xl border border-white/10 bg-white/5 p-3 text-slate-300 transition hover:bg-amber-500 hover:text-slate-950"
                  >
                    {spotlightGame.category === "software" ? (
                      <Gamepad2 className="h-4 w-4" />
                    ) : (
                      <Wrench className="h-4 w-4" />
                    )}
                  </button>

                  <button
                    onClick={() => onHideItem(spotlightGame)}
                    title="Masquer ce jeu"
                    className="rounded-xl border border-white/10 bg-white/5 p-3 text-slate-300 transition hover:bg-rose-600 hover:text-white"
                  >
                    <EyeOff className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* One Dedicated Realistic Retail Bookcase Shelf Per Platform */}
          <div className="space-y-8 pt-1">
            {platformShelves.map(({ platform, games: shelfGames }) => {
              const shelfMeta = PLATFORM_META[platform] || PLATFORM_META.manual;

              return (
                <section
                  key={platform}
                  className="shelf-cabinet relative rounded-2xl border border-white/8"
                >
                  {/* Soft overhead store display spotlight */}
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-16 rounded-t-2xl bg-gradient-to-b from-white/[0.04] to-transparent" />

                  {/* Shelf Row: no nested overflow-x-auto so vertical page scroll never traps! */}
                  <div
                    className="shelf-perspective flex flex-wrap items-end gap-x-[2px] gap-y-8 px-6 pb-0 pt-7"
                    onMouseLeave={() => setActiveShelfGameId(null)}
                  >
                    {shelfGames.map((game) => {
                      const meta = PLATFORM_META[game.platform] || PLATFORM_META.manual;
                      const isActive = activeShelfGameId === game.id;
                      const coverPreview = getCoverCandidates(game)[0];
                      const isXbox = game.platform === "xbox";

                      return (
                        <div
                          key={game.id}
                          tabIndex={0}
                          role="button"
                          data-gamepad-focusable="true"
                          data-active-box={isActive ? "true" : "false"}
                          onMouseEnter={() => setActiveShelfGameId(game.id)}
                          onFocus={() => setActiveShelfGameId(game.id)}
                          onClick={() => onLaunchGame(game)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onLaunchGame(game);
                            }
                          }}
                          className="box-slot cursor-pointer"
                        >
                          <div className="box-3d">
                            {/* === SPINE (Tranche réaliste de boîte magasin) === */}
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

                            {/* === FRONT CASE (Vraie boîte magasin en polycarbonate 3D) === */}
                            <div
                              className={`box-face box-front flex flex-col overflow-hidden rounded-r-[11px] rounded-l-[2px] border-[1.5px] shadow-[0_26px_52px_rgba(0,0,0,0.92)] ${meta.shellBorder} ${meta.shellBg}`}
                            >
                              {/* Molded translucent plastic outer rim (Xbox emerald green / Steam navy / Epic obsidian) */}
                              <div className="relative flex h-full w-full flex-col pt-[5px] pr-[5px] pb-[5px] pl-[2px]">
                                {/* Top molded plastic emboss lip */}
                                <div className="pointer-events-none absolute inset-x-0 top-0 h-[5px] bg-gradient-to-b from-white/30 to-transparent" />

                                {/* Inner Retail Printed Cover Sleeve */}
                                <div className="relative flex h-full w-full flex-col overflow-hidden rounded-r-[7px] rounded-l-[1px] bg-[#0b0e15] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]">
                                  {/* Official Platform Retail Banner (e.g. authentic Xbox green top bar with logo) */}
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

                                    {/* Printed title & subtle retail corner mark at bottom of cover */}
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

                                    {/* Realistic molded plastic hinge crease on left edge */}
                                    <div className="pointer-events-none absolute inset-y-0 left-0 w-3.5 bg-gradient-to-r from-black/60 via-white/10 to-transparent" />
                                    <div className="pointer-events-none absolute inset-y-0 left-[6px] w-[1px] bg-white/25" />

                                    {/* Cellophane / polycarbonate gloss sweep */}
                                    <div className="plastic-gloss pointer-events-none absolute inset-0" />
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* === TOP, BACK & RIGHT MOLDED PLASTIC CASE EDGES === */}
                            <div
                              className={`box-face box-top rounded-r-[6px] border border-white/20 shadow-[inset_0_2px_4px_rgba(255,255,255,0.25)] ${meta.shellBg}`}
                            />
                            <div
                              className={`box-face box-back rounded-l-[10px] border border-white/10 ${meta.shellBg}`}
                            />
                            <div
                              className={`box-face box-right flex flex-col items-center justify-center rounded-[2px] border border-white/20 shadow-inner ${meta.shellBg}`}
                            >
                              {/* Molded retail thumb-open indent */}
                              <div className="h-12 w-2 rounded-full border border-white/15 bg-black/45 shadow-inner" />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Realistic Dark Wood Store Shelf Plank with Engraved Platform Plaque */}
                  <div className="shelf-wood-plank relative flex h-8 w-full items-center justify-between rounded-b-2xl border-t border-white/15 px-5">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-md border border-white/15 bg-black/50 text-white shadow-inner`}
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
                    <span className="text-[10px] font-medium text-slate-500">
                      Clique sur une boîte pour lancer le jeu
                    </span>
                  </div>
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

                  <div className="absolute right-2 top-2 flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
                    <button
                      data-gamepad-ignore="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleCategory(game);
                      }}
                      title={
                        game.category === "software"
                          ? "Déplacer dans Jeux vidéo"
                          : "Déplacer dans Logiciels & Apps"
                      }
                      className="rounded-lg bg-black/70 p-1.5 text-slate-200 backdrop-blur-md transition hover:bg-amber-500 hover:text-slate-950"
                    >
                      {game.category === "software" ? (
                        <Gamepad2 className="h-3.5 w-3.5" />
                      ) : (
                        <Wrench className="h-3.5 w-3.5" />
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

                  <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/85 via-black/20 to-transparent p-3 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus:opacity-100">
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
    </div>
  );
}
