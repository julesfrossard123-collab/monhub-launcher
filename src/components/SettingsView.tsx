import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  DownloadCloud,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  Gamepad2,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Loader2,
  Lock,
  MessageSquarePlus,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Share2,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Wand2,
} from "lucide-react";
import { api } from "../api";
import { getBrowserMeta } from "../browsers";
import { AudioSettingsSection } from "./AudioSettingsSection";
import { MobileCompanionSection } from "./MobileCompanionSection";
import {
  BUILTIN_THEMES,
  DEFAULT_APPEARANCE,
  NAV_TAB_IDS,
  QUICK_ACCENTS,
  SHELF_MATERIALS,
  exportAppearanceShareCode,
  isValidHex,
  isVideoMediaPath,
  parseAppearanceShareCode,
} from "../themeEngine";
import type {
  ActiveTab,
  AmbientBgEffect,
  AppConfig,
  AppearanceConfig,
  BoxSizePreset,
  DetectedTools,
  SavedAppearancePreset,
  ShelfLedMode,
  UiFontPreset,
  UiRadiusPreset,
} from "../types";

interface SettingsViewProps {
  config: AppConfig;
  savedAppearance: AppearanceConfig;
  detectedTools: DetectedTools;
  appVersion: string;
  checkingUpdate: boolean;
  hasUpdateAvailable: boolean;
  onPreviewAppearance: (next: AppearanceConfig | null) => void;
  onSaveConfig: (nextConfig: AppConfig) => Promise<void>;
  onCheckUpdates: (urlOverride?: string) => Promise<void>;
  onOpenFeedback: () => void;
  onNotify: (message: string, isError?: boolean) => void;
}

type StudioSubTab = "themes" | "backdrop" | "shelves" | "layout" | "presets";

const BG_EFFECT_OPTIONS: {
  id: AmbientBgEffect;
  label: string;
  desc: string;
  preview: string;
}[] = [
  {
    id: "none",
    label: "Aucun",
    desc: "Fond sombre minimal",
    preview: "linear-gradient(135deg, #0b0e17, #141927)",
  },
  {
    id: "aurora",
    label: "Aurore boréale",
    desc: "Rubans lumineux fluides",
    preview:
      "radial-gradient(circle at 25% 30%, rgba(var(--accent-rgb), 0.7), transparent 60%), radial-gradient(circle at 75% 70%, rgba(var(--accent-2-rgb), 0.65), transparent 60%), #090c14",
  },
  {
    id: "grid",
    label: "Grille Synthwave",
    desc: "Horizon 3D néon animé",
    preview:
      "linear-gradient(180deg, #0b0718 0%, rgba(var(--accent-rgb), 0.45) 55%, #120822 100%)",
  },
  {
    id: "particles",
    label: "Particules",
    desc: "Lucioles en apesanteur",
    preview:
      "radial-gradient(circle at 30% 40%, rgba(var(--accent-rgb), 0.75) 0 2px, transparent 3px), radial-gradient(circle at 70% 60%, rgba(var(--accent-2-rgb), 0.75) 0 2px, transparent 3px), radial-gradient(circle at 55% 25%, rgba(255,255,255,0.6) 0 1.5px, transparent 2.5px), #0a0d16",
  },
  {
    id: "mesh",
    label: "Halo Mesh",
    desc: "Orbes d'ambiance pulsés",
    preview:
      "radial-gradient(circle at 18% 22%, rgba(var(--accent-rgb), 0.65), transparent 55%), radial-gradient(circle at 82% 80%, rgba(var(--accent-2-rgb), 0.6), transparent 55%), #090b12",
  },
];

const LED_MODE_OPTIONS: { id: ShelfLedMode; label: string; dot: string }[] = [
  { id: "accent", label: "Couleur d'accent", dot: "var(--accent)" },
  { id: "white", label: "Blanc studio", dot: "#ffffff" },
  { id: "warm", label: "Blanc chaud", dot: "#fde68a" },
  {
    id: "rainbow",
    label: "Arc-en-ciel RGB",
    dot: "linear-gradient(90deg, #f43f5e, #f59e0b, #10b981, #06b6d4, #6366f1)",
  },
  { id: "custom", label: "Couleur libre", dot: "#38bdf8" },
  { id: "off", label: "Éteint", dot: "#334155" },
];

const BOX_SIZE_OPTIONS: { id: BoxSizePreset; label: string; desc: string }[] = [
  { id: "compact", label: "Compact", desc: "Plus de boîtes par étagère" },
  { id: "normal", label: "Normal", desc: "Équilibre idéal (défaut)" },
  { id: "large", label: "Vitrine XL", desc: "Grandes jaquettes immersives" },
];

const RADIUS_OPTIONS: { id: UiRadiusPreset; label: string; desc: string; boxRadius: string }[] = [
  { id: "sharp", label: "Anguleux", desc: "Style gaming tranchant", boxRadius: "3px" },
  { id: "balanced", label: "Équilibré", desc: "Courbes modernes", boxRadius: "10px" },
  { id: "round", label: "Arrondi", desc: "Doux & organique", boxRadius: "18px" },
];

const FONT_OPTIONS: { id: UiFontPreset; label: string; desc: string; sampleFamily: string }[] = [
  {
    id: "modern",
    label: "Moderne",
    desc: "Segoe UI Variable",
    sampleFamily: '"Segoe UI Variable", "Segoe UI", system-ui, sans-serif',
  },
  {
    id: "gaming",
    label: "Gaming",
    desc: "Bahnschrift condensée",
    sampleFamily: '"Bahnschrift", "DIN Alternate", "Segoe UI", sans-serif',
  },
  {
    id: "mono",
    label: "Rétro Mono",
    desc: "Cascadia / Consolas",
    sampleFamily: '"Cascadia Code", "JetBrains Mono", "Consolas", monospace',
  },
  {
    id: "clean",
    label: "Épurée",
    desc: "Aptos / Calibri fluide",
    sampleFamily: '"Aptos", "Calibri", "Inter", system-ui, sans-serif',
  },
];

