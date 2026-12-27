import type {
  ActiveTab,
  AmbientBgEffect,
  AppConfig,
  AppearanceConfig,
  BoxSizePreset,
  ShelfLedMode,
  ShelfMaterial,
  UiFontPreset,
  UiRadiusPreset,
} from "./types";

export const NAV_TAB_IDS: ActiveTab[] = [
  "games",
  "mods",
  "free",
  "friends",
  "movies",
  "music",
  "opera",
];

export const LEGACY_ACCENT_HEX: Record<string, { primary: string; secondary: string }> = {
  indigo: { primary: "#6366f1", secondary: "#a855f7" },
  violet: { primary: "#a855f7", secondary: "#ec4899" },
  crimson: { primary: "#f43f5e", secondary: "#fb7185" },
  cyan: { primary: "#06b6d4", secondary: "#3b82f6" },
  emerald: { primary: "#10b981", secondary: "#14b8a6" },
  amber: { primary: "#f59e0b", secondary: "#f97316" },
};

export const DEFAULT_APPEARANCE: AppearanceConfig = {
  accentHex: "#6366f1",
  secondaryHex: "#a855f7",
  chameleonMode: false,
  bgEffect: "none",
  bgEffectIntensity: 55,
  bgMediaPath: null,
  bgBlur: 6,
  bgDim: 62,
  shelfMaterial: "walnut",
  shelfLedMode: "accent",
  shelfLedHex: "#ffffff",
  shelfLedIntensity: 80,
  boxSize: "normal",
  shelfGlassOpacity: 92,
  uiRadius: "balanced",
  uiFont: "modern",
  startupTab: "games",
  hiddenTabs: [],
  tabOrder: [...NAV_TAB_IDS],
  customPresets: [],
};

export interface BuiltinThemePreset {
  id: string;
  name: string;
  tagline: string;
  swatchA: string;
  swatchB: string;
  patch: Partial<AppearanceConfig>;
}

export const BUILTIN_THEMES: BuiltinThemePreset[] = [
  {
    id: "obsidian_studio",
    name: "Noyer Studio",
    tagline: "Bois sombre & indigo classique",
    swatchA: "#4338ca",
    swatchB: "#2d241f",
    patch: {
      accentHex: "#6366f1",
      secondaryHex: "#a855f7",
      bgEffect: "none",
      shelfMaterial: "walnut",
      shelfLedMode: "white",
      shelfLedIntensity: 78,
      uiRadius: "balanced",
      uiFont: "modern",
      shelfGlassOpacity: 92,
    },
  },
  {
    id: "neon_cyberpunk",
    name: "Néon Cyberpunk",
    tagline: "Grille synthwave, néon rose/cyan",
    swatchA: "#ec4899",
    swatchB: "#06b6d4",
    patch: {
      accentHex: "#ec4899",
      secondaryHex: "#06b6d4",
      bgEffect: "grid",
      bgEffectIntensity: 68,
      shelfMaterial: "neon",
      shelfLedMode: "rainbow",
      shelfLedIntensity: 95,
      uiRadius: "sharp",
      uiFont: "gaming",
      shelfGlassOpacity: 82,
    },
  },
  {
    id: "crimson_gx",
    name: "Crimson GX",
    tagline: "Carbone gaming & rouge néon",
    swatchA: "#f43f5e",
    swatchB: "#4c0519",
    patch: {
      accentHex: "#f43f5e",
      secondaryHex: "#fb7185",
      bgEffect: "mesh",
      bgEffectIntensity: 65,
      shelfMaterial: "carbon",
      shelfLedMode: "accent",
      shelfLedIntensity: 95,
      uiRadius: "sharp",
      uiFont: "gaming",
      shelfGlassOpacity: 88,
    },
  },
  {
    id: "emerald_aurora",
    name: "Forêt Émeraude",
    tagline: "Aurore boréale & chêne chaud",
    swatchA: "#10b981",
    swatchB: "#784f2b",
    patch: {
      accentHex: "#10b981",
      secondaryHex: "#14b8a6",
      bgEffect: "aurora",
      bgEffectIntensity: 66,
      shelfMaterial: "oak",
      shelfLedMode: "warm",
      shelfLedIntensity: 85,
      uiRadius: "round",
      uiFont: "clean",
      shelfGlassOpacity: 84,
    },
  },
  {
    id: "glacier_glass",
    name: "Glacier Verre",
    tagline: "Verre fumé givré & bleu glacier",
    swatchA: "#0ea5e9",
    swatchB: "#38bdf8",
    patch: {
      accentHex: "#0ea5e9",
      secondaryHex: "#6366f1",
      bgEffect: "aurora",
      bgEffectIntensity: 55,
      shelfMaterial: "glass",
      shelfLedMode: "accent",
      shelfLedIntensity: 88,
      uiRadius: "round",
      uiFont: "modern",
      shelfGlassOpacity: 62,
    },
  },
  {
    id: "gold_marble",
    name: "Or & Marbre",
    tagline: "Marbre noir veiné & or champagne",
    swatchA: "#f59e0b",
    swatchB: "#1c1917",
    patch: {
      accentHex: "#f59e0b",
      secondaryHex: "#fbbf24",
      bgEffect: "particles",
      bgEffectIntensity: 60,
      shelfMaterial: "marble",
      shelfLedMode: "warm",
      shelfLedIntensity: 90,
      uiRadius: "balanced",
      uiFont: "clean",
      shelfGlassOpacity: 90,
    },
  },
  {
    id: "hacker_terminal",
    name: "Terminal Cyber",
    tagline: "Acier brossé, monospace & particules",
    swatchA: "#22c55e",
    swatchB: "#052e16",
    patch: {
      accentHex: "#22c55e",
      secondaryHex: "#06b6d4",
      bgEffect: "particles",
      bgEffectIntensity: 72,
      shelfMaterial: "steel",
      shelfLedMode: "accent",
      shelfLedIntensity: 88,
      uiRadius: "sharp",
      uiFont: "mono",
      shelfGlassOpacity: 86,
    },
  },
  {
    id: "noir_minimal",
    name: "Ébène Minimal",
    tagline: "Ultra sobre, noir mat & halo doux",
    swatchA: "#94a3b8",
    swatchB: "#09090b",
    patch: {
      accentHex: "#818cf8",
      secondaryHex: "#64748b",
      bgEffect: "none",
      bgEffectIntensity: 30,
      shelfMaterial: "ebony",
      shelfLedMode: "white",
      shelfLedIntensity: 45,
      uiRadius: "balanced",
      uiFont: "modern",
      shelfGlassOpacity: 94,
    },
  },
];

