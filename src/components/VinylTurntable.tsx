import { useEffect, useRef, useState } from "react";
import {
  Disc3,
  Headphones,
  Heart,
  MonitorSpeaker,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { MusicNowPlaying } from "../types";
import { Turntable3DScene } from "./Turntable3DScene";

interface VinylTurntableProps {
  nowPlaying: MusicNowPlaying | null;
  displayPosSecs: number;
  spotifyRunning: boolean;
  deezerRunning: boolean;
  smartShuffleActive: boolean;
  currentTrackLiked?: boolean;
  togglingLike?: boolean;
  droppingVinylCover?: string | null;
  vinylTransitionPhase: "idle" | "ejecting" | "dropping";
  onMediaCommand: (
    action: "play_pause" | "next" | "prev" | "vol_up" | "vol_down" | "mute"
  ) => void;
  onCycleShuffle: () => void;
  onCycleRepeat: (next: "off" | "context" | "track") => void;
  onSetVolume: (percent: number) => void;
  onSeek: (secs: number) => void;
  onToggleLike?: () => void;
  onLaunchApp: (service: "spotify" | "deezer") => void;
  gameModeActive?: boolean;
}

function formatTime(secs: number): string {
  if (!Number.isFinite(secs) || secs <= 0) return "0:00";
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

export function VinylTurntable({
  nowPlaying,
  displayPosSecs,
  spotifyRunning,
  deezerRunning,
  smartShuffleActive,
  currentTrackLiked = false,
  togglingLike = false,
  droppingVinylCover,
  vinylTransitionPhase,
  onMediaCommand,
  onCycleShuffle,
  onCycleRepeat,
  onSetVolume,
  onSeek,
  onToggleLike,
  onLaunchApp,
  gameModeActive = false,
}: VinylTurntableProps) {
  const volTimerRef = useRef<number | null>(null);
  const [rpm, setRpm] = useState<33 | 45>(33);
  const [localVol, setLocalVol] = useState<number>(
    typeof nowPlaying?.volumePercent === "number" ? nowPlaying.volumePercent : 75
  );
  const draggingVolRef = useRef(false);

  useEffect(() => {
    if (!draggingVolRef.current && typeof nowPlaying?.volumePercent === "number") {
      setLocalVol(nowPlaying.volumePercent);
    }
  }, [nowPlaying?.volumePercent]);

  useEffect(
    () => () => {
      if (volTimerRef.current) window.clearTimeout(volTimerRef.current);
    },
    []
  );

  const isPlaying = Boolean(nowPlaying?.isPlaying);
  const duration = Math.max(0, nowPlaying?.durationSecs || 0);
  const currentPos = duration > 0 ? Math.min(duration, Math.max(0, displayPosSecs)) : 0;
  const progressRatio = duration > 0 ? currentPos / duration : 0;

  const hasRecord =
    Boolean(nowPlaying) || vinylTransitionPhase !== "idle" || Boolean(droppingVinylCover);
  const labelArtwork =
    vinylTransitionPhase === "ejecting"
      ? nowPlaying?.thumbnailDataUrl || null
      : droppingVinylCover || nowPlaying?.thumbnailDataUrl || null;

  const source =
    nowPlaying?.source ||
    (spotifyRunning ? "spotify" : deezerRunning ? "deezer" : "other");
  const isSpotify = source === "spotify";
  const isDeezer = source === "deezer";
  const accentColor = isSpotify ? "#1DB954" : isDeezer ? "#A238FF" : "#818cf8";

  const shuffleActive = Boolean(nowPlaying?.shuffleState);
  const repeatMode: "off" | "context" | "track" =
    nowPlaying?.repeatState === "track"
      ? "track"
      : nowPlaying?.repeatState === "context"
        ? "context"
        : "off";
  const nextRepeatMode: "off" | "context" | "track" =
    repeatMode === "off" ? "context" : repeatMode === "context" ? "track" : "off";
  const repeatTitle =
    repeatMode === "track"
      ? "Boucle : ce titre (cliquer pour désactiver)"
      : repeatMode === "context"
        ? "Boucle : playlist / album (cliquer pour répéter ce titre)"
        : "Boucle désactivée (cliquer pour répéter la playlist)";
  const hasSpotifyVolume = typeof nowPlaying?.volumePercent === "number";

  return (
    <section
      className="relative overflow-hidden rounded-[28px] border border-white/10 bg-[#080a12]/80 shadow-2xl backdrop-blur-md"
      style={{
        backgroundImage: `radial-gradient(ellipse 68% 82% at 50% 35%, ${accentColor}1e 0%, transparent 68%)`,
      }}
    >
      {/* Subtle studio overhead spotlight */}
      <div className="pointer-events-none absolute inset-x-24 top-0 z-10 h-[1.5px] bg-gradient-to-r from-transparent via-amber-100/35 to-transparent" />

      {/* ==================================================================== */}
      {/* UPPER CENTERPIECE: FULL-BLEED THREE.JS PBR 3D STUDIO MK-V TURNTABLE  */}
      {/* Unmounted completely in Mode Jeu to free 100% of WebGL VRAM & GPU!   */}
      {/* ==================================================================== */}
      {gameModeActive ? (
        <div className="flex flex-col items-center justify-center gap-2 px-6 py-8 text-center">
          <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-emerald-300">
            Mode Jeu Actif • Rendu 3D WebGL coupé (0 Mo VRAM)
          </span>
          <p className="text-xs text-slate-400">
            Le tourne-disque 3D est totalement déchargé de ta carte graphique pour maximiser les FPS
            de tes jeux. Les contrôles audio restent disponibles ci-dessous.
          </p>
        </div>
      ) : (
        <Turntable3DScene
          isPlaying={isPlaying}
          hasRecord={hasRecord}
          rpm={rpm}
          progressRatio={progressRatio}
          accentColor={accentColor}
          labelArtwork={labelArtwork}
          trackTitle={nowPlaying?.title}
          vinylTransitionPhase={vinylTransitionPhase}
          onTogglePlayPause={() => onMediaCommand("play_pause")}
          onSelectRpm={setRpm}
        />
      )}

      {/* ==================================================================== */}
      {/* INTEGRATED LOWER HI-FI AMPLIFIER CONSOLE BAR                         */}
      {/* ==================================================================== */}
      <div className="px-4 pb-5 md:px-6">
        <div className="grid grid-cols-1 items-center gap-4 rounded-2xl border border-white/10 bg-black/45 px-4 py-3.5 backdrop-blur-xl lg:grid-cols-12">
        {/* LEFT: Track Cover + Metadata + Live Source Pill */}
        <div className="flex min-w-0 items-center gap-3.5 lg:col-span-4">
          <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-black/60 shadow-lg">
            {nowPlaying?.thumbnailDataUrl ? (
              <img
                src={nowPlaying.thumbnailDataUrl}
                alt={nowPlaying.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                {nowPlaying ? (
                  <Disc3 className="h-7 w-7 text-slate-400" />
                ) : (
                  <Headphones className="h-6 w-6 text-slate-500" />
                )}
              </div>
            )}
          </div>

          {nowPlaying ? (
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-sm font-black text-white xl:text-base">
                    {nowPlaying.title}
                  </h2>
                </div>
                <p className="truncate text-xs font-semibold text-slate-300">
                  {nowPlaying.artist || "Artiste inconnu"}
                  {nowPlaying.album ? ` • ${nowPlaying.album}` : ""}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span
                    className="inline-flex items-center gap-1 rounded-md px-1.5 py-[1px] text-[9px] font-black uppercase tracking-wider"
                    style={{
                      backgroundColor: `${accentColor}26`,
                      color: isSpotify ? "#86efac" : isDeezer ? "#d8b4fe" : "#c7d2fe",
                    }}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${isPlaying ? "animate-pulse" : ""}`}
                      style={{ backgroundColor: accentColor }}
                    />
                    {isSpotify
                      ? spotifyRunning
                        ? "Spotify PC"
                        : "Spotify"
                      : isDeezer
                        ? deezerRunning
                          ? "Deezer PC"
                          : "Deezer"
                        : "Windows"}
                  </span>
                  {nowPlaying.deviceName && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                      <MonitorSpeaker className="h-3 w-3" />
                      {nowPlaying.deviceName}
                    </span>
                  )}
                </div>
              </div>

              {onToggleLike && nowPlaying.trackUri?.startsWith("spotify:track:") && (
                <button
                  type="button"
                  data-gamepad-focusable="true"
                  disabled={togglingLike}
                  onClick={onToggleLike}
                  title={
                    currentTrackLiked
                      ? "Retirer de tes Titres Likés Spotify"
                      : "Ajouter à tes Titres Likés Spotify ❤️"
                  }
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition active:scale-90 disabled:opacity-60 ${
                    currentTrackLiked
                      ? "border-[#1DB954]/60 bg-[#1DB954]/20 text-[#1DB954] shadow-[0_0_16px_rgba(29,185,84,0.35)] hover:bg-[#1DB954]/30"
                      : "border-white/15 bg-white/5 text-slate-300 hover:border-rose-400/50 hover:bg-rose-500/15 hover:text-rose-300"
                  }`}
                >
                  <Heart
                    className={`h-4 w-4 transition-transform ${
                      currentTrackLiked ? "scale-110 fill-current" : ""
                    }`}
                  />
                </button>
              )}
            </div>
          ) : (
            <div className="min-w-0">
              <p className="text-xs font-black text-white">Aucun vinyle sur la platine</p>
              <p className="text-[11px] text-slate-400">
                Lance{" "}
                <button
                  type="button"
                  onClick={() => onLaunchApp("spotify")}
                  className="font-bold text-[#1DB954] hover:underline"
                >
                  Spotify
                </button>
                ,{" "}
                <button
                  type="button"
                  onClick={() => onLaunchApp("deezer")}
                  className="font-bold text-[#A238FF] hover:underline"
                >
                  Deezer
                </button>{" "}
                ou clique une pochette !
              </p>
            </div>
          )}
        </div>

        {/* CENTER: Transport Controls + 3-State Smart Shuffle + Seek Bar */}
        <div className="flex flex-col items-center gap-2 lg:col-span-5">
          <div className="flex items-center gap-2">
            {/* 3-State Shuffle Button: Off -> Aléatoire -> Aléatoire Intelligent ✨ */}
            <button
              type="button"
              onClick={onCycleShuffle}
              title={
                smartShuffleActive
                  ? "Shuffle Intelligent ✨ actif (cliquer pour désactiver)"
                  : shuffleActive
                    ? "Lecture aléatoire active (cliquer pour activer Shuffle Intelligent ✨)"
                    : "Activer la lecture aléatoire"
              }
              className="relative flex h-9 w-9 items-center justify-center rounded-xl border transition active:scale-95"
              style={
                smartShuffleActive
                  ? {
                      borderColor: "#fbbf24aa",
                      background:
                        "linear-gradient(135deg, rgba(29,185,84,0.28), rgba(251,191,36,0.28))",
                      color: "#fde68a",
                      boxShadow: "0 0 14px rgba(251,191,36,0.32)",
                    }
                  : shuffleActive
                    ? {
                        borderColor: `${accentColor}88`,
                        backgroundColor: `${accentColor}26`,
                        color: accentColor,
                      }
                    : {
                        borderColor: "rgba(255,255,255,0.1)",
                        backgroundColor: "rgba(255,255,255,0.04)",
                        color: "#94a3b8",
                      }
              }
            >
              <Shuffle className="h-3.5 w-3.5" />
              {smartShuffleActive && (
                <Sparkles className="absolute -right-1 -top-1 h-3 w-3 text-amber-300" />
              )}
              {!smartShuffleActive && shuffleActive && (
                <span
                  className="absolute bottom-1 h-1 w-1 rounded-full"
                  style={{ backgroundColor: accentColor }}
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => onMediaCommand("prev")}
              title="Piste précédente"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-white/6 text-slate-200 transition hover:bg-white/15 hover:text-white active:scale-95"
            >
              <SkipBack className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onMediaCommand("play_pause")}
              title="Lecture / Pause"
              className="flex h-11 w-11 items-center justify-center rounded-full shadow-xl transition hover:scale-105 active:scale-95"
              style={{
                backgroundColor: accentColor,
                color: isSpotify ? "#052e16" : "#ffffff",
                boxShadow: `0 6px 22px ${accentColor}66`,
              }}
            >
              {isPlaying ? (
                <Pause className="h-5 w-5 fill-current" />
              ) : (
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onMediaCommand("next")}
              title="Piste suivante"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-white/6 text-slate-200 transition hover:bg-white/15 hover:text-white active:scale-95"
            >
              <SkipForward className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => onCycleRepeat(nextRepeatMode)}
              title={repeatTitle}
              className="relative flex h-9 w-9 items-center justify-center rounded-xl border transition active:scale-95"
              style={
                repeatMode !== "off"
                  ? {
                      borderColor: `${accentColor}88`,
                      backgroundColor: `${accentColor}26`,
                      color: accentColor,
                    }
                  : {
                      borderColor: "rgba(255,255,255,0.1)",
                      backgroundColor: "rgba(255,255,255,0.04)",
                      color: "#94a3b8",
                    }
              }
            >
              {repeatMode === "track" ? (
                <Repeat1 className="h-3.5 w-3.5" />
              ) : (
                <Repeat className="h-3.5 w-3.5" />
              )}
              {repeatMode !== "off" && (
                <span
                  className="absolute bottom-1 h-1 w-1 rounded-full"
                  style={{ backgroundColor: accentColor }}
                />
              )}
            </button>
          </div>

          <div className="flex w-full max-w-[420px] items-center gap-2.5">
            <span className="w-9 text-right font-mono text-[10px] font-semibold text-slate-400">
              {formatTime(currentPos)}
            </span>
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 100}
              step={0.5}
              value={duration > 0 ? currentPos : 0}
              disabled={duration <= 0}
              onChange={(e) => onSeek(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-white/15 disabled:cursor-default disabled:opacity-40"
              style={{
                accentColor,
                backgroundImage: `linear-gradient(to right, ${accentColor} ${
                  duration > 0 ? (progressRatio * 100).toFixed(2) : 0
                }%, rgba(255,255,255,0.15) ${
                  duration > 0 ? (progressRatio * 100).toFixed(2) : 0
                }%)`,
              }}
            />
            <span className="w-9 font-mono text-[10px] font-semibold text-slate-400">
              {formatTime(duration)}
            </span>
          </div>
        </div>

        {/* RIGHT: Volume Slider (Spotify Connect) or Windows Buttons */}
        <div className="flex items-center justify-end lg:col-span-3">
          {hasSpotifyVolume ? (
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2">
              <button
                type="button"
                onClick={() => {
                  const next = localVol > 0 ? 0 : 60;
                  setLocalVol(next);
                  onSetVolume(next);
                }}
                title={localVol > 0 ? "Couper le son" : "Rétablir le son"}
                className="text-slate-300 transition hover:text-white"
              >
                {localVol === 0 ? (
                  <VolumeX className="h-4 w-4 text-rose-300" />
                ) : localVol < 45 ? (
                  <Volume1 className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={localVol}
                onPointerDown={() => {
                  draggingVolRef.current = true;
                }}
                onPointerUp={() => {
                  draggingVolRef.current = false;
                  if (volTimerRef.current) window.clearTimeout(volTimerRef.current);
                  onSetVolume(localVol);
                }}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setLocalVol(v);
                  if (volTimerRef.current) window.clearTimeout(volTimerRef.current);
                  volTimerRef.current = window.setTimeout(() => {
                    onSetVolume(v);
                  }, 180);
                }}
                className="h-1.5 w-24 cursor-pointer appearance-none rounded-full bg-white/15"
                style={{
                  accentColor,
                  backgroundImage: `linear-gradient(to right, ${accentColor} ${localVol}%, rgba(255,255,255,0.15) ${localVol}%)`,
                }}
              />
              <span className="w-8 text-right font-mono text-[10px] font-bold text-slate-300">
                {localVol}%
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/40 p-1">
              <button
                type="button"
                onClick={() => onMediaCommand("mute")}
                title="Muet"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                <VolumeX className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onMediaCommand("vol_down")}
                title="Baisser le volume"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                <Volume1 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onMediaCommand("vol_up")}
                title="Monter le volume"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                <Volume2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
        </div>
      </div>
    </section>
  );
}
