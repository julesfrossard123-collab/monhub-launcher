import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Compass,
  Film,
  Gamepad2,
  Gift,
  Layers,
  Minus,
  Music,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Square,
  Users,
  X,
  Zap,
} from "lucide-react";
import { getBrowserMeta } from "../browsers";
import type { ActiveTab, GameModeStatus } from "../types";

interface TitleBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onRefresh: () => void;
  refreshing: boolean;
  browserId: string;
  gamesCount: number;
  freeGamesCount: number;
  onlineFriendsCount: number;
  moviesCount: number;
  hasUpdateAvailable: boolean;
  tabOrder?: ActiveTab[];
  hiddenTabs?: ActiveTab[];
  gameMode: GameModeStatus;
  togglingGameMode: boolean;
  onToggleGameMode: () => void;
}

export function TitleBar({
  activeTab,
  onSelectTab,
  searchQuery,
  onSearchChange,
  onRefresh,
  refreshing,
  browserId,
  gamesCount,
  freeGamesCount,
  onlineFriendsCount,
  moviesCount,
  hasUpdateAvailable,
  tabOrder,
  hiddenTabs,
  gameMode,
  togglingGameMode,
  onToggleGameMode,
}: TitleBarProps) {
  const [maximized, setMaximized] = useState(false);
  const browser = getBrowserMeta(browserId);

  useEffect(() => {
    const win = getCurrentWindow();
    win.isMaximized().then(setMaximized).catch(() => {});
  }, []);

  const handleMinimize = () => {
    getCurrentWindow().minimize().catch(() => {});
  };

  const handleToggleMaximize = async () => {
    try {
      const win = getCurrentWindow();
      await win.toggleMaximize();
      setMaximized(await win.isMaximized());
    } catch {
      // ignore outside Tauri
    }
  };

  const handleClose = () => {
    getCurrentWindow().close().catch(() => {});
  };

  const allTabs: Record<
    string,
    {
      id: ActiveTab;
      label: string;
      icon: typeof Gamepad2;
      badge?: number;
    }
  > = {
    games: { id: "games", label: "Bibliothèque", icon: Gamepad2, badge: gamesCount },
    mods: { id: "mods", label: "Mods", icon: Layers },
    free: { id: "free", label: "Gratuits", icon: Gift, badge: freeGamesCount || undefined },
    friends: { id: "friends", label: "Amis", icon: Users, badge: onlineFriendsCount || undefined },
    movies: { id: "movies", label: "Vidéos / Films", icon: Film, badge: moviesCount },
    music: { id: "music", label: "Musique", icon: Music },
    opera: { id: "opera", label: browser.shortName, icon: Compass },
  };

  const defaultOrder: ActiveTab[] = ["games", "mods", "free", "friends", "movies", "music", "opera"];
  const orderedIds: ActiveTab[] = [];
  for (const id of tabOrder || defaultOrder) {
    if (allTabs[id] && !orderedIds.includes(id)) orderedIds.push(id);
  }
  for (const id of defaultOrder) {
    if (!orderedIds.includes(id)) orderedIds.push(id);
  }
  const hiddenSet = new Set<ActiveTab>(hiddenTabs || []);
  const tabs = orderedIds
    .filter((id) => id === "games" || !hiddenSet.has(id))
    .map((id) => allTabs[id]);

  return (
    <header
      data-tauri-drag-region
      onDoubleClick={handleToggleMaximize}
      className="relative z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-[#0a0d16]/80 px-4 backdrop-blur-2xl"
    >
      {/* Left: Brand + Primary Navigation */}
      <div className="flex items-center gap-4">
        <div
          data-tauri-drag-region
          className="flex items-center gap-2.5 pr-2"
        >
          <div
            className="flex h-8 w-8 items-center justify-center rounded-xl shadow-lg"
            style={{
              background: "linear-gradient(135deg, var(--accent), var(--accent-2))",
              boxShadow: "0 0 18px var(--accent-glow)",
            }}
          >
            <Sparkles className="h-4 w-4 text-white" />
          </div>
          <span className="hidden text-sm font-black tracking-tight text-white sm:inline">
            MonHub
          </span>
        </div>

        <nav
          onDoubleClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1 rounded-2xl border border-white/8 bg-black/35 p-1"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onSelectTab(tab.id)}
                className={`flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                  active
                    ? "accent-active text-white"
                    : "text-slate-400 hover:bg-white/6 hover:text-slate-100"
                }`}
              >
                <Icon
                  className="h-3.5 w-3.5"
                  style={active ? { color: "var(--accent)" } : undefined}
                />
                <span>{tab.label}</span>
                {typeof tab.badge === "number" && tab.badge > 0 && (
                  <span
                    className={`hidden rounded-md px-1.5 py-0.5 text-[10px] font-bold md:inline ${
                      active ? "bg-black/35 text-white" : "bg-white/6 text-slate-400"
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Right: Search + Refresh + Settings + Custom Window Controls */}
      <div className="flex items-center gap-2">
        {activeTab !== "settings" && (
          <div
            onDoubleClick={(e) => e.stopPropagation()}
            className="relative hidden w-48 lg:block xl:w-64"
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Rechercher..."
              className="w-full rounded-xl border border-white/10 bg-black/40 py-1.5 pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-white/30 focus:outline-none"
            />
          </div>
        )}

        {/* Mode Jeu (SteamOS / Console Performance Boost) — 100% manette & souris */}
        <button
          type="button"
          data-gamepad-focusable="true"
          disabled={togglingGameMode}
          onClick={onToggleGameMode}
          onDoubleClick={(e) => e.stopPropagation()}
          title={
            gameMode.active
              ? `Mode Jeu ACTIF (${gameMode.suspendedCount} processus gelés, ${gameMode.freedRamMb} Mo libérés) — Cliquer pour restaurer Windows`
              : "Activer le Mode Jeu : gèle les apps inutiles, libère la RAM, plan Performances élevées et plein écran console"
          }
          className={`flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-black transition-all active:scale-95 disabled:opacity-50 ${
            gameMode.active
              ? "border-emerald-400/70 bg-emerald-500/20 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.35)]"
              : "border-amber-400/30 bg-amber-500/10 text-amber-200 hover:border-amber-400/60 hover:bg-amber-500/20"
          }`}
        >
          <Zap
            className={`h-3.5 w-3.5 ${
              gameMode.active ? "fill-emerald-300 text-emerald-300 animate-pulse" : "text-amber-300"
            }`}
          />
          <span className="hidden sm:inline">
            {togglingGameMode
              ? "Optimisation..."
              : gameMode.active
                ? gameMode.freedRamMb > 0
                  ? `Mode Jeu • ${gameMode.freedRamMb} Mo`
                  : "Mode Jeu ACTIF"
                : "Mode Jeu"}
          </span>
        </button>

        <button
          onClick={onRefresh}
          title="Actualiser les bibliothèques"
          className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/12 hover:text-white"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-indigo-400" : ""}`} />
        </button>

        <button
          onClick={() => onSelectTab("settings")}
          title={hasUpdateAvailable ? "Paramètres (Mise à jour disponible !)" : "Paramètres"}
          className={`relative flex h-8 w-8 items-center justify-center rounded-xl border transition ${
            activeTab === "settings"
              ? "accent-active border-transparent text-white"
              : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/12 hover:text-white"
          }`}
        >
          <Settings className="h-3.5 w-3.5" />
          {hasUpdateAvailable && (
            <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0a0d16]" />
            </span>
          )}
        </button>

        {/* Divider */}
        <div className="mx-1 h-5 w-[1px] bg-white/10" />

        {/* Native-Style Integrated Window Controls */}
        <div className="flex items-center gap-1">
          <button
            onClick={handleMinimize}
            title="Réduire"
            data-gamepad-ignore="true"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={handleToggleMaximize}
            title={maximized ? "Restaurer" : "Agrandir"}
            data-gamepad-ignore="true"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <Square className="h-3 w-3" />
          </button>
          <button
            onClick={handleClose}
            title="Fermer"
            data-gamepad-ignore="true"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-600 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
