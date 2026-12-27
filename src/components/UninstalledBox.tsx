import { useEffect, useMemo, useState } from "react";
import { Archive, ArrowDownAZ, Clock, Download, Search, X } from "lucide-react";
import { api } from "../api";
import { PlatformLogo } from "./PlatformLogos";
import type { UninstalledGame } from "../types";

interface UninstalledBoxProps {
  games: UninstalledGame[];
  onInstallGame: (game: UninstalledGame) => void;
  onNameResolved: (appId: string, name: string) => void;
}

function formatPlaytime(minutes?: number | null): string {
  if (!minutes || minutes <= 0) return "";
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;
  return hours >= 10 ? `${Math.round(hours)} h` : `${hours.toFixed(1)} h`;
}

function UninstalledCover({ game }: { game: UninstalledGame }) {
  const localSrc = api.toAssetUrl(game.coverPath);
  const candidates = useMemo(() => {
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
  }, [localSrc, game.coverUrl, game.appId]);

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
      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
    />
  );
}

export function UninstalledBox({
  games,
  onInstallGame,
  onNameResolved,
}: UninstalledBoxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sortMode, setSortMode] = useState<"playtime" | "az">("playtime");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  // Resolve real Steam names lazily when the user opens the storage box
  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const unresolved = games.filter((g) => !g.nameResolved).slice(0, 60);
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
  }, [open, games.length]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = games.filter(
      (g) => !q || g.name.toLowerCase().includes(q) || g.appId.includes(q)
    );
    return [...list].sort((a, b) => {
      if (sortMode === "az") {
        return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
      }
      const diff = (b.playtimeMinutes ?? 0) - (a.playtimeMinutes ?? 0);
      return diff !== 0 ? diff : a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
  }, [games, query, sortMode]);

  return (
    <>
      {/* Floating 3D Game Storage Box at Bottom-Right */}
      <button
        onClick={() => setOpen(true)}
        data-gamepad-focusable="true"
        title="Ouvrir la boîte des jeux non installés"
        className="group fixed bottom-12 right-6 z-40 flex flex-col items-center focus:outline-none"
      >
        {/* Miniature 3D Storage Crate with Game Boxes Peeking Out */}
        <div className="relative h-24 w-32 transition-transform duration-300 group-hover:-translate-y-1.5 group-hover:scale-105">
          {/* Back inner wall of the crate */}
          <div className="absolute bottom-2 left-2 right-2 h-14 rounded-t-lg border border-white/10 bg-[#151925] shadow-inner" />

          {/* Colorful miniature game boxes sticking out of the crate */}
          <div className="absolute bottom-8 left-4 h-14 w-7 -rotate-12 rounded-[3px] border border-sky-300/40 bg-gradient-to-b from-sky-600 via-sky-800 to-slate-900 shadow-lg transition-transform duration-300 group-hover:-translate-y-2 group-hover:-rotate-[18deg]">
            <div className="h-2.5 w-full bg-sky-400/80" />
          </div>
          <div className="absolute bottom-9 left-9 h-15 w-7 -rotate-3 rounded-[3px] border border-emerald-300/40 bg-gradient-to-b from-emerald-600 via-emerald-800 to-slate-950 shadow-lg transition-transform duration-300 group-hover:-translate-y-3">
            <div className="h-2.5 w-full bg-emerald-400/90" />
          </div>
          <div className="absolute bottom-9 left-14 h-15 w-7 rotate-3 rounded-[3px] border border-indigo-300/40 bg-gradient-to-b from-indigo-500 via-violet-800 to-slate-950 shadow-lg transition-transform duration-300 group-hover:-translate-y-3.5 group-hover:rotate-6">
            <div className="h-2.5 w-full bg-indigo-400/90" />
          </div>
          <div className="absolute bottom-8 right-6 h-14 w-7 rotate-12 rounded-[3px] border border-amber-300/40 bg-gradient-to-b from-amber-500 via-orange-700 to-slate-950 shadow-lg transition-transform duration-300 group-hover:-translate-y-2 group-hover:rotate-[16deg]">
            <div className="h-2.5 w-full bg-amber-300/90" />
          </div>
          <div className="absolute bottom-8 right-3 h-13 w-6 rotate-[20deg] rounded-[3px] border border-rose-300/40 bg-gradient-to-b from-rose-600 via-rose-900 to-slate-950 shadow-lg transition-transform duration-300 group-hover:-translate-y-1.5 group-hover:rotate-[26deg]">
            <div className="h-2 w-full bg-rose-400/80" />
          </div>

          {/* Front panel of the storage box */}
          <div className="absolute inset-x-0 bottom-0 flex h-14 flex-col items-center justify-center rounded-xl border border-amber-400/30 bg-gradient-to-b from-[#2b2520] via-[#1d1916] to-[#110f0d] px-2 shadow-[0_14px_30px_rgba(0,0,0,0.85)]">
            {/* Handle cutout */}
            <div className="mb-1 h-1.5 w-8 rounded-full border border-white/10 bg-black/70 shadow-inner" />
            <span className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
              <Archive className="h-3 w-3 text-amber-400" />
              Non installés
            </span>
          </div>

          {/* Count badge */}
          <span className="absolute -right-1.5 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full border border-indigo-300/40 bg-indigo-600 px-1.5 text-[11px] font-extrabold text-white shadow-lg shadow-indigo-600/40">
            {games.length}
          </span>
        </div>
      </button>

      {/* Uninstalled Library Modal */}
      {open && (
        <div
          data-gamepad-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-5 backdrop-blur-md"
        >
          <div className="flex h-[84vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-white/12 bg-[#0d111a] shadow-[0_30px_80px_rgba(0,0,0,0.9)]">
            {/* Modal Header */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/8 bg-[#121726] px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/30">
                  <Archive className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-white">
                    Boîte de réserve — Jeux non installés
                  </h2>
                  <p className="text-xs text-slate-400">
                    {games.length} titres détectés dans ta bibliothèque — clique sur Installer pour
                    lancer le téléchargement sur le launcher
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="relative w-56 sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filtrer un jeu..."
                    className="w-full rounded-xl border border-white/10 bg-[#0a0d14] py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <button
                  onClick={() => setSortMode((s) => (s === "playtime" ? "az" : "playtime"))}
                  className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
                >
                  <ArrowDownAZ className="h-3.5 w-3.5 text-indigo-400" />
                  {sortMode === "playtime" ? "Plus joués" : "A → Z"}
                </button>

                <button
                  onClick={() => setOpen(false)}
                  className="rounded-xl bg-white/5 p-2 text-slate-400 hover:bg-white/15 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Uninstalled Games Grid */}
            <div className="flex-1 overflow-y-auto p-6">
              {filtered.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center text-sm text-slate-400">
                  Aucun jeu non installé trouvé pour cette recherche.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                  {filtered.map((game) => (
                    <div
                      key={game.id}
                      tabIndex={0}
                      role="button"
                      data-gamepad-focusable="true"
                      onClick={() => onInstallGame(game)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onInstallGame(game);
                        }
                      }}
                      className="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#131826] transition-all duration-200 hover:-translate-y-1 hover:border-sky-400/50 hover:shadow-xl hover:shadow-sky-950/40"
                    >
                      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#0e1420]">
                        <UninstalledCover game={game} />

                        {/* Platform + Playtime badges */}
                        <div className="absolute left-2 top-2 flex items-center gap-1 rounded-lg bg-black/75 px-2 py-0.5 text-[10px] font-bold text-sky-300 backdrop-blur-md">
                          <PlatformLogo platform={game.platform} className="h-3 w-3" />
                          Steam
                        </div>

                        {game.playtimeMinutes ? (
                          <span className="absolute right-2 top-2 flex items-center gap-1 rounded-lg bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200 backdrop-blur-md">
                            <Clock className="h-2.5 w-2.5 text-indigo-400" />
                            {formatPlaytime(game.playtimeMinutes)}
                          </span>
                        ) : null}

                        {/* Hover Install Overlay */}
                        <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/95 via-black/35 to-transparent p-3 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus:opacity-100">
                          <span className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-500 py-2 text-xs font-bold text-white shadow-lg shadow-sky-500/30">
                            <Download className="h-3.5 w-3.5" />
                            Installer
                          </span>
                        </div>
                      </div>

                      <div className="px-3 py-2.5">
                        <p
                          className="truncate text-xs font-semibold text-slate-100"
                          title={game.name}
                        >
                          {game.name}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
