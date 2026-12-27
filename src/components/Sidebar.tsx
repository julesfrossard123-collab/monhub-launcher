import {
  Compass,
  ExternalLink,
  Film,
  Gamepad2,
  Settings,
  Sparkles,
} from "lucide-react";
import type { ActiveTab, OperaBookmark } from "../types";

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  gamesCount: number;
  moviesCount: number;
  bookmarks: OperaBookmark[];
  onLaunchOpera: (url?: string) => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  gamesCount,
  moviesCount,
  bookmarks,
  onLaunchOpera,
}: SidebarProps) {
  const navItems: {
    id: ActiveTab;
    label: string;
    icon: typeof Gamepad2;
    badge?: number;
  }[] = [
    { id: "games", label: "Jeux", icon: Gamepad2, badge: gamesCount },
    { id: "opera", label: "Opera GX", icon: Compass, badge: bookmarks.length },
    { id: "movies", label: "Films & Vidéos", icon: Film, badge: moviesCount },
    { id: "settings", label: "Paramètres", icon: Settings },
  ];

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-white/8 bg-[#0c0f17]/90 backdrop-blur-xl">
      {/* Brand */}
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 shadow-lg shadow-indigo-500/25">
          <Sparkles className="h-5 w-5 text-white" />
        </div>
        <div>
          <h1 className="text-base font-bold tracking-tight text-white">MonHub</h1>
          <p className="text-[11px] font-medium uppercase tracking-widest text-slate-400">
            Gaming & Media
          </p>
        </div>
      </div>

      {/* Main Nav */}
      <nav className="mt-2 flex-1 space-y-1.5 px-3">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`group flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
                active
                  ? "bg-indigo-500/15 text-white shadow-inner shadow-indigo-500/10 ring-1 ring-indigo-500/30"
                  : "text-slate-400 hover:bg-white/5 hover:text-slate-100"
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon
                  className={`h-4 w-4 transition-colors ${
                    active ? "text-indigo-400" : "text-slate-500 group-hover:text-slate-300"
                  }`}
                />
                {item.label}
              </span>
              {typeof item.badge === "number" && (
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                    active
                      ? "bg-indigo-500/25 text-indigo-200"
                      : "bg-white/5 text-slate-400"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Opera GX Quick Access Dock */}
      <div className="m-3 rounded-2xl border border-rose-500/20 bg-gradient-to-b from-rose-500/10 to-slate-900/60 p-3.5">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-rose-300">
            Accès Opera GX
          </span>
          <span className="h-2 w-2 rounded-full bg-rose-500 shadow-[0_0_8px_#f43f5e]" />
        </div>

        <button
          onClick={() => onLaunchOpera()}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 px-3 py-2 text-xs font-semibold text-white shadow-lg shadow-rose-600/25 transition hover:brightness-110 active:scale-[0.98]"
        >
          <Compass className="h-3.5 w-3.5" />
          Ouvrir Opera GX
        </button>

        {bookmarks.length > 0 && (
          <div className="mt-2.5 space-y-1">
            {bookmarks.slice(0, 4).map((bm) => (
              <button
                key={bm.id}
                onClick={() => onLaunchOpera(bm.url)}
                title={bm.url}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs text-slate-300 transition hover:bg-white/8 hover:text-white"
              >
                <span className="flex items-center gap-2 truncate">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: bm.color || "#f43f5e" }}
                  />
                  <span className="truncate">{bm.title}</span>
                </span>
                <ExternalLink className="h-3 w-3 shrink-0 text-slate-500" />
              </button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
