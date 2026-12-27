import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ExternalLink,
  Headphones,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Subtitles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { api } from "../api";
import { applyOutputSink } from "./AudioSettingsSection";
import type { MediaProbeResult, MovieEntry, VideoWatchProgress } from "../types";

interface VideoPlayerModalProps {
  movie: MovieEntry;
  initialProgress?: VideoWatchProgress | null;
  onProgressSaved?: (mediaId: string, progress: VideoWatchProgress | null) => void;
  onClose: () => void;
  onOpenVlc: (movie: MovieEntry) => void;
}

function formatTime(secs: number): string {
  if (!Number.isFinite(secs) || secs < 0) return "0:00";
  const total = Math.floor(secs);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function VideoPlayerModal({
  movie,
  initialProgress,
  onProgressSaved,
  onClose,
  onOpenVlc,
}: VideoPlayerModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideTimerRef = useRef<number | null>(null);
  const initialDirectSeekAppliedRef = useRef(false);
  const lastSavedPosRef = useRef<number>(0);
  const latestPosRef = useRef<{ pos: number; dur: number }>({ pos: 0, dur: 0 });
  const [resumeBanner, setResumeBanner] = useState<string | null>(null);
  // Keep the parent callback in a ref: App re-renders every few seconds (music polling) and a changing
  // callback identity would otherwise re-run the save effect and rewrite config.json each time.
  const onProgressSavedRef = useRef(onProgressSaved);
  onProgressSavedRef.current = onProgressSaved;

  const [port, setPort] = useState<number | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [probe, setProbe] = useState<MediaProbeResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedAudio, setSelectedAudio] = useState<number>(0);
  const [selectedSub, setSelectedSub] = useState<number | null>(null);
  const [useRemux, setUseRemux] = useState<boolean>(false);
  const [streamStartOffset, setStreamStartOffset] = useState<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [rawCurrentTime, setRawCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [openMenu, setOpenMenu] = useState<"audio" | "sub" | null>(null);

  // Route video audio to the launcher's chosen output device (Settings -> Audio & Micro)
  useEffect(() => {
    const syncSink = () => {
      applyOutputSink(videoRef.current);
    };
    syncSink();
    window.addEventListener("monhub-audio-devices-changed", syncSink);
    return () => window.removeEventListener("monhub-audio-devices-changed", syncSink);
  }, [movie.filePath]);

  // Initialize media server registration + ffprobe track inspection
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    (async () => {
      try {
        const [srvPort, mediaToken, probeRes] = await Promise.all([
          api.getMediaServerPort(),
          api.registerMediaFile(movie.filePath),
          api.probeMediaTracks(movie.filePath),
        ]);
        if (cancelled) return;
        setPort(srvPort);
        setToken(mediaToken);
        setProbe(probeRes);
        if (probeRes.durationSecs > 0) {
          setDuration(probeRes.durationSecs);
        }
        setUseRemux(probeRes.needsRemux && probeRes.ffmpegAvailable);
        setSelectedAudio(0);
        setSelectedSub(null);
        initialDirectSeekAppliedRef.current = false;

        const dur = probeRes.durationSecs || initialProgress?.durationSecs || 0;
        const canResume =
          (movie.category === "movie" || dur >= 300) &&
          initialProgress &&
          initialProgress.positionSecs >= 15 &&
          (dur <= 0 || initialProgress.positionSecs < dur * 0.95);

        if (canResume && initialProgress) {
          const resumeSec = initialProgress.positionSecs;
          setResumeBanner(`Reprise à ${formatTime(resumeSec)}`);
          window.setTimeout(() => setResumeBanner(null), 3600);
          if (probeRes.needsRemux && probeRes.ffmpegAvailable) {
            setStreamStartOffset(resumeSec);
          } else {
            setStreamStartOffset(0);
          }
        } else {
          setStreamStartOffset(0);
        }
      } catch (err) {
        if (!cancelled) {
          setError(`Impossible de préparer la lecture : ${String(err)}`);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [movie.filePath]);

  const videoSrc = useMemo(() => {
    if (!port || !token) return "";
    if (useRemux) {
      const track = probe?.audioTracks[selectedAudio];
      const codec = (track?.codec || "").toLowerCase();
      const canCopyAudio =
        codec === "aac" || codec === "mp3" || codec === "opus" || codec === "vorbis" || codec === "flac";
      return `http://127.0.0.1:${port}/stream?token=${token}&audio=${selectedAudio}&start=${streamStartOffset.toFixed(2)}&copyAudio=${canCopyAudio ? "1" : "0"}`;
    }
    return `http://127.0.0.1:${port}/direct?token=${token}`;
  }, [port, token, useRemux, probe, selectedAudio, streamStartOffset]);

  const subtitleSrc = useMemo(() => {
    if (!port || !token || selectedSub === null) return null;
    return `http://127.0.0.1:${port}/subtitle?token=${token}&sub=${selectedSub}`;
  }, [port, token, selectedSub]);

  const currentTime = useRemux ? streamStartOffset + rawCurrentTime : rawCurrentTime;

  // Keep latest position ref fresh for throttled & unmount saves
  useEffect(() => {
    latestPosRef.current = { pos: currentTime, dur: duration };
  }, [currentTime, duration]);

  const persistProgress = useCallback(
    (pos: number, dur: number, force = false) => {
      const mediaId = movie.mediaId;
      if (!mediaId || dur <= 0) return;
      if (movie.category !== "movie" && dur < 300) return;
      if (!force && Math.abs(pos - lastSavedPosRef.current) < 8) return;
      lastSavedPosRef.current = pos;
      api
        .saveVideoProgress(mediaId, movie.category, pos, dur)
        .then((saved) => onProgressSavedRef.current?.(mediaId, saved))
        .catch(() => {});
    },
    [movie.mediaId, movie.category]
  );

  // Save synced movie progress every 10s while playing + on close/unmount
  useEffect(() => {
    const id = window.setInterval(() => {
      const { pos, dur } = latestPosRef.current;
      if (pos >= 15 && dur > 0) persistProgress(pos, dur);
    }, 10000);
    return () => {
      window.clearInterval(id);
      const { pos, dur } = latestPosRef.current;
      if (pos > 0 && dur > 0) persistProgress(pos, dur, true);
    };
  }, [persistProgress]);

  const pokeControls = useCallback(() => {
    setShowControls(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (!openMenu) setShowControls(false);
    }, 3200);
  }, [openMenu]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
    pokeControls();
  }, [pokeControls]);

  const seekTo = useCallback(
    (targetSecs: number) => {
      const clamped = Math.max(0, Math.min(targetSecs, duration || targetSecs));
      if (useRemux) {
        setRawCurrentTime(0);
        setStreamStartOffset(clamped);
      } else if (videoRef.current) {
        videoRef.current.currentTime = clamped;
        setRawCurrentTime(clamped);
      }
      pokeControls();
    },
    [duration, useRemux, pokeControls]
  );

  const handleSelectAudio = (audioIndex: number) => {
    const currentPos = currentTime;
    setSelectedAudio(audioIndex);
    setUseRemux(true);
    setRawCurrentTime(0);
    setStreamStartOffset(currentPos);
    setOpenMenu(null);
  };

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // ignore fullscreen errors
    }
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (openMenu) {
          setOpenMenu(null);
        } else if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          onClose();
        }
      } else if (e.key === " " || e.key.toLowerCase() === "k") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        seekTo(currentTime + 10);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        seekTo(currentTime - 10);
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        setMuted((m) => !m);
      }
    };

    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("fullscreenchange", onFsChange);
    };
  }, [onClose, openMenu, togglePlay, seekTo, currentTime, toggleFullscreen]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume;
      videoRef.current.muted = muted;
    }
  }, [volume, muted, videoSrc, loading]);

  const textSubtitles = useMemo(
    () => (probe?.subtitleTracks || []).filter((s) => s.isText),
    [probe]
  );

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      data-gamepad-modal="true"
      onMouseMove={pokeControls}
      className="fixed inset-0 z-50 flex flex-col bg-black select-none"
    >
      {/* Top Bar */}
      <div
        className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between bg-gradient-to-b from-black/90 via-black/50 to-transparent px-6 py-4 transition-opacity duration-300 ${
          showControls ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <div className="min-w-0 pr-4">
          <h2 className="truncate text-base font-bold text-white">{movie.title}</h2>
          <p className="truncate text-[11px] text-slate-400">
            {movie.extension}
            {probe?.videoCodec ? ` • ${probe.videoCodec.toUpperCase()}` : ""}
            {probe && probe.audioTracks.length > 0
              ? ` • ${probe.audioTracks.length} piste${probe.audioTracks.length > 1 ? "s" : ""} audio`
              : ""}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              onClose();
              onOpenVlc(movie);
            }}
            className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-slate-100 backdrop-blur-md hover:bg-amber-500 hover:text-slate-950"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Ouvrir dans VLC
          </button>
          <button
            onClick={onClose}
            className="rounded-xl bg-white/10 p-2 text-white backdrop-blur-md hover:bg-rose-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Video Surface */}
      <div
        onClick={() => {
          if (openMenu) setOpenMenu(null);
          else togglePlay();
        }}
        onDoubleClick={toggleFullscreen}
        className="relative flex flex-1 items-center justify-center overflow-hidden bg-black"
      >
        {resumeBanner && (
          <div className="pointer-events-none absolute top-20 z-30 rounded-full border border-indigo-400/40 bg-black/80 px-4 py-1.5 text-xs font-bold text-indigo-200 shadow-2xl backdrop-blur-md">
            {resumeBanner}
          </div>
        )}

        {loading && (
          <div className="flex flex-col items-center gap-3 text-slate-300">
            <Loader2 className="h-8 w-8 animate-spin text-indigo-400" />
            <span className="text-xs font-medium">Préparation du flux vidéo...</span>
          </div>
        )}

        {error && (
          <div className="max-w-md rounded-2xl border border-rose-500/30 bg-rose-950/70 p-6 text-center">
            <p className="text-sm font-semibold text-rose-200">{error}</p>
            <button
              onClick={() => {
                onClose();
                onOpenVlc(movie);
              }}
              className="mt-4 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              Lancer dans VLC
            </button>
          </div>
        )}

        {!loading && !error && videoSrc && (
          <video
            ref={videoRef}
            key={videoSrc}
            src={videoSrc}
            autoPlay
            playsInline
            crossOrigin="anonymous"
            onPlay={() => setIsPlaying(true)}
            onPause={() => {
              setIsPlaying(false);
              const { pos, dur } = latestPosRef.current;
              if (pos > 0 && dur > 0) persistProgress(pos, dur, true);
            }}
            onTimeUpdate={(e) => setRawCurrentTime(e.currentTarget.currentTime)}
            onLoadedMetadata={(e) => {
              e.currentTarget.volume = volume;
              e.currentTarget.muted = muted;
              const d = e.currentTarget.duration;
              const effectiveDur = Number.isFinite(d) && d > 0 ? d : duration;
              if (Number.isFinite(d) && d > 0 && duration === 0) {
                setDuration(d);
              }
              if (
                !useRemux &&
                !initialDirectSeekAppliedRef.current &&
                initialProgress &&
                initialProgress.positionSecs >= 15 &&
                (movie.category === "movie" || effectiveDur >= 300) &&
                (effectiveDur <= 0 || initialProgress.positionSecs < effectiveDur * 0.95)
              ) {
                initialDirectSeekAppliedRef.current = true;
                e.currentTarget.currentTime = initialProgress.positionSecs;
              }
            }}
            onError={() => {
              if (!useRemux && probe?.ffmpegAvailable) {
                setUseRemux(true);
              } else {
                setError(
                  "Ce format vidéo n'a pas pu être décodé dans le lecteur intégré. Tu peux l'ouvrir dans VLC."
                );
              }
            }}
            className="h-full w-full object-contain"
          >
            {subtitleSrc && (
              <track
                key={subtitleSrc}
                src={subtitleSrc}
                kind="subtitles"
                label="Sous-titres"
                default
              />
            )}
          </video>
        )}
      </div>

      {/* Bottom Controls Bar */}
      <div
        className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-6 pb-5 pt-10 transition-opacity duration-300 ${
          showControls ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        {/* Timeline Scrubber */}
        <div
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            seekTo(ratio * duration);
          }}
          className="group mb-4 flex h-4 cursor-pointer items-center"
        >
          <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/20 transition-all group-hover:h-2">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-amber-400"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Left Controls */}
          <div className="flex items-center gap-3">
            <button
              onClick={togglePlay}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-black shadow-lg transition hover:scale-105"
            >
              {isPlaying ? (
                <Pause className="h-5 w-5 fill-current" />
              ) : (
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              )}
            </button>

            <button
              onClick={() => seekTo(currentTime - 10)}
              title="Reculer de 10s"
              className="rounded-lg p-2 text-slate-200 hover:bg-white/10"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              onClick={() => seekTo(currentTime + 10)}
              title="Avancer de 10s"
              className="rounded-lg p-2 text-slate-200 hover:bg-white/10"
            >
              <RotateCw className="h-4 w-4" />
            </button>

            {/* Volume */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => setMuted((m) => !m)}
                className="rounded-lg p-2 text-slate-200 hover:bg-white/10"
              >
                {muted || volume === 0 ? (
                  <VolumeX className="h-4 w-4 text-rose-400" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  setMuted(false);
                  setVolume(Number(e.target.value));
                }}
                className="w-20 accent-indigo-500"
              />
            </div>

            <span className="ml-2 text-xs font-semibold tabular-nums text-slate-200">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
          </div>

          {/* Right Controls: Audio Tracks, Subtitles, Fullscreen */}
          <div className="relative flex items-center gap-2">
            {/* Audio Track Switcher */}
            {probe && probe.audioTracks.length > 0 && (
              <div className="relative">
                <button
                  onClick={() => setOpenMenu((m) => (m === "audio" ? null : "audio"))}
                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    openMenu === "audio"
                      ? "border-indigo-400 bg-indigo-600 text-white"
                      : "border-white/15 bg-white/10 text-slate-100 hover:bg-white/20"
                  }`}
                >
                  <Headphones className="h-4 w-4" />
                  Audio
                  {probe.audioTracks[selectedAudio] && (
                    <span className="rounded bg-black/30 px-1.5 py-0.5 text-[10px]">
                      {probe.audioTracks[selectedAudio].language}
                    </span>
                  )}
                </button>

                {openMenu === "audio" && (
                  <div className="absolute bottom-12 right-0 w-72 rounded-2xl border border-white/15 bg-[#121624]/95 p-2 shadow-2xl backdrop-blur-xl">
                    <p className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Pistes audio
                    </p>
                    <div className="max-h-56 space-y-1 overflow-y-auto">
                      {probe.audioTracks.map((track) => {
                        const active = track.audioIndex === selectedAudio;
                        return (
                          <button
                            key={track.audioIndex}
                            onClick={() => handleSelectAudio(track.audioIndex)}
                            className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition ${
                              active
                                ? "bg-indigo-600 font-bold text-white"
                                : "text-slate-200 hover:bg-white/10"
                            }`}
                          >
                            <span className="truncate">
                              {track.audioIndex + 1}. {track.language}
                              {track.title ? ` — ${track.title}` : ""}
                            </span>
                            <span className="ml-2 shrink-0 text-[10px] opacity-75">
                              {track.codec} {track.channels}ch
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Subtitles Switcher */}
            {textSubtitles.length > 0 && (
              <div className="relative">
                <button
                  onClick={() => setOpenMenu((m) => (m === "sub" ? null : "sub"))}
                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    selectedSub !== null || openMenu === "sub"
                      ? "border-amber-400 bg-amber-500 text-slate-950"
                      : "border-white/15 bg-white/10 text-slate-100 hover:bg-white/20"
                  }`}
                >
                  <Subtitles className="h-4 w-4" />
                  Sous-titres
                </button>

                {openMenu === "sub" && (
                  <div className="absolute bottom-12 right-0 w-64 rounded-2xl border border-white/15 bg-[#121624]/95 p-2 shadow-2xl backdrop-blur-xl">
                    <p className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Sous-titres
                    </p>
                    <div className="max-h-56 space-y-1 overflow-y-auto">
                      <button
                        onClick={() => {
                          setSelectedSub(null);
                          setOpenMenu(null);
                        }}
                        className={`flex w-full items-center rounded-xl px-3 py-2 text-left text-xs transition ${
                          selectedSub === null
                            ? "bg-amber-500 font-bold text-slate-950"
                            : "text-slate-200 hover:bg-white/10"
                        }`}
                      >
                        Désactivés
                      </button>
                      {textSubtitles.map((sub) => (
                        <button
                          key={sub.subIndex}
                          onClick={() => {
                            setSelectedSub(sub.subIndex);
                            setOpenMenu(null);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition ${
                            selectedSub === sub.subIndex
                              ? "bg-amber-500 font-bold text-slate-950"
                              : "text-slate-200 hover:bg-white/10"
                          }`}
                        >
                          <span className="truncate">
                            {sub.language}
                            {sub.title ? ` — ${sub.title}` : ""}
                          </span>
                          <span className="ml-2 shrink-0 text-[10px] opacity-75">{sub.codec}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              onClick={toggleFullscreen}
              title="Plein écran (F)"
              className="rounded-xl border border-white/15 bg-white/10 p-2 text-white hover:bg-white/20"
            >
              {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
