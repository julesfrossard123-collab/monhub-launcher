import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Clock,
  Dices,
  Disc3,
  Gamepad2,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { api } from "../api";
import { CASE_INTERIOR_THEME } from "./GameCaseInterior";
import { PlatformLogo } from "./PlatformLogos";
import type { GameEntry, PlatformType } from "../types";

interface GameRouletteModalProps {
  games: GameEntry[];
  onClose: () => void;
  onOpenGameCase: (game: GameEntry) => void;
  onLaunchGame: (game: GameEntry) => void;
}

const BOX_CASE_STYLE: Record<
  PlatformType,
  {
    headerBg: string;
    shellBg: string;
    spineBg: string;
    border: string;
    accent: string;
    label: string;
  }
> = {
  steam: {
    headerBg: "linear-gradient(90deg, #171a21, #1b2838, #171a21)",
    shellBg: "#132030",
    spineBg: "linear-gradient(180deg, #233952, #121c29)",
    border: "rgba(96, 165, 250, 0.55)",
    accent: "#38bdf8",
    label: "STEAM",
  },
  xbox: {
    headerBg: "linear-gradient(90deg, #0e6b0e, #158f15, #0e6b0e)",
    shellBg: "#0d590d",
    spineBg: "linear-gradient(180deg, #169416, #0a470a)",
    border: "rgba(74, 222, 128, 0.7)",
    accent: "#22c55e",
    label: "XBOX",
  },
  epic: {
    headerBg: "linear-gradient(90deg, #18181b, #2b2b33, #18181b)",
    shellBg: "#18181e",
    spineBg: "linear-gradient(180deg, #2f2f38, #111115)",
    border: "rgba(228, 228, 231, 0.45)",
    accent: "#e4e4e7",
    label: "EPIC GAMES",
  },
  ubisoft: {
    headerBg: "linear-gradient(90deg, #07265c, #0c47b8, #07265c)",
    shellBg: "#0a2a66",
    spineBg: "linear-gradient(180deg, #1055d4, #072052)",
    border: "rgba(96, 165, 250, 0.65)",
    accent: "#60a5fa",
    label: "UBISOFT",
  },
  battlenet: {
    headerBg: "linear-gradient(90deg, #06284d, #0a58a8, #06284d)",
    shellBg: "#072d57",
    spineBg: "linear-gradient(180deg, #0e70d4, #05203d)",
    border: "rgba(56, 189, 248, 0.65)",
    accent: "#38bdf8",
    label: "BATTLE.NET",
  },
  windows: {
    headerBg: "linear-gradient(90deg, #1e293b, #334155, #1e293b)",
    shellBg: "#1e293b",
    spineBg: "linear-gradient(180deg, #475569, #0f172a)",
    border: "rgba(148, 163, 184, 0.55)",
    accent: "#94a3b8",
    label: "WINDOWS",
  },
  manual: {
    headerBg: "linear-gradient(90deg, #312e81, #4f46e5, #312e81)",
    shellBg: "#252363",
    spineBg: "linear-gradient(180deg, #6366f1, #1e1b4b)",
    border: "rgba(129, 140, 248, 0.65)",
    accent: "#818cf8",
    label: "PC EDITION",
  },
};

