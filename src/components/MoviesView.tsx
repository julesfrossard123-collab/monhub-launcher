import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownAZ,
  Clapperboard,
  Film,
  FolderPlus,
  Gamepad2,
  HardDrive,
  Play,
  Video,
  X,
} from "lucide-react";
import { api } from "../api";
import type { MediaCategory, MovieEntry } from "../types";

interface MoviesViewProps {
  movies: MovieEntry[];
  folders: string[];
  searchQuery: string;
  loading: boolean;
  onAddFolder: (folder: string) => Promise<void>;
  onRemoveFolder: (folder: string) => Promise<void>;
  onPlayMovie: (movie: MovieEntry) => void;
  onThumbsExtracted: (map: Record<string, string>) => void;
}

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

type VideoSort = "recent" | "size" | "az";

export function MoviesView({
  movies,
  folders,
  searchQuery,
  loading,
  onAddFolder,
  onRemoveFolder,
  onPlayMovie,
  onThumbsExtracted,
}: MoviesViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<MediaCategory | "all">("movie");
  const [selectedGameGroup, setSelectedGameGroup] = useState<string>("ALL");
  const [selectedDrive, setSelectedDrive] = useState<string>("ALL");
  const [sortMode, setSortMode] = useState<VideoSort>("recent");
  const [visibleLimit, setVisibleLimit] = useState(48);
  const [extractingThumbs, setExtractingThumbs] = useState(false);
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

  // Per-game capture sub-categories sorted by clip count descending
  const gameGroups = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of movies) {
      if (m.category === "capture" && m.gameGroup) {
        map.set(m.gameGroup, (map.get(m.gameGroup) || 0) + 1);
      }
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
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
      const matchesGame =
        selectedCategory !== "capture" ||
        selectedGameGroup === "ALL" ||
        m.gameGroup === selectedGameGroup;
      const matchesDrive = selectedDrive === "ALL" || m.drive === selectedDrive;
      const matchesQuery =
        !q ||
        m.title.toLowerCase().includes(q) ||
        m.fileName.toLowerCase().includes(q) ||
        m.folderName.toLowerCase().includes(q) ||
        (m.gameGroup && m.gameGroup.toLowerCase().includes(q));
      return matchesCat && matchesGame && matchesDrive && matchesQuery;
    });

    return [...list].sort((a, b) => {
      if (sortMode === "size") return b.sizeBytes - a.sizeBytes;
      if (sortMode === "az") return a.title.toLowerCase().localeCompare(b.title.toLowerCase());
      return b.modifiedTs - a.modifiedTs;
    });
  }, [movies, selectedCategory, selectedGameGroup, selectedDrive, searchQuery, sortMode]);

  const displayedMovies = useMemo(
    () => filteredMovies.slice(0, visibleLimit),
    [filteredMovies, visibleLimit]
  );

  // Extract native Windows Explorer thumbnails for visible videos lacking a cached thumbnail
  useEffect(() => {
    const missing = displayedMovies
      .filter((m) => !m.thumbPath && !attemptedRef.current.has(m.filePath))
      .map((m) => m.filePath);

    if (missing.length === 0) return;

    for (const p of missing) {
      attemptedRef.current.add(p);
    }

    let cancelled = false;
    setExtractingThumbs(true);

    (async () => {
      try {
        const BATCH = 20;
        for (let i = 0; i < missing.length; i += BATCH) {
          if (cancelled) break;
          const chunk = missing.slice(i, i + BATCH);
          const extracted = await api.extractVideoThumbnails(chunk);
          if (!cancelled && Object.keys(extracted).length > 0) {
            onThumbsExtracted(extracted);
          }
        }
      } catch {
        // ignore extraction errors
      } finally {
        if (!cancelled) setExtractingThumbs(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [displayedMovies, onThumbsExtracted]);

  const handlePickFolder = async () => {
    const folder = await api.pickFolder("Choisir un dossier de films ou captures");
    if (folder) {
      await onAddFolder(folder);
    }
  };

  const cycleSort = () => {
    setSortMode((s) => (s === "recent" ? "size" : s === "size" ? "az" : "recent"));
  };

  const sortLabel: Record<VideoSort, string> = {
    recent: "Plus récents",
    size: "Taille",
    az: "A → Z",
  };

  return (
    <div className="flex h-full flex-col">
      {/* Category Switcher + Controls */}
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
              Génération des aperçus...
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

      {/* Per-Game Sub-Categories inside Captures & Clips */}
      {selectedCategory === "capture" && gameGroups.length > 0 && (
        <div className="mb-4 rounded-2xl border border-indigo-500/20 bg-indigo-950/20 p-3">
          <div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-indigo-300">
            <Gamepad2 className="h-3.5 w-3.5" />
            Captures par jeu ({gameGroups.length} jeux)
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => {
                setSelectedGameGroup("ALL");
                setVisibleLimit(48);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                selectedGameGroup === "ALL"
                  ? "bg-indigo-600 text-white shadow"
                  : "bg-white/5 text-slate-300 hover:bg-white/10"
              }`}
            >
              Tous les jeux ({counts.capture})
            </button>
            {gameGroups.map((g) => (
              <button
                key={g.name}
                onClick={() => {
                  setSelectedGameGroup(g.name);
                  setVisibleLimit(48);
                }}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  selectedGameGroup === g.name
                    ? "bg-indigo-600 text-white shadow"
                    : "bg-white/5 text-slate-300 hover:bg-white/10"
                }`}
              >
                <span>{g.name}</span>
                <span className="rounded bg-black/30 px-1.5 py-0.5 text-[10px] text-slate-300">
                  {g.count}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Drive Filter */}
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
        </div>

        <span className="text-[11px] text-slate-500">
          Aperçus natifs Windows — Lecteur cinéma intégré (multi-audio &amp; sous-titres)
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

      {/* Media Grid */}
      {loading ? (
        <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
          Analyse des vidéos sur tes disques...
        </div>
      ) : displayedMovies.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 p-10 text-center text-xs text-slate-400">
          Aucune vidéo dans cette catégorie pour le moment.
        </div>
      ) : (
        <div className="pb-8">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {displayedMovies.map((movie) => {
              const isCapture = movie.category === "capture";
              const isMovie = movie.category === "movie";
              const thumbSrc = api.toAssetUrl(movie.thumbPath);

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

                    {movie.gameGroup && (
                      <span className="absolute bottom-2 left-2.5 max-w-[75%] truncate rounded-md bg-indigo-600/85 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
                        {movie.gameGroup}
                      </span>
                    )}

                    <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                      <span className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg">
                        <Play className="h-3.5 w-3.5 fill-current" />
                        Lire
                      </span>
                    </div>
                  </div>

                  <div className="p-3.5">
                    <p
                      className="line-clamp-2 text-sm font-semibold text-slate-100"
                      title={movie.fileName}
                    >
                      {movie.title}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="truncate" title={movie.filePath}>
                        {movie.folderName}
                      </span>
                      {movie.modifiedTs > 0 && (
                        <span className="shrink-0">{formatDate(movie.modifiedTs)}</span>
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
      )}
    </div>
  );
}
