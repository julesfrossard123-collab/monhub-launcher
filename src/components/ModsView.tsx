import { useEffect, useMemo, useState } from "react";
import {
  Boxes,
  Download,
  ExternalLink,
  FileCode2,
  Folder,
  FolderOpen,
  FolderPlus,
  Gamepad2,
  Layers,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../api";
import type { ModEntry, ModGameProfile, NexusModPreview } from "../types";

interface ModsViewProps {
  profiles: ModGameProfile[];
  initialSelection?: { section: "nexus" | "curseforge"; profileId?: string } | null;
  searchQuery: string;
  onRefresh: () => Promise<void>;
  onToggleSingleMod: (profile: ModGameProfile, mod: ModEntry) => Promise<void>;
  onSetVanillaMode: (profile: ModGameProfile, vanilla: boolean) => Promise<void>;
  onAddModFile: (profile: ModGameProfile, sourcePath: string) => Promise<void>;
  onAddCustomProfile: (gameName: string, folderPath: string) => Promise<void>;
  onDeleteSingleMod: (mod: ModEntry) => Promise<void>;
  onDeleteAllMods: (profile: ModGameProfile) => Promise<void>;
  onOpenUrl: (url: string) => void;
}

function formatSize(bytes: number): string {
  if (!bytes) return "";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} Mo`;
  const kb = bytes / 1024;
  return `${kb.toFixed(0)} Ko`;
}

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function resolveCover(cover?: string | null): string | null {
  if (!cover) return null;
  if (cover.startsWith("http://") || cover.startsWith("https://")) return cover;
  return api.toAssetUrl(cover);
}

export function ModsView({
  profiles,
  initialSelection,
  searchQuery,
  onToggleSingleMod,
  onSetVanillaMode,
  onAddModFile,
  onAddCustomProfile,
  onDeleteSingleMod,
  onDeleteAllMods,
  onOpenUrl,
}: ModsViewProps) {
  const [section, setSection] = useState<"nexus" | "curseforge">(
    initialSelection?.section || "nexus"
  );
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelection?.profileId || null
  );

  useEffect(() => {
    if (initialSelection) {
      setSection(initialSelection.section);
      setSelectedId(initialSelection.profileId || null);
    }
  }, [initialSelection]);
  const [localModSearch, setLocalModSearch] = useState("");
  const [modFilter, setModFilter] = useState<"all" | "on" | "off">("all");
  const [busy, setBusy] = useState(false);
  const [confirmDeleteModId, setConfirmDeleteModId] = useState<string | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);

  // Nexus Mods live preview state (cached per domain in component as well)
  const [nexusCache, setNexusCache] = useState<Record<string, NexusModPreview[]>>({});
  const [nexusLoading, setNexusLoading] = useState(false);
  const [nexusError, setNexusError] = useState<string | null>(null);

  // Add custom folder modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customFolder, setCustomFolder] = useState("");

  const nexusProfiles = useMemo(
    () => profiles.filter((p) => p.source === "nexus" || p.source === "custom"),
    [profiles]
  );

  const cfProfiles = useMemo(
    () => profiles.filter((p) => p.source === "curseforge"),
    [profiles]
  );

  const visibleProfiles = section === "nexus" ? nexusProfiles : cfProfiles;

  const activeProfile = useMemo(() => {
    if (visibleProfiles.length === 0) return null;
    return visibleProfiles.find((p) => p.id === selectedId) || visibleProfiles[0];
  }, [visibleProfiles, selectedId]);

  // Fetch Nexus Mods preview whenever a Nexus game profile is selected
  useEffect(() => {
    const domain = activeProfile?.nexusDomain;
    if (!domain) {
      setNexusError(null);
      setNexusLoading(false);
      return;
    }
    if (nexusCache[domain]) {
      setNexusError(null);
      setNexusLoading(false);
      return;
    }
    let cancelled = false;
    setNexusLoading(true);
    setNexusError(null);
    api
      .fetchNexusModsPreview(domain, 6)
      .then((mods) => {
        if (!cancelled) {
          setNexusCache((prev) => ({ ...prev, [domain]: mods }));
        }
      })
      .catch((err) => {
        if (!cancelled) setNexusError(String(err));
      })
      .finally(() => {
        if (!cancelled) setNexusLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProfile?.nexusDomain, nexusCache]);

  const filteredMods = useMemo(() => {
    if (!activeProfile) return [];
    const q = (localModSearch || searchQuery).trim().toLowerCase();
    return activeProfile.mods.filter((m) => {
      if (modFilter === "on" && !m.enabled) return false;
      if (modFilter === "off" && m.enabled) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.fileName.toLowerCase().includes(q) ||
        (m.version || "").toLowerCase().includes(q)
      );
    });
  }, [activeProfile, localModSearch, searchQuery, modFilter]);

  const handleVanillaSwitch = async (vanilla: boolean) => {
    if (!activeProfile || busy) return;
    setBusy(true);
    try {
      await onSetVanillaMode(activeProfile, vanilla);
    } finally {
      setBusy(false);
    }
  };

  const handleAddMod = async () => {
    if (!activeProfile) return;
    const picked = await api.pickModFile();
    if (picked) {
      await onAddModFile(activeProfile, picked);
    }
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim() || !customFolder.trim()) return;
    await onAddCustomProfile(customName.trim(), customFolder.trim());
    setCustomName("");
    setCustomFolder("");
    setAddModalOpen(false);
  };

  const currentNexusMods = activeProfile?.nexusDomain
    ? nexusCache[activeProfile.nexusDomain] || []
    : [];

  return (
    <div className="mx-auto max-w-7xl space-y-5 pb-12">
      {/* Top Universe Switcher: Nexus Mods Games vs Minecraft CurseForge */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-2xl border border-white/10 bg-[#0d101a]/90 p-1">
          <button
            onClick={() => {
              setSection("nexus");
              setSelectedId(null);
              setLocalModSearch("");
            }}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              section === "nexus"
                ? "accent-active text-white"
                : "text-slate-400 hover:bg-white/5 hover:text-white"
            }`}
          >
            <Gamepad2 className="h-4 w-4" />
            <span>Jeux Nexus Mods</span>
            <span className="rounded-md bg-black/35 px-1.5 py-0.5 text-[10px]">
              {nexusProfiles.length}
            </span>
          </button>

          <button
            onClick={() => {
              setSection("curseforge");
              setSelectedId(null);
              setLocalModSearch("");
            }}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
              section === "curseforge"
                ? "accent-active text-white"
                : "text-slate-400 hover:bg-white/5 hover:text-white"
            }`}
          >
            <Boxes className="h-4 w-4" />
            <span>Minecraft (CurseForge)</span>
            <span className="rounded-md bg-black/35 px-1.5 py-0.5 text-[10px]">
              {cfProfiles.length}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-300 sm:flex">
            <ShieldCheck className="h-3.5 w-3.5" />
            {section === "nexus"
              ? "Téléchargements sécurisés via Nexus Mods uniquement"
              : "Profils CurseForge détectés automatiquement"}
          </span>
          <button
            onClick={() => setAddModalOpen(true)}
            className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/8 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/15"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Ajouter un dossier
          </button>
        </div>
      </div>

      {/* Main Split View: Left Profiles Sidebar + Right Detail Workspace */}
      {visibleProfiles.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-black/25 p-12 text-center">
          <Layers className="mx-auto mb-3 h-10 w-10 text-slate-500" />
          <p className="text-sm font-bold text-white">
            {section === "curseforge"
              ? "Aucun profil Minecraft CurseForge détecté"
              : "Aucun jeu compatible Nexus Mods détecté"}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {section === "curseforge"
              ? "Installe un modpack dans CurseForge ou ajoute ton dossier mods manuellement."
              : "Clique sur « Ajouter un dossier » pour gérer les mods d'un autre jeu."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[290px_1fr]">
          {/* Left Rail: Clean List of Games or CurseForge Profiles */}
          <aside className="space-y-2 lg:max-h-[calc(100vh-190px)] lg:overflow-y-auto lg:pr-1">
            <p className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {section === "nexus"
                ? `Jeux installés sur Nexus (${visibleProfiles.length})`
                : `Profils CurseForge (${visibleProfiles.length})`}
            </p>
            <div className="space-y-1.5">
              {visibleProfiles.map((p) => {
                const isSelected = activeProfile?.id === p.id;
                const coverSrc = resolveCover(p.coverUrl);
                return (
                  <button
                    key={p.id}
                    onClick={() => {
                      setSelectedId(p.id);
                      setLocalModSearch("");
                      setModFilter("all");
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition ${
                      isSelected
                        ? "border-indigo-400/50 bg-indigo-500/18 text-white shadow-lg shadow-indigo-500/10"
                        : "border-white/8 bg-[#101420]/75 text-slate-300 hover:border-white/18 hover:bg-white/8 hover:text-white"
                    }`}
                  >
                    {section === "nexus" && coverSrc ? (
                      <img
                        src={coverSrc}
                        alt={p.gameName}
                        className="h-11 w-9 shrink-0 rounded-lg object-cover ring-1 ring-white/10"
                      />
                    ) : (
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                          p.isVanilla
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-amber-500/15 text-amber-300"
                        }`}
                      >
                        {section === "curseforge" ? (
                          <Boxes className="h-4 w-4" />
                        ) : (
                          <Gamepad2 className="h-4 w-4" />
                        )}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-bold text-white">{p.gameName}</p>
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            p.isVanilla ? "bg-emerald-400" : "bg-amber-400"
                          }`}
                          title={p.isVanilla ? "Vanilla" : "Moddé"}
                        />
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {p.mcVersion && (
                          <span className="rounded bg-indigo-500/25 px-1.5 py-0.5 text-[9px] font-bold text-indigo-200">
                            MC {p.mcVersion}
                          </span>
                        )}
                        {p.modLoader && (
                          <span className="max-w-[115px] truncate rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-slate-300">
                            {p.modLoader}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400">
                          {p.activeCount} actif{p.activeCount > 1 ? "s" : ""}
                          {p.disabledCount > 0 ? ` • ${p.disabledCount} off` : ""}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right Panel: Selected Profile Details */}
          {activeProfile && (
            <div className="min-w-0 space-y-5">
              {/* Hero Vanilla / Modded Switch Card */}
              <div
                className={`rounded-2xl border p-5 backdrop-blur-xl transition-all ${
                  activeProfile.isVanilla
                    ? "border-emerald-500/35 bg-gradient-to-r from-emerald-950/60 via-[#101920] to-[#101420]"
                    : "border-amber-500/35 bg-gradient-to-r from-amber-950/55 via-[#1a1512] to-[#101420]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-4">
                    <div
                      className={`flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl shadow-lg ${
                        activeProfile.isVanilla
                          ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40"
                          : "bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40"
                      }`}
                    >
                      {activeProfile.isVanilla ? (
                        <ShieldCheck className="h-6 w-6" />
                      ) : (
                        <ShieldAlert className="h-6 w-6" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-lg font-extrabold text-white">
                          {activeProfile.gameName}
                        </h2>
                        <span
                          className={`rounded-lg px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                            activeProfile.isVanilla
                              ? "bg-emerald-500/25 text-emerald-200"
                              : "bg-amber-500/25 text-amber-200"
                          }`}
                        >
                          {activeProfile.isVanilla ? "Mode Vanilla (Online Safe)" : "Mode Moddé"}
                        </span>
                        {activeProfile.mcVersion && (
                          <span className="rounded-lg bg-indigo-500/25 px-2 py-0.5 text-[10px] font-bold text-indigo-200">
                            Minecraft {activeProfile.mcVersion}
                          </span>
                        )}
                        {activeProfile.modLoader && (
                          <span className="rounded-lg bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-200">
                            {activeProfile.modLoader}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-300">
                        {activeProfile.kind === "gtav"
                          ? activeProfile.isVanilla
                            ? "Tous les mods, scripts, ScriptHook et .asi sont mis en quarantaine — dossier propre pour GTA Online."
                            : `${activeProfile.activeCount} élément(s) mod actif(s). Passe en mode Vanilla avant de lancer GTA Online.`
                          : `${activeProfile.activeCount} mod(s) actif(s) • ${activeProfile.disabledCount} désactivé(s) en réserve.`}
                      </p>
                      <p className="mt-0.5 truncate text-[10px] text-slate-500">
                        {activeProfile.rootPath}
                      </p>
                    </div>
                  </div>

                  {/* Instant Vanilla / Modded Toggle */}
                  <div className="flex flex-wrap items-center gap-2">
                    {!activeProfile.isVanilla ? (
                      <button
                        disabled={busy}
                        onClick={() => handleVanillaSwitch(true)}
                        className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-emerald-600/30 transition hover:bg-emerald-500 active:scale-[0.98] disabled:opacity-50"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        Passer en Vanilla
                      </button>
                    ) : activeProfile.disabledCount > 0 ? (
                      <button
                        disabled={busy}
                        onClick={() => handleVanillaSwitch(false)}
                        className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg shadow-amber-500/30 transition hover:bg-amber-400 active:scale-[0.98] disabled:opacity-50"
                      >
                        <Sparkles className="h-4 w-4" />
                        Réactiver les mods ({activeProfile.disabledCount})
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Action Bar */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={handleAddMod}
                      className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Importer un mod téléchargé
                    </button>
                    <button
                      onClick={() => api.openFolderInExplorer(activeProfile.rootPath)}
                      className="flex items-center gap-1.5 rounded-xl bg-white/8 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/15"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Ouvrir le dossier
                    </button>
                    {activeProfile.mods.length > 0 && (
                      <button
                        disabled={busy}
                        onClick={async () => {
                          if (!confirmDeleteAll) {
                            setConfirmDeleteAll(true);
                            window.setTimeout(() => setConfirmDeleteAll(false), 4000);
                            return;
                          }
                          setBusy(true);
                          setConfirmDeleteAll(false);
                          try {
                            await onDeleteAllMods(activeProfile);
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                          confirmDeleteAll
                            ? "bg-rose-600 text-white shadow-lg shadow-rose-600/30 hover:bg-rose-500"
                            : "bg-rose-500/12 text-rose-300 hover:bg-rose-500/25 hover:text-rose-200"
                        }`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {confirmDeleteAll
                          ? `Confirmer (${activeProfile.mods.length} mods) ?`
                          : "Tout désinstaller"}
                      </button>
                    )}
                  </div>

                  {activeProfile.nexusDomain && (
                    <button
                      onClick={() =>
                        onOpenUrl(`https://www.nexusmods.com/${activeProfile.nexusDomain}`)
                      }
                      className="flex items-center gap-1.5 rounded-xl bg-orange-500/20 px-3.5 py-1.5 text-xs font-bold text-orange-300 ring-1 ring-orange-500/35 transition hover:bg-orange-500/30 hover:text-orange-200"
                    >
                      <span>Voir la page Nexus Mods</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* NEXUS MODS LIVE PREVIEW SHOWCASE (only for Nexus games) */}
              {activeProfile.nexusDomain && (
                <section className="rounded-2xl border border-white/10 bg-[#0d111b]/85 p-5">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-extrabold text-white">
                          Aperçu Nexus Mods — {activeProfile.gameName}
                        </h3>
                        <span className="flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          <ShieldCheck className="h-3 w-3" />
                          Vérifié antivirus Nexus
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Mods populaires triés par recommandations. Clique sur un mod pour le
                        télécharger en sécurité sur Nexus Mods.
                      </p>
                    </div>

                    <button
                      onClick={() =>
                        onOpenUrl(`https://www.nexusmods.com/${activeProfile.nexusDomain}/mods/`)
                      }
                      className="flex items-center gap-1.5 rounded-xl border border-orange-500/30 bg-orange-500/10 px-3 py-1.5 text-xs font-bold text-orange-300 transition hover:bg-orange-500/20"
                    >
                      <span>Voir plus sur Nexus Mods</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {nexusLoading ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
                      <Loader2 className="h-4 w-4 animate-spin text-orange-400" />
                      Chargement des mods populaires depuis Nexus Mods...
                    </div>
                  ) : nexusError ? (
                    <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-4 text-xs text-rose-200">
                      {nexusError}
                    </div>
                  ) : currentNexusMods.length === 0 ? (
                    <div className="rounded-xl border border-white/8 bg-black/25 p-6 text-center text-xs text-slate-400">
                      Aucun aperçu disponible pour ce jeu — clique sur « Voir plus sur Nexus Mods ».
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {currentNexusMods.map((mod) => (
                        <div
                          key={mod.modId}
                          className="group flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#131826]/95 transition hover:border-orange-400/40"
                        >
                          <div className="relative h-32 w-full overflow-hidden bg-slate-900">
                            {mod.pictureUrl ? (
                              <img
                                src={mod.pictureUrl}
                                alt={mod.name}
                                loading="lazy"
                                className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-slate-600">
                                <Sparkles className="h-7 w-7" />
                              </div>
                            )}
                            <span className="absolute right-2 top-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-slate-200 backdrop-blur-sm">
                              v{mod.version}
                            </span>
                          </div>

                          <div className="flex flex-1 flex-col justify-between p-3.5">
                            <div>
                              <h4
                                className="line-clamp-1 text-xs font-extrabold text-white"
                                title={mod.name}
                              >
                                {mod.name}
                              </h4>
                              <p className="mt-0.5 text-[10px] text-slate-400">par {mod.author}</p>
                              <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-slate-300">
                                {mod.summary || "Voir la description complète sur Nexus Mods."}
                              </p>
                            </div>

                            <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/8 pt-2.5">
                              <div className="flex items-center gap-2.5 text-[10px] text-slate-400">
                                <span className="flex items-center gap-1">
                                  <ThumbsUp className="h-3 w-3 text-emerald-400" />
                                  {formatCount(mod.endorsements)}
                                </span>
                                <span className="flex items-center gap-1">
                                  <Download className="h-3 w-3 text-sky-400" />
                                  {formatCount(mod.downloads)}
                                </span>
                              </div>
                              <button
                                onClick={() => onOpenUrl(mod.modUrl)}
                                className="flex items-center gap-1 rounded-lg bg-orange-500/20 px-2.5 py-1 text-[10px] font-bold text-orange-300 transition hover:bg-orange-500 hover:text-white"
                              >
                                <span>Nexus</span>
                                <ExternalLink className="h-2.5 w-2.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* INSTALLED MODS LIST & ON/OFF MANAGER */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Mods installés dans ce profil ({filteredMods.length} / {activeProfile.mods.length})
                  </h3>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                      <input
                        type="text"
                        value={localModSearch}
                        onChange={(e) => setLocalModSearch(e.target.value)}
                        placeholder="Filtrer les mods..."
                        className="w-48 rounded-xl border border-white/10 bg-[#0c0f19] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>

                    <div className="inline-flex rounded-xl border border-white/10 bg-[#0c0f19] p-0.5 text-[11px] font-semibold">
                      {(["all", "on", "off"] as const).map((f) => (
                        <button
                          key={f}
                          onClick={() => setModFilter(f)}
                          className={`rounded-lg px-2.5 py-1 transition ${
                            modFilter === f
                              ? "bg-white/15 text-white"
                              : "text-slate-400 hover:text-white"
                          }`}
                        >
                          {f === "all" ? "Tous" : f === "on" ? "Actifs" : "Désactivés"}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {filteredMods.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/10 bg-black/20 p-8 text-center text-xs text-slate-400">
                    {activeProfile.mods.length === 0
                      ? "Aucun mod installé dans ce dossier. Télécharge un mod sur Nexus Mods puis clique sur « Importer un mod téléchargé »."
                      : "Aucun mod ne correspond à ce filtre."}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {filteredMods.map((mod) => (
                      <div
                        key={mod.id}
                        className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition ${
                          mod.enabled
                            ? "border-white/12 bg-[#121622]/90"
                            : "border-white/6 bg-[#0b0e16]/70 opacity-65"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          {mod.thumbnailUrl ? (
                            <img
                              src={mod.thumbnailUrl}
                              alt={mod.name}
                              loading="lazy"
                              className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-white/10"
                            />
                          ) : (
                            <div
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                                mod.isDir
                                  ? "bg-amber-500/15 text-amber-300"
                                  : "bg-indigo-500/15 text-indigo-300"
                              }`}
                            >
                              {mod.isDir ? (
                                <Folder className="h-4 w-4" />
                              ) : (
                                <FileCode2 className="h-4 w-4" />
                              )}
                            </div>
                          )}

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p
                                className="truncate text-xs font-bold text-white"
                                title={mod.fileName}
                              >
                                {mod.name}
                              </p>
                              {mod.version && (
                                <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-indigo-200">
                                  {mod.version}
                                </span>
                              )}
                            </div>
                            <p className="truncate text-[10px] text-slate-400">
                              {mod.isDir ? "Dossier" : mod.fileName}
                              {mod.sizeBytes > 0 ? ` • ${formatSize(mod.sizeBytes)}` : ""}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {mod.websiteUrl && (
                            <button
                              onClick={() => onOpenUrl(mod.websiteUrl!)}
                              title="Voir la page du mod"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => onToggleSingleMod(activeProfile, mod)}
                            className={`rounded-lg px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider transition ${
                              mod.enabled
                                ? "bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-rose-500/25 hover:text-rose-200 hover:ring-rose-500/40"
                                : "bg-white/8 text-slate-400 hover:bg-emerald-500/25 hover:text-emerald-200"
                            }`}
                          >
                            {mod.enabled ? "ON" : "OFF"}
                          </button>
                          <button
                            onClick={async () => {
                              if (confirmDeleteModId !== mod.id) {
                                setConfirmDeleteModId(mod.id);
                                window.setTimeout(
                                  () =>
                                    setConfirmDeleteModId((cur) => (cur === mod.id ? null : cur)),
                                  3500
                                );
                                return;
                              }
                              setConfirmDeleteModId(null);
                              await onDeleteSingleMod(mod);
                            }}
                            title="Désinstaller définitivement ce mod"
                            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold transition ${
                              confirmDeleteModId === mod.id
                                ? "bg-rose-600 text-white"
                                : "text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                            }`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {confirmDeleteModId === mod.id && <span>Suppr. ?</span>}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}

      {/* Add Custom Mod Folder Modal */}
      {addModalOpen && (
        <div
          data-gamepad-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/12 bg-[#121622] p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-white">Ajouter un dossier de mods</h2>
              <button
                onClick={() => setAddModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateCustom} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Nom du jeu *</label>
                <input
                  type="text"
                  required
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="Ex: Cyberpunk 2077"
                  className="w-full rounded-xl border border-white/10 bg-[#090c14] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Dossier des mods *
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={customFolder}
                    onChange={(e) => setCustomFolder(e.target.value)}
                    placeholder="C:\Jeux\...\mods"
                    className="flex-1 rounded-xl border border-white/10 bg-[#090c14] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const dir = await api.pickFolder("Sélectionner le dossier mods");
                      if (dir) setCustomFolder(dir);
                    }}
                    className="rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/15"
                  >
                    Parcourir
                  </button>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="rounded-xl px-4 py-2 text-xs text-slate-300 hover:bg-white/5"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500"
                >
                  Ajouter
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
