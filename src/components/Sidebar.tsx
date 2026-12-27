import {
  Compass,
  ExternalLink,
  Film,
  Gamepad2,
  Gift,
  HardDrive,
  Settings,
  Sparkles,
  Users,
} from "lucide-react";
import { getBrowserMeta } from "../browsers";
import type { ActiveTab, DriveInfo, OperaBookmark } from "../types";

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  gamesCount: number;
  freeGamesCount: number;
  onlineFriendsCount: number;
  moviesCount: number;
  bookmarks: OperaBookmark[];
  browserId: string;
  drives: DriveInfo[];
  onLaunchOpera: (url?: string) => void;
}

interface NavItem {
  id: ActiveTab;
  label: string;
  icon: typeof Gamepad2;
  badge?: number;
  badgeHighlight?: boolean;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  gamesCount,
  freeGamesCount,
  onlineFriendsCount,
  moviesCount,
  bookmarks,
  browserId,
  drives,
  onLaunchOpera,
}: SidebarProps) {
  const browser = getBrowserMeta(browserId);

  const sections: { title: string; items: NavItem[] }[] = [
    {
      title: "Gaming",
      items: [
        { id: "games", label: "Bibliothèque", icon: Gamepad2, badge: gamesCount },
        {
          id: "free",
          label: "Jeux gratuits",
          icon: Gift,
          badge: freeGamesCount || undefined,
          badgeHighlight: freeGamesCount > 0,
        },
        {
          id: "friends",
          label: "Amis Steam",
          icon: Users,
          badge: onlineFriendsCount || undefined,
        },
      ],
    },
    {
      title: "Média & Web",
      items: [
        { id: "movies", label: "Films & Captures", icon: Film, badge: moviesCount },
        { id: "opera", label: browser.shortName, icon: Compass, badge: bookmarks.length },
      ],
    },
    {
      title: "Système",
      items: [{ id: "settings", label: "Paramètres", icon: Settings }],
    },
  ];

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-white/8 bg-[#0c0f17]/90 backdrop-blur-xl">
      {/* Brand */}
      <div className="flex items-center gap-3 px-5 py-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 shadow-lg shadow-indigo-500/25">
          <Sparkles className="h-5 w-5 text-white" />
        </div>
        <div>
          <h1 className="text-base font-bold tracking-tight text-white">MonHub</h1>
          <p className="text-[11px] font-medium uppercase tracking-widest text-slate-400">
            Gaming &amp; Media
          </p>
        </div>
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-1">
        {sections.map((section) => (
          <div key={section.title}>
            <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
              {section.title}
            </p>
            <div className="space-y-1">
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => onSelectTab(item.id)}
                    className={`group flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-sm font-medium transition-all ${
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
                          item.badgeHighlight && !active
                            ? "bg-emerald-500/20 text-emerald-300"
                            : active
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
            </div>
          </div>
        ))}
      </nav>

      {/* Compact Live Storage Widget */}
      {drives.length > 0 && (
        <div className="mx-3 mb-2 rounded-2xl border border-white/8 bg-white/[0.025] px-3.5 py-2.5">
          <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <HardDrive className="h-3 w-3 text-indigo-400" />
            Stockage PC
          </div>
          <div className="space-y-1.5">
            {drives.slice(0, 3).map((d) => {
              const barColor =
                d.usedPercent >= 90
                  ? "bg-rose-500"
                  : d.usedPercent >= 75
                    ? "bg-amber-400"
                    : "bg-indigo-400";
              return (
                <div key={d.drive} className="space-y-0.5">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-bold text-slate-200">{d.drive}</span>
                    <span className="text-slate-400">{d.freeGb} Go libres</span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full ${barColor}`}
                      style={{ width: `${Math.min(100, d.usedPercent)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Browser Quick Access Dock */}
      <div
        className={`m-3 mt-1 rounded-2xl border bg-gradient-to-b p-3.5 ${browser.dockBorder} ${browser.dockBg}`}
      >
        <div className="mb-2 flex items-center justify-between">
          <span className={`text-xs font-semibold uppercase tracking-wider ${browser.dockText}`}>
            Accès {browser.shortName}
          </span>
          <span className={`h-2 w-2 rounded-full ${browser.accentDot}`} />
        </div>

        <button
          onClick={() => onLaunchOpera()}
          className={`flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r px-3 py-2 text-xs font-semibold text-white shadow-lg transition hover:brightness-110 active:scale-[0.98] ${browser.buttonBg}`}
        >
          <Compass className="h-3.5 w-3.5" />
          Ouvrir {browser.shortName}
        </button>

        {bookmarks.length > 0 && (
          <div className="mt-2 space-y-1">
            {bookmarks.slice(0, 3).map((bm) => (
              <button
                key={bm.id}
                onClick={() => onLaunchOpera(bm.url)}
                title={bm.url}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-left text-xs text-slate-300 transition hover:bg-white/8 hover:text-white"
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