export const SHELF_MATERIALS: {
  id: ShelfMaterial;
  label: string;
  desc: string;
  swatch: string;
}[] = [
  { id: "walnut", label: "Noyer sombre", desc: "Bois studio chaleureux", swatch: "linear-gradient(135deg,#3b2923,#171110)" },
  { id: "oak", label: "Chêne clair", desc: "Bois miel scandinave", swatch: "linear-gradient(135deg,#8c6139,#4b311b)" },
  { id: "ebony", label: "Ébène laqué", desc: "Noir piano satiné", swatch: "linear-gradient(135deg,#27272e,#09090c)" },
  { id: "carbon", label: "Carbone", desc: "Tressage gaming sport", swatch: "repeating-linear-gradient(45deg,#1d2028 0 4px,#101218 4px 8px)" },
  { id: "glass", label: "Verre fumé", desc: "Vitrine transparente", swatch: "linear-gradient(135deg,rgba(186,230,253,0.45),rgba(15,23,42,0.7))" },
  { id: "steel", label: "Acier brossé", desc: "Métal industriel", swatch: "linear-gradient(135deg,#94a3b8,#1e293b)" },
  { id: "marble", label: "Marbre noir", desc: "Pierre veinée dorée", swatch: "linear-gradient(135deg,#292524,#0c0a09 65%,#78350f)" },
  { id: "neon", label: "Néon Cyber", desc: "Liseré lumineux accent", swatch: "linear-gradient(135deg,#ec4899,#311042 55%,#06b6d4)" },
];

export const QUICK_ACCENTS = [
  { label: "Indigo", hex: "#6366f1", sec: "#a855f7" },
  { label: "Violet", hex: "#a855f7", sec: "#ec4899" },
  { label: "Crimson", hex: "#f43f5e", sec: "#fb7185" },
  { label: "Cyan", hex: "#06b6d4", sec: "#3b82f6" },
  { label: "Émeraude", hex: "#10b981", sec: "#14b8a6" },
  { label: "Ambre Or", hex: "#f59e0b", sec: "#f97316" },
  { label: "Néon Rose", hex: "#ec4899", sec: "#8b5cf6" },
  { label: "Vert Xbox", hex: "#22c55e", sec: "#10b981" },
];

