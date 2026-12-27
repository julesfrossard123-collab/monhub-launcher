import type { ReactNode } from "react";
import {
  Disc3,
  Film,
  Gamepad2,
  Globe,
  Layers,
  Monitor,
  RefreshCw,
  Sparkles,
  Wifi,
  WifiOff,
} from "lucide-react";
import type { ConnectionState, MobileTab } from "../types";

interface AppShellProps {
  activeTab: MobileTab;
  onSelectTab: (tab: MobileTab) => void;
  connection: ConnectionState;
  reconnecting: boolean;
  onReconnect: () => void;
  gamepadConnected: boolean;
  children: ReactNode;
}

const TABS: { id: MobileTab; label: string; icon: typeof Film; badge?: string }[] = [
  { id: "videos", label: "Vidéos", icon: Film },
  { id: "games", label: "Jeux", icon: Gamepad2, badge: "P3" },
  { id: "music", label: "Vinyle", icon: Disc3, badge: "P2" },
  { id: "mods", label: "Mods", icon: Layers, badge: "P2" },
  { id: "pc", label: "Mon PC", icon: Monitor },
];

export function AppShell({
  activeTab,
  onSelectTab,
  connection,
  reconnecting,
  onReconnect,
  gamepadConnected,
  children,
}: AppShellProps) {
  const isOnline = connection.route !== "offline";

  return (
    <div className="flex h-full w-full flex-col overflow-hidden md:flex-row">
      {/* Landscape / Tablet / Gamepad Left Navigation Rail */}
      <aside className="safe-pl safe-pt safe-pb hidden w-20 shrink-0 flex-col items-center justify-between border-r border-white/10 bg-[#0b0e18]/90 py-4 backdrop-blur-2xl md:flex lg:w-24">
        <div className="flex flex-col items-center gap-4">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-2xl shadow-lg"
            style={{
              background: "linear-gradient(135deg, var(--accent), var(--accent-2))",
              boxShadow: "0 0 20px var(--accent-glow)",
            }}
          >
            <Sparkles className="h-5 w-5 text-white" />
          </div>

          <nav className="flex flex-col items-center gap-2">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-focusable="true"
                  onClick={() => onSelectTab(t.id)}
                  className={`relative flex h-14 w-16 flex-col items-center justify-center gap-1 rounded-2xl transition-all ${
                    active
                      ? "bg-indigo-600/25 text-white ring-1 ring-indigo-400/60"
                      : "text-slate-400 hover:bg-white/8 hover:text-white"
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 ${active ? "text-indigo-300" : "text-slate-400"}`}
                  />
                  <span className="text-[10px] font-bold">{t.label}</span>
                  {t.badge && (
                    <span className="absolute right-1.5 top-1.5 rounded bg-white/10 px-1 text-[8px] font-black text-slate-400">
                      {t.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          data-focusable="true"
          onClick={onReconnect}
          title="Tester / Rafraîchir la connexion PC"
          className={`flex h-11 w-11 items-center justify-center rounded-2xl border transition ${
            isOnline
              ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
              : "border-rose-500/35 bg-rose-500/15 text-rose-300"
          }`}
        >
          {reconnecting ? (
            <RefreshCw className="h-4 w-4 animate-spin" />
          ) : connection.route === "lan" ? (
            <Wifi className="h-4 w-4" />
          ) : connection.route === "tailscale" ? (
            <Globe className="h-4 w-4" />
          ) : (
            <WifiOff className="h-4 w-4" />
          )}
        </button>
      </aside>

      {/* Main Column */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Compact Top Status Header */}
        <header className="safe-pt safe-pr safe-pl flex shrink-0 items-center justify-between gap-2 border-b border-white/8 bg-[#0a0d16]/85 px-4 pb-2.5 backdrop-blur-xl">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl md:hidden"
              style={{
                background: "linear-gradient(135deg, var(--accent), var(--accent-2))",
              }}
            >
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-black tracking-tight text-white">
                MonHub <span className="font-semibold text-indigo-300">Mobile</span>
              </div>
              <div className="truncate text-[10px] font-medium text-slate-400">
                {connection.pcName}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {gamepadConnected && (
              <span className="flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-300">
                <Gamepad2 className="h-3 w-3" />
                Manette
              </span>
            )}

            <button
              type="button"
              data-focusable="true"
              onClick={onReconnect}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold transition active:scale-95 ${
                connection.route === "lan"
                  ? "border-sky-400/40 bg-sky-500/15 text-sky-200"
                  : connection.route === "tailscale"
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                    : "border-rose-500/40 bg-rose-500/15 text-rose-200"
              }`}
            >
              {reconnecting ? (
                <RefreshCw className="h-3 w-3 animate-spin" />
              ) : connection.route === "lan" ? (
                <Wifi className="h-3 w-3" />
              ) : connection.route === "tailscale" ? (
                <Globe className="h-3 w-3" />
              ) : (
                <WifiOff className="h-3 w-3" />
              )}
              <span>
                {reconnecting
                  ? "Connexion..."
                  : connection.route === "lan"
                    ? `Wi-Fi${connection.latencyMs ? ` • ${connection.latencyMs} ms` : ""}`
                    : connection.route === "tailscale"
                      ? `Tailscale${connection.latencyMs ? ` • ${connection.latencyMs} ms` : ""}`
                      : "Hors ligne"}
              </span>
            </button>
          </div>
        </header>

        {/* Scrollable Page Content */}
        <main className="safe-pr safe-pl min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {children}
        </main>

        {/* Portrait Phone Bottom Navigation Bar (48dp+ thumb-friendly targets!) */}
        <nav className="safe-pb flex shrink-0 items-center justify-around border-t border-white/10 bg-[#0b0e18]/95 px-2 pt-1.5 backdrop-blur-2xl md:hidden">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-focusable="true"
                onClick={() => onSelectTab(t.id)}
                className={`relative flex min-h-[48px] min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-1 transition active:scale-95 ${
                  active ? "bg-indigo-600/20 text-white" : "text-slate-400"
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? "text-indigo-400" : "text-slate-400"}`} />
                <span className={`text-[10px] font-bold ${active ? "text-white" : "text-slate-400"}`}>
                  {t.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
