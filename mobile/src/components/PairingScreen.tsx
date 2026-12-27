import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import {
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Loader2,
  QrCode,
  Sparkles,
  Wifi,
  X,
} from "lucide-react";
import { connectToPc, normalizeUrl, parseQrPairingPayload } from "../api/remoteClient";
import type { ConnectionState, PairingProfile } from "../types";

interface PairingScreenProps {
  existingProfile?: PairingProfile | null;
  onPaired: (profile: PairingProfile, conn: ConnectionState) => void;
  onCancel?: () => void;
}

export function PairingScreen({ existingProfile, onPaired, onCancel }: PairingScreenProps) {
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [pcName, setPcName] = useState(existingProfile?.pcName || "MonHub PC");
  const [lanUrl, setLanUrl] = useState(existingProfile?.lanUrl || "");
  const [tailscaleUrl, setTailscaleUrl] = useState(existingProfile?.tailscaleUrl || "");
  const [token, setToken] = useState(existingProfile?.token || "");
  const [testing, setTesting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  };

  const tryConnectProfile = async (profile: PairingProfile) => {
    stopCamera();
    setTesting(true);
    setStatusError(null);
    try {
      const conn = await connectToPc(profile);
      if (conn.route === "offline") {
        setStatusError(conn.error || "Connexion impossible au PC.");
        return;
      }
      onPaired(
        {
          ...profile,
          pcName: conn.pcName || profile.pcName,
        },
        conn
      );
    } finally {
      setTesting(false);
    }
  };

  // Live camera QR scanner using jsQR (works natively in Capacitor Android WebView & browsers!)
  useEffect(() => {
    if (!scanning) return;
    let cancelled = false;
    let rafId = 0;

    (async () => {
      try {
        setCameraError(null);
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          mediaStream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = mediaStream;
        const vid = videoRef.current;
        if (vid) {
          vid.srcObject = mediaStream;
          await vid.play();
        }

        const tick = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          if (v && c && v.readyState >= 2 && v.videoWidth > 0) {
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const ctx = c.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const imgData = ctx.getImageData(0, 0, c.width, c.height);
              const code = jsQR(imgData.data, imgData.width, imgData.height);
              if (code?.data) {
                const parsed = parseQrPairingPayload(code.data);
                if (parsed) {
                  tryConnectProfile(parsed);
                  return;
                }
              }
            }
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch (err) {
        if (!cancelled) {
          setCameraError(
            `Impossible d'ouvrir la caméra (${String(err)}). Tu peux coller le code d'appairage ci-dessous.`
          );
          setScanning(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [scanning]);

  const handleApplyPastedCode = () => {
    const parsed = parseQrPairingPayload(pasteText);
    if (!parsed) {
      setStatusError(
        "Code d'appairage invalide. Copie le code complet depuis Paramètres → Application Mobile sur MonHub PC."
      );
      return;
    }
    tryConnectProfile(parsed);
  };

  const handleManualConnect = (e: React.FormEvent) => {
    e.preventDefault();
    const normLan = normalizeUrl(lanUrl);
    const normTs = normalizeUrl(tailscaleUrl);
    if ((!normLan && !normTs) || token.trim().length < 16) {
      setStatusError("Renseigne au moins une adresse (Wi-Fi ou Tailscale) et le jeton secret.");
      return;
    }
    tryConnectProfile({
      pcName: pcName.trim() || "MonHub PC",
      lanUrl: normLan,
      tailscaleUrl: normTs,
      token: token.trim(),
      defaultQuality: existingProfile?.defaultQuality || "auto",
    });
  };

  return (
    <div className="safe-pt safe-pb flex h-full w-full flex-col overflow-y-auto px-5 py-6">
      <div className="mx-auto w-full max-w-md space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className="flex h-12 w-12 items-center justify-center rounded-2xl shadow-xl"
              style={{
                background: "linear-gradient(135deg, var(--accent), var(--accent-2))",
                boxShadow: "0 0 28px var(--accent-glow)",
              }}
            >
              <Sparkles className="h-6 w-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-black text-white">MonHub Mobile</h1>
              <p className="text-xs text-slate-400">Connexion sécurisée à ton PC</p>
            </div>
          </div>

          {onCancel && (
            <button
              type="button"
              data-focusable="true"
              onClick={() => {
                stopCamera();
                onCancel();
              }}
              className="rounded-xl border border-white/10 bg-white/5 p-2.5 text-slate-300"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Step Guide */}
        <div className="rounded-2xl border border-white/10 bg-[#101420]/85 p-4 text-xs text-slate-300 space-y-1.5">
          <p className="font-bold text-white">Comment connecter ton téléphone en 10 secondes :</p>
          <p>1. Ouvre <strong>MonHub Launcher</strong> sur ton PC → <strong>Paramètres</strong>.</p>
          <p>2. Active <strong>Application Mobile Android</strong>.</p>
          <p>3. Scanne le QR code (fonctionne en Wi-Fi local ET en 4G/5G via Tailscale).</p>
        </div>

        {/* Camera QR Scanner Viewfinder */}
        {scanning ? (
          <div className="relative overflow-hidden rounded-3xl border-2 border-indigo-400/60 bg-black shadow-2xl">
            <video ref={videoRef} playsInline muted className="aspect-square w-full object-cover" />
            <canvas ref={canvasRef} className="hidden" />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-52 w-52 rounded-3xl border-2 border-white/80 shadow-[0_0_0_999px_rgba(0,0,0,0.45)]" />
            </div>
            <button
              type="button"
              onClick={stopCamera}
              className="absolute right-3 top-3 rounded-xl bg-black/75 px-3 py-2 text-xs font-bold text-white backdrop-blur"
            >
              Fermer caméra
            </button>
          </div>
        ) : (
          <button
            type="button"
            data-focusable="true"
            disabled={testing}
            onClick={() => setScanning(true)}
            className="flex w-full items-center justify-center gap-3 rounded-2xl bg-indigo-600 px-5 py-4 text-sm font-black text-white shadow-xl shadow-indigo-600/30 transition active:scale-[0.98] disabled:opacity-50"
          >
            {testing ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Camera className="h-5 w-5" />
            )}
            {testing ? "Connexion au PC en cours..." : "Scanner le QR code de MonHub PC"}
          </button>
        )}

        {cameraError && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/50 p-3 text-xs text-amber-200">
            {cameraError}
          </div>
        )}

        {statusError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 p-3.5 text-xs font-medium text-rose-200">
            {statusError}
          </div>
        )}

        {/* Paste Pairing Code */}
        <div className="rounded-2xl border border-white/10 bg-[#101420]/85 p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
            <ClipboardPaste className="h-4 w-4 text-indigo-400" />
            Ou coller le code d&apos;appairage
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder='{"v":1,"lanUrl":"http://192.168..."}'
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#080b12] px-3 py-2.5 font-mono text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              data-focusable="true"
              disabled={testing || !pasteText.trim()}
              onClick={handleApplyPastedCode}
              className="rounded-xl bg-white/12 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-40"
            >
              Connecter
            </button>
          </div>
        </div>

        {/* Manual IP / Tailscale Setup */}
        <div className="rounded-2xl border border-white/10 bg-[#101420]/85 p-4">
          <button
            type="button"
            onClick={() => setManualOpen((o) => !o)}
            className="flex w-full items-center justify-between text-xs font-bold text-slate-300"
          >
            <span className="flex items-center gap-2">
              <Wifi className="h-4 w-4 text-sky-400" />
              Configuration manuelle (IP / Tailscale)
            </span>
            <span className="text-indigo-300">{manualOpen ? "Masquer" : "Afficher"}</span>
          </button>

          {manualOpen && (
            <form onSubmit={handleManualConnect} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                  Nom du PC
                </label>
                <input
                  type="text"
                  value={pcName}
                  onChange={(e) => setPcName(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#080b12] px-3 py-2.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                  Adresse Wi-Fi locale (ex: http://192.168.1.42:38420)
                </label>
                <input
                  type="url"
                  value={lanUrl}
                  onChange={(e) => setLanUrl(e.target.value)}
                  placeholder="http://192.168.1.42:38420"
                  className="w-full rounded-xl border border-white/10 bg-[#080b12] px-3 py-2.5 font-mono text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                  Adresse Tailscale 4G/5G (ex: http://100.x.y.z:38420)
                </label>
                <input
                  type="url"
                  value={tailscaleUrl}
                  onChange={(e) => setTailscaleUrl(e.target.value)}
                  placeholder="http://100.x.y.z:38420"
                  className="w-full rounded-xl border border-white/10 bg-[#080b12] px-3 py-2.5 font-mono text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                  Jeton secret (affiché dans MonHub PC)
                </label>
                <input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="64 caractères hexadécimaux"
                  className="w-full rounded-xl border border-white/10 bg-[#080b12] px-3 py-2.5 font-mono text-xs text-white"
                />
              </div>
              <button
                type="submit"
                disabled={testing}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-xs font-bold text-white disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                Tester et enregistrer
              </button>
            </form>
          )}
        </div>

        <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-slate-500">
          <QrCode className="h-3.5 w-3.5" />
          Chiffré de bout en bout via Tailscale • Aucun serveur cloud tiers
        </p>
      </div>
    </div>
  );
}