function getCoverCandidates(game: GameEntry): string[] {
  const localSrc = api.toAssetUrl(game.coverPath);
  const list: string[] = [];
  if (localSrc) list.push(localSrc);
  if (game.coverUrl) {
    list.push(game.coverUrl);
    const steamMatch = game.coverUrl.match(/\/steam\/apps\/(\d+)\//);
    if (steamMatch) {
      const appId = steamMatch[1];
      list.push(
        `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/library_600x900.jpg`,
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`,
        `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`,
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/capsule_616x353.jpg`
      );
    }
  }
  return list;
}

function formatPlaytime(minutes?: number | null): string {
  if (!minutes || minutes <= 0) return "Jamais lancé";
  if (minutes < 60) return `${minutes} min`;
  const h = minutes / 60;
  return h >= 10 ? `${Math.round(h)} h` : `${h.toFixed(1)} h`;
}

function RouletteBoxCover({ game }: { game: GameEntry }) {
  const candidates = useMemo(() => getCoverCandidates(game), [game]);
  const [idx, setIdx] = useState(0);
  useEffect(() => setIdx(0), [candidates]);
  const src = candidates[idx];

  if (!src) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-800 via-slate-900 to-black p-2.5 text-center">
        <Gamepad2 className="mb-1.5 h-8 w-8 text-white/30" />
        <span className="line-clamp-3 text-[11px] font-bold leading-tight text-white/90">
          {game.name}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={game.name}
      draggable={false}
      onError={() => setIdx((i) => i + 1)}
      className="h-full w-full object-cover"
    />
  );
}

interface SpinRound {
  slots: GameEntry[];
  winnerIndex: number;
  winner: GameEntry;
}

function buildSpinRound(games: GameEntry[], previousWinnerId?: string | null): SpinRound {
  const pool = [...games];
  // Uniformly choose the real winner from the ENTIRE library (avoid repeating the previous winner when >= 3 games)
  const eligible =
    previousWinnerId && pool.length >= 3
      ? pool.filter((g) => g.id !== previousWinnerId)
      : pool;
  const winner = eligible[Math.floor(Math.random() * eligible.length)];

  // Target 10..14 boxes around the 3D circle for an ideal visual ring
  const others = pool.filter((g) => g.id !== winner.id);
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [others[i], others[j]] = [others[j], others[i]];
  }

  const targetCount = Math.min(14, Math.max(8, pool.length));
  const picked: GameEntry[] = [winner];
  let cursor = 0;
  while (picked.length < targetCount) {
    if (others.length > 0) {
      picked.push(others[cursor % others.length]);
    } else {
      picked.push(winner);
    }
    cursor++;
  }

  // Shuffle ring placement so the winner sits at a random angle around the circle
  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [picked[i], picked[j]] = [picked[j], picked[i]];
  }

  const winnerIndex = picked.findIndex((g) => g.id === winner.id);
  return {
    slots: picked,
    winnerIndex: Math.max(0, winnerIndex),
    winner,
  };
}

