import { useEffect, useMemo, useState } from "react";
import {
  ExternalLink,
  Gamepad2,
  KeyRound,
  MessageCircle,
  RefreshCw,
  Settings2,
  Users,
} from "lucide-react";
import { api } from "../api";
import type { AppConfig, SteamFriend } from "../types";

interface FriendsViewProps {
  config: AppConfig;
  friends: SteamFriend[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  onRefresh: () => void;
  onSaveSteamCreds: (apiKey: string, steamId: string) => Promise<void>;
  onOpenChat: (steamId: string) => void;
  onOpenUrl: (url: string) => void;
}

function getStatusInfo(friend: SteamFriend): {
  label: string;
  dot: string;
  text: string;
  ring: string;
} {
  if (friend.gameExtraInfo) {
    return {
      label: `En jeu : ${friend.gameExtraInfo}`,
      dot: "bg-emerald-400 shadow-[0_0_8px_#34d399]",
      text: "text-emerald-300",
      ring: "ring-emerald-400/60",
    };
  }
  if (friend.personaState === 1 || friend.personaState === 5 || friend.personaState === 6) {
    return {
      label: "En ligne",
      dot: "bg-sky-400 shadow-[0_0_8px_#38bdf8]",
      text: "text-sky-300",
      ring: "ring-sky-400/50",
    };
  }
  if (friend.personaState > 0) {
    return {
      label: friend.personaState === 2 ? "Occupé" : "Absent",
      dot: "bg-amber-400",
      text: "text-amber-300",
      ring: "ring-amber-400/40",
    };
  }
  return {
    label: "Hors ligne",
    dot: "bg-slate-600",
    text: "text-slate-500",
    ring: "ring-white/10",
  };
}

export function FriendsView({
  config,
  friends,
  loading,
  error,
  searchQuery,
  onRefresh,
  onSaveSteamCreds,
  onOpenChat,
  onOpenUrl,
}: FriendsViewProps) {
  const [detectedId, setDetectedId] = useState<string>("");
  const [apiKeyInput, setApiKeyInput] = useState(config.steamApiKey || "");
  const [steamIdInput, setSteamIdInput] = useState(config.steamId || "");
  const [showSetup, setShowSetup] = useState(false);
  const [filterMode, setFilterMode] = useState<"all" | "online" | "ingame">("all");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .detectSteamId()
      .then((id) => {
        if (id) {
          setDetectedId(id);
          setSteamIdInput((prev) => prev || id);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setApiKeyInput(config.steamApiKey || "");
    if (config.steamId) setSteamIdInput(config.steamId);
    if (config.steamApiKey) setShowSetup(false);
  }, [config.steamApiKey, config.steamId]);

  const counts = useMemo(() => {
    let ingame = 0;
    let online = 0;
    for (const f of friends) {
      if (f.gameExtraInfo) {
        ingame++;
        online++;
      } else if (f.personaState > 0) {
        online++;
      }
    }
    return { all: friends.length, online, ingame };
  }, [friends]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return friends.filter((f) => {
      if (filterMode === "ingame" && !f.gameExtraInfo) return false;
      if (filterMode === "online" && f.personaState === 0 && !f.gameExtraInfo) return false;
      if (!q) return true;
      return (
        f.personaName.toLowerCase().includes(q) ||
        (f.gameExtraInfo && f.gameExtraInfo.toLowerCase().includes(q))
      );
    });
  }, [friends, filterMode, searchQuery]);

  const handleSubmitSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSteamCreds(apiKeyInput.trim(), steamIdInput.trim() || detectedId);
      setShowSetup(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-sky-500/20 bg-gradient-to-r from-sky-950/50 via-[#121926] to-[#121622] p-5">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 shadow-lg shadow-sky-600/30">
            <Users className="h-6 w-6 text-white" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Amis Steam en direct</h2>
            <p className="text-xs text-slate-400">
              {counts.ingame} en jeu • {counts.online} en ligne • {counts.all} amis au total
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowSetup((s) => !s)}
            className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Configurer Steam
          </button>

          <button
            onClick={onRefresh}
            disabled={loading}
            className="flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-sky-600/25 transition hover:bg-sky-500 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Actualiser
          </button>
        </div>
      </div>

      {/* Steam API Key Setup Card */}
      {showSetup && (
        <form
          onSubmit={handleSubmitSetup}
          className="rounded-2xl border border-sky-500/25 bg-[#121622] p-6 shadow-xl"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <KeyRound className="h-5 w-5 text-sky-400" />
              <div>
                <h3 className="text-sm font-bold text-white">
                  Configuration Steam (sans clé API requise !)
                </h3>
                <p className="text-[11px] text-slate-400">
                  Ta liste d&apos;amis se charge automatiquement via ton profil public Steam. La
                  clé API est entièrement optionnelle.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                SteamID64 {detectedId ? "(détecté automatiquement)" : ""}
              </label>
              <input
                type="text"
                value={steamIdInput}
                onChange={(e) => setSteamIdInput(e.target.value)}
                placeholder={detectedId || "7656119..."}
                className="w-full rounded-xl border border-white/10 bg-[#0a0d14] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Clé Steam Web API (optionnelle)
              </label>
              <input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder="Laisser vide pour le mode automatique..."
                className="w-full rounded-xl border border-white/10 bg-[#0a0d14] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500">
              Astuce : dans Steam → Modifier le profil → Confidentialité, vérifie que « Liste
              d&apos;amis » est en Public.
            </p>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {saving ? "Chargement..." : "Enregistrer et actualiser"}
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-950/40 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Filter Pills */}
      {friends.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setFilterMode("all")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              filterMode === "all"
                ? "bg-sky-500 text-slate-950 shadow"
                : "bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            Tous ({counts.all})
          </button>
          <button
            onClick={() => setFilterMode("online")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              filterMode === "online"
                ? "bg-sky-500 text-slate-950 shadow"
                : "bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            En ligne ({counts.online})
          </button>
          <button
            onClick={() => setFilterMode("ingame")}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              filterMode === "ingame"
                ? "bg-emerald-500 text-slate-950 shadow"
                : "bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            <Gamepad2 className="h-3.5 w-3.5" />
            En jeu ({counts.ingame})
          </button>
        </div>
      )}

      {/* Friends Grid */}
      {loading ? (
        <div className="flex py-14 items-center justify-center text-sm text-slate-400">
          Chargement de tes amis Steam...
        </div>
      ) : friends.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((friend) => {
            const st = getStatusInfo(friend);
            return (
              <div
                key={friend.steamId}
                className="group flex items-center justify-between gap-3 rounded-2xl border border-white/8 bg-[#121622] p-3.5 transition hover:border-sky-500/40 hover:bg-[#171d2d]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="relative shrink-0">
                    {friend.avatarUrl ? (
                      <img
                        src={friend.avatarUrl}
                        alt={friend.personaName}
                        loading="lazy"
                        className={`h-11 w-11 rounded-xl object-cover ring-2 ${st.ring}`}
                      />
                    ) : (
                      <div
                        className={`flex h-11 w-11 items-center justify-center rounded-xl bg-sky-900/60 text-sm font-bold text-sky-200 ring-2 ${st.ring}`}
                      >
                        {friend.personaName.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-[#121622] ${st.dot}`}
                    />
                  </div>

                  <div className="min-w-0">
                    <p
                      className="truncate text-sm font-bold text-white"
                      title={friend.personaName}
                    >
                      {friend.personaName}
                    </p>
                    <p className={`truncate text-[11px] font-medium ${st.text}`} title={st.label}>
                      {st.label}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    onClick={() => onOpenChat(friend.steamId)}
                    title="Ouvrir le chat Steam"
                    className="rounded-lg bg-white/5 p-2 text-slate-300 transition hover:bg-sky-600 hover:text-white"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => onOpenUrl(friend.profileUrl)}
                    title="Voir le profil Steam"
                    className="rounded-lg bg-white/5 p-2 text-slate-400 transition hover:bg-white/15 hover:text-white"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