export function SettingsView({
  config,
  savedAppearance,
  detectedTools,
  appVersion,
  checkingUpdate,
  hasUpdateAvailable,
  onPreviewAppearance,
  onSaveConfig,
  onCheckUpdates,
  onOpenFeedback,
  onNotify,
}: SettingsViewProps) {
  const [studioTab, setStudioTab] = useState<StudioSubTab>("themes");
  const [draft, setDraft] = useState<AppearanceConfig>(savedAppearance);
  const [accentInput, setAccentInput] = useState(savedAppearance.accentHex);
  const [secondaryInput, setSecondaryInput] = useState(savedAppearance.secondaryHex);
  const [presetName, setPresetName] = useState("");
  const [shareCodeInput, setShareCodeInput] = useState("");
  const [copiedShare, setCopiedShare] = useState(false);

  const [browserId, setBrowserId] = useState(config.browserId || "opera_gx");
  const [operaPath, setOperaPath] = useState(config.operaGxPath || "");
  const [vlcPath, setVlcPath] = useState(config.vlcPath || "");
  const [webhookUrl, setWebhookUrl] = useState(config.feedbackWebhookUrl || "");
  const [updateUrl, setUpdateUrl] = useState(config.updateManifestUrl || "");
  const [saving, setSaving] = useState(false);

  // Reset local draft cleanly when saved config updates
  useEffect(() => {
    setDraft(savedAppearance);
    setAccentInput(savedAppearance.accentHex);
    setSecondaryInput(savedAppearance.secondaryHex);
  }, [savedAppearance]);

  useEffect(() => {
    setBrowserId(config.browserId || "opera_gx");
    setOperaPath(config.operaGxPath || "");
    setVlcPath(config.vlcPath || "");
    setWebhookUrl(config.feedbackWebhookUrl || "");
    setUpdateUrl(config.updateManifestUrl || "");
  }, [config]);

  // Clear live preview cleanly on unmount so unsaved changes never leak
  useEffect(() => {
    return () => {
      onPreviewAppearance(null);
    };
  }, [onPreviewAppearance]);

  const updateDraft = (
    updater: Partial<AppearanceConfig> | ((prev: AppearanceConfig) => AppearanceConfig)
  ) => {
    setDraft((prev) => {
      const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
      onPreviewAppearance(next);
      return next;
    });
  };

  const hasUnsavedChanges = useMemo(() => {
    const appearanceDirty = JSON.stringify(draft) !== JSON.stringify(savedAppearance);
    const otherDirty =
      browserId !== (config.browserId || "opera_gx") ||
      operaPath !== (config.operaGxPath || "") ||
      vlcPath !== (config.vlcPath || "") ||
      webhookUrl !== (config.feedbackWebhookUrl || "") ||
      updateUrl !== (config.updateManifestUrl || "");
    return appearanceDirty || otherDirty;
  }, [draft, savedAppearance, browserId, operaPath, vlcPath, webhookUrl, updateUrl, config]);

  const browserMeta = getBrowserMeta(browserId);

  const tabMetaMap: Record<ActiveTab, { label: string; locked?: boolean }> = {
    games: { label: "Bibliothèque", locked: true },
    mods: { label: "Mods" },
    free: { label: "Jeux gratuits" },
    friends: { label: "Amis Steam" },
    movies: { label: "Vidéos / Films" },
    music: { label: "Musique (Platine 3D)" },
    opera: { label: `Navigateur (${browserMeta.shortName})` },
    settings: { label: "Paramètres", locked: true },
  };

  const buildConfigToSave = (appearanceOverride?: AppearanceConfig): AppConfig => {
    const finalAppearance = appearanceOverride ?? draft;
    return {
      ...config,
      browserId,
      customBgPath: finalAppearance.bgMediaPath ?? null,
      bgBlur: finalAppearance.bgBlur,
      bgDim: finalAppearance.bgDim,
      appearance: finalAppearance,
      operaGxPath: operaPath.trim() || null,
      vlcPath: vlcPath.trim() || null,
      feedbackWebhookUrl: webhookUrl.trim() || null,
      updateManifestUrl: updateUrl.trim() || null,
    };
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveConfig(buildConfigToSave());
    } finally {
      setSaving(false);
    }
  };

  const handleCancelChanges = () => {
    setDraft(savedAppearance);
    setAccentInput(savedAppearance.accentHex);
    setSecondaryInput(savedAppearance.secondaryHex);
    setBrowserId(config.browserId || "opera_gx");
    setOperaPath(config.operaGxPath || "");
    setVlcPath(config.vlcPath || "");
    setWebhookUrl(config.feedbackWebhookUrl || "");
    setUpdateUrl(config.updateManifestUrl || "");
    onPreviewAppearance(null);
    onNotify("Modifications annulées.");
  };

  const handleApplyBuiltinTheme = (patch: Partial<AppearanceConfig>) => {
    updateDraft((prev) => {
      const next = { ...prev, ...patch };
      setAccentInput(next.accentHex);
      setSecondaryInput(next.secondaryHex);
      return next;
    });
  };

  const handleMoveTab = (tabId: ActiveTab, delta: -1 | 1) => {
    updateDraft((prev) => {
      const list = [...prev.tabOrder];
      const idx = list.indexOf(tabId);
      const nextIdx = idx + delta;
      if (idx < 0 || nextIdx < 0 || nextIdx >= list.length) return prev;
      const [moved] = list.splice(idx, 1);
      list.splice(nextIdx, 0, moved);
      return { ...prev, tabOrder: list };
    });
  };

  const handleToggleTabHidden = (tabId: ActiveTab) => {
    if (tabId === "games" || tabId === "settings") return;
    updateDraft((prev) => {
      const isHidden = prev.hiddenTabs.includes(tabId);
      const hiddenTabs = isHidden
        ? prev.hiddenTabs.filter((t) => t !== tabId)
        : [...prev.hiddenTabs, tabId];
      const startupTab =
        !isHidden && prev.startupTab === tabId ? "games" : prev.startupTab;
      return { ...prev, hiddenTabs, startupTab };
    });
  };

  const handleSaveCustomPreset = async () => {
    const cleanName = presetName.trim();
    if (!cleanName) {
      onNotify("Donne un nom à ton preset avant de le sauvegarder.", true);
      return;
    }
    const newPreset: SavedAppearancePreset = {
      id: `preset_${Date.now()}`,
      name: cleanName,
      appearance: {
        accentHex: draft.accentHex,
        secondaryHex: draft.secondaryHex,
        chameleonMode: draft.chameleonMode,
        bgEffect: draft.bgEffect,
        bgEffectIntensity: draft.bgEffectIntensity,
        shelfMaterial: draft.shelfMaterial,
        shelfLedMode: draft.shelfLedMode,
        shelfLedHex: draft.shelfLedHex,
        shelfLedIntensity: draft.shelfLedIntensity,
        boxSize: draft.boxSize,
        shelfGlassOpacity: draft.shelfGlassOpacity,
        uiRadius: draft.uiRadius,
        uiFont: draft.uiFont,
      },
    };
    const nextAppearance: AppearanceConfig = {
      ...draft,
      customPresets: [newPreset, ...(draft.customPresets || [])].slice(0, 16),
    };
    setDraft(nextAppearance);
    setPresetName("");
    onPreviewAppearance(nextAppearance);
    setSaving(true);
    try {
      await onSaveConfig(buildConfigToSave(nextAppearance));
      onNotify(`Preset « ${cleanName} » sauvegardé !`);
    } finally {
      setSaving(false);
    }
  };

  const handleApplyCustomPreset = (preset: SavedAppearancePreset) => {
    updateDraft((prev) => {
      const next: AppearanceConfig = {
        ...prev,
        ...preset.appearance,
        customPresets: prev.customPresets,
      };
      setAccentInput(next.accentHex);
      setSecondaryInput(next.secondaryHex);
      return next;
    });
    onNotify(`Aperçu du preset « ${preset.name} » appliqué.`);
  };

  const handleDeleteCustomPreset = async (id: string) => {
    const nextAppearance: AppearanceConfig = {
      ...draft,
      customPresets: (draft.customPresets || []).filter((p) => p.id !== id),
    };
    setDraft(nextAppearance);
    onPreviewAppearance(nextAppearance);
    await onSaveConfig(buildConfigToSave(nextAppearance));
  };

  const handleCopyShareCode = async () => {
    const code = exportAppearanceShareCode(draft);
    try {
      await navigator.clipboard.writeText(code);
      setCopiedShare(true);
      onNotify("Code du thème copié dans le presse-papiers !");
      window.setTimeout(() => setCopiedShare(false), 2200);
    } catch {
      setShareCodeInput(code);
      onNotify("Impossible d'accéder au presse-papiers : code affiché dans le champ ci-dessous.");
    }
  };

  const handleImportShareCode = () => {
    const patch = parseAppearanceShareCode(shareCodeInput);
    if (!patch) {
      onNotify("Code de thème invalide. Vérifie qu'il commence bien par MONHUB-THEME:...", true);
      return;
    }
    handleApplyBuiltinTheme(patch);
    setShareCodeInput("");
    onNotify("Thème importé en aperçu ! Clique sur Enregistrer pour le conserver.");
  };

  const handleResetAppearance = () => {
    updateDraft((prev) => {
      const next: AppearanceConfig = {
        ...DEFAULT_APPEARANCE,
        customPresets: prev.customPresets,
      };
      setAccentInput(next.accentHex);
      setSecondaryInput(next.secondaryHex);
      return next;
    });
    onNotify("Apparence réinitialisée par défaut (clique sur Enregistrer pour confirmer).");
  };

  const selectedDetected = (detectedTools.browsers || []).find((b) => b.id === browserId);
  const visibleStartupTabs = draft.tabOrder.filter(
    (t) => t === "games" || !draft.hiddenTabs.includes(t)
  );
  const isVideoBg = isVideoMediaPath(draft.bgMediaPath);
  const miniBoxScale = draft.boxSize === "compact" ? 0.85 : draft.boxSize === "large" ? 1.15 : 1;

  const studioTabs: { id: StudioSubTab; label: string; icon: typeof Palette }[] = [
    { id: "themes", label: "Thèmes & Couleurs", icon: Palette },
    { id: "backdrop", label: "Fond & Ambiance", icon: ImageIcon },
    { id: "shelves", label: "Étagères 3D", icon: Layers },
    { id: "layout", label: "Interface & Onglets", icon: LayoutTemplate },
    { id: "presets", label: "Presets & Partage", icon: Share2 },
  ];

  return (
    <form onSubmit={handleSave} className="mx-auto max-w-5xl space-y-6 pb-24">
      {/* ===================================================================== */}
      {/* 1. STUDIO DE PERSONNALISATION (LIVE PREVIEW ACROSS THE ENTIRE APP!)   */}
      {/* ===================================================================== */}
      <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#101420]/85 backdrop-blur-xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 px-6 py-4">
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-lg"
              style={{
                background: "linear-gradient(135deg, var(--accent), var(--accent-2))",
                boxShadow: "0 6px 20px var(--accent-glow)",
              }}
            >
              <Wand2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Studio de Personnalisation</h2>
              <p className="text-xs text-slate-400">
                Aperçu en direct sur tout le launcher — couleurs RGB, fond animé, étagères 3D &amp;
                navigation
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetAppearance}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Par défaut
          </button>
        </div>

        {/* Live Miniature Shelf & UI Showcase Banner */}
        <div className="border-b border-white/8 bg-black/25 px-6 py-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.35fr_1fr]">
            {/* Real Mini 3D Shelf Preview using actual .shelf-cabinet / .shelf-led-bar / .shelf-wood-plank */}
            <div className="shelf-cabinet relative overflow-hidden rounded-2xl border border-white/10 px-4 pb-3 pt-4">
              <div className="shelf-led-bar pointer-events-none absolute inset-x-4 top-0 h-[3px] rounded-full" />
              <div className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <span className="flex items-center gap-1.5">
                  <Gamepad2 className="h-3 w-3 text-indigo-400" />
                  Aperçu étagère 3D en direct
                </span>
                <span className="rounded-md bg-white/8 px-2 py-0.5 text-[9px] text-slate-300">
                  {SHELF_MATERIALS.find((m) => m.id === draft.shelfMaterial)?.label} •{" "}
                  {BOX_SIZE_OPTIONS.find((b) => b.id === draft.boxSize)?.label}
                </span>
              </div>

              <div className="flex items-end justify-center gap-1.5 pt-1">
                {[
                  { bg: "from-sky-700 to-slate-900", label: "STEAM", h: 74 },
                  { bg: "from-emerald-700 to-emerald-950", label: "XBOX", h: 74 },
                  { bg: "from-zinc-700 to-zinc-950", label: "EPIC", h: 74 },
                ].map((spine, idx) => (
                  <div
                    key={idx}
                    className={`flex flex-col items-center justify-between rounded-[3px] border border-white/15 bg-gradient-to-b py-1.5 shadow-lg transition-all duration-300 ${spine.bg}`}
                    style={{
                      width: `${Math.round(18 * miniBoxScale)}px`,
                      height: `${Math.round(spine.h * miniBoxScale)}px`,
                    }}
                  >
                    <span className="text-[6px] font-black tracking-tighter text-white/75">
                      {spine.label.slice(0, 2)}
                    </span>
                    <span className="h-6 w-[2px] rounded-full bg-white/25" />
                  </div>
                ))}

                {/* Miniature pulled-out cover showcase */}
                <div
                  className="mx-1.5 flex flex-col justify-between overflow-hidden rounded-md border border-indigo-400/55 bg-gradient-to-br from-indigo-600/70 via-slate-900 to-slate-950 p-1.5 shadow-2xl transition-all duration-300"
                  style={{
                    width: `${Math.round(56 * miniBoxScale)}px`,
                    height: `${Math.round(78 * miniBoxScale)}px`,
                    boxShadow: "0 8px 20px rgba(0,0,0,0.7), 0 0 18px var(--accent-glow)",
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="h-1.5 w-5 rounded-full bg-white/40" />
                    <span className="h-1.5 w-1.5 rounded-full bg-indigo-300" />
                  </div>
                  <div>
                    <div className="h-1.5 w-9 rounded-full bg-white/80" />
                    <div className="mt-1 h-1 w-6 rounded-full bg-indigo-300/60" />
                  </div>
                </div>

                {[
                  { bg: "from-blue-700 to-blue-950", label: "UBI", h: 74 },
                  { bg: "from-cyan-700 to-slate-950", label: "BN", h: 74 },
                  { bg: "from-violet-700 to-indigo-950", label: "PC", h: 74 },
                ].map((spine, idx) => (
                  <div
                    key={idx}
                    className={`flex flex-col items-center justify-between rounded-[3px] border border-white/15 bg-gradient-to-b py-1.5 shadow-lg transition-all duration-300 ${spine.bg}`}
                    style={{
                      width: `${Math.round(18 * miniBoxScale)}px`,
                      height: `${Math.round(spine.h * miniBoxScale)}px`,
                    }}
                  >
                    <span className="text-[6px] font-black tracking-tighter text-white/75">
                      {spine.label}
                    </span>
                    <span className="h-6 w-[2px] rounded-full bg-white/25" />
                  </div>
                ))}
              </div>

              <div className="shelf-wood-plank -mx-4 mt-1 h-4 w-[calc(100%+2rem)] rounded-b-lg" />
            </div>

            {/* UI Controls Specimen */}
            <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0b0e18]/80 p-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-white">Aperçu de l&apos;interface</span>
                  {draft.chameleonMode && (
                    <span className="rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold text-indigo-200">
                      Caméléon actif
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Boutons, onglets, badges, polices et angles se mettent à jour instantanément.
                </p>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-lg shadow-indigo-600/25">
                  Jouer maintenant
                </span>
                <span className="rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3 py-1.5 text-[11px] font-semibold text-indigo-200">
                  Onglet actif
                </span>
                <span
                  className="h-6 w-6 rounded-lg border border-white/20"
                  title="Accent principal"
                  style={{ background: "var(--accent)" }}
                />
                <span
                  className="h-6 w-6 rounded-lg border border-white/20"
                  title="Accent secondaire"
                  style={{ background: "var(--accent-2)" }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* 5 Studio Subtabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-white/8 bg-black/20 px-6 py-3">
          {studioTabs.map((tab) => {
            const Icon = tab.icon;
            const active = studioTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStudioTab(tab.id)}
                className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  active
                    ? "accent-active text-white"
                    : "border border-transparent bg-white/[0.03] text-slate-400 hover:bg-white/[0.08] hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" style={active ? { color: "var(--accent)" } : undefined} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Active Subtab Content */}
        <div className="p-6">
          {/* ---------------- SUBTAB 1: THEMES & COLORS ---------------- */}
          {studioTab === "themes" && (
            <div className="space-y-6">
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    8 Thèmes Signatures (1 clic)
                  </label>
                  <span className="text-[11px] text-slate-500">
                    Conserve ton fond d&apos;écran &amp; tes onglets
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {BUILTIN_THEMES.map((t) => {
                    const isMatch =
                      draft.accentHex.toLowerCase() === (t.patch.accentHex || "").toLowerCase() &&
                      draft.shelfMaterial === t.patch.shelfMaterial &&
                      draft.bgEffect === t.patch.bgEffect;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleApplyBuiltinTheme(t.patch)}
                        className={`group relative flex flex-col items-start rounded-xl border p-3 text-left transition ${
                          isMatch
                            ? "border-indigo-400/60 bg-indigo-500/15 shadow-lg"
                            : "border-white/10 bg-[#090c14]/90 hover:border-white/25 hover:bg-white/[0.06]"
                        }`}
                      >
                        <div
                          className="mb-2.5 h-7 w-full rounded-lg border border-white/10 shadow-inner"
                          style={{
                            background: `linear-gradient(125deg, ${t.swatchA}, ${t.swatchB})`,
                          }}
                        />
                        <span className="text-xs font-bold text-white">{t.name}</span>
                        <span className="mt-0.5 line-clamp-1 text-[10px] text-slate-400">
                          {t.tagline}
                        </span>
                        {isMatch && (
                          <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white shadow">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* RGB Pickers */}
              <div className="grid grid-cols-1 gap-4 rounded-2xl border border-white/8 bg-black/25 p-4 md:grid-cols-2">
                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-200">
                    Couleur principale (boutons, onglets, halos)
                  </label>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="color"
                      value={draft.accentHex}
                      onChange={(e) => {
                        setAccentInput(e.target.value);
                        updateDraft({ accentHex: e.target.value });
                      }}
                      className="h-10 w-12 cursor-pointer rounded-xl border border-white/15 bg-transparent p-0.5"
                    />
                    <input
                      type="text"
                      value={accentInput}
                      onChange={(e) => {
                        const v = e.target.value;
                        setAccentInput(v);
                        if (isValidHex(v)) updateDraft({ accentHex: v.toLowerCase() });
                      }}
                      placeholder="#6366f1"
                      className="w-28 rounded-xl border border-white/10 bg-[#090c14] px-3 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                    />
                    <span className="text-[11px] text-slate-500">Palette libre 16M couleurs</span>
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-xs font-semibold text-slate-200">
                    Couleur secondaire (dégradés, aurores, néons)
                  </label>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="color"
                      value={draft.secondaryHex}
                      onChange={(e) => {
                        setSecondaryInput(e.target.value);
                        updateDraft({ secondaryHex: e.target.value });
                      }}
                      className="h-10 w-12 cursor-pointer rounded-xl border border-white/15 bg-transparent p-0.5"
                    />
                    <input
                      type="text"
                      value={secondaryInput}
                      onChange={(e) => {
                        const v = e.target.value;
                        setSecondaryInput(v);
                        if (isValidHex(v)) updateDraft({ secondaryHex: v.toLowerCase() });
                      }}
                      placeholder="#a855f7"
                      className="w-28 rounded-xl border border-white/10 bg-[#090c14] px-3 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="md:col-span-2">
                  <div className="flex flex-wrap gap-2 pt-1">
                    {QUICK_ACCENTS.map((a) => {
                      const active = draft.accentHex.toLowerCase() === a.hex.toLowerCase();
                      return (
                        <button
                          key={a.hex}
                          type="button"
                          onClick={() => {
                            setAccentInput(a.hex);
                            setSecondaryInput(a.sec);
                            updateDraft({ accentHex: a.hex, secondaryHex: a.sec });
                          }}
                          className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                            active
                              ? "border-white/40 bg-white/15 text-white"
                              : "border-white/10 bg-[#090c14] text-slate-300 hover:bg-white/8"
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
              </div>

              {/* Mode Caméléon Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-indigo-500/25 bg-indigo-500/[0.07] p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-white">
                      Mode Caméléon (Auto-Couleur dynamique)
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-300">
                      Extrait automatiquement la couleur dominante de la jaquette du jeu survolé ou
                      de la pochette Spotify / Deezer en cours de lecture pour teinter tout le
                      launcher en temps réel.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => updateDraft({ chameleonMode: !draft.chameleonMode })}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                    draft.chameleonMode ? "bg-indigo-600" : "bg-white/15"
                  }`}
                >
                  <span
                    className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      draft.chameleonMode ? "left-6" : "left-1"
                    }`}
                  />
                </button>
              </div>
            </div>
          )}

          {/* ---------------- SUBTAB 2: BACKDROP & AMBIENCE ---------------- */}
          {studioTab === "backdrop" && (
            <div className="space-y-6">
              {/* Custom Image / GIF / Video Wallpaper */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Fond d&apos;écran personnalisé (Image, GIF animé, Vidéo MP4 / WebM)
                  </label>
                  {draft.bgMediaPath && (
                    <span className="flex items-center gap-1 rounded-md bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold text-indigo-200">
                      {isVideoBg ? (
                        <>
                          <Film className="h-3 w-3" /> VIDÉO EN BOUCLE
                        </>
                      ) : (
                        <>
                          <ImageIcon className="h-3 w-3" /> IMAGE / GIF
                        </>
                      )}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={draft.bgMediaPath || ""}
                    onChange={(e) => updateDraft({ bgMediaPath: e.target.value || null })}
                    placeholder="Aucun média personnalisé (utilise l'ambiance animée)"
                    className="min-w-[220px] flex-1 rounded-xl border border-white/10 bg-[#090c14] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const picked = await api.pickBackgroundMedia();
                      if (picked) updateDraft({ bgMediaPath: picked });
                    }}
                    className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow hover:bg-indigo-500"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    Choisir Image / GIF / Vidéo
                  </button>
                  {draft.bgMediaPath && (
                    <button
                      type="button"
                      onClick={() => updateDraft({ bgMediaPath: null })}
                      title="Retirer le fond personnalisé"
                      className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-300 hover:bg-rose-600/30 hover:text-rose-200"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {draft.bgMediaPath && (
                  <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl border border-white/8 bg-black/30 p-4 sm:grid-cols-2">
                    <div>
                      <div className="mb-1 flex justify-between text-xs text-slate-300">
                        <span>Flou d&apos;arrière-plan</span>
                        <span className="font-bold text-white">{draft.bgBlur}px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={24}
                        value={draft.bgBlur}
                        onChange={(e) => updateDraft({ bgBlur: Number(e.target.value) })}
                        className="w-full accent-indigo-500"
                      />
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between text-xs text-slate-300">
                        <span>Assombrissement (lisibilité)</span>
                        <span className="font-bold text-white">{draft.bgDim}%</span>
                      </div>
                      <input
                        type="range"
                        min={15}
                        max={92}
                        value={draft.bgDim}
                        onChange={(e) => updateDraft({ bgDim: Number(e.target.value) })}
                        className="w-full accent-indigo-500"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Animated Background Effect */}
              <div>
                <label className="mb-3 block text-xs font-bold uppercase tracking-wider text-slate-300">
                  Effet d&apos;ambiance animé en arrière-plan
                </label>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {BG_EFFECT_OPTIONS.map((eff) => {
                    const active = draft.bgEffect === eff.id;
                    return (
                      <button
                        key={eff.id}
                        type="button"
                        onClick={() => updateDraft({ bgEffect: eff.id })}
                        className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                          active
                            ? "border-indigo-400/60 bg-indigo-500/15"
                            : "border-white/10 bg-[#090c14] hover:border-white/25 hover:bg-white/[0.05]"
                        }`}
                      >
                        <div
                          className="mb-2 h-10 w-full rounded-lg border border-white/10"
                          style={{ background: eff.preview }}
                        />
                        <span className="text-xs font-bold text-white">{eff.label}</span>
                        <span className="mt-0.5 text-[10px] text-slate-400">{eff.desc}</span>
                      </button>
                    );
                  })}
                </div>

                {draft.bgEffect !== "none" && (
                  <div className="mt-4 rounded-xl border border-white/8 bg-black/30 p-4">
                    <div className="mb-1 flex justify-between text-xs text-slate-300">
                      <span>Intensité de l&apos;effet animé</span>
                      <span className="font-bold text-white">{draft.bgEffectIntensity}%</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={draft.bgEffectIntensity}
                      onChange={(e) => updateDraft({ bgEffectIntensity: Number(e.target.value) })}
                      className="w-full accent-indigo-500"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ---------------- SUBTAB 3: 3D SHELVES WORKSHOP ---------------- */}
          {studioTab === "shelves" && (
            <div className="space-y-6">
              {/* 8 Shelf Materials */}
              <div>
                <label className="mb-3 block text-xs font-bold uppercase tracking-wider text-slate-300">
                  Matériau des étagères &amp; planches 3D (8 finitions)
                </label>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {SHELF_MATERIALS.map((mat) => {
                    const active = draft.shelfMaterial === mat.id;
                    return (
                      <button
                        key={mat.id}
                        type="button"
                        onClick={() => updateDraft({ shelfMaterial: mat.id })}
                        className={`relative flex flex-col items-start rounded-xl border p-3 text-left transition ${
                          active
                            ? "border-indigo-400/60 bg-indigo-500/15 shadow-lg"
                            : "border-white/10 bg-[#090c14] hover:border-white/25 hover:bg-white/[0.05]"
                        }`}
                      >
                        <div
                          className="mb-2 h-8 w-full rounded-lg border border-white/15 shadow-inner"
                          style={{ background: mat.swatch }}
                        />
                        <span className="text-xs font-bold text-white">{mat.label}</span>
                        <span className="mt-0.5 text-[10px] text-slate-400">{mat.desc}</span>
                        {active && (
                          <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dynamic Showcase LED Bar */}
              <div className="rounded-2xl border border-white/8 bg-black/25 p-4">
                <label className="mb-3 block text-xs font-bold uppercase tracking-wider text-slate-300">
                  Éclairage LED de vitrine (au-dessus de chaque étagère)
                </label>
                <div className="flex flex-wrap gap-2">
                  {LED_MODE_OPTIONS.map((led) => {
                    const active = draft.shelfLedMode === led.id;
                    return (
                      <button
                        key={led.id}
                        type="button"
                        onClick={() => updateDraft({ shelfLedMode: led.id })}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                          active
                            ? "border-indigo-400/60 bg-indigo-500/20 text-white"
                            : "border-white/10 bg-[#090c14] text-slate-300 hover:bg-white/8"
                        }`}
                      >
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-white/25"
                          style={{
                            background: led.id === "custom" ? draft.shelfLedHex : led.dot,
                          }}
                        />
                        {led.label}
                      </button>
                    );
                  })}
                </div>

                {draft.shelfLedMode !== "off" && (
                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <div className="mb-1 flex justify-between text-xs text-slate-300">
                        <span>Intensité lumineuse LED</span>
                        <span className="font-bold text-white">{draft.shelfLedIntensity}%</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={draft.shelfLedIntensity}
                        onChange={(e) =>
                          updateDraft({ shelfLedIntensity: Number(e.target.value) })
                        }
                        className="w-full accent-indigo-500"
                      />
                    </div>

                    {draft.shelfLedMode === "custom" && (
                      <div className="flex items-center gap-3">
                        <input
                          type="color"
                          value={draft.shelfLedHex}
                          onChange={(e) => updateDraft({ shelfLedHex: e.target.value })}
                          className="h-9 w-11 cursor-pointer rounded-xl border border-white/15 bg-transparent p-0.5"
                        />
                        <div>
                          <div className="text-xs font-semibold text-white">Couleur LED libre</div>
                          <div className="font-mono text-[11px] text-slate-400">
                            {draft.shelfLedHex}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Box Size + Cabinet Glass Transparency */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-white/8 bg-black/25 p-4">
                  <label className="mb-2.5 block text-xs font-bold uppercase tracking-wider text-slate-300">
                    Taille des boîtes 3D sur les étagères
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {BOX_SIZE_OPTIONS.map((opt) => {
                      const active = draft.boxSize === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateDraft({ boxSize: opt.id })}
                          className={`rounded-xl border p-2.5 text-left transition ${
                            active
                              ? "border-indigo-400/60 bg-indigo-500/20 text-white"
                              : "border-white/10 bg-[#090c14] text-slate-300 hover:bg-white/8"
                          }`}
                        >
                          <div className="text-xs font-bold">{opt.label}</div>
                          <div className="mt-0.5 text-[10px] text-slate-400">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col justify-center rounded-2xl border border-white/8 bg-black/25 p-4">
                  <div className="mb-1.5 flex justify-between text-xs">
                    <span className="font-bold uppercase tracking-wider text-slate-300">
                      Opacité du fond des vitrines
                    </span>
                    <span className="font-bold text-white">{draft.shelfGlassOpacity}%</span>
                  </div>
                  <p className="mb-3 text-[11px] text-slate-400">
                    Baisse l&apos;opacité pour laisser transparaître ton fond d&apos;écran ou
                    l&apos;aurore derrière tes boîtes de jeux.
                  </p>
                  <input
                    type="range"
                    min={30}
                    max={100}
                    value={draft.shelfGlassOpacity}
                    onChange={(e) => updateDraft({ shelfGlassOpacity: Number(e.target.value) })}
                    className="w-full accent-indigo-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ---------------- SUBTAB 4: UI SHAPE, FONT & TABS ---------------- */}
          {studioTab === "layout" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* Corner Radius */}
                <div className="rounded-2xl border border-white/8 bg-black/25 p-4">
                  <label className="mb-3 block text-xs font-bold uppercase tracking-wider text-slate-300">
                    Forme &amp; Arrondis de l&apos;interface
                  </label>
                  <div className="grid grid-cols-3 gap-2.5">
                    {RADIUS_OPTIONS.map((r) => {
                      const active = draft.uiRadius === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => updateDraft({ uiRadius: r.id })}
                          className={`flex flex-col items-center gap-2 rounded-xl border p-3 text-center transition ${
                            active
                              ? "border-indigo-400/60 bg-indigo-500/20 text-white"
                              : "border-white/10 bg-[#090c14] text-slate-300 hover:bg-white/8"
                          }`}
                        >
                          <div
                            className="h-8 w-12 border-2 border-indigo-400/70 bg-indigo-500/20"
                            style={{ borderRadius: r.boxRadius }}
                          />
                          <div>
                            <div className="text-xs font-bold">{r.label}</div>
                            <div className="text-[10px] text-slate-400">{r.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Typography */}
                <div className="rounded-2xl border border-white/8 bg-black/25 p-4">
                  <label className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                    <Type className="h-3.5 w-3.5 text-indigo-400" />
                    Police d&apos;écriture globale
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {FONT_OPTIONS.map((f) => {
                      const active = draft.uiFont === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => updateDraft({ uiFont: f.id })}
                          className={`rounded-xl border p-2.5 text-left transition ${
                            active
                              ? "border-indigo-400/60 bg-indigo-500/20 text-white"
                              : "border-white/10 bg-[#090c14] text-slate-300 hover:bg-white/8"
                          }`}
                        >
                          <div
                            className="text-sm font-bold text-white"
                            style={{ fontFamily: f.sampleFamily }}
                          >
                            {f.label}
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-400">{f.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Startup Tab */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/8 bg-black/25 p-4">
                <div>
                  <label className="text-xs font-bold text-white">
                    Onglet ouvert au démarrage de MonHub
                  </label>
                  <p className="text-[11px] text-slate-400">
                    Choisis l&apos;écran qui s&apos;affiche en premier lorsque tu lances le
                    launcher.
                  </p>
                </div>
                <select
                  value={draft.startupTab}
                  onChange={(e) => updateDraft({ startupTab: e.target.value as ActiveTab })}
                  className="rounded-xl border border-white/15 bg-[#090c14] px-3.5 py-2 text-xs font-semibold text-white focus:border-indigo-500 focus:outline-none"
                >
                  {visibleStartupTabs.map((t) => (
                    <option key={t} value={t}>
                      {tabMetaMap[t]?.label || t}
                    </option>
                  ))}
                </select>
              </div>

              {/* Top-Bar Navigation Reorder & Hide */}
              <div className="rounded-2xl border border-white/8 bg-black/25 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                      Barre de navigation à la carte (ordre &amp; visibilité)
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Réorganise les onglets du haut dans ton ordre préféré ou masque ceux que tu
                      n&apos;utilises pas.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft({ tabOrder: [...NAV_TAB_IDS], hiddenTabs: [] })
                    }
                    className="text-[11px] font-semibold text-indigo-300 hover:underline"
                  >
                    Réinitialiser les onglets
                  </button>
                </div>

                <div className="space-y-1.5">
                  {draft.tabOrder.map((tabId, idx) => {
                    const meta = tabMetaMap[tabId] || { label: tabId };
                    const isHidden = draft.hiddenTabs.includes(tabId);
                    return (
                      <div
                        key={tabId}
                        className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition ${
                          isHidden
                            ? "border-white/5 bg-black/30 opacity-55"
                            : "border-white/10 bg-[#0b0e18]"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span className="flex h-5 w-5 items-center justify-center rounded-md bg-white/8 font-mono text-[10px] font-bold text-slate-400">
                            {idx + 1}
                          </span>
                          <span className="text-xs font-bold text-white">{meta.label}</span>
                          {meta.locked && (
                            <span className="flex items-center gap-1 rounded-md bg-white/8 px-2 py-0.5 text-[10px] text-slate-400">
                              <Lock className="h-2.5 w-2.5" />
                              Toujours visible
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveTab(tabId, -1)}
                            title="Monter"
                            className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/15 hover:text-white disabled:opacity-30"
                          >
                            <ChevronUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draft.tabOrder.length - 1}
                            onClick={() => handleMoveTab(tabId, 1)}
                            title="Descendre"
                            className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:bg-white/15 hover:text-white disabled:opacity-30"
                          >
                            <ChevronDown className="h-3.5 w-3.5" />
                          </button>
                          {!meta.locked && (
                            <button
                              type="button"
                              onClick={() => handleToggleTabHidden(tabId)}
                              title={isHidden ? "Afficher dans la barre" : "Masquer de la barre"}
                              className={`ml-1 flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                                isHidden
                                  ? "border-rose-500/30 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                                  : "border-emerald-500/30 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                              }`}
                            >
                              {isHidden ? (
                                <>
                                  <EyeOff className="h-3 w-3" />
                                  Masqué
                                </>
                              ) : (
                                <>
                                  <Eye className="h-3 w-3" />
                                  Visible
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ---------------- SUBTAB 5: CUSTOM PRESETS & SHARE CODE ---------------- */}
          {studioTab === "presets" && (
            <div className="space-y-6">
              {/* Save Current Look as Custom Preset */}
              <div className="rounded-2xl border border-white/8 bg-black/25 p-4">
                <label className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                  <Bookmark className="h-3.5 w-3.5 text-indigo-400" />
                  Mes presets personnalisés
                </label>
                <p className="mb-3 text-[11px] text-slate-400">
                  Sauvegarde tes combinaisons préférées (couleurs, étagères, LED, police, effets)
                  pour basculer d&apos;une ambiance à l&apos;autre en 1 clic.
                </p>

                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="Ex: Setup Nocturne, Ambiance GTA, Vitrine Or..."
                    className="min-w-[200px] flex-1 rounded-xl border border-white/10 bg-[#090c14] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveCustomPreset}
                    className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow hover:bg-indigo-500 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Sauvegarder ce style
                  </button>
                </div>

                {(draft.customPresets || []).length > 0 ? (
                  <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {draft.customPresets.map((preset) => (
                      <div
                        key={preset.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0b0e18] p-3"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div
                            className="h-9 w-9 shrink-0 rounded-lg border border-white/15"
                            style={{
                              background: `linear-gradient(135deg, ${preset.appearance.accentHex || "#6366f1"}, ${preset.appearance.secondaryHex || "#a855f7"})`,
                            }}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-white">
                              {preset.name}
                            </div>
                            <div className="truncate text-[10px] text-slate-400">
                              {SHELF_MATERIALS.find(
                                (m) => m.id === preset.appearance.shelfMaterial
                              )?.label ||
                                preset.appearance.shelfMaterial ||
                                "Noyer"}{" "}
                              • {preset.appearance.bgEffect || "none"} •{" "}
                              {preset.appearance.uiFont || "modern"}
                            </div>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleApplyCustomPreset(preset)}
                            className="rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-600"
                          >
                            Appliquer
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomPreset(preset.id)}
                            title="Supprimer ce preset"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-600/25 hover:text-rose-200"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-3 rounded-xl border border-dashed border-white/10 py-4 text-center text-[11px] text-slate-500">
                    Aucun preset personnel enregistré pour le moment.
                  </div>
                )}
              </div>

              {/* Export / Import Share Code */}
              <div className="rounded-2xl border border-white/8 bg-black/25 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                      <Share2 className="h-3.5 w-3.5 text-indigo-400" />
                      Partager ou importer un thème avec un ami
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Génère un code compact de ton style actuel ou colle le code d&apos;un collègue
                      pour copier son setup instantanément.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyShareCode}
                    className="flex items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/20 px-3.5 py-2 text-xs font-bold text-indigo-100 hover:bg-indigo-500/30"
                  >
                    {copiedShare ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedShare ? "Code copié !" : "Copier mon code thème"}
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={shareCodeInput}
                    onChange={(e) => setShareCodeInput(e.target.value)}
                    placeholder="Colle ici un code MONHUB-THEME:..."
                    className="min-w-[220px] flex-1 rounded-xl border border-white/10 bg-[#090c14] px-3.5 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleImportShareCode}
                    className="flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/18"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Importer
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 2. AUDIO & MICRO DU LAUNCHER                                          */}
      <AudioSettingsSection onNotify={onNotify} />

      {/* ===================================================================== */}
      {/* 3. MOBILE COMPANION SERVER & QR PAIRING (ANDROID)                     */}
      {/* ===================================================================== */}
      <MobileCompanionSection onNotify={onNotify} />

      {/* ===================================================================== */}
      {/* 3. UPDATES & FEEDBACK                                                 */}
      {/* ===================================================================== */}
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

      {/* ===================================================================== */}
      {/* 3. BROWSER & EXTERNAL TOOLS                                           */}
      {/* ===================================================================== */}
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
                        ? "border-indigo-400/60 bg-indigo-500/20 text-white"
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
                    ? "border-indigo-400/60 bg-indigo-500/20 text-white"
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

      {/* ===================================================================== */}
      {/* STICKY SAVE / CANCEL BAR                                              */}
      {/* ===================================================================== */}
      <div className="sticky bottom-3 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/15 bg-[#0c101d]/92 px-5 py-3 shadow-2xl backdrop-blur-2xl">
        <div className="flex items-center gap-2 text-xs">
          <span
            className={`h-2 w-2 rounded-full ${
              hasUnsavedChanges ? "animate-pulse bg-amber-400" : "bg-emerald-400"
            }`}
          />
          <span className={hasUnsavedChanges ? "font-semibold text-amber-200" : "text-slate-400"}>
            {hasUnsavedChanges
              ? "Modifications en aperçu en direct — pense à enregistrer"
              : "Tous les paramètres sont enregistrés"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {hasUnsavedChanges && (
            <button
              type="button"
              onClick={handleCancelChanges}
              className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/12 hover:text-white"
            >
              Annuler
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white shadow-xl transition hover:brightness-110 disabled:opacity-50"
            style={{
              background: "var(--accent)",
              boxShadow: "0 8px 24px var(--accent-glow)",
            }}
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Enregistrement..." : "Enregistrer"}
          </button>
        </div>
      </div>
    </form>
  );
}
