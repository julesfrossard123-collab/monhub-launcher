import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Gamepad2,
  Globe,
  Loader2,
  Play,
  QrCode,
  RefreshCw,
  Shield,
  Smartphone,
  Wifi,
} from "lucide-react";
import { api } from "../api";
import type { CloudGamingStatus, RemotePairingInfo } from "../types";

interface MobileCompanionSectionProps {
  onNotify: (message: string, isError?: boolean) => void;
}

export function MobileCompanionSection({ onNotify }: MobileCompanionSectionProps) {
  const [info, setInfo] = useState<RemotePairingInfo | null>(null);
  const [cloudStatus, setCloudStatus] = useState<CloudGamingStatus | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const loadInfo = useCallback(async () => {
    setLoading(true);
    try {
      const [data, cloud] = await Promise.all([
        api.getRemotePairingInfo(),
        api.getCloudGamingStatus().catch(() => null),
      ]);
      setInfo(data);
      setCloudStatus(cloud);
    } catch (err) {
      onNotify(`Erreur serveur mobile : ${String(err)}`, true);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  const handleInstallSunshine = async () => {
    if (cloudBusy) return;
    setCloudBusy(true);
    try {
      const msg = await api.installSunshineHost();
      onNotify(msg);
    } catch (err) {
      onNotify(String(err), true);
    } finally {
      setCloudBusy(false);
    }
  };

  const handleStartSunshine = async () => {
    if (cloudBusy) return;
    setCloudBusy(true);
    try {
      const next = await api.startCloudGamingHost();
      setCloudStatus(next);
      onNotify(
        next.running
          ? `${next.provider === "apollo" ? "Apollo" : "Sunshine"} démarré et prêt pour Moonlight !`
          : "Démarrage demandé — clique sur Actualiser dans quelques secondes."
      );
    } catch (err) {
      onNotify(String(err), true);
    } finally {
      setCloudBusy(false);
    }
  };

  const handleOpenSunshineUi = async () => {
    try {
      await api.openSunshineWebUi();
    } catch (err) {
      onNotify(String(err), true);
    }
  };

  useEffect(() => {
    loadInfo();
  }, [loadInfo]);

  useEffect(() => {
    if (!info?.qrPayload) {
      setQrDataUrl("");
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(info.qrPayload, {
      width: 220,
      margin: 2,
      color: { dark: "#090c14", light: "#ffffff" },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [info?.qrPayload]);

  const updateSettings = async (patch: {
    enabled?: boolean;
    port?: number;
    minimizeToTray?: boolean;
    autoStartWindows?: boolean;
  }) => {
    if (!info || busy) return;
    setBusy(true);
    try {
      const next = await api.setRemoteServerSettings(
        patch.enabled ?? info.enabled,
        patch.port ?? info.port,
        patch.minimizeToTray ?? info.minimizeToTray,
        patch.autoStartWindows ?? info.autoStartWindows
      );
      setInfo(next);
      if (patch.enabled !== undefined) {
        onNotify(
          next.enabled
            ? `Serveur mobile démarré sur le port ${next.port} !`
            : "Serveur mobile arrêté."
        );
      } else if (patch.autoStartWindows !== undefined) {
        onNotify(
          next.autoStartWindows
            ? "MonHub démarrera discrètement avec Windows."
            : "Démarrage automatique avec Windows désactivé."
        );
      }
    } catch (err) {
      onNotify(String(err), true);
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerateToken = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await api.regenerateRemoteToken();
      setInfo(next);
      onNotify("Nouveau jeton généré — rescanner le QR code sur ton téléphone.");
    } catch (err) {
      onNotify(String(err), true);
    } finally {
      setBusy(false);
    }
  };

  const handleConfigureFirewall = async () => {
    if (!info || busy) return;
    setBusy(true);
    try {
      const msg = await api.configureRemoteFirewall(info.port);
      onNotify(msg);
    } catch (err) {
      onNotify(String(err), true);
    } finally {
      setBusy(false);
    }
  };

  const copyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      onNotify(`${label} copié !`);
      window.setTimeout(() => setCopiedField((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      onNotify("Impossible d'accéder au presse-papiers.", true);
    }
  };

  return (
    <section className="rounded-2xl border border-white/10 bg-[#101420]/85 p-6 backdrop-blur-xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/30">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white">
                Application Mobile Android &amp; Streaming Distant
              </h2>
              {info && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    info.running
                      ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/35"
                      : "bg-slate-700/60 text-slate-300"
                  }`}
                >
                  {info.running ? `En ligne :${info.port}` : "Arrêté"}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Streame tes films, clips et vidéos sur ton téléphone en Wi-Fi ou 4G/5G via Tailscale
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading || busy}
            onClick={loadInfo}
            title="Actualiser les adresses Wi-Fi / Tailscale"
            className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>

          {info && (
            <button
              type="button"
              disabled={busy}
              onClick={() => updateSettings({ enabled: !info.enabled })}
              className={`relative h-7 w-12 rounded-full transition-colors disabled:opacity-50 ${
                info.enabled ? "bg-indigo-600" : "bg-white/15"
              }`}
              title={info.enabled ? "Désactiver le serveur mobile" : "Activer le serveur mobile"}
            >
              <span
                className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  info.enabled ? "left-6" : "left-1"
                }`}
              />
            </button>
          )}
        </div>
      </div>

      {loading && !info ? (
        <div className="flex items-center gap-2 py-6 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
          Détection du réseau Wi-Fi, Tailscale et FFmpeg...
        </div>
      ) : info ? (
        <div className="space-y-5">
          {/* Tray & Autostart toggles */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-black/25 px-4 py-3">
              <div>
                <div className="text-xs font-bold text-white">
                  Réduire dans la barre des tâches (X)
                </div>
                <div className="text-[11px] text-slate-400">
                  Fermer la fenêtre garde le serveur actif près de l&apos;horloge
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => updateSettings({ minimizeToTray: !info.minimizeToTray })}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                  info.minimizeToTray ? "bg-indigo-600" : "bg-white/15"
                }`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    info.minimizeToTray ? "left-5" : "left-0.5"
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-black/25 px-4 py-3">
              <div>
                <div className="text-xs font-bold text-white">Démarrer avec Windows</div>
                <div className="text-[11px] text-slate-400">
                  Lance MonHub discrètement au démarrage du PC
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => updateSettings({ autoStartWindows: !info.autoStartWindows })}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                  info.autoStartWindows ? "bg-indigo-600" : "bg-white/15"
                }`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    info.autoStartWindows ? "left-5" : "left-0.5"
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Pairing QR + Live Endpoints */}
          {info.enabled ? (
            <div className="grid grid-cols-1 gap-5 rounded-2xl border border-indigo-500/20 bg-black/30 p-5 md:grid-cols-[200px_1fr]">
              {/* QR Code Card */}
              <div className="flex flex-col items-center justify-center">
                <div className="overflow-hidden rounded-2xl border-4 border-white bg-white p-1.5 shadow-xl">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="QR Code d'appairage MonHub Mobile"
                      className="h-44 w-44"
                    />
                  ) : (
                    <div className="flex h-44 w-44 items-center justify-center text-slate-500">
                      <QrCode className="h-10 w-10" />
                    </div>
                  )}
                </div>
                <span className="mt-2 text-center text-[10px] font-semibold text-slate-400">
                  Scanne dans MonHub Mobile
                </span>
              </div>

              {/* Network Endpoints & Actions */}
              <div className="flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  {/* LAN Wi-Fi */}
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-[#0b0e18] px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Wifi className="h-4 w-4 shrink-0 text-sky-400" />
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Wi-Fi Local (Direct Play 100 % qualité)
                        </div>
                        <div className="truncate font-mono text-xs text-white">
                          {info.lanUrl || "IP locale non détectée"}
                        </div>
                      </div>
                    </div>
                    {info.lanUrl && (
                      <button
                        type="button"
                        onClick={() => copyText("lan", info.lanUrl!, "Adresse Wi-Fi locale")}
                        className="rounded-lg bg-white/8 p-1.5 text-slate-300 hover:bg-white/15 hover:text-white"
                      >
                        {copiedField === "lan" ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>

                  {/* Tailscale 4G/5G */}
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-[#0b0e18] px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Globe
                        className={`h-4 w-4 shrink-0 ${
                          info.tailscaleConnected ? "text-emerald-400" : "text-amber-400"
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Tailscale (4G / 5G / Wi-Fi externe)
                        </div>
                        <div className="truncate font-mono text-xs text-white">
                          {info.tailscaleUrl || "Tailscale non connecté sur ce PC"}
                        </div>
                      </div>
                    </div>
                    {info.tailscaleUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          copyText("ts", info.tailscaleUrl!, "Adresse Tailscale")
                        }
                        className="rounded-lg bg-white/8 p-1.5 text-slate-300 hover:bg-white/15 hover:text-white"
                      >
                        {copiedField === "ts" ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>

                  {/* Encoder & FFmpeg Info */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                    <span className="rounded-lg bg-white/5 px-2.5 py-1">
                      PC : <strong className="text-white">{info.pcName}</strong>
                    </span>
                    <span className="rounded-lg bg-white/5 px-2.5 py-1">
                      Transcodage HLS :{" "}
                      <strong
                        className={info.ffmpegAvailable ? "text-emerald-300" : "text-rose-300"}
                      >
                        {info.ffmpegAvailable ? `FFmpeg (${info.hwEncoder})` : "FFmpeg absent"}
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleConfigureFirewall}
                    className="flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    <Shield className="h-3.5 w-3.5" />
                    Autoriser dans le Pare-feu Windows
                  </button>

                  <button
                    type="button"
                    onClick={() => copyText("qr", info.qrPayload, "Code d'appairage complet")}
                    className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/8 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/15"
                  >
                    {copiedField === "qr" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copier le code d&apos;appairage
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRegenerateToken}
                    className="flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Nouveau QR / Révoquer
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-white/10 bg-black/20 p-4 text-xs text-slate-400">
              Active le bouton en haut à droite pour démarrer le serveur compagnon sécurisé et
              afficher le QR code d&apos;appairage Android.
            </div>
          )}

          {/* Cloud Gaming Host Card (Sunshine / Apollo + Moonlight) */}
          <div className="rounded-2xl border border-indigo-500/25 bg-gradient-to-br from-indigo-950/35 via-[#0d1220] to-[#0b0e18] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/35">
                  <Cloud className="h-4.5 w-4.5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-white">
                      Cloud Gaming Personnel (Sunshine / Apollo ↔ Moonlight)
                    </h3>
                    {cloudStatus && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          cloudStatus.running
                            ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/35"
                            : cloudStatus.installed
                              ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/35"
                              : "bg-slate-700/70 text-slate-300"
                        }`}
                      >
                        {cloudStatus.running
                          ? `${cloudStatus.provider === "apollo" ? "Apollo" : "Sunshine"} actif`
                          : cloudStatus.installed
                            ? `${cloudStatus.provider === "apollo" ? "Apollo" : "Sunshine"} arrêté`
                            : "Non installé"}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Streame tes jeux PC en 60 FPS faible latence sur ton téléphone avec ta manette
                    Bluetooth via Moonlight
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {cloudStatus && !cloudStatus.installed && (
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={handleInstallSunshine}
                    className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-indigo-600/25 hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {cloudBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    Installer Sunshine (1 clic)
                  </button>
                )}

                {cloudStatus && cloudStatus.installed && !cloudStatus.running && (
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={handleStartSunshine}
                    className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    {cloudBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    Démarrer {cloudStatus.provider === "apollo" ? "Apollo" : "Sunshine"}
                  </button>
                )}

                {cloudStatus && cloudStatus.running && (
                  <button
                    type="button"
                    onClick={handleOpenSunshineUi}
                    className="flex items-center gap-1.5 rounded-xl border border-indigo-400/35 bg-indigo-500/15 px-3.5 py-2 text-xs font-bold text-indigo-200 hover:bg-indigo-500/25"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Ouvrir l&apos;interface PIN (47990)
                  </button>
                )}
              </div>
            </div>

            {cloudStatus && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                <span className="flex items-center gap-1.5 rounded-lg bg-black/30 px-2.5 py-1">
                  <Gamepad2 className="h-3.5 w-3.5 text-indigo-300" />
                  Manette virtuelle (ViGEmBus) :{" "}
                  <strong
                    className={cloudStatus.vigemInstalled ? "text-emerald-300" : "text-amber-300"}
                  >
                    {cloudStatus.vigemInstalled ? "Installée" : "Sera installée avec Sunshine"}
                  </strong>
                </span>
                {cloudStatus.lanIp && (
                  <button
                    type="button"
                    onClick={() => copyText("cloud-lan", cloudStatus.lanIp!, "IP hôte Wi-Fi")}
                    className="flex items-center gap-1.5 rounded-lg bg-black/30 px-2.5 py-1 hover:bg-white/10"
                  >
                    <span>
                      Hôte Moonlight Wi-Fi :{" "}
                      <strong className="font-mono text-sky-300">{cloudStatus.lanIp}</strong>
                    </span>
                    {copiedField === "cloud-lan" ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3 text-slate-400" />
                    )}
                  </button>
                )}
                {cloudStatus.tailscaleIp && (
                  <button
                    type="button"
                    onClick={() =>
                      copyText("cloud-ts", cloudStatus.tailscaleIp!, "IP hôte Tailscale")
                    }
                    className="flex items-center gap-1.5 rounded-lg bg-black/30 px-2.5 py-1 hover:bg-white/10"
                  >
                    <span>
                      Hôte 4G/5G (Tailscale) :{" "}
                      <strong className="font-mono text-emerald-300">
                        {cloudStatus.tailscaleIp}
                      </strong>
                    </span>
                    {copiedField === "cloud-ts" ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3 text-slate-400" />
                    )}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
