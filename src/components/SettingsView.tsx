import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  DownloadCloud,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  MessageSquarePlus,
  Palette,
  RotateCcw,
  Save,
  Sparkles,
} from "lucide-react";
import { api } from "../api";
import type { AppConfig, DetectedTools } from "../types";

interface SettingsViewProps {
  config: AppConfig;
  detectedTools: DetectedTools;
  appVersion: string;
  checkingUpdate: boolean;
  hasUpdateAvailable: boolean;
  onSaveConfig: (nextConfig: AppConfig) => Promise<void>;
  onCheckUpdates: (urlOverride?: string) => Promise<void>;
  onOpenFeedback: () => void;
}

const ACCENTS = [
  { id: "indigo", label: "Indigo", hex: "#6366f1" },
  { id: "violet", label: "Violet", hex: "#a855f7" },
  { id: "crimson", label: "Crimson", hex: "#f43f5e" },
  { id: "cyan", label: "Cyan", hex: "#06b6d4" },
  { id: "emerald", label: "Émeraude", hex: "#10b981" },
  { id: "amber", label: "Ambre", hex: "#f59e0b" },
];

const THEMES = [
  { id: "obsidian", label: "Bois sombre", swatch: "from-[#2d241f] to-[#0f0c0a]" },
  { id: "cyberpunk", label: "Néon Cyberpunk", swatch: "from-fuchsia-600 to-cyan-500" },
  { id: "crimson_gx", label: "Crimson GX", swatch: "from-rose-600 to-rose-950" },
  { id: "steel", label: "Acier brossé", swatch: "from-slate-400 to-slate-800" },
  { id: "minimal", label: "Minimaliste", swatch: "from-zinc-700 to-zinc-950" },
];

