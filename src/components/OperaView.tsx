import { useState } from "react";
import { Compass, ExternalLink, Globe, Plus, Trash2 } from "lucide-react";
import { getBrowserMeta } from "../browsers";
import type { DetectedBrowser, OperaBookmark } from "../types";

interface OperaViewProps {
  bookmarks: OperaBookmark[];
  searchQuery: string;
  browserId: string;
  detectedBrowsers: DetectedBrowser[];
  onSelectBrowser: (browserId: string) => void;
  onLaunchOpera: (url?: string) => void;
  onAddBookmark: (title: string, url: string, color?: string) => Promise<void>;
  onRemoveBookmark: (id: string) => Promise<void>;
}

const ACCENT_COLORS = [
  "#f43f5e",
  "#6366f1",
  "#a855f7",
  "#06b6d4",
  "#10b981",
  "#f59e0b",
];

export function OperaView({
  bookmarks,
  searchQuery,
  browserId,
  detectedBrowsers,
  onSelectBrowser,
  onLaunchOpera,
  onAddBookmark,
  onRemoveBookmark,
}: OperaViewProps) {
  const browser = getBrowserMeta(browserId);
  const [quickUrl, setQuickUrl] = useState("");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [color, setColor] = useState(ACCENT_COLORS[0]);
  const [adding, setAdding] = useState(false);

  const q = searchQuery.trim().toLowerCase();
  const filtered = bookmarks.filter(
    (b) => !q || b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q)
  );

  const handleQuickOpen = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickUrl.trim()) {
      onLaunchOpera();
      return;
    }
    onLaunchOpera(quickUrl.trim());
    setQuickUrl("");
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !url.trim()) return;
    setAdding(true);
    try {
      await onAddBookmark(title.trim(), url.trim(), color);
      setTitle("");
      setUrl("");
    } finally {
      setAdding(false);
    }
  };

  const formatHost = (rawUrl: string) => {
    try {
      const normalized = rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`;
      return new URL(normalized).hostname.replace(/^www\./, "");
    } catch {
      return rawUrl;
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Hero Launch Card */}
      <div
        className={`rounded-2xl border bg-gradient-to-r p-6 ${browser.heroBorder} ${browser.heroBg}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br shadow-lg ${browser.iconBg}`}
            >
              <Compass className="h-6 w-6 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">{browser.name}</h2>
              <p className="text-xs text-slate-400">
                Lance {browser.shortName} ou ouvre instantanément tes sites favoris
              </p>
            </div>
          </div>

          <button
            onClick={() => onLaunchOpera()}
            className={`flex items-center gap-2 rounded-xl bg-gradient-to-r px-5 py-2.5 text-xs font-bold text-white shadow-lg transition hover:brightness-110 active:scale-[0.98] ${browser.buttonBg}`}
          >
            <Compass className="h-4 w-4" />
            Lancer {browser.shortName}
          </button>
        </div>

        {/* Quick Browser Switcher */}
        {detectedBrowsers.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium text-slate-400">Navigateur :</span>
            {detectedBrowsers
              .filter((b) => b.installed || b.id === browserId)
              .map((b) => {
                const active = b.id === browserId;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onSelectBrowser(b.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? "bg-white/20 text-white ring-1 ring-white/30"
                        : "bg-black/30 text-slate-400 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {b.name}
                  </button>
                );
              })}
          </div>
        )}

        {/* Quick URL launcher */}
        <form onSubmit={handleQuickOpen} className="mt-4 flex gap-2">
          <div className="relative flex-1">
            <Globe className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={quickUrl}
              onChange={(e) => setQuickUrl(e.target.value)}
              placeholder={`Entrer une URL à ouvrir dans ${browser.shortName} (ex: twitch.tv, youtube.com)...`}
              className="w-full rounded-xl border border-white/10 bg-black/40 py-2.5 pl-10 pr-4 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-white/10 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/15"
          >
            Ouvrir
          </button>
        </form>
      </div>

      {/* Add Favorite Form */}
      <form
        onSubmit={handleAdd}
        className="rounded-2xl border border-white/8 bg-[#121622] p-5"
      >
        <h3 className="mb-3 text-sm font-semibold text-white">Ajouter un lien favori</h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Nom (ex: YouTube)"
            className="rounded-xl border border-white/10 bg-[#0a0d14] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none md:col-span-4"
          />
          <input
            type="text"
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://..."
            className="rounded-xl border border-white/10 bg-[#0a0d14] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none md:col-span-5"
          />
          <div className="flex items-center justify-between gap-2 md:col-span-3">
            <div className="flex items-center gap-1.5">
              {ACCENT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`h-5 w-5 rounded-full transition ${
                    color === c ? "scale-110 ring-2 ring-white" : "opacity-60 hover:opacity-100"
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <button
              type="submit"
              disabled={adding || !title.trim() || !url.trim()}
              className="flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Ajouter
            </button>
          </div>
        </div>
      </form>

      {/* Bookmarks Grid */}
      <div>
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Favoris {browser.shortName} ({filtered.length})
        </h3>
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 p-8 text-center text-xs text-slate-400">
            Aucun favori pour le moment. Ajoute tes sites préférés ci-dessus.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map((bm) => (
              <div
                key={bm.id}
                tabIndex={0}
                role="button"
                data-gamepad-focusable="true"
                onClick={() => onLaunchOpera(bm.url)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onLaunchOpera(bm.url);
                  }
                }}
                className="group relative flex cursor-pointer items-center justify-between rounded-2xl border border-white/8 bg-[#121622] p-4 transition-all hover:-translate-y-0.5 hover:border-rose-500/40 hover:bg-[#171c2b] focus:-translate-y-0.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white shadow-md"
                    style={{ backgroundColor: bm.color || "#f43f5e" }}
                  >
                    {bm.title.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{bm.title}</p>
                    <p className="truncate text-[11px] text-slate-400">{formatHost(bm.url)}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <span className="rounded-lg p-1.5 text-slate-500 group-hover:text-rose-400">
                    <ExternalLink className="h-4 w-4" />
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveBookmark(bm.id);
                    }}
                    title="Supprimer ce favori"
                    className="rounded-lg p-1.5 text-slate-500 opacity-0 transition hover:bg-rose-500/20 hover:text-rose-400 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
