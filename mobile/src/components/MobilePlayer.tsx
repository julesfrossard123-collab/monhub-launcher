import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Hls from "hls.js";
import { App as CapApp } from "@capacitor/app";
import { ScreenOrientation } from "@capacitor/screen-orientation";
import { StatusBar } from "@capacitor/status-bar";
import {
  AlertTriangle,
  ArrowLeft,
  Gauge,
  Headphones,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Settings2,
  Subtitles,
  X,
} from "lucide-react";
import type { RemoteApiClient } from "../api/remoteClient";
import type {
  ConnectionRoute,
  MediaProbeResponse,
  RemoteMediaItem,
  StreamQuality,
  VideoWatchProgress,
} from "../types";

interface MobilePlayerProps {
  client: RemoteApiClient;
  route: ConnectionRoute;
  item: RemoteMediaItem;
  defaultQuality: StreamQuality;
  onProgressUpdated: (mediaId: string, progress: VideoWatchProgress | null) => void;
  onClose: () => void;
  registerGamepadHandlers: (handlers: {
    onPlayPause: () => void;
    onSeekDelta: (secs: number) => void;
    onBack: () => void;
    onActionY: () => void;
  }) => void;
}

function formatTime(secs: number): string {
  if (!Number.isFinite(secs) || secs < 0) return "0:00";
  const t = Math.floor(secs);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

function resolveAutoQuality(
  route: ConnectionRoute,
  canDirectPlay: boolean,
  audioIdx: number
): { mode: "direct" | "hls"; hlsQuality: "copy" | "1080p" | "720p" | "480p"; label: string } {
  if (route === "lan") {
    if (canDirectPlay && audioIdx === 0) {
      return { mode: "direct", hlsQuality: "copy", label: "Direct Play (Wi-Fi 100%)" };
    }
    return { mode: "hls", hlsQuality: "copy", label: "Original Remux (Wi-Fi)" };
  }

  // Tailscale (4G / 5G / external Wi-Fi): adapt cleanly using Network Information API when present
  const navConn = (navigator as unknown as { connection?: { downlink?: number; type?: string } })
    .connection;
  const downlink = navConn?.downlink;
  if (typeof downlink === "number") {
    if (downlink >= 14) return { mode: "hls", hlsQuality: "1080p", label: "Auto 1080p" };
    if (downlink >= 5) return { mode: "hls", hlsQuality: "720p", label: "Auto 720p" };
    return { mode: "hls", hlsQuality: "480p", label: "Auto 480p" };
  }
  return { mode: "hls", hlsQuality: "720p", label: "Auto 720p" };
}

export function MobilePlayer({
  client,
  route,
  item,
  defaultQuality,
  onProgressUpdated,
  onClose,
  registerGamepadHandlers,
}: MobilePlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const activeSessionRef = useRef<string | null>(null);
  const hideHudTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; side: "left" | "right" | "center" }>({
    time: 0,
    side: "center",
  });
  const stallTimerRef = useRef<number | null>(null);
  const lastSavedPosRef = useRef(0);
  const latestPosRef = useRef({ pos: 0, dur: 0 });
  const directResumeAppliedRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const sheetOpenRef = useRef(false);

  const [probeData, setProbeData] = useState<MediaProbeResponse | null>(null);
  const [quality, setQuality] = useState<StreamQuality>(defaultQuality);
  const [audioIdx, setAudioIdx] = useState(0);
  const [subIdx, setSubIdx] = useState<number | null>(null);
  const [playbackRate, setPlaybackRate] = useState(1);

  const [streamMode, setStreamMode] = useState<"direct" | "hls">("direct");
  const [streamLabel, setStreamLabel] = useState("");
  const [startOffsetSec, setStartOffsetSec] = useState(0);
  const [streamStartReq, setStreamStartReq] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [rawTime, setRawTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hudVisible, setHudVisible] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [seekRipple, setSeekRipple] = useState<{ side: "left" | "right"; label: string } | null>(
    null
  );
  const [resumeToast, setResumeToast] = useState<string | null>(null);
  const [slowHint, setSlowHint] = useState<StreamQuality | null>(null);

  const currentTime = streamMode === "hls" ? startOffsetSec + rawTime : rawTime;

  useEffect(() => {
    latestPosRef.current = { pos: currentTime, dur: duration };
  }, [currentTime, duration]);

  useEffect(() => {
    sheetOpenRef.current = sheetOpen;
  }, [sheetOpen]);

  // Lock landscape & hide status bar on native Android Capacitor (safely no-ops on web).
  // Mounted ONCE: onClose is read through a ref so parent re-renders never re-lock the screen.
  useEffect(() => {
    ScreenOrientation.lock({ orientation: "landscape" }).catch(() => {});
    StatusBar.hide().catch(() => {});
    const backListener = CapApp.addListener("backButton", () => {
      if (sheetOpenRef.current) setSheetOpen(false);
      else onCloseRef.current();
    });

    return () => {
      ScreenOrientation.unlock().catch(() => {});
      StatusBar.show().catch(() => {});
      backListener.then((l) => l.remove()).catch(() => {});
    };
  }, []);

  const stopCurrentHls = useCallback(async () => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    const sid = activeSessionRef.current;
    activeSessionRef.current = null;
    if (sid) {
      await client.stopHlsSession(sid);
    }
  }, [client]);

  // Save synced watch progress (movies & videos >= 5 min only)
  const persistProgress = useCallback(
    (pos: number, dur: number, force = false) => {
      if (dur <= 0) return;
      if (item.category !== "movie" && dur < 300) return;
      if (!force && Math.abs(pos - lastSavedPosRef.current) < 8) return;
      lastSavedPosRef.current = pos;
      client
        .saveWatchProgress(item.mediaId, pos, dur)
        .then((saved) => onProgressUpdated(item.mediaId, saved))
        .catch(() => {});
    },
    [client, item.mediaId, item.category, onProgressUpdated]
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      const { pos, dur } = latestPosRef.current;
      if (pos >= 15 && dur > 0) persistProgress(pos, dur);
    }, 10000);
    return () => {
      window.clearInterval(id);
      const { pos, dur } = latestPosRef.current;
      if (pos > 0 && dur > 0) persistProgress(pos, dur, true);
      stopCurrentHls();
    };
  }, [persistProgress, stopCurrentHls]);

  // Step 1: Probe media tracks & resume position
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    directResumeAppliedRef.current = false;

    client
      .probeMedia(item.mediaId)
      .then((res) => {
        if (cancelled) return;
        setProbeData(res);
        const dur = res.probe.durationSecs || res.progress?.durationSecs || 0;
        if (dur > 0) setDuration(dur);

        const prog = res.progress || item.progress;
        const canResume =
          (item.category === "movie" || dur >= 300) &&
          prog &&
          prog.positionSecs >= 15 &&
          (dur <= 0 || prog.positionSecs < dur * 0.95);
        if (canResume && prog) {
          setStreamStartReq(prog.positionSecs);
          setResumeToast(`Reprise à ${formatTime(prog.positionSecs)}`);
          window.setTimeout(() => setResumeToast(null), 3500);
        } else {
          setStreamStartReq(0);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(`Impossible d'analyser la vidéo : ${String(err)}`);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [client, item.mediaId]);

  // Step 2: Start Direct Play or FFmpeg HLS session whenever quality / audio / startOffset changes
  useEffect(() => {
    if (!probeData) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSlowHint(null);

    const launch = async () => {
      await stopCurrentHls();
      if (cancelled) return;

      const canDirect = probeData.canDirectPlay && audioIdx === 0;
      let targetMode: "direct" | "hls";
      let hlsQuality: "copy" | "1080p" | "720p" | "480p";
      let label: string;

      if (quality === "auto") {
        const picked = resolveAutoQuality(route, probeData.canDirectPlay, audioIdx);
        targetMode = picked.mode;
        hlsQuality = picked.hlsQuality;
        label = picked.label;
      } else if (quality === "original") {
        if (canDirect) {
          targetMode = "direct";
          hlsQuality = "copy";
          label = "Original Direct Play";
        } else {
          targetMode = "hls";
          hlsQuality = "copy";
          label = "Original Remux";
        }
      } else {
        targetMode = "hls";
        hlsQuality = quality;
        label = `${quality} HLS`;
      }

      if (targetMode === "hls" && !probeData.probe.ffmpegAvailable) {
        targetMode = "direct";
        label = "Direct Play (FFmpeg absent)";
      }

      setStreamMode(targetMode);
      setStreamLabel(label);

      const v = videoRef.current;
      if (!v) return;

      if (targetMode === "direct") {
        directResumeAppliedRef.current = false;
        setStartOffsetSec(0);
        setRawTime(streamStartReq);
        v.src = client.getDirectUrl(item.mediaId);
        v.load();
        if (streamStartReq > 0.5) {
          const applySeek = () => {
            if (!directResumeAppliedRef.current) {
              directResumeAppliedRef.current = true;
              v.currentTime = streamStartReq;
            }
          };
          v.addEventListener("loadedmetadata", applySeek, { once: true });
        }
        v.play().catch(() => {});
        setLoading(false);
        return;
      }

      // Managed FFmpeg HLS Transcoding Session
      try {
        const sess = await client.startHlsSession(item.mediaId, {
          quality: hlsQuality,
          audioIdx,
          startSec: streamStartReq,
        });
        if (cancelled) {
          client.stopHlsSession(sess.sessionId);
          return;
        }
        activeSessionRef.current = sess.sessionId;
        setStartOffsetSec(sess.startOffsetSec);
        setRawTime(0);
        setStreamLabel(`${label} • ${sess.encoder}`);

        const playlistUrl = client.resolveUrl(sess.playlistUrl);
        if (Hls.isSupported()) {
          const hls = new Hls({
            lowLatencyMode: false,
            maxBufferLength: 32,
            maxMaxBufferLength: 60,
            enableWorker: true,
          });
          hlsRef.current = hls;
          hls.loadSource(playlistUrl);
          hls.attachMedia(v);
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (!cancelled) {
              setLoading(false);
              v.play().catch(() => {});
            }
          });
          hls.on(Hls.Events.ERROR, (_evt, data) => {
            if (data.fatal && !cancelled) {
              if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
                hls.startLoad();
              } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                hls.recoverMediaError();
              } else {
                setError("Le flux HLS a été interrompu. Essaie une qualité inférieure.");
                setLoading(false);
              }
            }
          });
        } else if (v.canPlayType("application/vnd.apple.mpegurl")) {
          v.src = playlistUrl;
          v.play().catch(() => {});
          setLoading(false);
        } else {
          setError("HLS non supporté par ce WebView.");
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(`Erreur démarrage streaming : ${String(err)}`);
          setLoading(false);
        }
      }
    };

    launch();
    return () => {
      cancelled = true;
    };
  }, [probeData, quality, audioIdx, streamStartReq, route, client, item.mediaId, stopCurrentHls]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = playbackRate;
  }, [playbackRate, loading]);

  const pokeHud = useCallback(() => {
    setHudVisible(true);
    if (hideHudTimerRef.current) window.clearTimeout(hideHudTimerRef.current);
    hideHudTimerRef.current = window.setTimeout(() => {
      setSheetOpen((open) => {
        if (!open) setHudVisible(false);
        return open;
      });
    }, 3400);
  }, []);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
    pokeHud();
  }, [pokeHud]);

  const seekTo = useCallback(
    (targetSec: number) => {
      const clamped = Math.max(0, Math.min(targetSec, duration || targetSec));
      const v = videoRef.current;
      if (streamMode === "direct" && v) {
        v.currentTime = clamped;
        setRawTime(clamped);
        pokeHud();
        return;
      }

      // HLS: seek immediately inside buffered window, otherwise restart FFmpeg cleanly at targetSec
      if (v && clamped >= startOffsetSec) {
        const localTarget = clamped - startOffsetSec;
        const maxBuf =
          v.buffered.length > 0 ? v.buffered.end(v.buffered.length - 1) : v.currentTime;
        if (localTarget <= maxBuf + 1) {
          v.currentTime = localTarget;
          setRawTime(localTarget);
          pokeHud();
          return;
        }
      }
      setStreamStartReq(clamped);
      pokeHud();
    },
    [duration, streamMode, startOffsetSec, pokeHud]
  );

  const seekBy = useCallback(
    (delta: number) => {
      seekTo(currentTime + delta);
      setSeekRipple({
        side: delta < 0 ? "left" : "right",
        label: `${delta > 0 ? "+" : ""}${delta}s`,
      });
      window.setTimeout(() => setSeekRipple(null), 540);
    },
    [currentTime, seekTo]
  );

  // Register live Gamepad controls for this player
  useEffect(() => {
    registerGamepadHandlers({
      onPlayPause: togglePlay,
      onSeekDelta: seekBy,
      onBack: () => {
        if (sheetOpen) setSheetOpen(false);
        else onClose();
      },
      onActionY: () => {
        setSheetOpen((o) => !o);
        setHudVisible(true);
      },
    });
  }, [registerGamepadHandlers, togglePlay, seekBy, sheetOpen, onClose]);

  // Touch surface handler: single tap toggles HUD, double tap left/right seeks -10s/+10s
  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (sheetOpen) {
      setSheetOpen(false);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const side: "left" | "right" | "center" =
      relX < 0.34 ? "left" : relX > 0.66 ? "right" : "center";
    const now = performance.now();
    if (
      side !== "center" &&
      lastTapRef.current.side === side &&
      now - lastTapRef.current.time < 320
    ) {
      seekBy(side === "left" ? -10 : 10);
      lastTapRef.current = { time: 0, side: "center" };
      return;
    }
    lastTapRef.current = { time: now, side };
    setHudVisible((v) => !v);
  };

  // Detect sustained buffering stalls to offer 1-tap quality step-down on slow 4G/5G
  const handleWaiting = () => {
    if (stallTimerRef.current) window.clearTimeout(stallTimerRef.current);
    stallTimerRef.current = window.setTimeout(() => {
      if (quality === "original" || quality === "1080p") setSlowHint("720p");
      else if (quality === "720p" || quality === "auto") setSlowHint("480p");
    }, 4500);
  };

  const handlePlaying = () => {
    setIsPlaying(true);
    setLoading(false);
    setSlowHint(null);
    if (stallTimerRef.current) {
      window.clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
  };

  const subtitleUrl = useMemo(() => {
    if (subIdx === null) return null;
    return client.getSubtitleUrl(item.mediaId, subIdx);
  }, [client, item.mediaId, subIdx]);

  const textSubtitles = useMemo(
    () => (probeData?.probe.subtitleTracks || []).filter((s) => s.isText),
    [probeData]
  );

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      data-gamepad-modal="true"
      className="fixed inset-0 z-50 flex flex-col bg-black select-none"
    >
      {/* Video Surface */}
      <div
        onClick={handleSurfaceClick}
        className="relative flex flex-1 items-center justify-center overflow-hidden bg-black"
      >
        <video
          ref={videoRef}
          playsInline
          autoPlay
          crossOrigin="anonymous"
          onPlaying={handlePlaying}
          onWaiting={handleWaiting}
          onPause={() => {
            setIsPlaying(false);
            const { pos, dur } = latestPosRef.current;
            if (pos > 0 && dur > 0) persistProgress(pos, dur, true);
          }}
          onTimeUpdate={(e) => setRawTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0 && duration === 0) setDuration(d);
          }}
          className="h-full w-full object-contain"
        >
          {subtitleUrl && (
            <track
              key={subtitleUrl}
              src={subtitleUrl}
              kind="subtitles"
              label="Sous-titres"
              default
            />
          )}
        </video>

        {/* Double-tap / Gamepad Seek Ripple */}
        {seekRipple && (
          <div
            className={`seek-ripple pointer-events-none absolute top-1/2 -translate-y-1/2 rounded-full bg-black/70 px-6 py-4 text-lg font-black text-white backdrop-blur ${
              seekRipple.side === "left" ? "left-12" : "right-12"
            }`}
          >
            {seekRipple.label}
          </div>
        )}

        {/* Resume Toast */}
        {resumeToast && (
          <div className="pointer-events-none absolute top-16 rounded-full border border-indigo-400/45 bg-black/80 px-4 py-1.5 text-xs font-bold text-indigo-200 backdrop-blur">
            {resumeToast}
          </div>
        )}

        {/* Slow Network Downgrade Suggestion */}
        {slowHint && !loading && (
          <button
            type="button"
            data-focusable="true"
            onClick={(e) => {
              e.stopPropagation();
              setStreamStartReq(currentTime);
              setQuality(slowHint);
              setSlowHint(null);
            }}
            className="absolute top-16 z-30 flex items-center gap-2 rounded-full border border-amber-400/50 bg-amber-950/90 px-4 py-2 text-xs font-bold text-amber-200 shadow-2xl backdrop-blur"
          >
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            Réseau lent — Passer en {slowHint} ?
          </button>
        )}

        {/* Loading Spinner */}
        {loading && !error && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/50 backdrop-blur-[2px]">
            <Loader2 className="h-9 w-9 animate-spin text-indigo-400" />
            <span className="text-xs font-bold text-slate-200">
              Préparation du flux ({streamLabel || "analyse"})...
            </span>
          </div>
        )}

        {/* Error Overlay */}
        {error && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/85 p-6">
            <div className="max-w-sm rounded-2xl border border-rose-500/40 bg-[#140e14] p-5 text-center space-y-3">
              <p className="text-xs font-semibold text-rose-200">{error}</p>
              <div className="flex justify-center gap-2">
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => {
                    setStreamStartReq(currentTime);
                    setQuality("480p");
                  }}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white"
                >
                  Essayer en 480p
                </button>
                <button
                  type="button"
                  data-focusable="true"
                  onClick={onClose}
                  className="rounded-xl bg-white/10 px-4 py-2 text-xs font-bold text-white"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Top HUD */}
      <div
        className={`safe-pt safe-pl safe-pr absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 bg-gradient-to-b from-black/90 via-black/45 to-transparent px-4 pb-6 pt-3 transition-opacity duration-250 ${
          hudVisible ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            data-focusable="true"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/12 text-white backdrop-blur active:scale-95"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-extrabold text-white">{item.title}</h2>
            <p className="truncate text-[11px] font-medium text-indigo-200/80">{streamLabel}</p>
          </div>
        </div>

        <button
          type="button"
          data-focusable="true"
          onClick={() => {
            setSheetOpen(true);
            setHudVisible(true);
          }}
          className="flex h-10 items-center gap-1.5 rounded-xl bg-white/12 px-3.5 text-xs font-bold text-white backdrop-blur active:scale-95"
        >
          <Settings2 className="h-4 w-4 text-indigo-300" />
          <span>Qualité / Audio</span>
        </button>
      </div>

      {/* Bottom HUD */}
      <div
        className={`safe-pb safe-pl safe-pr absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-5 pb-4 pt-10 transition-opacity duration-250 ${
          hudVisible ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        {/* Scrubber */}
        <div className="mb-3 flex items-center gap-3">
          <span className="w-12 text-right font-mono text-[11px] font-bold text-white">
            {formatTime(currentTime)}
          </span>
          <div
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              seekTo(ratio * duration);
            }}
            className="relative flex h-6 flex-1 cursor-pointer items-center"
          >
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/25">
              <div
                className="h-full rounded-full bg-indigo-500"
                style={{ width: `${progressPct.toFixed(2)}%` }}
              />
            </div>
            <div
              className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 rounded-full bg-white shadow-lg"
              style={{ left: `${progressPct.toFixed(2)}%` }}
            />
          </div>
          <span className="w-12 font-mono text-[11px] text-slate-400">
            {formatTime(duration)}
          </span>
        </div>

        {/* Transport Controls */}
        <div className="flex items-center justify-center gap-5">
          <button
            type="button"
            data-focusable="true"
            onClick={() => seekBy(-10)}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white active:scale-90"
          >
            <RotateCcw className="h-5 w-5" />
          </button>

          <button
            type="button"
            data-focusable="true"
            onClick={togglePlay}
            className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-white shadow-xl shadow-indigo-600/40 active:scale-95"
          >
            {isPlaying ? (
              <Pause className="h-6 w-6 fill-current" />
            ) : (
              <Play className="ml-0.5 h-6 w-6 fill-current" />
            )}
          </button>

          <button
            type="button"
            data-focusable="true"
            onClick={() => seekBy(10)}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white active:scale-90"
          >
            <RotateCw className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Quality / Audio / Subtitles / Speed Sheet */}
      {sheetOpen && (
        <div
          data-gamepad-sheet="true"
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/65 p-4 backdrop-blur-sm sm:items-center"
          onClick={() => setSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/15 bg-[#101422] p-5 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white">Réglages du flux vidéo</h3>
              <button
                type="button"
                data-focusable="true"
                onClick={() => setSheetOpen(false)}
                className="rounded-xl bg-white/10 p-2 text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Quality Selector */}
            <div>
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <Gauge className="h-3.5 w-3.5 text-indigo-400" />
                Qualité vidéo
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(
                  [
                    { id: "auto", label: "Auto", desc: "Wi-Fi 100% / 5G adaptatif" },
                    { id: "original", label: "Original", desc: "Sans perte (Direct/Remux)" },
                    { id: "1080p", label: "1080p HD", desc: "8 Mbps • 5G / Wi-Fi" },
                    { id: "720p", label: "720p Fluide", desc: "3.5 Mbps • 4G" },
                    { id: "480p", label: "480p Éco", desc: "1.5 Mbps • 4G faible" },
                  ] as const
                ).map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    data-focusable="true"
                    onClick={() => {
                      setStreamStartReq(currentTime);
                      setQuality(q.id);
                      setSheetOpen(false);
                    }}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      quality === q.id
                        ? "border-indigo-400/70 bg-indigo-600/25 text-white"
                        : "border-white/10 bg-[#090c14] text-slate-300"
                    }`}
                  >
                    <div className="text-xs font-bold">{q.label}</div>
                    <div className="text-[10px] text-slate-400">{q.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Audio Tracks */}
            {probeData && probeData.probe.audioTracks.length > 1 && (
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <Headphones className="h-3.5 w-3.5 text-indigo-400" />
                  Piste audio
                </div>
                <div className="flex flex-wrap gap-2">
                  {probeData.probe.audioTracks.map((tr) => (
                    <button
                      key={tr.audioIndex}
                      type="button"
                      data-focusable="true"
                      onClick={() => {
                        setStreamStartReq(currentTime);
                        setAudioIdx(tr.audioIndex);
                        setSheetOpen(false);
                      }}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                        audioIdx === tr.audioIndex
                          ? "border-indigo-400/70 bg-indigo-600/25 text-white"
                          : "border-white/10 bg-[#090c14] text-slate-300"
                      }`}
                    >
                      {tr.language}
                      {tr.title ? ` • ${tr.title}` : ""} ({tr.codec})
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Subtitles */}
            {textSubtitles.length > 0 && (
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <Subtitles className="h-3.5 w-3.5 text-indigo-400" />
                  Sous-titres
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => {
                      setSubIdx(null);
                      setSheetOpen(false);
                    }}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                      subIdx === null
                        ? "border-indigo-400/70 bg-indigo-600/25 text-white"
                        : "border-white/10 bg-[#090c14] text-slate-300"
                    }`}
                  >
                    Désactivés
                  </button>
                  {textSubtitles.map((s) => (
                    <button
                      key={s.subIndex}
                      type="button"
                      data-focusable="true"
                      onClick={() => {
                        setSubIdx(s.subIndex);
                        setSheetOpen(false);
                      }}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                        subIdx === s.subIndex
                          ? "border-indigo-400/70 bg-indigo-600/25 text-white"
                          : "border-white/10 bg-[#090c14] text-slate-300"
                      }`}
                    >
                      {s.language}
                      {s.title ? ` • ${s.title}` : ""}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Playback Speed */}
            <div>
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Vitesse de lecture
              </div>
              <div className="flex flex-wrap gap-2">
                {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    data-focusable="true"
                    onClick={() => setPlaybackRate(rate)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
                      playbackRate === rate
                        ? "border-indigo-400/70 bg-indigo-600/25 text-white"
                        : "border-white/10 bg-[#090c14] text-slate-300"
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