export function SettingsView({
  config,
  detectedTools,
  appVersion,
  checkingUpdate,
  hasUpdateAvailable,
  onSaveConfig,
  onCheckUpdates,
  onOpenFeedback,
}: SettingsViewProps) {
  const [browserId, setBrowserId] = useState(config.browserId || "opera_gx");
  const [theme, setTheme] = useState(config.theme || "obsidian");
  const [accentColor, setAccentColor] = useState(config.accentColor || "indigo");
  const [customBgPath, setCustomBgPath] = useState(config.customBgPath || "");
  const [bgBlur, setBgBlur] = useState(config.bgBlur ?? 6);
  const [bgDim, setBgDim] = useState(config.bgDim ?? 62);
  const [operaPath, setOperaPath] = useState(config.operaGxPath || "");
  const [vlcPath, setVlcPath] = useState(config.vlcPath || "");
  const [webhookUrl, setWebhookUrl] = useState(config.feedbackWebhookUrl || "");
  const [updateUrl, setUpdateUrl] = useState(config.updateManifestUrl || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setBrowserId(config.browserId || "opera_gx");
    setTheme(config.theme || "obsidian");
    setAccentColor(config.accentColor || "indigo");
    setCustomBgPath(config.customBgPath || "");
    setBgBlur(config.bgBlur ?? 6);
    setBgDim(config.bgDim ?? 62);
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
        theme,
        accentColor,
        customBgPath: customBgPath.trim() || null,
        bgBlur,
        bgDim,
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
    <form onSubmit={handleSave} className="mx-auto max-w-4xl space-y-6 pb-12">
      {/* 1. Visual Appearance & Custom Wallpaper */}
      <section className="rounded-2xl border border-white/10 bg-[#101420]/85 p-6 backdrop-blur-xl">
        <div className="mb-5 flex items-center gap-2.5">
          <Palette className="h-5 w-5 text-indigo-400" />
          <div>
            <h2 className="text-base font-bold text-white">Apparence &amp; Arrière-plan</h2>
            <p className="text-xs text-slate-400">
              Personnalise ton fond d&apos;écran, la couleur d&apos;accent et le style des étagères
              3D
            </p>
          </div>
        </div>

        <div className="space-y-6">
          {/* Custom Wallpaper Picker */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-200">
              Fond d&apos;écran personnalisé (image .jpg, .png, .webp)
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={customBgPath}
                onChange={(e) => setCustomBgPath(e.target.value)}
                placeholder="Aucun fond personnalisé (utilise l'ambiance du thème)"
                className="min-w-[220px] flex-1 rounded-xl border border-white/10 bg-[#090c14] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={async () => {
                  const picked = await api.pickImage();
                  if (picked) setCustomBgPath(picked);
                }}
                className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/15"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                Choisir une image
              </button>
              {customBgPath && (
                <button
                  type="button"
                  onClick={() => setCustomBgPath("")}
                  title="Retirer le fond personnalisé"
                  className="rounded-xl bg-white/5 px-3 py-2 text-xs text-slate-300 hover:bg-rose-600/30 hover:text-rose-200"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {customBgPath && (
              <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl border border-white/8 bg-black/30 p-4 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex justify-between text-xs text-slate-300">
                    <span>Flou de l&apos;arrière-plan</span>
                    <span className="font-bold text-white">{bgBlur}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    value={bgBlur}
                    onChange={(e) => setBgBlur(Number(e.target.value))}
                    className="w-full accent-indigo-500"
                  />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-xs text-slate-300">
                    <span>Assombrissement (lisibilité)</span>
                    <span className="font-bold text-white">{bgDim}%</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={90}
                    value={bgDim}
                    onChange={(e) => setBgDim(Number(e.target.value))}
                    className="w-full accent-indigo-500"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Accent Color */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-200">
              Couleur d&apos;accent
            </label>
            <div className="flex flex-wrap gap-2">
              {ACCENTS.map((a) => {
                const active = accentColor === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setAccentColor(a.id);
                      document.documentElement.dataset.accent = a.id;
                    }}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      active
                        ? "border-white/40 bg-white/15 text-white"
                        : "border-white/10 bg-[#090c14] text-slate-300 hover:bg-white/5"
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full shadow"
                      style={{ backgroundColor: a.hex }}
                    />
                    {a.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Shelf & Ambiance Theme */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-200">
              Ambiance &amp; Style d&apos;étagère 3D
            </label>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTheme(t.id);
                    document.documentElement.dataset.theme = t.id;
                  }}
                  className={`flex flex-col items-center gap-2 rounded-xl border p-3 text-xs font-semibold transition ${
                    theme === t.id
                      ? "border-white/40 bg-white/15 text-white"
                      : "border-white/10 bg-[#090c14] text-slate-300 hover:bg-white/5"
                  }`}
                >
                  <span className={`h-5 w-full rounded-md bg-gradient-to-r ${t.swatch}`} />
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Updates & Support (Moved cleanly here from top bar) */}
      <section className="rounded-2xl border border-white/10 bg-[#101420]/85 p-6 backdrop-blur-xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-base font-bold text-white">Mises à jour &amp; Feedback</h2>
              <p className="text-xs text-slate-400">
                Version actuelle : <strong className="text-white">v{appVersion}</strong>
                {hasUpdateAvailable ? " • Nouvelle version disponible !" : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={() => onCheckUpdates(updateUrl)}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-emerald-600/20 hover:bg-emerald-500 disabled:opacity-50"
            >
              {checkingUpdate ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <DownloadCloud className="h-3.5 w-3.5" />
              )}
              Rechercher une mise à jour
            </button>

            <button
              type="button"
              onClick={onOpenFeedback}
              className="flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/20 px-4 py-2 text-xs font-bold text-indigo-100 hover:bg-indigo-500/30"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Signaler un bug / Idée
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Source des mises à jour (GitHub Releases)
            </label>
            <input
              type="url"
              value={updateUrl}
              onChange={(e) => setUpdateUrl(e.target.value)}
              placeholder="https://api.github.com/repos/julesfrossard123-collab/monhub-launcher/releases/latest"
              className="w-full rounded-xl border border-white/10 bg-[#090c14] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Webhook Discord Feedback (optionnel)
            </label>
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="Laisser vide pour utiliser GitHub Issues"
              className="w-full rounded-xl border border-white/10 bg-[#090c14] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* 3. Browser & External Tools */}
      <section className="rounded-2xl border border-white/10 bg-[#101420]/85 p-6 backdrop-blur-xl">
        <h2 className="mb-4 text-base font-bold text-white">Navigateur &amp; Applications</h2>

        <div className="space-y-5">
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
                        ? "border-white/40 bg-white/15 text-white"
                        : "border-white/10 bg-[#090c14] text-slate-300 hover:bg-white/5"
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
                    ? "border-white/40 bg-white/15 text-white"
                    : "border-white/10 bg-[#090c14] text-slate-300 hover:bg-white/5"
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
                  Non détecté
                </span>
              ) : null}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={operaPath}
                onChange={(e) => setOperaPath(e.target.value)}
                placeholder={selectedDetected?.exePath || "C:\\Program Files\\...\\browser.exe"}
                className="flex-1 rounded-xl border border-white/10 bg-[#090c14] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={async () => {
                  const picked = await api.pickExecutable("Sélectionner le navigateur (.exe)");
                  if (picked) setOperaPath(picked);
                }}
                className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/15"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Parcourir
              </button>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-200">
                VLC Media Player (secours externe)
              </label>
              {detectedTools.vlcPath ? (
                <span className="flex items-center gap-1 text-[11px] text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Détecté
                </span>
              ) : null}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={vlcPath}
                onChange={(e) => setVlcPath(e.target.value)}
                placeholder={detectedTools.vlcPath || "C:\\Program Files\\VideoLAN\\VLC\\vlc.exe"}
                className="flex-1 rounded-xl border border-white/10 bg-[#090c14] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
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
            </div>
          </div>
        </div>
      </section>

      {/* Sticky Save Action */}
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-2 rounded-xl px-6 py-3 text-xs font-bold text-white shadow-xl transition hover:brightness-110 disabled:opacity-50"
          style={{
            background: "var(--accent)",
            boxShadow: "0 10px 28px var(--accent-glow)",
          }}
        >
          <Save className="h-4 w-4" />
          {saving ? "Enregistrement..." : "Enregistrer les paramètres"}
        </button>
      </div>
    </form>
  );
}
