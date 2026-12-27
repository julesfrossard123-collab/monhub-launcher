import { useCallback, useEffect, useRef, useState } from "react";
import { App as CapApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { ScreenOrientation } from "@capacitor/screen-orientation";
import { StatusBar } from "@capacitor/status-bar";
import {
  ChevronDown,
  ChevronUp,
  Gamepad2,
  Loader2,
  MousePointer2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { RemoteApiClient } from "../api/remoteClient";

export type CloudPresetId = "1080p60" | "720p60" | "720p30";

const PRESETS: Record<
  CloudPresetId,
  { label: string; width: number; height: number; fps: number; bitrateKbps: number }
> = {
  "1080p60": { label: "1080p 60", width: 1920, height: 1080, fps: 60, bitrateKbps: 14000 },
  "720p60": { label: "720p 60", width: 1280, height: 720, fps: 60, bitrateKbps: 8000 },
  "720p30": { label: "720p 30", width: 1280, height: 720, fps: 30, bitrateKbps: 4500 },
};

// XInput / ViGEm XButtons bitmask constants
const XB_UP = 0x0001;
const XB_DOWN = 0x0002;
const XB_LEFT = 0x0004;
const XB_RIGHT = 0x0008;
const XB_START = 0x0010;
const XB_BACK = 0x0020;
const XB_L3 = 0x0040;
const XB_R3 = 0x0080;
const XB_LB = 0x0100;
const XB_RB = 0x0200;
const XB_GUIDE = 0x0400;
const XB_A = 0x1000;
const XB_B = 0x2000;
const XB_X = 0x4000;
const XB_Y = 0x8000;

function axisToI16(val: number, invert = false): number {
  const clamped = Math.max(-1, Math.min(1, invert ? -val : val));
  if (Math.abs(clamped) < 0.08) return 0; // small deadzone
  return Math.round(clamped * 32767);
}

interface CloudStreamPlayerProps {
  client: RemoteApiClient;
  title: string;
  initialPreset?: CloudPresetId;
  onClose: () => void;
}

export function CloudStreamPlayer({
  client,
  title,
  initialPreset = "720p60",
  onClose,
}: CloudStreamPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [preset, setPreset] = useState<CloudPresetId>(initialPreset);
  const [status, setStatus] = useState<"connecting" | "live" | "error">("connecting");
  const [statusLabel, setStatusLabel] = useState("Connexion WebRTC au PC...");
  const [encoderInfo, setEncoderInfo] = useState<string>("");
  const [vigemActive, setVigemActive] = useState<boolean>(true);
  const [muted, setMuted] = useState(false);
  const [hudExpanded, setHudExpanded] = useState(false);
  const [showTouchPad, setShowTouchPad] = useState(false);
  const [rightClickMode, setRightClickMode] = useState(false);
  const [physicalPadConnected, setPhysicalPadConnected] = useState(false);

  // Virtual touch gamepad bitmask ref (merged with physical Bluetooth gamepad!)
  const virtualButtonsRef = useRef<number>(0);

  const sendInput = useCallback((payload: object) => {
    const dc = dcRef.current;
    if (dc && dc.readyState === "open") {
      try {
        dc.send(JSON.stringify(payload));
      } catch {
        // ignore transient send errors
      }
    }
  }, []);

  // Lock landscape + hide status bar + handle Android hardware back button
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      ScreenOrientation.lock({ orientation: "landscape" }).catch(() => {});
      StatusBar.hide().catch(() => {});
    }
    const backListener = CapApp.addListener("backButton", () => {
      onCloseRef.current();
    });
    return () => {
      backListener.then((h) => h.remove()).catch(() => {});
      if (Capacitor.isNativePlatform()) {
        ScreenOrientation.unlock().catch(() => {});
        StatusBar.show().catch(() => {});
      }
    };
  }, []);

  // Connect WebRTC session whenever preset changes
  useEffect(() => {
    let cancelled = false;
    const cfg = PRESETS[preset];

    const cleanup = () => {
      try {
        dcRef.current?.close();
      } catch {}
      dcRef.current = null;
      try {
        pcRef.current?.close();
      } catch {}
      pcRef.current = null;
      if (sessionIdRef.current) {
        const sid = sessionIdRef.current;
        sessionIdRef.current = null;
        client.stopCloudSession(sid);
      }
    };

    const start = async () => {
      cleanup();
      setStatus("connecting");
      setStatusLabel(`Démarrage du flux ${cfg.label}...`);

      try {
        const pc = new RTCPeerConnection({
          iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
        });
        pcRef.current = pc;

        pc.addTransceiver("video", { direction: "recvonly" });
        pc.addTransceiver("audio", { direction: "recvonly" });

        const dc = pc.createDataChannel("input", {
          ordered: false,
          maxRetransmits: 0,
        });
        dcRef.current = dc;

        const remoteStream = new MediaStream();
        pc.ontrack = (ev) => {
          remoteStream.addTrack(ev.track);
          if (videoRef.current) {
            videoRef.current.srcObject = remoteStream;
            videoRef.current.play().catch(() => {});
          }
        };

        pc.onconnectionstatechange = () => {
          if (cancelled) return;
          if (pc.connectionState === "connected") {
            setStatus("live");
            setStatusLabel("Connecté");
          } else if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
            setStatus("error");
            setStatusLabel("Connexion interrompue avec le PC.");
          }
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        // Wait briefly for ICE gathering (up to 1.8s)
        await new Promise<void>((resolve) => {
          if (pc.iceGatheringState === "complete") {
            resolve();
            return;
          }
          const t = window.setTimeout(resolve, 1800);
          pc.onicegatheringstatechange = () => {
            if (pc.iceGatheringState === "complete") {
              window.clearTimeout(t);
              resolve();
            }
          };
        });

        if (cancelled) {
          cleanup();
          return;
        }

        const localSdp = pc.localDescription?.sdp;
        if (!localSdp) throw new Error("Offre WebRTC locale vide");

        const ans = await client.sendCloudOffer({
          sdp: localSdp,
          width: cfg.width,
          height: cfg.height,
          fps: cfg.fps,
          bitrateKbps: cfg.bitrateKbps,
        });

        if (cancelled) {
          client.stopCloudSession(ans.sessionId);
          cleanup();
          return;
        }

        sessionIdRef.current = ans.sessionId;
        setEncoderInfo(`${ans.encoder} • ${ans.width}x${ans.height} ${ans.fps} FPS`);
        setVigemActive(ans.vigemActive);

        await pc.setRemoteDescription({ type: "answer", sdp: ans.sdp });
      } catch (err) {
        if (!cancelled) {
          setStatus("error");
          setStatusLabel(err instanceof Error ? err.message : String(err));
        }
      }
    };

    start();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [client, preset]);

  // Physical Bluetooth Gamepad + Virtual Touch Pad 60Hz UDP loop
  useEffect(() => {
    let rafId = 0;
    let lastSerialized = "";
    let lastSentTs = 0;

    const tick = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = Array.from(pads).find((p): p is Gamepad => Boolean(p && p.connected));
      setPhysicalPadConnected(Boolean(pad));

      let b = virtualButtonsRef.current;
      let lx = 0;
      let ly = 0;
      let rx = 0;
      let ry = 0;
      let lt = 0;
      let rt = 0;

      if (pad) {
        const btn = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
        if (btn(0)) b |= XB_A;
        if (btn(1)) b |= XB_B;
        if (btn(2)) b |= XB_X;
        if (btn(3)) b |= XB_Y;
        if (btn(4)) b |= XB_LB;
        if (btn(5)) b |= XB_RB;
        if (btn(8)) b |= XB_BACK;
        if (btn(9)) b |= XB_START;
        if (btn(10)) b |= XB_L3;
        if (btn(11)) b |= XB_R3;
        if (btn(12)) b |= XB_UP;
        if (btn(13)) b |= XB_DOWN;
        if (btn(14)) b |= XB_LEFT;
        if (btn(15)) b |= XB_RIGHT;
        if (btn(16)) b |= XB_GUIDE;

        lt = Math.round(Math.max(0, Math.min(1, pad.buttons[6]?.value ?? 0)) * 255);
        rt = Math.round(Math.max(0, Math.min(1, pad.buttons[7]?.value ?? 0)) * 255);

        lx = axisToI16(pad.axes[0] ?? 0, false);
        ly = axisToI16(pad.axes[1] ?? 0, true);
        rx = axisToI16(pad.axes[2] ?? 0, false);
        ry = axisToI16(pad.axes[3] ?? 0, true);
      }

      const key = `${b}:${lx}:${ly}:${rx}:${ry}:${lt}:${rt}`;
      const now = performance.now();
      if (key !== lastSerialized || (b !== 0 && now - lastSentTs > 120)) {
        lastSerialized = key;
        lastSentTs = now;
        sendInput({ t: "gp", b, lx, ly, rx, ry, lt, rt });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [sendInput]);

  // Direct touch-to-mouse on the video surface
  const computeNormalizedCoords = (clientX: number, clientY: number) => {
    const vid = videoRef.current;
    if (!vid) return null;
    const rect = vid.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handleVideoPointerDown = (e: React.PointerEvent<HTMLVideoElement>) => {
    const pos = computeNormalizedCoords(e.clientX, e.clientY);
    if (!pos) return;
    sendInput({ t: "mouse_move", x: pos.x, y: pos.y });
    sendInput({ t: "mouse_btn", btn: rightClickMode ? "right" : "left", down: true });
  };

  const handleVideoPointerMove = (e: React.PointerEvent<HTMLVideoElement>) => {
    if (e.buttons === 0) return;
    const pos = computeNormalizedCoords(e.clientX, e.clientY);
    if (!pos) return;
    sendInput({ t: "mouse_move", x: pos.x, y: pos.y });
  };

  const handleVideoPointerUp = () => {
    sendInput({ t: "mouse_btn", btn: rightClickMode ? "right" : "left", down: false });
  };

  const bindTouchButton = (mask: number) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.stopPropagation();
      virtualButtonsRef.current |= mask;
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.stopPropagation();
      virtualButtonsRef.current &= ~mask;
    },
    onPointerLeave: () => {
      virtualButtonsRef.current &= ~mask;
    },
    onPointerCancel: () => {
      virtualButtonsRef.current &= ~mask;
    },
  });

  const sendQuickKey = (vk: number) => {
    sendInput({ t: "key", vk, down: true });
    window.setTimeout(() => sendInput({ t: "key", vk, down: false }), 60);
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black select-none touch-none">
      {/* Live WebRTC Video Element */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        onPointerDown={handleVideoPointerDown}
        onPointerMove={handleVideoPointerMove}
        onPointerUp={handleVideoPointerUp}
        className="h-full w-full object-contain"
      />

      {/* Connecting / Error Overlay */}
      {status !== "live" && (
        <div className="pointer-events-auto absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 px-6 text-center backdrop-blur-sm">
          {status === "connecting" ? (
            <Loader2 className="h-9 w-9 animate-spin text-indigo-400" />
          ) : (
            <X className="h-9 w-9 text-rose-400" />
          )}
          <div className="text-base font-black text-white">{title}</div>
          <div className="max-w-sm text-xs text-slate-300">{statusLabel}</div>
          <button
            type="button"
            onClick={onClose}
            className="mt-2 rounded-xl border border-white/15 bg-white/10 px-4 py-2 text-xs font-bold text-white"
          >
            Fermer le stream
          </button>
        </div>
      )}

      {/* Collapsible Top-Center Control Pill */}
      <div className="pointer-events-auto absolute top-2 left-1/2 z-20 -translate-x-1/2 flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={() => setHudExpanded((v) => !v)}
          className="flex items-center gap-2 rounded-full border border-white/15 bg-black/65 px-3.5 py-1 text-[11px] font-bold text-white backdrop-blur-md"
        >
          <span
            className={`h-2 w-2 rounded-full ${
              status === "live" ? "bg-emerald-400" : "bg-amber-400 animate-pulse"
            }`}
          />
          <span className="max-w-[160px] truncate">{title}</span>
          {physicalPadConnected && <Gamepad2 className="h-3.5 w-3.5 text-emerald-300" />}
          {hudExpanded ? (
            <ChevronUp className="h-3.5 w-3.5 text-slate-300" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-slate-300" />
          )}
        </button>

        {hudExpanded && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-[#0c101d]/92 px-3 py-2 text-[11px] shadow-2xl backdrop-blur-xl">
            {encoderInfo && (
              <span className="rounded-lg bg-white/8 px-2 py-1 font-mono text-[10px] text-sky-300">
                {encoderInfo}
              </span>
            )}
            {!vigemActive && (
              <span className="rounded-lg bg-amber-500/20 px-2 py-1 text-[10px] font-bold text-amber-200">
                ViGEmBus absent (souris active)
              </span>
            )}

            {(["1080p60", "720p60", "720p30"] as CloudPresetId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setPreset(id)}
                className={`rounded-lg px-2 py-1 font-bold ${
                  preset === id
                    ? "bg-indigo-600 text-white"
                    : "bg-white/8 text-slate-300 hover:bg-white/15"
                }`}
              >
                {PRESETS[id].label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setShowTouchPad((v) => !v)}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-bold ${
                showTouchPad ? "bg-emerald-600 text-white" : "bg-white/10 text-slate-200"
              }`}
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              Tactile
            </button>

            <button
              type="button"
              onClick={() => setRightClickMode((v) => !v)}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-bold ${
                rightClickMode ? "bg-amber-600 text-white" : "bg-white/10 text-slate-200"
              }`}
            >
              <MousePointer2 className="h-3.5 w-3.5" />
              {rightClickMode ? "Clic D" : "Clic G"}
            </button>

            <button
              type="button"
              onClick={() => sendQuickKey(0x1b)}
              className="rounded-lg bg-white/10 px-2.5 py-1 font-bold text-slate-200"
            >
              Échap
            </button>

            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="rounded-lg bg-white/10 p-1.5 text-slate-200"
            >
              {muted ? <VolumeX className="h-3.5 w-3.5 text-rose-300" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 font-bold text-white"
            >
              <X className="h-3.5 w-3.5" />
              Quitter
            </button>
          </div>
        )}
      </div>

      {/* Optional Transparent Virtual Touch Gamepad */}
      {showTouchPad && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-end justify-between p-5">
          {/* Left: LB + D-Pad */}
          <div className="pointer-events-auto flex flex-col items-start gap-3">
            <button
              type="button"
              {...bindTouchButton(XB_LB)}
              className="rounded-xl border border-white/20 bg-black/45 px-5 py-2 text-xs font-black text-white/90 active:bg-indigo-500/60"
            >
              LB
            </button>
            <div className="grid grid-cols-3 gap-1.5">
              <div />
              <button
                type="button"
                {...bindTouchButton(XB_UP)}
                className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 bg-black/45 text-sm font-black text-white active:bg-indigo-500/60"
              >
                ▲
              </button>
              <div />
              <button
                type="button"
                {...bindTouchButton(XB_LEFT)}
                className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 bg-black/45 text-sm font-black text-white active:bg-indigo-500/60"
              >
                ◀
              </button>
              <button
                type="button"
                {...bindTouchButton(XB_BACK)}
                className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/15 bg-black/35 text-[9px] font-bold text-slate-300 active:bg-indigo-500/60"
              >
                SEL
              </button>
              <button
                type="button"
                {...bindTouchButton(XB_RIGHT)}
                className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 bg-black/45 text-sm font-black text-white active:bg-indigo-500/60"
              >
                ▶
              </button>
              <div />
              <button
                type="button"
                {...bindTouchButton(XB_DOWN)}
                className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 bg-black/45 text-sm font-black text-white active:bg-indigo-500/60"
              >
                ▼
              </button>
              <div />
            </div>
          </div>

          {/* Right: RB + ABXY */}
          <div className="pointer-events-auto flex flex-col items-end gap-3">
            <div className="flex gap-2">
              <button
                type="button"
                {...bindTouchButton(XB_START)}
                className="rounded-xl border border-white/20 bg-black/45 px-3 py-2 text-[10px] font-black text-white/85 active:bg-indigo-500/60"
              >
                START
              </button>
              <button
                type="button"
                {...bindTouchButton(XB_RB)}
                className="rounded-xl border border-white/20 bg-black/45 px-5 py-2 text-xs font-black text-white/90 active:bg-indigo-500/60"
              >
                RB
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <div />
              <button
                type="button"
                {...bindTouchButton(XB_Y)}
                className="flex h-12 w-12 items-center justify-center rounded-full border border-amber-400/50 bg-amber-500/25 text-sm font-black text-amber-200 active:bg-amber-500/70"
              >
                Y
              </button>
              <div />
              <button
                type="button"
                {...bindTouchButton(XB_X)}
                className="flex h-12 w-12 items-center justify-center rounded-full border border-sky-400/50 bg-sky-500/25 text-sm font-black text-sky-200 active:bg-sky-500/70"
              >
                X
              </button>
              <div />
              <button
                type="button"
                {...bindTouchButton(XB_B)}
                className="flex h-12 w-12 items-center justify-center rounded-full border border-rose-400/50 bg-rose-500/25 text-sm font-black text-rose-200 active:bg-rose-500/70"
              >
                B
              </button>
              <div />
              <button
                type="button"
                {...bindTouchButton(XB_A)}
                className="flex h-12 w-12 items-center justify-center rounded-full border border-emerald-400/50 bg-emerald-500/25 text-sm font-black text-emerald-200 active:bg-emerald-500/70"
              >
                A
              </button>
              <div />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
