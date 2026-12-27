import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownAZ,
  Clapperboard,
  Film,
  Folder,
  FolderPlus,
  Gamepad2,
  HardDrive,
  HelpCircle,
  Play,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { api } from "../api";
import type { MediaCategory, MovieEntry, VideoWatchProgress } from "../types";

interface MoviesViewProps {
  movies: MovieEntry[];
  folders: string[];
  videoProgress?: Record<string, VideoWatchProgress>;
  searchQuery: string;
  loading: boolean;
  onAddFolder: (folder: string) => Promise<void>;
  onRemoveFolder: (folder: string) => Promise<void>;
  onPlayMovie: (movie: MovieEntry) => void;
  onThumbsExtracted: (map: Record<string, string>) => void;
  onDeleteVideo: (movie: MovieEntry) => Promise<void>;
}

const UNCLASSIFIED_GROUP = "Non classés";

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 o";
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} Go`;
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(0)} Mo`;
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

function formatResumeTime(secs: number): string {
  const total = Math.floor(secs);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

type VideoSort = "recent" | "oldest" | "size" | "az";

export function MoviesView({
  movies,
  folders,
  videoProgress = {},
  searchQuery,
  loading,
  onAddFolder,
  onRemoveFolder,
  onPlayMovie,
  onThumbsExtracted,
  onDeleteVideo,
}: MoviesViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<MediaCategory | "all">("movie");
  const [selectedGameGroup, setSelectedGameGroup] = useState<string>("ALL");
  const [selectedDrive, setSelectedDrive] = useState<string>("ALL");
  const [bigClipsOnly, setBigClipsOnly] = useState(false);
  const [sortMode, setSortMode] = useState<VideoSort>("recent");
  const [visibleLimit, setVisibleLimit] = useState(48);
  const [extractingThumbs, setExtractingThumbs] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const attemptedRef = useRef<Set<string>>(new Set());

  const counts = useMemo(() => {
    let movie = 0;
    let capture = 0;
    let other = 0;
    for (const m of movies) {
      if (m.category === "movie") movie++;
      else if (m.category === "capture") capture++;
      else other++;
    }
    return { movie, capture, other, all: movies.length };
  }, [movies]);

  // Unified game folders (1 folder per game) + separate "Non classés" bucket
  const { gameFolders, unclassifiedCount } = useMemo(() => {
    const map = new Map<string, number>();
    let unclassified = 0;
    for (const m of movies) {
      if (m.category !== "capture") continue;
      const g = m.gameGroup || UNCLASSIFIED_GROUP;
      if (g === UNCLASSIFIED_GROUP) {
        unclassified++;
      } else {
        map.set(g, (map.get(g) || 0) + 1);
      }
    }
    const sorted = Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    return { gameFolders: sorted, unclassifiedCount: unclassified };
  }, [movies]);

  const drives = useMemo(() => {
    const set = new Set<string>();
    for (const m of movies) {
      if (m.drive) set.add(m.drive);
    }
    return Array.from(set).sort();
  }, [movies]);

  const filteredMovies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = movies.filter((m) => {
      const matchesCat = selectedCategory === "all" || m.category === selectedCategory;
      const groupName = m.gameGroup || UNCLASSIFIED_GROUP;
      const matchesGame =
        selectedCategory !== "capture" ||
        selectedGameGroup === "ALL" ||
        groupName === selectedGameGroup;
      const matchesDrive = selectedDrive === "ALL" || m.drive === selectedDrive;
      const matchesSize =
        !bigClipsOnly || selectedCategory !== "capture" || m.sizeBytes >= 500 * 1024 * 1024;
      const matchesQuery =
        !q ||
        m.title.toLowerCase().includes(q) ||
        m.fileName.toLowerCase().includes(q) ||
        m.folderName.toLowerCase().includes(q) ||
        groupName.toLowerCase().includes(q);
      return matchesCat && matchesGame && matchesDrive && matchesSize && matchesQuery;
    });

    return [...list].sort((a, b) => {
      if (sortMode === "oldest") return a.modifiedTs - b.modifiedTs;
      if (sortMode === "size") return b.sizeBytes - a.sizeBytes;
      if (sortMode === "az") return a.title.toLowerCase().localeCompare(b.title.toLowerCase());
      return b.modifiedTs - a.modifiedTs;
    });
  }, [
    movies,
    selectedCategory,
    selectedGameGroup,
    selectedDrive,
    bigClipsOnly,
    searchQuery,
    sortMode,
  ]);

  const displayedMovies = useMemo(
    () => filteredMovies.slice(0, visibleLimit),
    [filteredMovies, visibleLimit]
  );

  const thumbQueueRef = useRef<string[]>([]);
  const thumbWorkerRunningRef = useRef(false);
  const mountedRef = useRef(true);
  const onThumbsExtractedRef = useRef(onThumbsExtracted);
  onThumbsExtractedRef.current = onThumbsExtracted;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      thumbQueueRef.current = [];
    };
  }, []);

  // Extract native Windows Explorer thumbnails for visible videos lacking a cached thumbnail
  // Driven by a persistent queue so state updates after batch #1 never cancel subsequent batches!
  useEffect(() => {
    const missing = displayedMovies
      .filter((m) => !m.thumbPath && !attemptedRef.current.has(m.filePath))
      .map((m) => m.filePath);

    if (missing.length === 0) return;

    for (const p of missing) {
      attemptedRef.current.add(p);
      thumbQueueRef.current.push(p);
    }

    if (thumbWorkerRunningRef.current) return;
    thumbWorkerRunningRef.current = true;
    setExtractingThumbs(true);

    (async () => {
      try {
        const BATCH = 20;
        while (mountedRef.current && thumbQueueRef.current.length > 0) {
          const chunk = thumbQueueRef.current.splice(0, BATCH);
          try {
            const extracted = await api.extractVideoThumbnails(chunk);
            if (mountedRef.current && Object.keys(extracted).length > 0) {
              onThumbsExtractedRef.current(extracted);
            }
          } catch {
            // ignore individual batch failure and continue draining remaining batches
          }
        }
      } finally {
        thumbWorkerRunningRef.current = false;
        if (mountedRef.current) {
          setExtractingThumbs(false);
        }
      }
    })();
  }, [displayedMovies]);

  const handlePickFolder = async () => {
    const folder = await api.pickFolder("Choisir un dossier de films ou captures");
    if (folder) {
      await onAddFolder(folder);
    }
  };

  const cycleSort = () => {
    setSortMode((s) =>
      s === "recent" ? "oldest" : s === "oldest" ? "size" : s === "size" ? "az" : "recent"
    );
  };

  const sortLabel: Record<VideoSort, string> = {
    recent: "Date ↓ (Récents)",
    oldest: "Date ↑ (Anciens)",
    size: "Taille ↓",
    az: "A → Z",
  };

  const renderVideoGrid = () => {
    if (loading) {
      return (
        <div className="flex flex-1 items-center justify-center py-20 text-sm text-slate-400">
          Analyse des vidéos sur tes disques...
        </div>
      );
    }
    if (displayedMovies.length === 0) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 p-10 text-center text-xs text-slate-400">
          Aucune vidéo dans cette catégorie pour le moment.
        </div>
      );
    }

    return (
      <div className="pb-8">
        <div
          className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${
            selectedCategory === "capture"
              ? "xl:grid-cols-3 2xl:grid-cols-4"
              : "lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5"
          }`}
        >
          {displayedMovies.map((movie) => {
            const isCapture = movie.category === "capture";
            const isMovie = movie.category === "movie";
            const thumbSrc = api.toAssetUrl(movie.thumbPath);
            const prog = movie.mediaId ? videoProgress[movie.mediaId] : undefined;
            const progPct =
              prog && prog.durationSecs > 0
                ? Math.min(100, Math.max(0, (prog.positionSecs / prog.durationSecs) * 100))
                : 0;

            return (
              <div
                key={movie.id}
                tabIndex={0}
                role="button"
                data-gamepad-focusable="true"
                onClick={() => onPlayMovie(movie)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onPlayMovie(movie);
                  }
                }}
                className="group flex cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-white/8 bg-[#121622] transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-500/40 hover:shadow-xl hover:shadow-amber-950/30 focus:-translate-y-0.5"
              >
                <div
                  className={`relative flex aspect-video items-center justify-center overflow-hidden bg-gradient-to-br ${
                    isMovie
                      ? "from-amber-900/40 via-[#151a28] to-[#0c0f17]"
                      : isCapture
                        ? "from-indigo-900/40 via-[#151a28] to-[#0c0f17]"
                        : "from-violet-900/35 via-[#151a28] to-[#0c0f17]"
                  }`}
                >
                  {thumbSrc ? (
                    <img
                      src={thumbSrc}
                      alt={movie.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : isMovie ? (
                    <Film className="h-10 w-10 text-amber-400/35 transition-transform duration-300 group-hover:scale-110" />
                  ) : isCapture ? (
                    <Clapperboard className="h-10 w-10 text-indigo-400/35 transition-transform duration-300 group-hover:scale-110" />
                  ) : (
                    <Video className="h-10 w-10 text-violet-400/35 transition-transform duration-300 group-hover:scale-110" />
                  )}

                  <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
                    <span className="rounded-lg bg-black/70 px-2 py-0.5 text-[10px] font-bold text-amber-300 backdrop-blur-md">
                      {movie.extension}
                    </span>
                    <span className="rounded-lg bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-slate-200 backdrop-blur-md">
                      {movie.drive}
                    </span>
                  </div>

                  <span className="absolute right-2.5 top-2.5 rounded-lg bg-black/70 px-2 py-0.5 text-[10px] font-medium text-slate-200 backdrop-blur-md">
                    {formatBytes(movie.sizeBytes)}
                  </span>

                  {movie.gameGroup && selectedGameGroup === "ALL" && (
                    <span
                      className={`absolute bottom-2 left-2.5 max-w-[70%] truncate rounded-md px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-md ${
                        movie.gameGroup === UNCLASSIFIED_GROUP
                          ? "bg-slate-700/90"
                          : "bg-indigo-600/85"
                      }`}
                    >
                      {movie.gameGroup}
                    </span>
                  )}

                  {isCapture && (
                    <button
                      data-gamepad-ignore="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirmDeleteId !== movie.id) {
                          setConfirmDeleteId(movie.id);
                          window.setTimeout(
                            () => setConfirmDeleteId((cur) => (cur === movie.id ? null : cur)),
                            3500
                          );
                          return;
                        }
                        setConfirmDeleteId(null);
                        onDeleteVideo(movie);
                      }}
                      title="Supprimer ce clip pour libérer de l'espace"
                      className={`absolute bottom-2 right-2.5 z-20 flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold backdrop-blur-md transition ${
                        confirmDeleteId === movie.id
                          ? "bg-rose-600 text-white opacity-100"
                          : "bg-black/75 text-slate-300 opacity-0 hover:bg-rose-600 hover:text-white group-hover:opacity-100"
                      }`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {confirmDeleteId === movie.id && <span>Suppr. ?</span>}
                    </button>
                  )}

                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                    <span className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg">
                      <Play className="h-3.5 w-3.5 fill-current" />
                      {prog ? `Reprendre (${formatResumeTime(prog.positionSecs)})` : "Lire"}
                    </span>
                  </div>

                  {prog && progPct > 0 && (
                    <>
                      <span className="pointer-events-none absolute bottom-2.5 left-2.5 z-10 rounded-md bg-indigo-600/90 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                        Reprendre • {formatResumeTime(prog.positionSecs)}
                      </span>
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-1 bg-black/60">
                        <div
                          className="h-full bg-indigo-500"
                          style={{ width: `${progPct.toFixed(1)}%` }}
                        />
                      </div>
                    </>
                  )}
                </div>

                <div className="p-3.5">
                  <p
                    className="line-clamp-2 text-xs font-semibold text-slate-100"
                    title={movie.fileName}
                  >
                    {movie.title}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="truncate" title={movie.filePath}>
                      {movie.folderName}
                    </span>
                    {movie.modifiedTs > 0 && (
                      <span className="shrink-0 font-medium text-slate-400">
                        {formatDate(movie.modifiedTs)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {filteredMovies.length > visibleLimit && (
          <div className="mt-6 flex justify-center">
            <button
              onClick={() => setVisibleLimit((n) => n + 48)}
              className="rounded-xl border border-white/10 bg-[#121622] px-5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
            >
              Afficher plus ({filteredMovies.length - visibleLimit} restantes)
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto flex h-full max-w-7xl flex-col">
      {/* Top Category Switcher + Controls */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-2xl border border-white/8 bg-[#121622] p-1">
          <button
            onClick={() => {
              setSelectedCategory("movie");
              setSelectedGameGroup("ALL");
              setVisibleLimit(48);
            }}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              selectedCategory === "movie"
                ? "bg-amber-500 text-slate-950 shadow-md shadow-amber-500/25"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            Films
            <span className="rounded-md bg-black/20 px-1.5 py-0.5 text-[10px]">
              {counts.movie}
            </span>
          </button>

          <button
            onClick={() => {
              setSelectedCategory("capture");
              setSelectedGameGroup("ALL");
              setVisibleLimit(48);
            }}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              selectedCategory === "capture"
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/25"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Clapperboard className="h-3.5 w-3.5" />
            Captures &amp; Clips
            <span className="rounded-md bg-black/25 px-1.5 py-0.5 text-[10px]">
              {counts.capture}
            </span>
          </button>

          <button
            onClick={() => {
              setSelectedCategory("other");
              setSelectedGameGroup("ALL");
              setVisibleLimit(48);
            }}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              selectedCategory === "other"
                ? "bg-violet-600 text-white shadow-md shadow-violet-600/25"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Video className="h-3.5 w-3.5" />
            Autres vidéos
            <span className="rounded-md bg-black/25 px-1.5 py-0.5 text-[10px]">
              {counts.other}
            </span>
          </button>

          <button
            onClick={() => {
              setSelectedCategory("all");
              setSelectedGameGroup("ALL");
              setVisibleLimit(48);
            }}
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              selectedCategory === "all"
                ? "bg-white/15 text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Toutes
            <span className="rounded-md bg-black/25 px-1.5 py-0.5 text-[10px]">
              {counts.all}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {extractingThumbs && (
            <span className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] font-medium text-amber-300">
              Aperçus en cours...
            </span>
          )}

          <button
            onClick={cycleSort}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#121622] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <ArrowDownAZ className="h-3.5 w-3.5 text-amber-400" />
            {sortLabel[sortMode]}
          </button>

          <button
            onClick={handlePickFolder}
            className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 active:scale-[0.98]"
          >
            <FolderPlus className="h-4 w-4" />
            Ajouter un dossier
          </button>
        </div>
      </div>

      {/* Drive Filter + Custom Folders */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSelectedDrive("ALL")}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              selectedDrive === "ALL"
                ? "bg-white/15 text-white ring-1 ring-white/20"
                : "bg-white/5 text-slate-400 hover:bg-white/10"
            }`}
          >
            Tous les disques
          </button>
          {drives.map((d) => (
            <button
              key={d}
              onClick={() => setSelectedDrive(d)}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                selectedDrive === d
                  ? "bg-white/15 text-white ring-1 ring-white/20"
                  : "bg-white/5 text-slate-400 hover:bg-white/10"
              }`}
            >
              <HardDrive className="h-3 w-3 text-amber-400" />
              Disque {d}
            </button>
          ))}

          {selectedCategory === "capture" && (
            <button
              onClick={() => setBigClipsOnly((b) => !b)}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                bigClipsOnly
                  ? "bg-rose-500/25 text-rose-200 ring-1 ring-rose-500/40"
                  : "bg-white/5 text-slate-400 hover:bg-white/10"
              }`}
            >
              <Trash2 className="h-3 w-3 text-rose-400" />
              Gros clips (&gt;500 Mo)
            </button>
          )}
        </div>

        <span className="text-[11px] text-slate-500">
          {filteredMovies.length} vidéo{filteredMovies.length > 1 ? "s" : ""} • triées par{" "}
          {sortLabel[sortMode].toLowerCase()}
        </span>
      </div>

      {folders.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {folders.map((folder) => (
            <span
              key={folder}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0a0d14] px-3 py-1 text-xs text-slate-300"
            >
              <HardDrive className="h-3 w-3 text-amber-400" />
              <span className="max-w-xs truncate" title={folder}>
                {folder}
              </span>
              <button
                onClick={() => onRemoveFolder(folder)}
                title="Retirer ce dossier"
                className="rounded-md p-0.5 text-slate-500 hover:bg-white/10 hover:text-rose-400"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Main Content: 2-Column Clean Folders Layout for Captures & Clips, Full Grid for Movies/Other */}
      {selectedCategory === "capture" ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[260px_1fr]">
          {/* Left Rail: Unified Per-Game Folders + "Non classés" */}
          <aside className="space-y-1.5 lg:max-h-[calc(100vh-225px)] lg:overflow-y-auto lg:pr-1">
            <button
              onClick={() => {
                setSelectedGameGroup("ALL");
                setVisibleLimit(48);
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-bold transition ${
                selectedGameGroup === "ALL"
                  ? "border-indigo-400/50 bg-indigo-500/20 text-white"
                  : "border-white/8 bg-[#101420]/75 text-slate-300 hover:bg-white/8 hover:text-white"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Clapperboard className="h-4 w-4 text-indigo-400" />
                Tous les clips
              </span>
              <span className="rounded-md bg-black/35 px-1.5 py-0.5 text-[10px]">
                {counts.capture}
              </span>
            </button>

            <p className="px-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Dossiers par jeu ({gameFolders.length})
            </p>

            <div className="space-y-1">
              {gameFolders.map((g) => {
                const active = selectedGameGroup === g.name;
                return (
                  <button
                    key={g.name}
                    onClick={() => {
                      setSelectedGameGroup(g.name);
                      setVisibleLimit(48);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                      active
                        ? "border-indigo-400/50 bg-indigo-500/20 text-white"
                        : "border-white/6 bg-[#101420]/65 text-slate-300 hover:border-white/15 hover:bg-white/8 hover:text-white"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {active ? (
                        <Gamepad2 className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
                      ) : (
                        <Folder className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      )}
                      <span className="truncate">{g.name}</span>
                    </span>
                    <span className="shrink-0 rounded-md bg-black/35 px-1.5 py-0.5 text-[10px] text-slate-300">
                      {g.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {unclassifiedCount > 0 && (
              <div className="border-t border-white/10 pt-2.5">
                <button
                  onClick={() => {
                    setSelectedGameGroup(UNCLASSIFIED_GROUP);
                    setVisibleLimit(48);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                    selectedGameGroup === UNCLASSIFIED_GROUP
                      ? "border-slate-400/40 bg-slate-500/25 text-white"
                      : "border-white/8 bg-[#101420]/65 text-slate-400 hover:bg-white/8 hover:text-slate-200"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <HelpCircle className="h-3.5 w-3.5 text-slate-400" />
                    <span>Non classés</span>
                  </span>
                  <span className="rounded-md bg-black/35 px-1.5 py-0.5 text-[10px]">
                    {unclassifiedCount}
                  </span>
                </button>
              </div>
            )}
          </aside>

          {/* Right Area: Selected Game Clips Grid */}
          <div className="min-w-0">
            <div className="mb-3 flex items-center justify-between rounded-xl border border-white/8 bg-[#0e121d]/80 px-4 py-2.5">
              <div className="flex items-center gap-2.5">
                {selectedGameGroup === UNCLASSIFIED_GROUP ? (
                  <HelpCircle className="h-4 w-4 text-slate-400" />
                ) : (
                  <Gamepad2 className="h-4 w-4 text-indigo-400" />
                )}
                <h2 className="text-sm font-extrabold text-white">
                  {selectedGameGroup === "ALL" ? "Tous les clips" : selectedGameGroup}
                </h2>
                <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                  {filteredMovies.length} clip{filteredMovies.length > 1 ? "s" : ""}
                </span>
              </div>
              <span className="text-[11px] text-slate-500">
                Tri automatique par date de création
              </span>
            </div>
            {renderVideoGrid()}
          </div>
        </div>
      ) : (
        renderVideoGrid()
      )}
    </div>
  );
}
