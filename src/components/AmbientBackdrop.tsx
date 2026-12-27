import { useEffect, useRef } from "react";
import { api } from "../api";
import { isVideoMediaPath } from "../themeEngine";
import type { AppearanceConfig } from "../types";

interface AmbientBackdropProps {
  appearance: AppearanceConfig;
  gameModeActive?: boolean;
}

export function AmbientBackdrop({ appearance, gameModeActive = false }: AmbientBackdropProps) {
  const particleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaUrl = api.toAssetUrl(appearance.bgMediaPath);
  const isVideo = isVideoMediaPath(appearance.bgMediaPath);
  const effectAlpha = gameModeActive
    ? 0
    : Math.max(0, Math.min(1, appearance.bgEffectIntensity / 100));

  // Pause background wallpaper video immediately in Mode Jeu or when hidden/minimized to tray (0% GPU decode!)
  useEffect(() => {
    if (!isVideo) return;
    const syncVideo = () => {
      const v = bgVideoRef.current;
      if (!v) return;
      if (document.hidden || gameModeActive) {
        v.pause();
      } else {
        v.play().catch(() => {});
      }
    };
    syncVideo();
    document.addEventListener("visibilitychange", syncVideo);
    return () => document.removeEventListener("visibilitychange", syncVideo);
  }, [isVideo, mediaUrl, gameModeActive]);

  // Lightweight floating studio particles canvas (~30 FPS cap, cached CSS vars, 0% CPU in Mode Jeu or hidden)
  useEffect(() => {
    if (gameModeActive || appearance.bgEffect !== "particles") return;
    const canvas = particleCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const COUNT = 32;
    const dots = Array.from({ length: COUNT }, (_, i) => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 1.2 + Math.random() * 2.4,
      vx: (Math.random() - 0.5) * 0.5,
      vy: -0.28 - Math.random() * 0.65,
      alpha: 0.25 + Math.random() * 0.65,
      useSecondary: i % 3 === 0,
    }));

    let rgb1 = "99, 102, 241";
    let rgb2 = "168, 85, 247";
    const refreshColors = () => {
      const style = getComputedStyle(document.documentElement);
      rgb1 = style.getPropertyValue("--accent-rgb").trim() || "99, 102, 241";
      rgb2 = style.getPropertyValue("--accent-2-rgb").trim() || "168, 85, 247";
    };
    refreshColors();

    let rafId = 0;
    let lastDraw = 0;
    let lastColorCheck = performance.now();

    const tick = (now: number) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(tick);
      // Cap at ~30 FPS (33ms) — half the GPU work, visually identical for slow floating particles
      if (now - lastDraw < 33) return;
      lastDraw = now;

      if (now - lastColorCheck > 800) {
        lastColorCheck = now;
        refreshColors();
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (const d of dots) {
        d.x += d.vx;
        d.y += d.vy;
        if (d.y < -12) {
          d.y = canvas.height + 12;
          d.x = Math.random() * canvas.width;
        }
        if (d.x < -12) d.x = canvas.width + 12;
        if (d.x > canvas.width + 12) d.x = -12;

        const rgb = d.useSecondary ? rgb2 : rgb1;
        const a = d.alpha * effectAlpha * 0.78;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r * 3.0, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${(a * 0.16).toFixed(3)})`;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${a.toFixed(3)})`;
        ctx.fill();
      }
    };

    const onVisibility = () => {
      if (!document.hidden && !rafId) {
        lastDraw = 0;
        rafId = requestAnimationFrame(tick);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    if (!document.hidden) {
      rafId = requestAnimationFrame(tick);
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [appearance.bgEffect, effectAlpha, gameModeActive]);

  return (
    <>
      {/* 1. Custom Wallpaper Layer (Image, Animated GIF, or Looping MP4/WebM Video!) */}
      {mediaUrl && (
        <>
          {isVideo ? (
            <video
              ref={bgVideoRef}
              key={mediaUrl}
              src={mediaUrl}
              autoPlay
              loop
              muted
              playsInline
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 -z-30 h-full w-full scale-105 object-cover"
              style={{ filter: `blur(${appearance.bgBlur}px)` }}
            />
          ) : (
            <img
              src={mediaUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 -z-30 h-full w-full scale-105 object-cover"
              style={{ filter: `blur(${appearance.bgBlur}px)` }}
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 -z-20 transition-colors duration-300"
            style={{ backgroundColor: `rgba(7, 9, 14, ${appearance.bgDim / 100})` }}
          />
        </>
      )}

      {/* 2. Living Ambient Animated Effects Layer */}
      {appearance.bgEffect === "aurora" && effectAlpha > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
          style={{ opacity: effectAlpha * 0.82 }}
        >
          <div className="ambient-aurora-band ambient-aurora-a" />
          <div className="ambient-aurora-band ambient-aurora-b" />
        </div>
      )}

      {appearance.bgEffect === "grid" && effectAlpha > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
          style={{ opacity: effectAlpha * 0.72 }}
        >
          <div className="ambient-synth-horizon" />
          <div className="ambient-synth-grid" />
        </div>
      )}

      {appearance.bgEffect === "mesh" && effectAlpha > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
          style={{ opacity: effectAlpha * 0.85 }}
        >
          <div className="ambient-mesh-orb ambient-mesh-orb-a" />
          <div className="ambient-mesh-orb ambient-mesh-orb-b" />
        </div>
      )}

      {appearance.bgEffect === "particles" && effectAlpha > 0 && (
        <canvas
          ref={particleCanvasRef}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 h-full w-full"
        />
      )}
    </>
  );
}
