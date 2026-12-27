import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Clapperboard,
  Download,
  Film,
  Folder,
  Gamepad2,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Video,
  X,
} from "lucide-react";
import type { RemoteApiClient } from "../api/remoteClient";
import type { MediaCategory, RemoteMediaItem } from "../types";

interface VideosTabProps {
  client: RemoteApiClient | null;
  items: RemoteMediaItem[];
  loading: boolean;
  onRescan: () => Promise<void>;
  onPlayItem: (item: RemoteMediaItem) => void;
}

const UNCLASSIFIED_GROUP = "Non classés";

function formatBytes(bytes: number): string {
  if (!bytes) return "0 o";
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} Go`;
  return `${Math.round(bytes / (1024 * 1024))} Mo`;
}

function formatTime(secs: number): string {
  const t = Math.floor(secs);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

function formatDate(ts: number): string {
  if (!ts) return "";
  try {
    return new Date(ts * 1000).toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export function VideosTab({ client, items, loading, onRescan, onPlayItem }: VideosTabProps) {
  const [category, setCategory] = useState<MediaCategory>("movie");
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"recent" | "az" | "size">("recent");
  const [rescanning, setRescanning] = useState(false);

  const counts = useMemo(() => {
    let movie = 0;
    let capture = 0;
    let other = 0;
    for (const i of items) {
      if (i.category === "movie") movie++;
      else if (i.category === "capture") capture++;
      else other++;
    }
    return { movie, capture, other };
  }, [items]);

  // Synced Continue Watching carousel (Movies & long videos >= 5 min)
  const continueWatching = useMemo(() => {
    return items
      .filter(
        (i) =>
          i.progress &&
          i.progress.positionSecs >= 15 &&
          i.progress.durationSecs > 0 &&
          i.progress.positionSecs < i.progress.durationSecs * 0.95
      )
      .sort((a, b) => (b.progress?.updatedAt || 0) - (a.progress?.updatedAt || 0))
      .slice(0, 12);
  }, [items]);

  // Canonical game folders for Captures & Clips
  const captureFolders = useMemo(() => {
    const map = new Map<string, { name: string; count: number; latestItem: RemoteMediaItem }>();
    for (const item of items) {
      if (item.category !== "capture") continue;
      const g = item.gameGroup || UNCLASSIFIED_GROUP;
      const existing = map.get(g);
      if (!existing) {
        map.set(g, { name: g, count: 1, latestItem: item });
      } else {
        existing.count++;
        if (item.modifiedTs > existing.latestItem.modifiedTs) {
          existing.latestItem = item;
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.name === UNCLASSIFIED_GROUP) return 1;
      if (b.name === UNCLASSIFIED_GROUP) return -1;
      return b.count - a.count || a.name.localeCompare(b.name);
    });
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (item.category !== category) return false;
      if (category === "capture" && selectedFolder) {
        const g = item.gameGroup || UNCLASSIFIED_GROUP;
        if (g !== selectedFolder) return false;
      }
      if (q) {
        const hit =
          item.title.toLowerCase().includes(q) ||
          (item.gameGroup || "").toLowerCase().includes(q) ||
          item.folderName.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sort === "az") return a.title.localeCompare(b.title);
      if (sort === "size") return b.sizeBytes - a.sizeBytes;
      return b.modifiedTs - a.modifiedTs;
    });
  }, [items, category, selectedFolder, search, sort]);

  const handleRescan = async () => {
    if (rescanning) return;
    setRescanning(true);
    try {
      await onRescan();
    } finally {
      setRescanning(false);
    }
  };

  const handleDownloadClip = (e: React.MouseEvent, item: RemoteMediaItem) => {
    e.stopPropagation();
    if (!client) return;
    const url = client.getDirectUrl(item.mediaId, true);
    window.open(url, "_blank");
  };

  if (!client) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-8 text-center text-sm text-slate-400">
        Connecte-toi à ton PC pour accéder à tes films, clips et vidéos.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-6">
      {/* Continue Watching (Synced PC <-> Android for Movies) */}
      {continueWatching.length > 0 && !search && !selectedFolder && (
        <section>
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-indigo-300">
              Reprendre la lecture (synchro PC ↔ Mobile)
            </h2>
            <span className="text-[11px] text-slate-500">{continueWatching.length} en cours</span>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {continueWatching.map((item) => {
              const prog = item.progress!;
              const pct = Math.min(100, (prog.positionSecs / prog.durationSecs) * 100);
              return (
                <button
                  key={item.mediaId}
                  type="button"
                  data-focusable="true"
                  onClick={() => onPlayItem(item)}
                  className="group relative w-56 shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-[#121624] text-left shadow-lg transition active:scale-[0.98]"
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                    <img
                      src={client.getThumbUrl(item.mediaId)}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                    <span className="absolute bottom-2.5 left-2.5 rounded-md bg-indigo-600/90 px-2 py-0.5 text-[10px] font-bold text-white">
                      {formatTime(prog.positionSecs)} / {formatTime(prog.durationSecs)}
                    </span>
                    <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
                      <div className="h-full bg-indigo-400" style={{ width: `${pct.toFixed(1)}%` }} />
                    </div>
                  </div>
                  <div className="p-2.5">
                    <div className="truncate text-xs font-bold text-white">{item.title}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 3-Category Segmented Bar (Films / Captures & Clips / Autres vidéos) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex w-full gap-1.5 rounded-2xl border border-white/10 bg-[#0d111d] p-1 sm:w-auto">
          {(
            [
              { id: "movie", label: "Films", icon: Film, count: counts.movie },
              { id: "capture", label: "Captures", icon: Clapperboard, count: counts.capture },
              { id: "other", label: "Autres", icon: Video, count: counts.other },
            ] as const
          ).map((seg) => {
            const Icon = seg.icon;
            const active = category === seg.id;
            return (
              <button
                key={seg.id}
                type="button"
                data-focusable="true"
                onClick={() => {
                  setCategory(seg.id);
                  setSelectedFolder(null);
                }}
                className={`flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold transition sm:flex-none ${
                  active ? "bg-indigo-600 text-white shadow-md" : "text-slate-400 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{seg.label}</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] ${
                    active ? "bg-black/30 text-white" : "bg-white/6 text-slate-400"
                  }`}
                >
                  {seg.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search + Sort + Rescan */}
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="relative flex-1 sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher..."
              className="w-full rounded-xl border border-white/10 bg-[#0d111d] py-2.5 pl-8 pr-7 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            data-focusable="true"
            onClick={() =>
              setSort((prev) => (prev === "recent" ? "az" : prev === "az" ? "size" : "recent"))
            }
            className="min-h-[38px] shrink-0 rounded-xl border border-white/10 bg-[#0d111d] px-3 text-[11px] font-bold text-slate-300"
          >
            {sort === "recent" ? "Récents" : sort === "az" ? "A → Z" : "Taille"}
          </button>

          <button
            type="button"
            data-focusable="true"
            disabled={rescanning}
            onClick={handleRescan}
            title="Rescanner les vidéos du PC"
            className="flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#0d111d] text-slate-300 disabled:opacity-40"
          >
            <RefreshCw className={`h-4 w-4 ${rescanning ? "animate-spin text-indigo-400" : ""}`} />
          </button>
        </div>
      </div>

      {/* Loading State */}
      {loading && items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 py-20 text-xs text-slate-400">
          <Loader2 className="h-7 w-7 animate-spin text-indigo-400" />
          Chargement de la bibliothèque vidéo du PC...
        </div>
      ) : category === "capture" && !selectedFolder && !search ? (
        /* Game Folders View for Captures & Clips */
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Dossiers de clips par jeu ({captureFolders.length})
            </h3>
          </div>
          {captureFolders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 py-14 text-center text-xs text-slate-500">
              Aucune capture détectée sur ton PC.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {captureFolders.map((folder) => (
                <button
                  key={folder.name}
                  type="button"
                  data-focusable="true"
                  onClick={() => setSelectedFolder(folder.name)}
                  className="group overflow-hidden rounded-2xl border border-white/10 bg-[#121624] text-left shadow-lg transition active:scale-[0.98]"
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                    <img
                      src={client.getThumbUrl(folder.latestItem.mediaId)}
                      alt={folder.name}
                      loading="lazy"
                      className="h-full w-full object-cover opacity-80 transition group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
                    <span className="absolute right-2 top-2 rounded-lg bg-indigo-600/90 px-2 py-0.5 text-[10px] font-black text-white">
                      {folder.count} clip{folder.count > 1 ? "s" : ""}
                    </span>
                    <div className="absolute bottom-2.5 left-3 right-3 flex items-center gap-2">
                      {folder.name === UNCLASSIFIED_GROUP ? (
                        <Folder className="h-4 w-4 shrink-0 text-slate-300" />
                      ) : (
                        <Gamepad2 className="h-4 w-4 shrink-0 text-indigo-300" />
                      )}
                      <span className="truncate text-xs font-extrabold text-white">
                        {folder.name}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Videos Grid (Films, Selected Capture Game Folder, or Other Videos) */
        <div className="space-y-3">
          {category === "capture" && selectedFolder && (
            <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#101422] px-3.5 py-2.5">
              <button
                type="button"
                data-focusable="true"
                onClick={() => setSelectedFolder(null)}
                className="flex items-center gap-2 rounded-xl bg-white/8 px-3 py-1.5 text-xs font-bold text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Dossiers
              </button>
              <span className="truncate px-2 text-xs font-extrabold text-white">
                {selectedFolder} ({filteredItems.length})
              </span>
            </div>
          )}

          {filteredItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 py-14 text-center text-xs text-slate-500">
              Aucune vidéo trouvée dans cette section.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredItems.map((item) => {
                const prog = item.progress;
                const pct =
                  prog && prog.durationSecs > 0
                    ? Math.min(100, (prog.positionSecs / prog.durationSecs) * 100)
                    : 0;
                const canDownload = item.category !== "movie";

                return (
                  <div
                    key={item.mediaId}
                    role="button"
                    tabIndex={0}
                    data-focusable="true"
                    onClick={() => onPlayItem(item)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onPlayItem(item);
                      }
                    }}
                    className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#121624] shadow-lg transition active:scale-[0.98]"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-[#0c0f18]">
                      <img
                        src={client.getThumbUrl(item.mediaId)}
                        alt={item.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                      <div className="absolute left-2 top-2 flex items-center gap-1">
                        <span className="rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 backdrop-blur">
                          {item.extension}
                        </span>
                        <span className="rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-slate-200 backdrop-blur">
                          {formatBytes(item.sizeBytes)}
                        </span>
                      </div>

                      {canDownload && (
                        <button
                          type="button"
                          onClick={(e) => handleDownloadClip(e, item)}
                          title="Télécharger ce clip sur le téléphone"
                          className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-xl bg-black/75 text-white backdrop-blur active:scale-90"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      )}

                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white opacity-90 ring-1 ring-white/25 backdrop-blur-sm">
                          <Play className="ml-0.5 h-5 w-5 fill-current" />
                        </div>
                      </div>

                      {prog && pct > 0 && (
                        <>
                          <span className="absolute bottom-2 left-2 rounded-md bg-indigo-600/90 px-2 py-0.5 text-[10px] font-bold text-white">
                            Reprendre • {formatTime(prog.positionSecs)}
                          </span>
                          <div className="absolute inset-x-0 bottom-0 h-1 bg-black/60">
                            <div
                              className="h-full bg-indigo-400"
                              style={{ width: `${pct.toFixed(1)}%` }}
                            />
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex flex-col gap-1 p-3">
                      <div className="line-clamp-2 text-xs font-bold text-white">{item.title}</div>
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span className="truncate">{item.gameGroup || item.folderName}</span>
                        <span className="shrink-0">{formatDate(item.modifiedTs)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
