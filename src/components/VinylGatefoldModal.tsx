import { useEffect, useMemo, useRef, useState } from "react";
import {
  Disc3,
  ExternalLink,
  Heart,
  Loader2,
  Music,
  Play,
  X,
} from "lucide-react";
import type {
  MusicCollectionItem,
  MusicCollectionTrack,
  MusicNowPlaying,
} from "../types";

interface VinylGatefoldModalProps {
  vinyl: MusicCollectionItem;
  tracks: MusicCollectionTrack[];
  loadingTracks: boolean;
  tracksError: string | null;
  nowPlaying: MusicNowPlaying | null;
  spotifyConnected: boolean;
  searchQuery: string;
  onClose: () => void;
  onPlayCollection: (item: MusicCollectionItem) => void;
  onPlayTrack: (track: MusicCollectionTrack) => void;
  onOpenExternal: () => void;
  onOpenConnectSpotify: () => void;
}

function formatDuration(secs: number): string {
  if (!secs || secs <= 0) return "0:00";
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

export function VinylGatefoldModal({
  vinyl,
  tracks,
  loadingTracks,
  tracksError,
  nowPlaying,
  spotifyConnected,
  searchQuery,
  onClose,
  onPlayCollection,
  onPlayTrack,
  onOpenExternal,
  onOpenConnectSpotify,
}: VinylGatefoldModalProps) {
  const [stage, setStage] = useState<"closed" | "opening" | "open-hd">("closed");
  const hdRef = useRef<HTMLDivElement | null>(null);

  const isLiked = vinyl.kind === "liked";
  const isSpotify = vinyl.service === "spotify";
  const accentColor = isLiked ? "#eab308" : isSpotify ? "#1DB954" : "#A238FF";

  // Choreographed 3D Gatefold Open -> Seamless 1:1 Hi-DPI Hero Swap
  useEffect(() => {
    const t1 = window.setTimeout(() => setStage("opening"), 50);
    const t2 = window.setTimeout(() => setStage("open-hd"), 800);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [vinyl.id]);

  // Escape key closes cleanly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Live zero-re-render 3D mouse parallax on the opened 1:1 Hi-DPI gatefold spread
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (stage !== "open-hd" || !hdRef.current) return;
    const nx = (e.clientX / window.innerWidth) * 2 - 1;
    const ny = (e.clientY / window.innerHeight) * 2 - 1;
    hdRef.current.style.setProperty("--hd-ry", `${(nx * 4.5).toFixed(2)}deg`);
    hdRef.current.style.setProperty("--hd-rx", `${(-ny * 3.5).toFixed(2)}deg`);
    hdRef.current.style.setProperty("--glare-x", `${Math.round((e.clientX / window.innerWidth) * 100)}%`);
    hdRef.current.style.setProperty("--glare-y", `${Math.round((e.clientY / window.innerHeight) * 100)}%`);
  };

  const handleMouseLeave = () => {
    if (!hdRef.current) return;
    hdRef.current.style.setProperty("--hd-ry", "0deg");
    hdRef.current.style.setProperty("--hd-rx", "0deg");
  };

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
    );
  }, [tracks, searchQuery]);

  const sideASplit = Math.max(1, Math.ceil(filteredTracks.length / 2));

  const renderCoverArt = () =>
    isLiked ? (
      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-amber-400 via-yellow-500 to-amber-800 text-slate-950">
        <Heart className="h-24 w-24 fill-current drop-shadow-xl" />
        <span className="mt-3 text-xs font-black uppercase tracking-[0.28em]">
          Collector Gold LP
        </span>
      </div>
    ) : vinyl.coverUrl ? (
      <img
        src={vinyl.coverUrl}
        alt={vinyl.title}
        className="h-full w-full object-cover"
      />
    ) : (
      <div
        className="flex h-full w-full flex-col items-center justify-center p-6 text-center"
        style={{
          background: isSpotify
            ? "linear-gradient(135deg, #1DB95455, #052e16)"
            : "linear-gradient(135deg, #A238FF55, #2e1065)",
        }}
      >
        <Disc3 className="mb-3 h-20 w-20 text-white/70" />
        <p className="text-lg font-black text-white">{vinyl.title}</p>
      </div>
    );

  return (
    <div
      data-gamepad-modal="true"
      onClick={onClose}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="fixed inset-0 z-[70] flex items-center justify-center p-6"
      style={{
        background: `radial-gradient(circle at 50% 48%, ${accentColor}30 0%, rgba(5, 7, 13, 0.9) 46%, rgba(2, 4, 8, 0.97) 100%)`,
      }}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className="fixed right-6 top-16 z-[75] flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0c101b]/90 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/15 hover:text-white"
      >
        <X className="h-4 w-4" />
        <span>Refermer</span>
      </button>

      {stage !== "open-hd" ? (
        /* PHASE 1: Physical 3D Hinged Gatefold Opening Swing (exact 1:1 half-spread dimensions for zero-jump Hero Swap!) */
        <div
          onClick={(e) => e.stopPropagation()}
          className="gatefold-stage flex items-center justify-center"
        >
          <div
            className="gatefold-shell relative h-[min(560px,78vh)] w-[min(530px,46vw)]"
            style={{
              transform:
                stage === "opening"
                  ? "translateX(50%) scale(1)"
                  : "translateX(0%) scale(0.86)",
            }}
          >
            {/* Inside Right Panel Revealed Under the Front Cover (z = 0) */}
            <div className="absolute inset-0 flex flex-col justify-between overflow-hidden rounded-r-2xl border border-white/15 bg-gradient-to-br from-[#141319] via-[#0d0e15] to-[#08090f] p-6 shadow-[inset_24px_0_40px_rgba(0,0,0,0.75),0_40px_90px_rgba(0,0,0,0.9)]">
              <div className="pointer-events-none absolute inset-y-0 left-0 z-30 w-5 bg-gradient-to-r from-black/80 via-black/35 to-transparent" />
              <div className="border-b border-white/10 pb-3">
                <p className="text-[10px] font-black uppercase tracking-[0.26em] text-amber-200/70">
                  Insert Collector • Face A / Face B
                </p>
                <p className="mt-1 truncate text-sm font-black text-white">
                  {vinyl.title}
                </p>
              </div>
              <div className="flex flex-1 items-center justify-center">
                <Disc3 className="h-24 w-24 animate-spin text-white/15" />
              </div>
            </div>

            {/* Hinged Front Cardboard Gatefold Door (lifted to z = 2px to prevent Z-fighting with right panel!) */}
            <div
              className={`gatefold-front-hinge absolute inset-0 ${
                stage === "opening" ? "gatefold-front-hinge-open" : ""
              }`}
            >
              {/* Front Outer Cover (+0.5px in front of hinge plane) */}
              <div
                className="absolute inset-0 overflow-hidden rounded-2xl border border-white/20 shadow-[0_28px_60px_rgba(0,0,0,0.9)]"
                style={{
                  backfaceVisibility: "hidden",
                  WebkitBackfaceVisibility: "hidden",
                  transform: "translateZ(0.5px)",
                }}
              >
                {renderCoverArt()}
                <div className="pointer-events-none absolute inset-y-0 left-0 w-4 bg-gradient-to-r from-black/65 via-white/10 to-transparent" />
              </div>

              {/* Inner Left Panel Backface (-0.5px behind hinge plane -> +2.5px facing viewer when opened) */}
              <div
                className="absolute inset-0 overflow-hidden rounded-l-2xl border border-white/15 bg-gradient-to-br from-[#191416] via-[#100d13] to-[#08070b] shadow-[inset_-24px_0_40px_rgba(0,0,0,0.75)]"
                style={{
                  backfaceVisibility: "hidden",
                  WebkitBackfaceVisibility: "hidden",
                  transform: "rotateY(180deg) translateZ(0.5px)",
                }}
              >
                <div
                  className="pointer-events-none absolute inset-0 opacity-22"
                  style={{
                    background: `radial-gradient(circle at 30% 30%, ${accentColor}99, transparent 70%)`,
                  }}
                />
                <div className="pointer-events-none absolute inset-y-0 right-0 z-30 w-5 bg-gradient-to-l from-black/80 via-black/35 to-transparent" />
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* PHASE 2: 1:1 Native Hi-DPI Double-Spread Gatefold with Live Mouse Parallax */
        <div
          ref={hdRef}
          onClick={(e) => e.stopPropagation()}
          className="gatefold-hd-body relative grid h-[min(560px,78vh)] w-[min(1060px,92vw)] grid-cols-1 overflow-hidden rounded-2xl border border-white/20 shadow-[0_40px_90px_rgba(0,0,0,0.95)] md:grid-cols-2"
        >
          {/* ============================================================== */}
          {/* LEFT GATEFOLD PANEL: Matte Cardboard Jacket + Interactive Disc */}
          {/* ============================================================== */}
          <div className="relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-[#191416] via-[#100d13] to-[#08070b] p-6 shadow-[inset_-24px_0_40px_rgba(0,0,0,0.75)]">
            {/* Ambient album color bleed */}
            <div
              className="pointer-events-none absolute inset-0 opacity-22"
              style={{
                background: `radial-gradient(circle at 30% 30%, ${accentColor}99, transparent 70%)`,
              }}
            />
            <div className="case-live-glare pointer-events-none absolute inset-0 z-20" />
            {/* Center cardboard fold shadow */}
            <div className="pointer-events-none absolute inset-y-0 right-0 z-30 w-5 bg-gradient-to-l from-black/80 via-black/35 to-transparent" />

            <div className="relative z-10 flex items-center gap-2">
              <span
                className="rounded-lg border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.2em]"
                style={{
                  borderColor: `${accentColor}66`,
                  backgroundColor: `${accentColor}20`,
                  color: isLiked ? "#fde68a" : isSpotify ? "#86efac" : "#e9d5ff",
                }}
              >
                {isLiked ? "Collector Gold" : isSpotify ? "Spotify LP" : "Deezer LP"}
              </span>
              {vinyl.trackCount > 0 && (
                <span className="text-[11px] font-semibold text-slate-400">
                  {vinyl.trackCount} pistes
                </span>
              )}
            </div>

            {/* Artwork Sleeve + Interactive Sliding 12" Vinyl Disc */}
            <div className="group relative z-10 my-4 flex flex-1 items-center justify-center">
              <div className="relative aspect-square w-[min(300px,54%)]">
                {/* Interactive Sliding Disc -> Click directly to drop onto turntable! */}
                <button
                  type="button"
                  onClick={() => {
                    onPlayCollection(vinyl);
                    onClose();
                  }}
                  title="Cliquer sur le vinyle pour le poser sur la platine !"
                  className="absolute inset-[4%] z-0 flex cursor-pointer items-center justify-center overflow-hidden rounded-full border border-white/20 bg-[#08080c] shadow-[0_14px_34px_rgba(0,0,0,0.92)] transition-transform duration-500 ease-out translate-x-[28%] rotate-[22deg] group-hover:translate-x-[48%] group-hover:rotate-[75deg]"
                >
                  <div className="vinyl-grooves absolute inset-0 rounded-full" />
                  <div
                    className="relative flex h-[38%] w-[38%] items-center justify-center overflow-hidden rounded-full border-[3px] border-black"
                    style={{ backgroundColor: accentColor }}
                  >
                    {vinyl.coverUrl && (
                      <img
                        src={vinyl.coverUrl}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div className="absolute h-[7%] w-[7%] rounded-full bg-[#090b10] ring-1 ring-white/30" />
                </button>

                {/* Front Printed Sleeve */}
                <div className="relative z-10 h-full w-full overflow-hidden rounded-xl border border-white/20 shadow-[0_20px_44px_rgba(0,0,0,0.92)]">
                  {renderCoverArt()}
                  <div className="vinyl-sleeve-gloss pointer-events-none absolute inset-0" />
                </div>
              </div>
            </div>

            <div className="relative z-10 space-y-3">
              <div>
                <h2 className="line-clamp-2 text-2xl font-black leading-tight text-white">
                  {vinyl.title}
                </h2>
                <p className="mt-0.5 truncate text-xs font-semibold text-slate-300">
                  {vinyl.subtitle}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onPlayCollection(vinyl);
                    onClose();
                  }}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-black uppercase tracking-wider shadow-xl transition hover:brightness-110 active:scale-[0.98]"
                  style={{
                    backgroundColor: accentColor,
                    color: isSpotify || isLiked ? "#052e16" : "#ffffff",
                    boxShadow: `0 8px 24px ${accentColor}55`,
                  }}
                >
                  <Play className="h-4 w-4 fill-current" />
                  Poser le vinyle sur la platine
                </button>
                <button
                  type="button"
                  onClick={onOpenExternal}
                  title="Ouvrir dans l'application"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/8 text-slate-200 transition hover:bg-white/18 hover:text-white"
                >
                  <ExternalLink className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* ============================================================== */}
          {/* RIGHT GATEFOLD PANEL: Printed Insert Tracklist (Face A / B)    */}
          {/* ============================================================== */}
          <div className="relative flex flex-col overflow-hidden bg-gradient-to-br from-[#141319] via-[#0d0e15] to-[#08090f] p-6 shadow-[inset_24px_0_40px_rgba(0,0,0,0.75)]">
            <div className="pointer-events-none absolute inset-y-0 left-0 z-30 w-5 bg-gradient-to-r from-black/80 via-black/35 to-transparent" />

            <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.26em] text-amber-200/70">
                  Insert Collector • Face A / Face B
                </p>
                <h3 className="text-sm font-black text-white">
                  Sélectionne une piste pour lancer la platine
                </h3>
              </div>
              <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                33⅓ RPM
              </span>
            </div>

            <div className="flex-1 overflow-y-auto pr-1">
              {loadingTracks ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
                  <span>Extraction des pistes du vinyle...</span>
                </div>
              ) : tracksError ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-5 text-center text-xs text-amber-100">
                  <p>{tracksError}</p>
                  {isSpotify && !spotifyConnected && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenConnectSpotify();
                      }}
                      className="rounded-lg bg-[#1DB954] px-4 py-2 text-xs font-black text-slate-950 hover:brightness-110"
                    >
                      Connecter Spotify
                    </button>
                  )}
                </div>
              ) : filteredTracks.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">
                  Aucune piste trouvée.
                </div>
              ) : (
                <div className="space-y-1">
                  {filteredTracks.map((trk, idx) => {
                    const isSideB = idx >= sideASplit;
                    const catalogNum = isSideB
                      ? `B${idx - sideASplit + 1}`
                      : `A${idx + 1}`;
                    const showSideHeader = idx === 0 || idx === sideASplit;
                    const isCurrent =
                      nowPlaying &&
                      ((nowPlaying.trackUri && nowPlaying.trackUri === trk.uri) ||
                        nowPlaying.title.toLowerCase() === trk.title.toLowerCase());

                    return (
                      <div key={`${trk.id}-${idx}`}>
                        {showSideHeader && (
                          <div
                            className={`flex items-center gap-2 px-2 pb-1 text-[9px] font-black uppercase tracking-[0.26em] text-amber-200/60 ${
                              idx === 0 ? "pt-0" : "mt-3 border-t border-white/8 pt-3"
                            }`}
                          >
                            <span>{idx === 0 ? "FACE A" : "FACE B"}</span>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onPlayTrack(trk);
                            onClose();
                          }}
                          className={`group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition ${
                            isCurrent
                              ? "bg-[#1DB954]/18 ring-1 ring-[#1DB954]/45"
                              : "hover:bg-white/[0.07]"
                          }`}
                        >
                          <span className="w-6 shrink-0 text-center font-mono text-[10px] font-bold text-slate-400 group-hover:hidden">
                            {isCurrent ? (
                              <Disc3 className="mx-auto h-3.5 w-3.5 animate-spin text-[#1DB954]" />
                            ) : (
                              catalogNum
                            )}
                          </span>
                          <Play className="hidden h-3.5 w-3.5 shrink-0 fill-white text-white group-hover:block ml-1.5 mr-1" />

                          {trk.coverUrl ? (
                            <img
                              src={trk.coverUrl}
                              alt=""
                              loading="lazy"
                              className="h-9 w-9 shrink-0 rounded-md object-cover shadow"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white/8">
                              <Music className="h-4 w-4 text-slate-500" />
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <p
                              className={`truncate text-xs font-bold ${
                                isCurrent ? "text-[#1DB954]" : "text-white"
                              }`}
                            >
                              {trk.title}
                            </p>
                            <p className="truncate text-[10px] text-slate-400">
                              {trk.artist}
                            </p>
                          </div>

                          <span className="shrink-0 font-mono text-[10px] text-slate-500">
                            {formatDuration(trk.durationSecs)}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
