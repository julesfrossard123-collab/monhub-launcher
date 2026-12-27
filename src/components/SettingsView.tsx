import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  DownloadCloud,
  FolderOpen,
  Loader2,
  RotateCcw,
  Save,
} from "lucide-react";
import { api } from "../api";
import type { AppConfig, DetectedTools } from "../types";

interface SettingsViewProps {
  config: AppConfig;
  detectedTools: DetectedTools;
  appVersion: string;
  checkingUpdate: boolean;
  onSaveConfig: (nextConfig: AppConfig) => Promise<void>;
  onCheckUpdates: (urlOverride?: string) => Promise<void>;
}

export function SettingsView({
  config,
  detectedTools,
  appVersion,
  checkingUpdate,
  onSaveConfig,
  onCheckUpdates,
}: SettingsViewProps) {
  const [browserId, setBrowserId] = useState(config.browserId || "opera_gx");
  const [operaPath, setOperaPath] = useState(config.operaGxPath || "");
  const [vlcPath, setVlcPath] = useState(config.vlcPath || "");
  const [webhookUrl, setWebhookUrl] = useState(config.feedbackWebhookUrl || "");
  const [updateUrl, setUpdateUrl] = useState(config.updateManifestUrl || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setBrowserId(config.browserId || "opera_gx");
    setOperaPath(config.operaGxPath || "");
    setVlcPath(config.vlcPath || "");
    setWebhookUrl(config.feedbackWebhookUrl || "");
    setUpdateUrl(config.updateManifestUrl || "");
  }, [config]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveConfig({
        ...config,
        browserId,
        operaGxPath: operaPath.trim() || null,
        vlcPath: vlcPath.trim() || null,
        feedbackWebhookUrl: webhookUrl.trim() || null,
        updateManifestUrl: updateUrl.trim() || null,
      });
    } finally {
      setSaving(false);
    }
  };

  const selectedDetected = (detectedTools.browsers || []).find((b) => b.id === browserId);

  return (
    <div className="max-w-2xl space-y-6 pb-8">
      <div className="rounded-2xl border border-white/8 bg-[#121622] p-6">
        <h2 className="text-base font-bold text-white">Chemins des applications</h2>
        <p className="mt-1 text-xs text-slate-400">
          Laisse vide pour utiliser la détection automatique Windows, ou définis manuellement
          l&apos;exécutable.
        </p>

        <form onSubmit={handleSave} className="mt-6 space-y-5">
          {/* Browser Choice */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-200">
              Navigateur Internet préféré
            </label>
            <div className="mb-3 flex flex-wrap gap-2">
              {(detectedTools.browsers || []).map((b) => {
                const active = browserId === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setBrowserId(b.id);
                      setOperaPath("");
                    }}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      active
                        ? "border-indigo-400 bg-indigo-600/25 text-white"
                        : "border-white/10 bg-[#0a0d14] text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        b.installed ? "bg-emerald-400" : "bg-slate-600"
                      }`}
                    />
                    {b.name}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setBrowserId("custom")}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  browserId === "custom"
                    ? "border-indigo-400 bg-indigo-600/25 text-white"
                    : "border-white/10 bg-[#0a0d14] text-slate-300 hover:bg-white/10"
                }`}
              >
                Autre (.exe)
              </button>
            </div>

            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-[11px] font-medium text-slate-400">
                Chemin personnalisé du navigateur (optionnel)
              </label>
              {selectedDetected?.exePath ? (
                <span className="flex items-center gap-1 text-[11px] text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Détecté automatiquement
                </span>
              ) : browserId !== "custom" ? (
                <span className="flex items-center gap-1 text-[11px] text-amber-400">
                  <AlertCircle className="h-3.5 w-3.5" />
                  Non détecté — indique le .exe ci-dessous
                </span>
              ) : null}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={operaPath}
                onChange={(e) => setOperaPath(e.target.value)}
                placeholder={
                  selectedDetected?.exePath || "C:\\Program Files\\...\\browser.exe"
                }
                className="flex-1 rounded-xl border border-white/10 bg-[#0a0d14] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={async () => {
                  const picked = await api.pickExecutable("Sélectionner l'exécutable du navigateur");
                  if (picked) setOperaPath(picked);
                }}
                className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/15"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Parcourir
              </button>
              {operaPath && (
                <button
                  type="button"
                  onClick={() => setOperaPath("")}
                  title="Revenir à la détection auto"
                  className="rounded-xl bg-white/5 px-2.5 py-2 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* VLC */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-200">
                VLC Media Player (vlc.exe)
              </label>
              {detectedTools.vlcPath ? (
                <span className="flex items-center gap-1 text-[11px] text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Détecté automatiquement
                </span>
              ) : (
                <span className="flex items-center gap-1 text-[11px] text-amber-400">
                  <AlertCircle className="h-3.5 w-3.5" />
                  Non détecté automatiquement
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={vlcPath}
                onChange={(e) => setVlcPath(e.target.value)}
                placeholder={detectedTools.vlcPath || "C:\\Program Files\\VideoLAN\\VLC\\vlc.exe"}
                className="flex-1 rounded-xl border border-white/10 bg-[#0a0d14] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={async () => {
                  const picked = await api.pickExecutable("Sélectionner vlc.exe");
                  if (picked) setVlcPath(picked);
                }}
                className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/15"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Parcourir
              </button>
              {vlcPath && (
                <button
                  type="button"
                  onClick={() => setVlcPath("")}
                  title="Revenir à la détection auto"
                  className="rounded-xl bg-white/5 px-2.5 py-2 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Discord Feedback Webhook */}
          <div className="border-t border-white/8 pt-5">
            <label className="mb-1.5 block text-xs font-semibold text-slate-200">
              Webhook Discord pour les Feedbacks / Bugs (optionnel)
            </label>
            <p className="mb-2 text-[11px] text-slate-400">
              Colle l&apos;URL d&apos;un Webhook Discord pour recevoir directement les retours et
              rapports de bugs de tes collègues dans ton salon.
            </p>
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://discord.com/api/webhooks/..."
              className="w-full rounded-xl border border-white/10 bg-[#0a0d14] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {/* Updates Configuration */}
          <div className="border-t border-white/8 pt-5">
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-200">
                Mises à jour automatiques (GitHub Releases ou latest.json)
              </label>
              <span className="rounded-md bg-white/8 px-2 py-0.5 text-[11px] font-bold text-indigo-300">
                Version actuelle : v{appVersion}
              </span>
            </div>
            <p className="mb-2 text-[11px] text-slate-400">
              Indique l&apos;URL de l&apos;API GitHub Releases
              (ex: https://api.github.com/repos/ton-pseudo/monhublauncher/releases/latest) ou un
              fichier latest.json.
            </p>
            <div className="flex gap-2">
              <input
                type="url"
                value={updateUrl}
                onChange={(e) => setUpdateUrl(e.target.value)}
                placeholder="https://api.github.com/repos/julesfrossard123-collab/monhub-launcher/releases/latest"
                className="flex-1 rounded-xl border border-white/10 bg-[#0a0d14] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={() => onCheckUpdates(updateUrl)}
                className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
              >
                {checkingUpdate ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <DownloadCloud className="h-3.5 w-3.5" />
                )}
                Rechercher une mise à jour
              </button>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? "Enregistrement..." : "Enregistrer les paramètres"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