export function isValidHex(hex?: string | null): hex is string {
  return Boolean(hex && /^#[0-9a-fA-F]{6}$/.test(hex.trim()));
}

export function normalizeHex(hex?: string | null, fallback = "#6366f1"): string {
  if (isValidHex(hex)) return hex.trim().toLowerCase();
  return fallback;
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHex(hex).slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toH = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${toH(r)}${toH(g)}${toH(b)}`;
}

function mixHex(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(r1 + (r2 - r1) * w, g1 + (g2 - g1) * w, b1 + (b2 - b1) * w);
}

/**
 * Resolves a complete, normalized AppearanceConfig from AppConfig,
 * seamlessly migrating older configs that only had `theme` / `accentColor` / `customBgPath`.
 */
export function resolveAppearance(config: AppConfig): AppearanceConfig {
  const legacyAcc = LEGACY_ACCENT_HEX[config.accentColor || "indigo"] || LEGACY_ACCENT_HEX.indigo;
  let legacyMaterial: ShelfMaterial = "walnut";
  if (config.theme === "crimson_gx") legacyMaterial = "carbon";
  else if (config.theme === "cyberpunk") legacyMaterial = "neon";
  else if (config.theme === "steel") legacyMaterial = "steel";
  else if (config.theme === "minimal") legacyMaterial = "ebony";

  const base: AppearanceConfig = {
    ...DEFAULT_APPEARANCE,
    accentHex: legacyAcc.primary,
    secondaryHex: legacyAcc.secondary,
    bgMediaPath: config.customBgPath ?? null,
    bgBlur: config.bgBlur ?? 6,
    bgDim: config.bgDim ?? 62,
    shelfMaterial: legacyMaterial,
  };

  const a = config.appearance;
  if (!a) return base;

  // Normalize tab order so all 7 main tabs are always present exactly once
  const validSet = new Set<ActiveTab>(NAV_TAB_IDS);
  const ordered: ActiveTab[] = [];
  for (const t of a.tabOrder || []) {
    if (validSet.has(t) && !ordered.includes(t)) ordered.push(t);
  }
  for (const t of NAV_TAB_IDS) {
    if (!ordered.includes(t)) ordered.push(t);
  }

  // Never allow hiding "games" or "settings"
  const hidden = (a.hiddenTabs || []).filter(
    (t) => validSet.has(t) && t !== "games" && t !== "settings"
  );

  const startupTab: ActiveTab =
    a.startupTab === "settings" || (validSet.has(a.startupTab) && !hidden.includes(a.startupTab))
      ? a.startupTab
      : "games";

  const validMaterials: ShelfMaterial[] = [
    "walnut",
    "oak",
    "ebony",
    "carbon",
    "glass",
    "steel",
    "marble",
    "neon",
  ];
  const validEffects: AmbientBgEffect[] = ["none", "aurora", "grid", "particles", "mesh"];
  const validLed: ShelfLedMode[] = ["accent", "white", "warm", "rainbow", "custom", "off"];
  const validSizes: BoxSizePreset[] = ["compact", "normal", "large"];
  const validRadius: UiRadiusPreset[] = ["sharp", "balanced", "round"];
  const validFonts: UiFontPreset[] = ["modern", "gaming", "mono", "clean"];

  return {
    accentHex: normalizeHex(a.accentHex, base.accentHex),
    secondaryHex: normalizeHex(a.secondaryHex, base.secondaryHex),
    chameleonMode: Boolean(a.chameleonMode),
    bgEffect: validEffects.includes(a.bgEffect) ? a.bgEffect : base.bgEffect,
    bgEffectIntensity: Math.max(0, Math.min(100, Number(a.bgEffectIntensity ?? 55))),
    bgMediaPath: a.bgMediaPath !== undefined ? a.bgMediaPath : base.bgMediaPath,
    bgBlur: Math.max(0, Math.min(24, Number(a.bgBlur ?? base.bgBlur))),
    bgDim: Math.max(15, Math.min(92, Number(a.bgDim ?? base.bgDim))),
    shelfMaterial: validMaterials.includes(a.shelfMaterial) ? a.shelfMaterial : base.shelfMaterial,
    shelfLedMode: validLed.includes(a.shelfLedMode) ? a.shelfLedMode : base.shelfLedMode,
    shelfLedHex: normalizeHex(a.shelfLedHex, "#ffffff"),
    shelfLedIntensity: Math.max(0, Math.min(100, Number(a.shelfLedIntensity ?? 80))),
    boxSize: validSizes.includes(a.boxSize) ? a.boxSize : "normal",
    shelfGlassOpacity: Math.max(30, Math.min(100, Number(a.shelfGlassOpacity ?? 92))),
    uiRadius: validRadius.includes(a.uiRadius) ? a.uiRadius : "balanced",
    uiFont: validFonts.includes(a.uiFont) ? a.uiFont : "modern",
    startupTab,
    hiddenTabs: hidden,
    tabOrder: ordered,
    customPresets: Array.isArray(a.customPresets) ? a.customPresets : [],
  };
}

/**
 * Applies the complete appearance state live to `document.documentElement`,
 * overriding Tailwind v4's `--color-indigo-*` tokens dynamically so EVERY
 * primary button, badge, focus ring, progress bar, and shelf LED updates in real time!
 */
export function applyAppearanceToDom(
  appearance: AppearanceConfig,
  chameleonOverrideHex?: string | null
) {
  const root = document.documentElement;
  const effectiveAccent =
    appearance.chameleonMode && isValidHex(chameleonOverrideHex)
      ? chameleonOverrideHex
      : normalizeHex(appearance.accentHex);
  const secondary = normalizeHex(appearance.secondaryHex, "#a855f7");

  const [r, g, b] = hexToRgb(effectiveAccent);
  const [sr, sg, sb] = hexToRgb(secondary);

  // Core semantic CSS tokens
  root.style.setProperty("--accent", effectiveAccent);
  root.style.setProperty("--accent-2", secondary);
  root.style.setProperty("--accent-rgb", `${r}, ${g}, ${b}`);
  root.style.setProperty("--accent-2-rgb", `${sr}, ${sg}, ${sb}`);
  root.style.setProperty("--accent-soft", `rgba(${r}, ${g}, ${b}, 0.22)`);
  root.style.setProperty("--accent-glow", `rgba(${r}, ${g}, ${b}, 0.45)`);

  // Dynamic Tailwind v4 primary accent ramp -> repaints ALL bg-indigo-*, text-indigo-*, border-indigo-* live!
  root.style.setProperty("--color-indigo-100", mixHex(effectiveAccent, "#ffffff", 0.82));
  root.style.setProperty("--color-indigo-200", mixHex(effectiveAccent, "#ffffff", 0.65));
  root.style.setProperty("--color-indigo-300", mixHex(effectiveAccent, "#ffffff", 0.44));
  root.style.setProperty("--color-indigo-400", mixHex(effectiveAccent, "#ffffff", 0.22));
  root.style.setProperty("--color-indigo-500", mixHex(effectiveAccent, "#ffffff", 0.08));
  root.style.setProperty("--color-indigo-600", effectiveAccent);
  root.style.setProperty("--color-indigo-700", mixHex(effectiveAccent, "#000000", 0.18));
  root.style.setProperty("--color-indigo-800", mixHex(effectiveAccent, "#000000", 0.38));
  root.style.setProperty("--color-indigo-900", mixHex(effectiveAccent, "#000000", 0.58));
  root.style.setProperty("--color-indigo-950", mixHex(effectiveAccent, "#000000", 0.76));

  // Shelf LED Bar color & intensity
  let ledHex = effectiveAccent;
  if (appearance.shelfLedMode === "white") ledHex = "#ffffff";
  else if (appearance.shelfLedMode === "warm") ledHex = "#fde68a";
  else if (appearance.shelfLedMode === "custom") ledHex = normalizeHex(appearance.shelfLedHex, "#ffffff");

  const [lr, lg, lb] = hexToRgb(ledHex);
  const ledAlpha =
    appearance.shelfLedMode === "off"
      ? 0
      : Math.max(0, Math.min(1, appearance.shelfLedIntensity / 100));
  root.style.setProperty("--shelf-led-rgb", `${lr}, ${lg}, ${lb}`);
  root.style.setProperty("--shelf-led-opacity", ledAlpha.toFixed(2));

  // Box size multiplier
  const boxScale =
    appearance.boxSize === "compact" ? 0.84 : appearance.boxSize === "large" ? 1.14 : 1.0;
  root.style.setProperty("--box-scale", String(boxScale));

  // Cabinet glass opacity
  const cabinetAlpha = Math.max(0.28, Math.min(1, appearance.shelfGlassOpacity / 100));
  root.style.setProperty("--cabinet-alpha", cabinetAlpha.toFixed(2));

  // Dataset attributes for CSS selectors
  root.dataset.shelfMaterial = appearance.shelfMaterial;
  root.dataset.shelfLed = appearance.shelfLedMode;
  root.dataset.uiRadius = appearance.uiRadius;
  root.dataset.uiFont = appearance.uiFont;
  root.dataset.boxSize = appearance.boxSize;
}

/**
 * Extracts a vibrant dominant hex color from an image URL (for Mode Caméléon).
 * Safely returns null if blocked by CORS or unreadable.
 */
const colorExtractCache = new Map<string, string | null>();

export function extractDominantColor(imageUrl: string): Promise<string | null> {
  if (!imageUrl) return Promise.resolve(null);
  if (colorExtractCache.has(imageUrl)) {
    return Promise.resolve(colorExtractCache.get(imageUrl) ?? null);
  }

  return new Promise((resolve) => {
    const img = new Image();
    if (!imageUrl.startsWith("data:")) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = 24;
        c.height = 24;
        const ctx = c.getContext("2d");
        if (!ctx) {
          colorExtractCache.set(imageUrl, null);
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;

        let bestScore = -1;
        let bestR = 99;
        let bestG = 102;
        let bestB = 241;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 180) continue;

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = (max + min) / 510; // 0..1
          const sat = max === 0 ? 0 : (max - min) / max;
          // Prefer rich, visible mid-tone saturated colors (not black, not pure white)
          if (lum < 0.16 || lum > 0.88 || sat < 0.25) continue;

          const score = sat * 1.6 + (1 - Math.abs(lum - 0.52) * 1.4);
          if (score > bestScore) {
            bestScore = score;
            bestR = r;
            bestG = g;
            bestB = b;
          }
        }

        if (bestScore < 0) {
          colorExtractCache.set(imageUrl, null);
          resolve(null);
          return;
        }

        // Slightly lift very dark colors so buttons remain crisp & readable
        const hex = rgbToHex(bestR, bestG, bestB);
        const finalHex = mixHex(hex, "#ffffff", 0.08);
        colorExtractCache.set(imageUrl, finalHex);
        resolve(finalHex);
      } catch {
        colorExtractCache.set(imageUrl, null);
        resolve(null);
      }
    };
    img.onerror = () => {
      colorExtractCache.set(imageUrl, null);
      resolve(null);
    };
    img.src = imageUrl;
  });
}

export function isVideoMediaPath(path?: string | null): boolean {
  if (!path) return false;
  const lower = path.toLowerCase().split("?")[0];
  return lower.endsWith(".mp4") || lower.endsWith(".webm");
}

export function exportAppearanceShareCode(appearance: AppearanceConfig): string {
  const { customPresets: _omit, bgMediaPath: _omitBg, ...shareable } = appearance;
  const payload = JSON.stringify({ v: 1, ...shareable });
  return `MONHUB-THEME:${btoa(unescape(encodeURIComponent(payload)))}`;
}

export function parseAppearanceShareCode(
  raw: string
): Partial<AppearanceConfig> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    let jsonStr = trimmed;
    if (trimmed.startsWith("MONHUB-THEME:")) {
      const b64 = trimmed.slice("MONHUB-THEME:".length).trim();
      jsonStr = decodeURIComponent(escape(atob(b64)));
    }
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== "object") return null;
    const out: Partial<AppearanceConfig> = {};
    if (isValidHex(parsed.accentHex)) out.accentHex = parsed.accentHex;
    if (isValidHex(parsed.secondaryHex)) out.secondaryHex = parsed.secondaryHex;
    if (typeof parsed.chameleonMode === "boolean") out.chameleonMode = parsed.chameleonMode;
    if (typeof parsed.bgEffect === "string") out.bgEffect = parsed.bgEffect as AmbientBgEffect;
    if (typeof parsed.bgEffectIntensity === "number") out.bgEffectIntensity = parsed.bgEffectIntensity;
    if (typeof parsed.bgBlur === "number") out.bgBlur = parsed.bgBlur;
    if (typeof parsed.bgDim === "number") out.bgDim = parsed.bgDim;
    if (typeof parsed.shelfMaterial === "string") out.shelfMaterial = parsed.shelfMaterial as ShelfMaterial;
    if (typeof parsed.shelfLedMode === "string") out.shelfLedMode = parsed.shelfLedMode as ShelfLedMode;
    if (isValidHex(parsed.shelfLedHex)) out.shelfLedHex = parsed.shelfLedHex;
    if (typeof parsed.shelfLedIntensity === "number") out.shelfLedIntensity = parsed.shelfLedIntensity;
    if (typeof parsed.boxSize === "string") out.boxSize = parsed.boxSize as BoxSizePreset;
    if (typeof parsed.shelfGlassOpacity === "number") out.shelfGlassOpacity = parsed.shelfGlassOpacity;
    if (typeof parsed.uiRadius === "string") out.uiRadius = parsed.uiRadius as UiRadiusPreset;
    if (typeof parsed.uiFont === "string") out.uiFont = parsed.uiFont as UiFontPreset;
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}