export function GameRouletteModal({
  games,
  onClose,
  onOpenGameCase,
  onLaunchGame,
}: GameRouletteModalProps) {
  const [round, setRound] = useState<SpinRound>(() => buildSpinRound(games));
  const [phase, setPhase] = useState<"spinning" | "landed">("spinning");
  const [activeSlotIdx, setActiveSlotIdx] = useState<number>(0);
  const [tickPulse, setTickPulse] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [stageScale, setStageScale] = useState(1);

  const ringRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const currentAngleRef = useRef<number>(0);
  const targetAngleRef = useRef<number>(0);
  const lastSlotRef = useRef<number>(-1);
  const soundEnabledRef = useRef(soundEnabled);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const spinGenRef = useRef<number>(0);

  soundEnabledRef.current = soundEnabled;

  // Responsive viewport scale so the 3D circle fills 2K screens boldly and fits 1080p/smaller windows cleanly
  useEffect(() => {
    const computeScale = () => {
      const sW = (window.innerWidth - 64) / 1060;
      const sH = (window.innerHeight - 230) / 560;
      setStageScale(Math.max(0.56, Math.min(1.18, Math.min(sW, sH))));
    };
    computeScale();
    window.addEventListener("resize", computeScale);
    return () => window.removeEventListener("resize", computeScale);
  }, []);

  // Cleanup RAF, pulse timer & Web Audio context on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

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

  const getAudioCtx = useCallback((): AudioContext | null => {
    if (!soundEnabledRef.current) return null;
    try {
      if (!audioCtxRef.current) {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return null;
        audioCtxRef.current = new Ctx();
      }
      if (audioCtxRef.current.state === "suspended") {
        audioCtxRef.current.resume().catch(() => {});
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  }, []);

  const playTickSound = useCallback(
    (progress: number) => {
      const ctx = getAudioCtx();
      if (!ctx) return;
      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        // Crisp wooden/plastic roulette peg click that deepens slightly as it slows
        const baseFreq = 920 - progress * 240;
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(240, now + 0.022);
        gain.gain.setValueAtTime(0.055, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.028);
      } catch {
        // ignore audio glitches
      }
    },
    [getAudioCtx]
  );

  const playVictoryChime = useCallback(() => {
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        const start = now + i * 0.065;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.06, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.45);
      });
    } catch {
      // ignore audio glitches
    }
  }, [getAudioCtx]);

  const slotCount = round.slots.length;
  const stepDeg = 360 / slotCount;
  // Ring radius scaled to slot count so all 3D boxes sit cleanly spaced in a true horizontal circle
  const radius = Math.round(Math.max(245, ((146 + 26) * slotCount) / (2 * Math.PI)));
  const floorDiameter = radius * 2 + 250;

  const applyRingTransform = useCallback(
    (angleDeg: number) => {
      if (!ringRef.current) return;
      ringRef.current.style.transform = `translateZ(${-radius}px) rotateX(-24deg) rotateY(${(-angleDeg).toFixed(3)}deg)`;
    },
    [radius]
  );

  // Start silky-smooth 60/144fps physics deceleration whenever a new spin round mounts
  useEffect(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    const myGen = ++spinGenRef.current;

    const startAngle = currentAngleRef.current;
    const baseMod = ((startAngle % 360) + 360) % 360;
    const winnerAngleMod = round.winnerIndex * stepDeg;
    const deltaToWinner = (winnerAngleMod - baseMod + 360) % 360;
    // 3 full dramatic rotations + exact landing angle (with tiny sub-degree center snap)
    const fullSpins = 3 * 360;
    const endAngle = startAngle + fullSpins + deltaToWinner;
    targetAngleRef.current = endAngle;

    const durationMs = 4350;
    const startTs = performance.now();
    lastSlotRef.current = -1;
    setPhase("spinning");
    applyRingTransform(startAngle);

    const frame = (now: number) => {
      if (spinGenRef.current !== myGen) return;
      const elapsed = now - startTs;
      const t = Math.min(1, elapsed / durationMs);
      // Smooth quintic/quartic casino wheel ease-out
      const eased = 1 - Math.pow(1 - t, 4.1);
      const angle = startAngle + (endAngle - startAngle) * eased;
      currentAngleRef.current = angle;
      applyRingTransform(angle);

      const normalizedSlot =
        ((Math.round(angle / stepDeg) % slotCount) + slotCount) % slotCount;
      if (normalizedSlot !== lastSlotRef.current) {
        lastSlotRef.current = normalizedSlot;
        setActiveSlotIdx(normalizedSlot);
        playTickSound(t);
        setTickPulse(true);
        if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
        pulseTimerRef.current = window.setTimeout(() => setTickPulse(false), 75);
      }

      if (t < 1) {
        rafRef.current = requestAnimationFrame(frame);
      } else {
        currentAngleRef.current = endAngle;
        applyRingTransform(endAngle);
        setActiveSlotIdx(round.winnerIndex);
        setPhase("landed");
        playVictoryChime();
      }
    };

    rafRef.current = requestAnimationFrame(frame);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [round, stepDeg, slotCount, applyRingTransform, playTickSound, playVictoryChime]);

  const handleSkipAnimation = () => {
    if (phase !== "spinning") return;
    spinGenRef.current++;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    currentAngleRef.current = targetAngleRef.current;
    applyRingTransform(targetAngleRef.current);
    setActiveSlotIdx(round.winnerIndex);
    setPhase("landed");
    playVictoryChime();
  };

  const handleRespin = () => {
    setRound((prev) => buildSpinRound(games, prev.winner.id));
  };

  const currentHighlighted = round.slots[activeSlotIdx] || round.winner;
  const winnerTheme =
    CASE_INTERIOR_THEME[round.winner.platform] || CASE_INTERIOR_THEME.manual;
  const activeAccent =
    phase === "landed"
      ? winnerTheme.discAccent
      : (BOX_CASE_STYLE[currentHighlighted.platform] || BOX_CASE_STYLE.manual).accent;

  return (
    <div
      data-gamepad-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[75] flex flex-col items-center justify-between overflow-hidden px-6 py-5 select-none"
      style={{
        background: `radial-gradient(ellipse 68% 58% at 50% 48%, ${activeAccent}26 0%, rgba(6, 8, 15, 0.92) 52%, rgba(2, 4, 9, 0.98) 100%)`,
        transition: "background 500ms ease",
      }}
    >
      {/* Top Studio Header Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative z-30 flex w-full max-w-5xl items-center justify-between gap-4 pt-6"
      >
        <div className="flex items-center gap-3">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06] shadow-lg"
            style={{ boxShadow: `0 0 24px ${activeAccent}35` }}
          >
            <Dices
              className={`h-5 w-5 ${phase === "spinning" ? "animate-spin" : ""}`}
              style={{ color: activeAccent }}
            />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.26em] text-slate-400">
              Roulette 3D • {games.length} jeux en lice
            </p>
            <h2 className="text-lg font-black text-white">
              {phase === "spinning" ? "Tirage au sort en cours..." : "Jeu sélectionné !"}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-gamepad-focusable="true"
            onClick={() => setSoundEnabled((s) => !s)}
            title={soundEnabled ? "Couper les clics de roulette" : "Activer les clics de roulette"}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-[#0c101b]/90 text-slate-300 transition hover:bg-white/15 hover:text-white"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-slate-500" />}
          </button>

          <button
            type="button"
            data-gamepad-focusable="true"
            onClick={onClose}
            title="Fermer (Échap / B)"
            className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0c101b]/90 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
            <span>Fermer</span>
          </button>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* CENTERPIECE: TRUE TOP-DOWN 3D CIRCULAR GAME BOX CAROUSEL             */}
      {/* ==================================================================== */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex flex-1 w-full items-center justify-center"
      >
        {/* Overhead volumetric spotlight cone */}
        <div
          className="pointer-events-none absolute top-0 left-1/2 h-[420px] w-[520px] -translate-x-1/2 opacity-40 blur-3xl transition-colors duration-500"
          style={{
            background: `radial-gradient(ellipse 60% 70% at 50% 20%, ${activeAccent}55, transparent 75%)`,
          }}
        />

        {/* Scaled 3D perspective stage */}
        <div
          className="roulette-3d-stage relative flex items-center justify-center"
          style={{
            width: "960px",
            height: "460px",
            transform: `scale(${stageScale.toFixed(3)})`,
            transformOrigin: "center center",
          }}
        >
          {/* Rotating 3D Horizontal Ring viewed from above (-24deg X pitch) */}
          <div
            ref={ringRef}
            className="roulette-3d-ring relative h-0 w-0"
            style={{
              transform: `translateZ(${-radius}px) rotateX(-24deg) rotateY(0deg)`,
            }}
          >
            {/* Spinning Circular Glossy Roulette Floor Table directly underneath all boxes */}
            <div
              className="pointer-events-none absolute left-0 top-0 rounded-full border-2 border-white/15"
              style={{
                width: `${floorDiameter}px`,
                height: `${floorDiameter}px`,
                transform: "translate(-50%, -50%) translateY(118px) rotateX(90deg)",
                background: `
                  radial-gradient(circle at 50% 50%,
                    rgba(15, 23, 42, 0.96) 0%,
                    rgba(9, 13, 24, 0.94) 48%,
                    rgba(18, 25, 43, 0.92) 72%,
                    rgba(5, 7, 13, 0.96) 100%)
                `,
                boxShadow: `
                  inset 0 0 60px rgba(0, 0, 0, 0.92),
                  inset 0 0 0 10px rgba(255, 255, 255, 0.04),
                  0 0 80px ${activeAccent}33
                `,
              }}
            >
              {/* Concentric casino neon tracks on the spinning disc */}
              <div
                className="absolute inset-[7%] rounded-full border border-dashed"
                style={{ borderColor: `${activeAccent}45` }}
              />
              <div className="absolute inset-[22%] rounded-full border border-white/10" />
              <div
                className="absolute inset-[39%] flex items-center justify-center rounded-full border border-white/15 bg-black/75 shadow-inner"
                style={{ boxShadow: `0 0 40px ${activeAccent}35` }}
              >
                <div className="text-center">
                  <p className="text-[11px] font-black uppercase tracking-[0.34em] text-white/45">
                    MONHUB
                  </p>
                  <p className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.24em] text-white/25">
                    ROULETTE 3D
                  </p>
                </div>
              </div>

              {/* Radial wheel dividers aligned with each 3D box slot */}
              {round.slots.map((_, i) => (
                <div
                  key={`spoke-${i}`}
                  className="absolute left-1/2 top-1/2 h-[50%] w-[1px] origin-top bg-gradient-to-b from-white/15 via-white/8 to-transparent"
                  style={{
                    transform: `rotate(${(i * stepDeg + stepDeg / 2).toFixed(2)}deg)`,
                  }}
                />
              ))}
            </div>

            {/* 3D Physical Game Boxes Arranged Around the Circle */}
            {round.slots.map((game, i) => {
              const slotAngle = i * stepDeg;
              const style = BOX_CASE_STYLE[game.platform] || BOX_CASE_STYLE.manual;
              const isWinner = phase === "landed" && i === round.winnerIndex;
              const isDimmed = phase === "landed" && i !== round.winnerIndex;
              const isFrontPassing = phase === "spinning" && i === activeSlotIdx;

              const slotTransform = isWinner
                ? `translate(-50%, -50%) rotateY(${slotAngle}deg) translateZ(${radius + 76}px) translateY(-30px) rotateX(18deg) scale(1.22)`
                : `translate(-50%, -50%) rotateY(${slotAngle}deg) translateZ(${radius}px)`;

              return (
                <div
                  key={`${game.id}-${i}`}
                  onClick={() => {
                    if (isWinner) onOpenGameCase(round.winner);
                  }}
                  className={`roulette-3d-box absolute left-0 top-0 ${
                    isWinner ? "cursor-pointer" : ""
                  }`}
                  style={{
                    width: "146px",
                    height: "206px",
                    transform: slotTransform,
                    transition:
                      phase === "landed"
                        ? "transform 680ms cubic-bezier(0.22, 1, 0.36, 1)"
                        : "none",
                  }}
                >
                  {/* Contact shadow on the spinning turntable floor */}
                  <div
                    className="pointer-events-none absolute left-1/2 top-0 h-[56px] w-[148px] rounded-full bg-black/75"
                    style={{
                      transform: "translate(-50%, 184px) rotateX(90deg)",
                      filter: "blur(8px)",
                      opacity: isWinner ? 0.35 : 0.72,
                    }}
                  />

                  {/* FRONT COVER FACE (+11px Z) */}
                  <div
                    className="absolute inset-0 flex flex-col overflow-hidden rounded-[6px] border"
                    style={{
                      transform: "translateZ(11px)",
                      backfaceVisibility: "hidden",
                      backgroundColor: style.shellBg,
                      borderColor:
                        isWinner || isFrontPassing ? style.accent : style.border,
                      boxShadow: isWinner
                        ? `0 0 42px ${style.accent}95, 0 22px 46px rgba(0,0,0,0.92), inset 0 1px 0 rgba(255,255,255,0.45)`
                        : isFrontPassing
                          ? `0 0 22px ${style.accent}66, 0 16px 32px rgba(0,0,0,0.88)`
                          : "0 14px 28px rgba(0,0,0,0.82), inset 0 1px 0 rgba(255,255,255,0.22)",
                    }}
                  >
                    {/* Authentic platform polycarbonate top band */}
                    <div
                      className="flex h-[22px] shrink-0 items-center justify-between px-2"
                      style={{ background: style.headerBg }}
                    >
                      <span className="flex items-center gap-1 text-[8px] font-black tracking-[0.14em] text-white/95">
                        <PlatformLogo platform={game.platform} className="h-2.5 w-2.5" />
                        {style.label}
                      </span>
                      <span className="text-[7px] font-bold tracking-wider text-white/55">
                        PC
                      </span>
                    </div>

                    {/* Artwork sleeve */}
                    <div className="relative flex-1 overflow-hidden bg-black">
                      <RouletteBoxCover game={game} />
                      {/* Cellophane diagonal gloss */}
                      <div
                        className="pointer-events-none absolute inset-0"
                        style={{
                          background:
                            "linear-gradient(125deg, rgba(255,255,255,0.26) 0%, rgba(255,255,255,0.06) 28%, transparent 52%, rgba(0,0,0,0.28) 100%)",
                        }}
                      />
                      {/* Bottom title strip */}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-2 pb-1.5 pt-6">
                        <p className="truncate text-[10px] font-extrabold text-white drop-shadow">
                          {game.name}
                        </p>
                      </div>
                      {/* Non-flattening dim scrim when another box won */}
                      {isDimmed && (
                        <div className="pointer-events-none absolute inset-0 bg-black/58 transition-opacity duration-500" />
                      )}
                    </div>
                  </div>

                  {/* BACK CASE FACE (-11px Z) — visible as boxes pass around the back of the circle */}
                  <div
                    className="absolute inset-0 flex flex-col items-center justify-between overflow-hidden rounded-[6px] border p-3"
                    style={{
                      transform: "rotateY(180deg) translateZ(11px)",
                      backfaceVisibility: "hidden",
                      background: `linear-gradient(160deg, ${style.shellBg}, #080a10)`,
                      borderColor: style.border,
                    }}
                  >
                    <div className="flex w-full items-center justify-between opacity-75">
                      <PlatformLogo platform={game.platform} className="h-3.5 w-3.5 text-white/75" />
                      <span className="text-[7px] font-black tracking-[0.2em] text-white/55">
                        {style.label}
                      </span>
                    </div>
                    <p className="line-clamp-3 text-center text-[10px] font-bold text-white/75">
                      {game.name}
                    </p>
                    <div className="h-4 w-16 rounded-sm bg-white/15" />
                    {isDimmed && (
                      <div className="pointer-events-none absolute inset-0 bg-black/58 transition-opacity duration-500" />
                    )}
                  </div>

                  {/* LEFT SPINE (-90deg Y, width 22px) */}
                  <div
                    className="absolute left-0 top-0 h-full overflow-hidden border-y border-white/20"
                    style={{
                      width: "22px",
                      transform: "rotateY(-90deg) translateZ(11px)",
                      background: style.spineBg,
                    }}
                  >
                    <div className="flex h-full w-full items-center justify-center">
                      <span
                        className="truncate px-1 text-[8px] font-black tracking-wider text-white/80"
                        style={{ writingMode: "vertical-rl", textOrientation: "mixed" }}
                      >
                        {game.name}
                      </span>
                    </div>
                  </div>

                  {/* RIGHT OPENING EDGE (+90deg Y, width 22px) */}
                  <div
                    className="absolute left-0 top-0 h-full border-y border-white/15"
                    style={{
                      width: "22px",
                      transform: "rotateY(90deg) translateZ(135px)",
                      background: `linear-gradient(180deg, ${style.shellBg}, #090b10)`,
                    }}
                  />

                  {/* TOP POLYCARBONATE EDGE (+90deg X, height 22px) — clearly visible from top-down view! */}
                  <div
                    className="absolute left-0 top-0 w-full rounded-t-[4px] border border-white/25"
                    style={{
                      height: "22px",
                      transform: "rotateX(90deg) translateZ(11px)",
                      background: `linear-gradient(90deg, ${style.shellBg}, rgba(255,255,255,0.22), ${style.shellBg})`,
                    }}
                  />
                </div>
              );
            })}
          </div>

          {/* Stationary Front Selector Beacon / Pointer Arrow locked at 6 o'clock */}
          <div className="pointer-events-none absolute bottom-[6px] left-1/2 z-40 flex -translate-x-1/2 flex-col items-center">
            <div
              className="h-0 w-0 transition-transform duration-75"
              style={{
                borderLeft: "14px solid transparent",
                borderRight: "14px solid transparent",
                borderBottom: `20px solid ${activeAccent}`,
                filter: `drop-shadow(0 0 12px ${activeAccent})`,
                transform: tickPulse ? "translateY(-5px) scale(1.18)" : "translateY(0) scale(1)",
              }}
            />
            <div
              className="mt-1 h-1.5 w-24 rounded-full transition-all duration-150"
              style={{
                background: `linear-gradient(90deg, transparent, ${activeAccent}, transparent)`,
                opacity: tickPulse || phase === "landed" ? 1 : 0.65,
              }}
            />
          </div>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* BOTTOM CONTROL & VICTORY DECK                                        */}
      {/* ==================================================================== */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative z-30 flex w-full max-w-2xl flex-col items-center gap-3 pb-3"
      >
        {phase === "spinning" ? (
          <div className="flex flex-col items-center gap-2.5">
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/15 bg-[#0c101b]/90 px-5 py-2.5 shadow-2xl backdrop-blur-xl">
              <PlatformLogo
                platform={currentHighlighted.platform}
                className="h-4 w-4 shrink-0"
              />
              <span className="max-w-[380px] truncate text-sm font-black text-white">
                {currentHighlighted.name}
              </span>
            </div>
            <button
              type="button"
              data-gamepad-focusable="true"
              onClick={handleSkipAnimation}
              className="text-[11px] font-semibold text-slate-400 transition hover:text-white"
            >
              Passer l&apos;animation →
            </button>
          </div>
        ) : (
          <div className="flex w-full flex-col items-center gap-3 rounded-2xl border border-white/15 bg-[#0c101b]/92 px-6 py-4 shadow-[0_24px_60px_rgba(0,0,0,0.85)] backdrop-blur-xl">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider"
                style={{
                  backgroundColor: `${winnerTheme.discAccent}25`,
                  color: winnerTheme.discAccent,
                }}
              >
                <Sparkles className="h-3 w-3" />
                {winnerTheme.label}
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg bg-white/6 px-2 py-0.5 text-[11px] font-semibold text-slate-300">
                <Clock className="h-3 w-3 text-indigo-400" />
                {formatPlaytime(round.winner.playtimeMinutes)}
              </span>
            </div>

            <h3 className="max-w-full truncate text-center text-xl font-black text-white">
              {round.winner.name}
            </h3>

            <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                autoFocus
                data-gamepad-focusable="true"
                onClick={() => onOpenGameCase(round.winner)}
                className="flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-black text-slate-950 shadow-xl transition hover:brightness-110 active:scale-95"
                style={{
                  backgroundColor: winnerTheme.discAccent,
                  boxShadow: `0 10px 26px ${winnerTheme.discAccent}45`,
                }}
              >
                <Disc3 className="h-4 w-4" />
                Ouvrir la boîte 3D
              </button>

              <button
                type="button"
                data-gamepad-focusable="true"
                onClick={() => {
                  onClose();
                  onLaunchGame(round.winner);
                }}
                className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/20 active:scale-95"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Lancer le jeu
              </button>

              <button
                type="button"
                data-gamepad-focusable="true"
                onClick={handleRespin}
                className="flex items-center gap-2 rounded-xl border border-fuchsia-400/35 bg-fuchsia-500/15 px-4 py-2.5 text-xs font-bold text-fuchsia-200 transition hover:bg-fuchsia-500/25 hover:text-white active:scale-95"
              >
                <Dices className="h-4 w-4" />
                Relancer
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
