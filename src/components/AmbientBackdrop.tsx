import { useEffect, useRef } from "react";
import { api } from "../api";
import { isVideoMediaPath } from "../themeEngine";
import type { AppearanceConfig } from "../types";

interface AmbientBackdropProps {
  appearance: AppearanceConfig;
}

export function AmbientBackdrop({ appearance }: AmbientBackdropProps) {
  const particleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaUrl = api.toAssetUrl(appearance.bgMediaPath);
  const isVideo = isVideoMediaPath(appearance.bgMediaPath);
  const effectAlpha = Math.max(0, Math.min(1, appearance.bgEffectIntensity / 100));

  // Lightweight floating studio particles canvas (only active when bgEffect === "particles")
  useEffect(() => {
    if (appearance.bgEffect !== "particles") return;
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

    const COUNT = 38;
    const dots = Array.from({ length: COUNT }, (_, i) => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 1.2 + Math.random() * 2.6,
      vx: (Math.random() - 0.5) * 0.32,
      vy: -0.18 - Math.random() * 0.45,
      alpha: 0.25 + Math.random() * 0.65,
      useSecondary: i % 3 === 0,
    }));

    let rafId = 0;
    const tick = () => {
      rafId = requestAnimationFrame(tick);
      if (document.hidden) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const style = getComputedStyle(document.documentElement);
      const rgb1 = style.getPropertyValue("--accent-rgb").trim() || "99, 102, 241";
      const rgb2 = style.getPropertyValue("--accent-2-rgb").trim() || "168, 85, 247";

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
        ctx.arc(d.x, d.y, d.r * 3.2, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${(a * 0.16).toFixed(3)})`;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${a.toFixed(3)})`;
        ctx.fill();
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [appearance.bgEffect, effectAlpha]);

  return (
    <>
      {/* 1. Custom Wallpaper Layer (Image, Animated GIF, or Looping MP4/WebM Video!) */}
      {mediaUrl && (
        <>
          {isVideo ? (
            <video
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
