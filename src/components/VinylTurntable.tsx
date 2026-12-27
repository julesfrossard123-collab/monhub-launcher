import { useEffect, useRef, useState } from "react";
import {
  Disc3,
  Headphones,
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

interface VinylTurntableProps {
  nowPlaying: MusicNowPlaying | null;
  displayPosSecs: number;
  spotifyRunning: boolean;
  deezerRunning: boolean;
  smartShuffleActive: boolean;
  droppingVinylCover?: string | null;
  vinylTransitionPhase: "idle" | "ejecting" | "dropping";
  onMediaCommand: (
    action: "play_pause" | "next" | "prev" | "vol_up" | "vol_down" | "mute"
  ) => void;
  onCycleShuffle: () => void;
  onCycleRepeat: (next: "off" | "context" | "track") => void;
  onSetVolume: (percent: number) => void;
  onSeek: (secs: number) => void;
  onLaunchApp: (service: "spotify" | "deezer") => void;
}

function formatTime(secs: number): string {
  if (!Number.isFinite(secs) || secs <= 0) return "0:00";
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function VuMeter({ label, active, variant }: { label: string; active: boolean; variant: "l" | "r" }) {
  return (
    <div className="relative h-[44px] w-[72px] overflow-hidden rounded-lg border border-amber-200/25 bg-[#120e09] shadow-[inset_0_4px_10px_rgba(0,0,0,0.92),0_1px_0_rgba(255,255,255,0.12)]">
      {/* Warm Vintage Backlight Glow */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{
          background:
            "radial-gradient(ellipse 85% 95% at 50% 90%, rgba(251,191,36,0.42) 0%, rgba(217,119,6,0.18) 52%, transparent 85%)",
          opacity: active ? 1 : 0.32,
        }}
      />
      {/* dB Scale Arc */}
      <svg viewBox="0 0 80 46" className="relative z-10 h-full w-full">
        <path
          d="M 10 34 A 36 36 0 0 1 56 16"
          fill="none"
          stroke="rgba(254,243,199,0.55)"
          strokeWidth="1.2"
        />
        <path
          d="M 56 16 A 36 36 0 0 1 70 34"
          fill="none"
          stroke="#ef4444"
          strokeWidth="1.6"
        />
        <text x="11" y="29" fill="rgba(254,243,199,0.6)" fontSize="5" fontWeight="700">
          -20
        </text>
        <text x="38" y="13" fill="rgba(254,243,199,0.75)" fontSize="5" fontWeight="700">
          0
        </text>
        <text x="61" y="29" fill="#fca5a5" fontSize="5" fontWeight="700">
          +3
        </text>
        <text x="37" y="42" fill="rgba(254,243,199,0.5)" fontSize="6" fontWeight="800">
          {label}
        </text>
      </svg>
      {/* Dancing Analog Needle */}
      <div
        className={`pointer-events-none absolute bottom-[3px] left-1/2 z-20 h-[34px] w-[1.5px] -ml-[0.75px] rounded-full bg-gradient-to-t from-amber-950 via-rose-500 to-rose-300 shadow-[0_0_4px_rgba(244,63,94,0.8)] ${
          active ? (variant === "l" ? "vu-needle-l" : "vu-needle-r") : "vu-needle-idle"
        }`}
      />
      {/* Brass Needle Pivot Cap */}
      <div className="pointer-events-none absolute -bottom-[5px] left-1/2 z-30 h-3 w-3 -translate-x-1/2 rounded-full border border-white/25 bg-zinc-900" />
    </div>
  );
}

export function VinylTurntable({
  nowPlaying,
  displayPosSecs,
  spotifyRunning,
  deezerRunning,
  smartShuffleActive,
  droppingVinylCover,
  vinylTransitionPhase,
  onMediaCommand,
  onCycleShuffle,
  onCycleRepeat,
  onSetVolume,
  onSeek,
  onLaunchApp,
}: VinylTurntableProps) {
  const deckRef = useRef<HTMLDivElement | null>(null);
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

  const hasRecord = Boolean(nowPlaying) || vinylTransitionPhase === "dropping";
  const labelArtwork =
    vinylTransitionPhase === "dropping" && droppingVinylCover
      ? droppingVinylCover
      : nowPlaying?.thumbnailDataUrl || null;

  const armLifted = !nowPlaying || vinylTransitionPhase !== "idle";
  // Unified 780x549 deck geometry:
  // Vinyl center = (312, 274.5), R_vinyl = 196.6, R_label = 74.7.
  // Gimbal pivot = (615, 138), unrotated stylus tip = (588, 404).
  // - 0deg: parked cleanly in armrest cradle at (632, 304), tip off-platter (r = 304.9 > R_platter 218.4).
  // - 28deg (0%): tip at (466.3, 360.2) -> r = 176.5 (20.1 units strictly inside R_vinyl = 196.6).
  // - 47deg (100%): tip at (402.1, 299.7) -> r = 93.6 (18.9 units cleanly outside R_label = 74.7).
  const armAngle = armLifted ? 0 : 28 + progressRatio * 19;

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

  const spinClass =
    rpm === 45
      ? isPlaying
        ? "vinyl-platter-spin-45"
        : "vinyl-platter-paused-45"
      : isPlaying
        ? "vinyl-platter-spin"
        : "vinyl-platter-paused";

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = deckRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    el.style.transform = `perspective(1600px) rotateX(${(13 - ny * 4.2).toFixed(2)}deg) rotateY(${(nx * 5.2).toFixed(2)}deg)`;
  };

  const handleMouseLeave = () => {
    if (!deckRef.current) return;
    deckRef.current.style.transform = "perspective(1600px) rotateX(13deg) rotateY(0deg)";
  };

  return (
    <section
      className="relative overflow-hidden rounded-[28px] border border-white/10 bg-[#080a12]/80 px-4 pb-5 pt-6 shadow-2xl backdrop-blur-md md:px-7"
      style={{
        backgroundImage: `radial-gradient(ellipse 65% 80% at 50% 35%, ${accentColor}1c 0%, transparent 68%)`,
      }}
    >
      {/* Subtle studio overhead spotlight */}
      <div className="pointer-events-none absolute inset-x-24 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-amber-100/35 to-transparent" />

      {/* ==================================================================== */}
      {/* UPPER CENTERPIECE: MASSIVE 3D STUDIO REFERENCE MK-IV TURNTABLE       */}
      {/* ==================================================================== */}
      <div
        className="flex flex-col items-center justify-center pb-5 pt-1"
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
      >
        <div
          ref={deckRef}
          className="relative w-full max-w-[780px] transition-transform duration-300 ease-out"
          style={{
            transform: "perspective(1600px) rotateX(13deg) rotateY(0deg)",
            transformStyle: "preserve-3d",
          }}
        >
          {/* Back Dust-Cover Chrome Hinges */}
          <div className="pointer-events-none absolute -top-2.5 left-[18%] z-0 h-3 w-12 rounded-t-md border border-white/20 bg-gradient-to-b from-zinc-400 to-zinc-800 shadow-lg" />
          <div className="pointer-events-none absolute -top-2.5 right-[18%] z-0 h-3 w-12 rounded-t-md border border-white/20 bg-gradient-to-b from-zinc-400 to-zinc-800 shadow-lg" />

          {/* Main Extruded Walnut & Satin Titanium Deck */}
          <div className="turntable-studio-deck relative aspect-[780/549] w-full rounded-t-[26px] rounded-b-[10px]">
            {/* Inner Satin Anodized Aluminum Bevel */}
            <div className="pointer-events-none absolute inset-[3px] rounded-t-[23px] rounded-b-[8px] border border-white/[0.08]" />

            {/* 4 Brushed-Steel Corner Hex Screws */}
            <span className="pointer-events-none absolute left-3.5 top-3.5 h-2.5 w-2.5 rounded-full border border-white/25 bg-gradient-to-br from-zinc-300 to-zinc-700 shadow-inner" />
            <span className="pointer-events-none absolute right-3.5 top-3.5 h-2.5 w-2.5 rounded-full border border-white/25 bg-gradient-to-br from-zinc-300 to-zinc-700 shadow-inner" />
            <span className="pointer-events-none absolute bottom-3.5 left-3.5 h-2.5 w-2.5 rounded-full border border-white/25 bg-gradient-to-br from-zinc-300 to-zinc-700 shadow-inner" />
            <span className="pointer-events-none absolute bottom-3.5 right-3.5 h-2.5 w-2.5 rounded-full border border-white/25 bg-gradient-to-br from-zinc-300 to-zinc-700 shadow-inner" />

            {/* Top-Left Brand Badge & Twin Vintage Warm-Backlit Analog VU Meters */}
            <div className="absolute left-7 top-5 z-20 flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-[0.28em] text-amber-200/70">
                  MONHUB
                </span>
                <span className="rounded border border-amber-300/25 bg-amber-400/10 px-1.5 py-[1px] text-[8px] font-bold tracking-[0.18em] text-amber-200/80">
                  STUDIO MK-IV
                </span>
              </div>
              <div className="hidden items-center gap-2 sm:flex">
                <VuMeter label="L" active={isPlaying} variant="l" />
                <VuMeter label="R" active={isPlaying} variant="r" />
              </div>
            </div>

            {/* MASSIVE LEFT-CENTER 12" PLATTER & VINYL (anchored in exact 780x549 coords: center (312, 274.5), R_platter 218.4) */}
            <div className="absolute left-[40%] top-1/2 z-10 flex aspect-square w-[56%] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/80 shadow-[inset_0_14px_34px_rgba(0,0,0,0.96),0_1px_0_rgba(255,255,255,0.16)]">
              {/* Heavy Machined Aluminum Strobe Platter Rim */}
              <div className="turntable-strobe-rim absolute inset-0 rounded-full opacity-65 shadow-[0_18px_38px_rgba(0,0,0,0.9)]" />
              <div className="absolute inset-[1.8%] rounded-full bg-gradient-to-b from-zinc-800 via-zinc-950 to-black shadow-[inset_0_0_20px_rgba(0,0,0,0.95)]" />

              {/* Felt Slipmat Underneath (visible when no vinyl or mid-swap!) */}
              <div className="felt-slipmat absolute inset-[3.5%] flex items-center justify-center rounded-full border border-white/10">
                <span className="text-[10px] font-black uppercase tracking-[0.35em] text-white/15">
                  MONHUB HI-FI
                </span>
              </div>

              {/* 12" GLOSSY BLACK MICRO-GROOVE VINYL DISC (exact 90% of platter => R_vinyl = 196.6) */}
              {hasRecord && (
                <div
                  key={vinylTransitionPhase === "dropping" ? `drop-${droppingVinylCover || "new"}` : "disc-on"}
                  className={`relative z-10 h-[90%] w-[90%] ${
                    vinylTransitionPhase === "dropping"
                      ? "vinyl-dropping"
                      : vinylTransitionPhase === "ejecting"
                        ? "vinyl-ejecting"
                        : ""
                  }`}
                >
                  <div
                    className={`relative flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#07070b] shadow-[0_14px_38px_rgba(0,0,0,0.94),inset_0_0_0_2px_rgba(255,255,255,0.08)] ${spinClass}`}
                  >
                    {/* Realistic Concentric Micro-Grooves & Track Band Dividers */}
                    <div className="vinyl-grooves pointer-events-none absolute inset-0 rounded-full" />
                    <div className="pointer-events-none absolute inset-[1px] rounded-full border border-white/12" />

                    {/* Large High-Resolution Center Label with Track Artwork (38% => R_label = 74.7) */}
                    <div
                      className="relative flex h-[38%] w-[38%] items-center justify-center overflow-hidden rounded-full border-[4px] border-black/85 shadow-[0_0_0_1px_rgba(255,255,255,0.22),inset_0_0_18px_rgba(0,0,0,0.55)]"
                      style={{
                        background: `radial-gradient(circle at 35% 30%, ${accentColor}cc, #18181b 75%)`,
                      }}
                    >
                      {labelArtwork ? (
                        <img
                          src={labelArtwork}
                          alt={nowPlaying?.title || "Vinyle"}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Disc3 className="h-12 w-12 text-white/75" />
                      )}

                      {/* Printed Vinyl Label Rim Ring */}
                      <div className="pointer-events-none absolute inset-0 rounded-full border-[5px] border-black/30" />
                      <div className="pointer-events-none absolute inset-2 rounded-full border border-white/18" />

                      {/* Tiny Curved Rim Label Badge */}
                      <svg
                        viewBox="0 0 100 100"
                        className="pointer-events-none absolute inset-0 h-full w-full"
                      >
                        <defs>
                          <path
                            id="labelRimPath"
                            d="M 50,50 m -41,0 a 41,41 0 1,1 82,0 a 41,41 0 1,1 -82,0"
                          />
                        </defs>
                        <text
                          fill="rgba(255,255,255,0.72)"
                          fontSize="5.4"
                          fontWeight="800"
                          letterSpacing="2.2"
                        >
                          <textPath href="#labelRimPath" startOffset="8%">
                            STEREO • {rpm === 45 ? "45" : "33⅓"} RPM • MONHUB HI-FI
                          </textPath>
                        </text>
                      </svg>

                      {/* Concentric pressing stamp indent */}
                      <div className="pointer-events-none absolute h-[24%] w-[24%] rounded-full border border-white/25 bg-black/30" />
                    </div>
                  </div>
                </div>
              )}

              {/* Stationary Dual-Studio Bowtie Light Reflection (matched to 90% vinyl disc) */}
              {hasRecord && (
                <div className="vinyl-light-sheen pointer-events-none absolute inset-[5%] z-20 rounded-full" />
              )}

              {/* Machined Stainless-Steel Center Spindle Pin */}
              <div className="pointer-events-none absolute z-30 flex h-[6.2%] w-[6.2%] items-center justify-center rounded-full border border-white/70 bg-gradient-to-br from-slate-100 via-zinc-400 to-zinc-900 shadow-[0_4px_10px_rgba(0,0,0,0.95)]">
                <div className="h-[32%] w-[32%] rounded-full bg-zinc-950/80" />
              </div>
            </div>

            {/* Glowing Warm-Orange Technics Strobe Lamp Illuminating Platter Dots */}
            <div
              className="pointer-events-none absolute bottom-[21%] left-[13.5%] z-30 flex items-center gap-1"
              style={{ opacity: isPlaying ? 1 : 0.45 }}
            >
              <div className="strobe-lamp-glow h-10 w-10 -mr-4 rounded-full transition-opacity duration-500" />
              <div className="h-6 w-4 rounded-sm border border-white/25 bg-gradient-to-b from-zinc-700 to-zinc-950 shadow-lg">
                <div
                  className="mx-auto mt-1 h-2.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor: isPlaying ? "#fb923c" : "#7c2d12",
                    boxShadow: isPlaying ? "0 0 10px 2px rgba(249,115,22,0.95)" : "none",
                  }}
                />
              </div>
            </div>

            {/* Bottom-Left Tactile Brushed-Metal Start/Stop & 33/45 RPM Selector */}
            <div className="absolute bottom-5 left-7 z-30 flex items-center gap-2">
              <button
                type="button"
                onClick={() => onMediaCommand("play_pause")}
                title="Démarrer / Arrêter la platine"
                className="flex h-10 items-center gap-1.5 rounded-lg border border-amber-200/35 bg-gradient-to-b from-zinc-700 via-zinc-800 to-zinc-950 px-3 text-[10px] font-black uppercase tracking-[0.16em] text-amber-100 shadow-[inset_0_1px_1px_rgba(255,255,255,0.35),0_6px_14px_rgba(0,0,0,0.9)] transition hover:brightness-125 active:scale-95"
              >
                {isPlaying ? (
                  <Pause className="h-3.5 w-3.5 fill-current text-amber-300" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-current text-amber-300" />
                )}
                <span>{isPlaying ? "STOP" : "START"}</span>
              </button>

              <div className="flex overflow-hidden rounded-lg border border-white/15 bg-black/60 shadow-inner">
                <button
                  type="button"
                  onClick={() => setRpm(33)}
                  className={`px-2 py-2 text-[9px] font-black tracking-wider transition ${
                    rpm === 33
                      ? "bg-amber-400/25 text-amber-200 shadow-[inset_0_0_8px_rgba(251,191,36,0.35)]"
                      : "text-slate-500 hover:text-slate-200"
                  }`}
                >
                  33
                </button>
                <button
                  type="button"
                  onClick={() => setRpm(45)}
                  className={`border-l border-white/10 px-2 py-2 text-[9px] font-black tracking-wider transition ${
                    rpm === 45
                      ? "bg-amber-400/25 text-amber-200 shadow-[inset_0_0_8px_rgba(251,191,36,0.35)]"
                      : "text-slate-500 hover:text-slate-200"
                  }`}
                >
                  45
                </button>
              </div>
            </div>

            {/* ============================================================== */}
            {/* UNIFIED FULL-DECK SVG S-CURVED CHROME TONEARM (780x549 SPACE)  */}
            {/* ============================================================== */}
            <svg
              viewBox="0 0 780 549"
              className="pointer-events-none absolute inset-0 z-40 h-full w-full overflow-visible"
            >
              <defs>
                <linearGradient id="chromeArmGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#52525b" />
                  <stop offset="32%" stopColor="#f8fafc" />
                  <stop offset="55%" stopColor="#cbd5e1" />
                  <stop offset="100%" stopColor="#3f3f46" />
                </linearGradient>
                <radialGradient id="gimbalGrad" cx="35%" cy="30%" r="70%">
                  <stop offset="0%" stopColor="#a1a1aa" />
                  <stop offset="48%" stopColor="#27272a" />
                  <stop offset="100%" stopColor="#09090b" />
                </radialGradient>
                <radialGradient id="gimbalInnerGrad" cx="38%" cy="32%" r="68%">
                  <stop offset="0%" stopColor="#71717a" />
                  <stop offset="55%" stopColor="#18181b" />
                  <stop offset="100%" stopColor="#09090b" />
                </radialGradient>
                <linearGradient id="counterweightGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#27272a" />
                  <stop offset="28%" stopColor="#e4e4e7" />
                  <stop offset="52%" stopColor="#a1a1aa" />
                  <stop offset="80%" stopColor="#3f3f46" />
                  <stop offset="100%" stopColor="#18181b" />
                </linearGradient>
                <linearGradient id="headshellGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#52525b" />
                  <stop offset="45%" stopColor="#18181b" />
                  <stop offset="100%" stopColor="#09090b" />
                </linearGradient>
                <filter id="armShadowBlur" x="-40%" y="-40%" width="180%" height="180%">
                  <feGaussianBlur stdDeviation="3.2" />
                </filter>
                <filter id="stylusGlow" x="-150%" y="-150%" width="400%" height="400%">
                  <feGaussianBlur stdDeviation="4.5" result="glow" />
                  <feMerge>
                    <feMergeNode in="glow" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {/* Armrest Cradle centered at (632, 304) — holds S-tube cleanly when parked at 0deg */}
              <g transform="translate(632, 304)">
                <ellipse cx="2" cy="7" rx="16" ry="12" fill="rgba(0,0,0,0.65)" />
                <circle cx="0" cy="0" r="13" fill="#27272a" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" />
                <path
                  d="M -9 -3 L -9 5 Q 0 11 9 5 L 9 -3"
                  fill="none"
                  stroke="#a1a1aa"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
                <rect x="-11" y="-7" width="22" height="4" rx="2" fill="#52525b" stroke="rgba(255,255,255,0.28)" strokeWidth="0.7" />
              </g>

              {/* Stationary Gimbal Pedestal Base centered at (615, 138) */}
              <g>
                <circle cx="619" cy="148" r="44" fill="rgba(0,0,0,0.65)" filter="url(#armShadowBlur)" />
                <circle cx="615" cy="138" r="40" fill="url(#gimbalGrad)" stroke="rgba(255,255,255,0.3)" strokeWidth="1.4" />
                <circle cx="615" cy="138" r="28" fill="url(#gimbalInnerGrad)" stroke="rgba(255,255,255,0.2)" strokeWidth="1" />

                {/* Anti-skate dial at (664, 132) */}
                <g transform="translate(664, 132)">
                  <circle cx="0" cy="0" r="13" fill="url(#gimbalInnerGrad)" stroke="rgba(255,255,255,0.25)" strokeWidth="1" />
                  <text
                    x="0"
                    y="2.5"
                    textAnchor="middle"
                    fill="#cbd5e1"
                    fontSize="6.5"
                    fontWeight="800"
                    letterSpacing="0.4"
                  >
                    0·2
                  </text>
                </g>

                {/* Cueing lever extending lower-left of gimbal */}
                <g transform="translate(574, 168) rotate(-20)">
                  <rect x="-14" y="-4" width="26" height="8" rx="4" fill="#3f3f46" stroke="rgba(255,255,255,0.25)" strokeWidth="0.9" />
                  <circle cx="-11" cy="0" r="3" fill="#a1a1aa" />
                </g>
              </g>

              {/* Pivoting S-Shaped Chrome Tonearm Assembly around (615, 138) */}
              <g transform="translate(615, 138)">
                <g
                  style={{
                    transformBox: "view-box",
                    transformOrigin: "0px 0px",
                    transform: `rotate(${armAngle.toFixed(2)}deg)`,
                    transition: "transform 700ms ease-out",
                  }}
                >
                  {/* 1. Dynamic Drop Shadow (shifts closer when seated in groove, wider when cue-lifted/paused) */}
                  <g
                    opacity={armLifted ? 0.45 : isPlaying ? 0.65 : 0.52}
                    filter="url(#armShadowBlur)"
                    style={{
                      transform: armLifted
                        ? "translate(11px, 16px)"
                        : isPlaying
                          ? "translate(4px, 6px)"
                          : "translate(7px, 11px)",
                      transition: "transform 480ms ease-out",
                    }}
                  >
                    <path
                      d="M 0 -58 L 0 64 C 0 106, 22 126, 17 166 C 12 200, -10 212, -19 234"
                      fill="none"
                      stroke="#000"
                      strokeWidth="9"
                      strokeLinecap="round"
                    />
                    <g transform="translate(-19, 234) rotate(14)">
                      <rect x="-10" y="3" width="20" height="34" rx="3" fill="#000" />
                    </g>
                  </g>

                  {/* 2. Rear Stub Shaft + Grooved Counterweight Cylinder */}
                  <rect x="-3" y="-62" width="6" height="62" rx="3" fill="url(#counterweightGrad)" />
                  <rect x="-17" y="-58" width="34" height="34" rx="4" fill="url(#counterweightGrad)" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
                  <line x1="-17" y1="-48" x2="17" y2="-48" stroke="rgba(0,0,0,0.45)" strokeWidth="1.5" />
                  <line x1="-17" y1="-34" x2="17" y2="-34" stroke="rgba(0,0,0,0.45)" strokeWidth="1.5" />
                  {/* Tracking force scale ring */}
                  <rect x="-15" y="-26" width="30" height="7" rx="1.5" fill="#18181b" stroke="rgba(255,255,255,0.22)" strokeWidth="0.8" />

                  {/* 3. S-Shaped Brushed Chrome Tonearm Tube */}
                  <path
                    d="M 0 0 L 0 64 C 0 106, 22 126, 17 166 C 12 200, -10 212, -19 234"
                    fill="none"
                    stroke="url(#chromeArmGrad)"
                    strokeWidth="7.6"
                    strokeLinecap="round"
                  />
                  {/* Specular chrome highlight centerline */}
                  <path
                    d="M 0 2 L 0 64 C 0 106, 22 126, 17 166 C 12 200, -10 212, -19 234"
                    fill="none"
                    stroke="rgba(255,255,255,0.55)"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />

                  {/* 4. Top Gimbal Pivot Cap (sits cleanly over tube origin at (0,0)) */}
                  <circle cx="0" cy="0" r="15" fill="url(#gimbalInnerGrad)" stroke="rgba(255,255,255,0.38)" strokeWidth="1.2" />
                  <circle cx="0" cy="0" r="6" fill="#e4e4e7" stroke="rgba(0,0,0,0.5)" strokeWidth="1" />

                  {/* 5. Machined Headshell, Cartridge, Finger Lift & Glowing Diamond Stylus Tip at local (0, 33) => pivot-relative (-27, 266) */}
                  <g transform="translate(-19, 234) rotate(14)">
                    {/* Locking collar nut */}
                    <rect x="-5.5" y="-4" width="11" height="8" rx="2" fill="#d4d4d8" stroke="rgba(0,0,0,0.55)" strokeWidth="1" />
                    {/* Chrome finger lift */}
                    <path d="M 9 10 Q 21 11, 22 20" fill="none" stroke="#e2e8f0" strokeWidth="2.4" strokeLinecap="round" />
                    {/* Perforated anodized headshell */}
                    <rect x="-10" y="3" width="20" height="33" rx="3" fill="url(#headshellGrad)" stroke="rgba(255,255,255,0.32)" strokeWidth="1" />
                    {/* Cartridge body & mounting screws */}
                    <rect x="-6.5" y="13" width="13" height="17" rx="1.5" fill="#18181b" stroke="rgba(251,191,36,0.45)" strokeWidth="0.9" />
                    <circle cx="-4" cy="9" r="1.4" fill="#d4d4d8" />
                    <circle cx="4" cy="9" r="1.4" fill="#d4d4d8" />
                    {/* Glowing Diamond Stylus Tip right at (0, 33) -> EXACTLY (-27, 266) from pivot! */}
                    {isPlaying && !armLifted && (
                      <circle cx="0" cy="33" r="9" fill={accentColor} opacity="0.45" filter="url(#stylusGlow)" />
                    )}
                    <circle
                      cx="0"
                      cy="33"
                      r="3.2"
                      fill={isPlaying && !armLifted ? "#fef08a" : "#94a3b8"}
                      stroke={isPlaying && !armLifted ? "#ffffff" : "rgba(255,255,255,0.35)"}
                      strokeWidth="0.9"
                      filter={isPlaying && !armLifted ? "url(#stylusGlow)" : undefined}
                    />
                  </g>
                </g>
              </g>
            </svg>

            {/* Machined Pitch Fader (-8% .. 0 .. +8%) on Right Edge */}
            <div className="pointer-events-none absolute bottom-[14%] right-4 z-20 hidden flex-col items-center gap-1.5 sm:flex">
              <span className="text-[7px] font-bold tracking-widest text-slate-400">-8%</span>
              <div className="relative h-28 w-5 rounded-md border border-white/15 bg-black/75 shadow-inner">
                <div className="absolute inset-y-2 left-1/2 w-[2px] -translate-x-1/2 bg-white/20" />
                <div className="absolute left-1/2 top-1/2 h-3.5 w-4 -translate-x-1/2 -translate-y-1/2 rounded-[2px] border border-white/35 bg-gradient-to-b from-zinc-300 to-zinc-600 shadow" />
              </div>
              <div className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />
                <span className="text-[7px] font-bold tracking-widest text-slate-400">+8%</span>
              </div>
            </div>
          </div>

          {/* Physical Extruded Front Skirt Lip & Isolation Feet */}
          <div className="turntable-front-skirt relative mx-[2px] flex h-[16px] items-center justify-between rounded-b-[14px] px-8">
            <span className="h-1.5 w-14 rounded-b-md bg-zinc-900/90" />
            <span className="text-[7px] font-bold tracking-[0.3em] text-amber-200/35">
              DIRECT DRIVE • QUARTZ LOCK
            </span>
            <span className="h-1.5 w-14 rounded-b-md bg-zinc-900/90" />
          </div>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* INTEGRATED LOWER HI-FI AMPLIFIER CONSOLE BAR                         */}
      {/* ==================================================================== */}
      <div className="mt-2 grid grid-cols-1 items-center gap-4 rounded-2xl border border-white/10 bg-black/45 px-4 py-3.5 backdrop-blur-xl lg:grid-cols-12">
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
    </section>
  );
}
