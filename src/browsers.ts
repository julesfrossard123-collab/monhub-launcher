export interface BrowserMeta {
  id: string;
  name: string;
  shortName: string;
  accentDot: string;
  dockBorder: string;
  dockBg: string;
  dockText: string;
  buttonBg: string;
  heroBg: string;
  heroBorder: string;
  iconBg: string;
}

export const BROWSER_META: Record<string, BrowserMeta> = {
  opera_gx: {
    id: "opera_gx",
    name: "Opera GX",
    shortName: "Opera GX",
    accentDot: "bg-rose-500 shadow-[0_0_8px_#f43f5e]",
    dockBorder: "border-rose-500/20",
    dockBg: "from-rose-500/10 to-slate-900/60",
    dockText: "text-rose-300",
    buttonBg: "from-rose-600 to-pink-600 shadow-rose-600/25",
    heroBg: "from-rose-950/50 via-[#14111d] to-[#121622]",
    heroBorder: "border-rose-500/20",
    iconBg: "from-rose-500 to-pink-600 shadow-rose-600/30",
  },
  chrome: {
    id: "chrome",
    name: "Google Chrome",
    shortName: "Chrome",
    accentDot: "bg-sky-400 shadow-[0_0_8px_#38bdf8]",
    dockBorder: "border-sky-500/25",
    dockBg: "from-sky-500/12 to-slate-900/60",
    dockText: "text-sky-300",
    buttonBg: "from-sky-600 to-blue-600 shadow-sky-600/25",
    heroBg: "from-sky-950/50 via-[#111726] to-[#121622]",
    heroBorder: "border-sky-500/25",
    iconBg: "from-sky-500 to-blue-600 shadow-sky-600/30",
  },
  firefox: {
    id: "firefox",
    name: "Mozilla Firefox",
    shortName: "Firefox",
    accentDot: "bg-orange-500 shadow-[0_0_8px_#f97316]",
    dockBorder: "border-orange-500/25",
    dockBg: "from-orange-500/12 to-slate-900/60",
    dockText: "text-orange-300",
    buttonBg: "from-orange-600 to-amber-600 shadow-orange-600/25",
    heroBg: "from-orange-950/50 via-[#1c1412] to-[#121622]",
    heroBorder: "border-orange-500/25",
    iconBg: "from-orange-500 to-amber-500 shadow-orange-600/30",
  },
  brave: {
    id: "brave",
    name: "Brave",
    shortName: "Brave",
    accentDot: "bg-amber-500 shadow-[0_0_8px_#f59e0b]",
    dockBorder: "border-amber-500/25",
    dockBg: "from-amber-500/12 to-slate-900/60",
    dockText: "text-amber-300",
    buttonBg: "from-amber-600 to-orange-600 shadow-amber-600/25",
    heroBg: "from-amber-950/45 via-[#1a1510] to-[#121622]",
    heroBorder: "border-amber-500/25",
    iconBg: "from-amber-500 to-orange-600 shadow-amber-600/30",
  },
  edge: {
    id: "edge",
    name: "Microsoft Edge",
    shortName: "Edge",
    accentDot: "bg-cyan-400 shadow-[0_0_8px_#22d3ee]",
    dockBorder: "border-cyan-500/25",
    dockBg: "from-cyan-500/12 to-slate-900/60",
    dockText: "text-cyan-300",
    buttonBg: "from-cyan-600 to-teal-600 shadow-cyan-600/25",
    heroBg: "from-cyan-950/50 via-[#0f1922] to-[#121622]",
    heroBorder: "border-cyan-500/25",
    iconBg: "from-cyan-500 to-teal-600 shadow-cyan-600/30",
  },
  opera: {
    id: "opera",
    name: "Opera",
    shortName: "Opera",
    accentDot: "bg-red-500 shadow-[0_0_8px_#ef4444]",
    dockBorder: "border-red-500/25",
    dockBg: "from-red-500/12 to-slate-900/60",
    dockText: "text-red-300",
    buttonBg: "from-red-600 to-rose-600 shadow-red-600/25",
    heroBg: "from-red-950/50 via-[#1a1114] to-[#121622]",
    heroBorder: "border-red-500/25",
    iconBg: "from-red-500 to-rose-600 shadow-red-600/30",
  },
  vivaldi: {
    id: "vivaldi",
    name: "Vivaldi",
    shortName: "Vivaldi",
    accentDot: "bg-red-500 shadow-[0_0_8px_#ef4444]",
    dockBorder: "border-red-500/25",
    dockBg: "from-red-500/12 to-slate-900/60",
    dockText: "text-red-300",
    buttonBg: "from-red-600 to-pink-600 shadow-red-600/25",
    heroBg: "from-red-950/50 via-[#1a1116] to-[#121622]",
    heroBorder: "border-red-500/25",
    iconBg: "from-red-500 to-pink-600 shadow-red-600/30",
  },
  custom: {
    id: "custom",
    name: "Navigateur Web",
    shortName: "Navigateur",
    accentDot: "bg-indigo-400 shadow-[0_0_8px_#818cf8]",
    dockBorder: "border-indigo-500/25",
    dockBg: "from-indigo-500/12 to-slate-900/60",
    dockText: "text-indigo-300",
    buttonBg: "from-indigo-600 to-violet-600 shadow-indigo-600/25",
    heroBg: "from-indigo-950/50 via-[#131424] to-[#121622]",
    heroBorder: "border-indigo-500/25",
    iconBg: "from-indigo-500 to-violet-600 shadow-indigo-600/30",
  },
};

export function getBrowserMeta(browserId?: string | null): BrowserMeta {
  if (browserId && BROWSER_META[browserId]) {
    return BROWSER_META[browserId];
  }
  return BROWSER_META.opera_gx;
}
