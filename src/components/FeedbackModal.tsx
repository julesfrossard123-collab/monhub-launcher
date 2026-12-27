import { useEffect, useState } from "react";
import { Bug, Check, Copy, Lightbulb, MessageSquarePlus, Send, X } from "lucide-react";
import { api } from "../api";

interface FeedbackModalProps {
  open: boolean;
  onClose: () => void;
  systemInfo: string;
  hasWebhook: boolean;
  onSubmitted: (msg: string, isError?: boolean) => void;
}

type FeedbackKind = "bug" | "idea" | "other";

const GITHUB_ISSUES_URL =
  "https://github.com/julesfrossard123-collab/monhub-launcher/issues/new";

export function FeedbackModal({
  open,
  onClose,
  systemInfo,
  hasWebhook,
  onSubmitted,
}: FeedbackModalProps) {
  const [kind, setKind] = useState<FeedbackKind>("bug");
  const [author, setAuthor] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const formattedText = `[MonHub Launcher — ${
    kind === "bug" ? "BUG" : kind === "idea" ? "IDÉE" : "RETOUR"
  }]
Auteur : ${author.trim() || "Anonyme"}
Titre : ${title.trim() || "(sans titre)"}
Détails :
${message.trim()}

Infos : ${systemInfo}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formattedText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      onSubmitted("Rapport copié dans le presse-papiers !");
    } catch {
      onSubmitted("Impossible de copier dans le presse-papiers.", true);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) return;
    setSubmitting(true);
    try {
      const res = await api.submitFeedback(kind, author, title, message, systemInfo);

      if (!hasWebhook) {
        const prefix = kind === "bug" ? "[Bug]" : kind === "idea" ? "[Idée]" : "[Feedback]";
        const label = kind === "bug" ? "bug" : kind === "idea" ? "enhancement" : "";
        const issueTitle = `${prefix} ${title.trim()}`;
        const issueBody = `**Auteur :** ${author.trim() || "Anonyme"}\n\n**Description :**\n${message.trim()}\n\n---\n*Infos système : ${systemInfo}*`;
        const params = new URLSearchParams({
          title: issueTitle,
          body: issueBody,
        });
        if (label) params.set("labels", label);
        const issueUrl = `${GITHUB_ISSUES_URL}?${params.toString()}`;
        await api.launchOperaGx(issueUrl);
        onSubmitted("Page GitHub Issues ouverte avec ton rapport pré-rempli !");
      } else {
        onSubmitted(res);
      }

      setTitle("");
      setMessage("");
      onClose();
    } catch (err) {
      onSubmitted(String(err), true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-gamepad-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-2xl border border-white/12 bg-[#121622] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/30">
              <MessageSquarePlus className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Feedback &amp; Rapport de bug</h2>
              <p className="text-[11px] text-slate-400">
                {hasWebhook
                  ? "Envoi direct sur Discord + sauvegarde locale"
                  : "Ouvre automatiquement un ticket pré-rempli sur GitHub Issues"}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Kind selector */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setKind("bug")}
              className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold transition ${
                kind === "bug"
                  ? "border-rose-500/60 bg-rose-500/20 text-rose-200"
                  : "border-white/10 bg-[#0a0d14] text-slate-400 hover:text-white"
              }`}
            >
              <Bug className="h-3.5 w-3.5" />
              Bug
            </button>
            <button
              type="button"
              onClick={() => setKind("idea")}
              className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold transition ${
                kind === "idea"
                  ? "border-amber-500/60 bg-amber-500/20 text-amber-200"
                  : "border-white/10 bg-[#0a0d14] text-slate-400 hover:text-white"
              }`}
            >
              <Lightbulb className="h-3.5 w-3.5" />
              Idée
            </button>
            <button
              type="button"
              onClick={() => setKind("other")}
              className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold transition ${
                kind === "other"
                  ? "border-indigo-500/60 bg-indigo-500/20 text-indigo-200"
                  : "border-white/10 bg-[#0a0d14] text-slate-400 hover:text-white"
              }`}
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Autre
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Ton pseudo (optionnel)
              </label>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Ex: Alex"
                className="w-full rounded-xl border border-white/10 bg-[#0a0d14] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Titre *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={kind === "bug" ? "Ex: Jeu non détecté..." : "Ex: Ajouter un thème..."}
                className="w-full rounded-xl border border-white/10 bg-[#0a0d14] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Description *</label>
            <textarea
              required
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Décris le bug rencontré ou ton idée d'amélioration..."
              className="w-full resize-none rounded-xl border border-white/10 bg-[#0a0d14] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <p className="rounded-xl bg-white/[0.03] px-3 py-2 text-[11px] text-slate-400">
            Contexte inclus : <span className="text-slate-300">{systemInfo}</span>
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copié !" : "Copier le rapport"}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/5"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submitting || !title.trim() || !message.trim()}
                className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-600/25 hover:bg-indigo-500 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting
                  ? "Envoi..."
                  : hasWebhook
                    ? "Envoyer sur Discord"
                    : "Ouvrir sur GitHub"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
