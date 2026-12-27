import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Download,
  Globe,
  HardDrive,
  Loader2,
  LogOut,
  QrCode,
  RefreshCw,
  Wifi,
  WifiOff,
} from "lucide-react";
import type { RemoteApiClient } from "../api/remoteClient";
import {
  checkMobileAppUpdate,
  getInstalledAppVersion,
  type MobileUpdateInfo,
} from "../plugins/appUpdater";
import type { ConnectionState, PairingProfile, PcStatusResponse, StreamQuality } from "../types";

interface PcStatusTabProps {
  profile: PairingProfile;
  connection: ConnectionState;
  client: RemoteApiClient | null;
  reconnecting: boolean;
  onReconnect: () => void;
  onUpdateDefaultQuality: (q: StreamQuality) => void;
  onOpenRepair: () => void;
  onDisconnect: () => void;
  onUpdateAvailable?: (info: MobileUpdateInfo) => void;
}

export function PcStatusTab({
  profile,
  connection,
  client,
  reconnecting,
  onReconnect,
  onUpdateDefaultQuality,
  onOpenRepair,
  onDisconnect,
  onUpdateAvailable,
}: PcStatusTabProps) {
  const [status, setStatus] = useState<PcStatusResponse | null>(null);
  const [appVersion, setAppVersion] = useState<string>("...");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateCheckMsg, setUpdateCheckMsg] = useState<string | null>(null);

  useEffect(() => {
    getInstalledAppVersion()
      .then((v) => setAppVersion(v.versionName))
      .catch(() => setAppVersion("0.4.0"));
  }, []);

  const handleCheckUpdate = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    setUpdateCheckMsg(null);
    try {
      const info = await checkMobileAppUpdate();
      if (info.hasUpdate) {
        setUpdateCheckMsg(`Nouvelle version v${info.latestVersion} disponible !`);
        onUpdateAvailable?.(info);
      } else {
        setUpdateCheckMsg(`Ton application est à jour (v${info.currentVersion}).`);
      }
    } catch (err) {
      setUpdateCheckMsg(
        `Erreur vérification : ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setCheckingUpdate(false);
    }
  };

  useEffect(() => {
    if (!client) {
      setStatus(null);
      return;
    }
    let cancelled = false;
    client
      .getStatus()
      .then((res) => {
        if (!cancelled) setStatus(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [client, connection.route]);

  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-8">
      {/* Connection Card */}
      <section className="rounded-2xl border border-white/10 bg-[#101422]/90 p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-2xl ${
                connection.route === "lan"
                  ? "bg-sky-500/20 text-sky-300"
                  : connection.route === "tailscale"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-rose-500/20 text-rose-300"
              }`}
            >
              {connection.route === "lan" ? (
                <Wifi className="h-5 w-5" />
              ) : connection.route === "tailscale" ? (
                <Globe className="h-5 w-5" />
              ) : (
                <WifiOff className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-black text-white">{connection.pcName}</h2>
              <p className="text-xs text-slate-400">
                {connection.route === "lan"
                  ? `Connecté en Wi-Fi Local (${connection.latencyMs} ms)`
                  : connection.route === "tailscale"
                    ? `Connecté via Tailscale 4G/5G (${connection.latencyMs} ms)`
                    : "PC hors ligne ou injoignable"}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-focusable="true"
            disabled={reconnecting}
            onClick={onReconnect}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-bold text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${reconnecting ? "animate-spin" : ""}`} />
            Reconnecter
          </button>
        </div>

        {connection.error && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-950/50 p-3 text-xs text-rose-200">
            {connection.error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
          <div className="rounded-xl border border-white/8 bg-[#090c14] p-3">
            <div className="text-[10px] font-bold uppercase text-slate-500">Wi-Fi Local</div>
            <div className="mt-0.5 truncate font-mono text-slate-200">
              {profile.lanUrl || "Non configuré"}
            </div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#090c14] p-3">
            <div className="text-[10px] font-bold uppercase text-slate-500">Tailscale 4G/5G</div>
            <div className="mt-0.5 truncate font-mono text-slate-200">
              {profile.tailscaleUrl || "Non configuré"}
            </div>
          </div>
        </div>
      </section>

      {/* Default Streaming Quality */}
      <section className="rounded-2xl border border-white/10 bg-[#101422]/90 p-5 space-y-3">
        <div>
          <h3 className="text-sm font-extrabold text-white">Qualité de streaming par défaut</h3>
          <p className="text-xs text-slate-400">
            En mode Auto : 100 % qualité originale en Wi-Fi, adaptatif en 4G/5G.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {(["auto", "original", "1080p", "720p", "480p"] as const).map((q) => (
            <button
              key={q}
              type="button"
              data-focusable="true"
              onClick={() => onUpdateDefaultQuality(q)}
              className={`min-h-[42px] rounded-xl border text-xs font-bold uppercase transition ${
                profile.defaultQuality === q
                  ? "border-indigo-400/70 bg-indigo-600/25 text-white"
                  : "border-white/10 bg-[#090c14] text-slate-400"
              }`}
            >
              {q}
            </button>
          ))}
        </div>
      </section>

      {/* PC Drives & Transcoder Status */}
      {status && (
        <section className="rounded-2xl border border-white/10 bg-[#101422]/90 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-white">Disques &amp; Encodeur PC</h3>
            <span className="flex items-center gap-1.5 rounded-lg bg-white/8 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
              <Cpu className="h-3.5 w-3.5" />
              {status.hwEncoder}
            </span>
          </div>

          <div className="space-y-3">
            {status.drives.map((d) => (
              <div key={d.drive} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-bold text-white">
                    <HardDrive className="h-3.5 w-3.5 text-indigo-400" />
                    Disque {d.drive}
                  </span>
                  <span className="text-slate-400">
                    {d.freeGb} Go libres / {d.totalGb} Go
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full ${
                      d.usedPercent > 88 ? "bg-rose-500" : "bg-indigo-500"
                    }`}
                    style={{ width: `${Math.min(100, d.usedPercent)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
            <div className="rounded-xl bg-[#090c14] p-2.5">
              <div className="text-base font-black text-white">{status.counts.movie}</div>
              <div className="text-[10px] text-slate-400">Films</div>
            </div>
            <div className="rounded-xl bg-[#090c14] p-2.5">
              <div className="text-base font-black text-white">{status.counts.capture}</div>
              <div className="text-[10px] text-slate-400">Captures</div>
            </div>
            <div className="rounded-xl bg-[#090c14] p-2.5">
              <div className="text-base font-black text-white">{status.counts.other}</div>
              <div className="text-[10px] text-slate-400">Autres</div>
            </div>
          </div>
        </section>
      )}

      {/* Mobile App Auto-Update Card */}
      <section className="rounded-2xl border border-white/10 bg-[#101422]/90 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-white">
              Mises à jour MonHub Mobile
            </h3>
            <p className="text-xs text-slate-400">
              Version installée : <strong className="text-indigo-300">v{appVersion}</strong> •
              Téléchargement et installation directs depuis GitHub
            </p>
          </div>
          <button
            type="button"
            data-focusable="true"
            disabled={checkingUpdate}
            onClick={handleCheckUpdate}
            className="flex items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/20 px-3.5 py-2.5 text-xs font-bold text-indigo-100 active:scale-95 disabled:opacity-50"
          >
            {checkingUpdate ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Vérifier les mises à jour
          </button>
        </div>
        {updateCheckMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-white/8 bg-[#090c14] px-3 py-2 text-xs text-slate-200">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>{updateCheckMsg}</span>
          </div>
        )}
      </section>

      {/* Re-Pair & Disconnect */}
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          data-focusable="true"
          onClick={onOpenRepair}
          className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-white/12 bg-white/6 py-3.5 text-xs font-bold text-white"
        >
          <QrCode className="h-4 w-4 text-indigo-300" />
          Rescanner un QR code
        </button>
        <button
          type="button"
          data-focusable="true"
          onClick={onDisconnect}
          className="flex items-center justify-center gap-2 rounded-2xl border border-rose-500/35 bg-rose-500/15 px-5 py-3.5 text-xs font-bold text-rose-200"
        >
          <LogOut className="h-4 w-4" />
          Oublier ce PC
        </button>
      </div>
    </div>
  );
}
