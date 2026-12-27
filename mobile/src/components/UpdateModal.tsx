import { useState } from "react";
import { Download, Loader2, ShieldAlert, Sparkles, X } from "lucide-react";
import {
  downloadAndInstallMobileUpdate,
  installAlreadyDownloadedApk,
  type MobileUpdateInfo,
  type UpdateDownloadProgress,
} from "../plugins/appUpdater";

interface UpdateModalProps {
  update: MobileUpdateInfo;
  onDismiss: () => void;
}

function formatMb(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export function UpdateModal({ update, onDismiss }: UpdateModalProps) {
  const [phase, setPhase] = useState<"idle" | "downloading" | "permission" | "error">("idle");
  const [progress, setProgress] = useState<UpdateDownloadProgress>({
    percent: 0,
    downloadedBytes: 0,
    totalBytes: update.apkSizeBytes,
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleDownloadAndInstall = async () => {
    if (!update.apkUrl) return;
    setPhase("downloading");
    setErrorMsg(null);
    setProgress({ percent: 0, downloadedBytes: 0, totalBytes: update.apkSizeBytes });
    try {
      const res = await downloadAndInstallMobileUpdate(update.apkUrl, (p) => {
        setProgress(p);
      });
      if (res.status === "permission_required") {
        setPhase("permission");
      } else {
        setPhase("idle");
      }
    } catch (err) {
      setPhase("error");
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleInstallCached = async () => {
    setErrorMsg(null);
    try {
      const res = await installAlreadyDownloadedApk();
      if (res.status === "permission_required") {
        setPhase("permission");
      } else {
        setPhase("idle");
      }
    } catch (err) {
      setPhase("error");
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/80 p-3 backdrop-blur-md sm:items-center">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-indigo-400/35 bg-[#101526] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 bg-gradient-to-r from-indigo-600/25 to-violet-600/15 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-500/25 text-indigo-200 ring-1 ring-indigo-400/40">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-indigo-300">
                Mise à jour disponible
              </div>
              <h3 className="text-base font-black text-white">
                MonHub Mobile v{update.latestVersion}
              </h3>
              <p className="text-[11px] text-slate-300">
                Installée : v{update.currentVersion}
                {update.apkSizeBytes > 0 ? ` • ${formatMb(update.apkSizeBytes)}` : ""}
              </p>
            </div>
          </div>

          {phase !== "downloading" && (
            <button
              type="button"
              data-focusable="true"
              onClick={onDismiss}
              className="rounded-xl bg-white/8 p-1.5 text-slate-300 hover:bg-white/15"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="space-y-4 p-4">
          {update.releaseNotes && (
            <div className="max-h-36 overflow-y-auto rounded-2xl border border-white/8 bg-black/30 p-3 text-xs leading-relaxed text-slate-300 whitespace-pre-line">
              {update.releaseNotes}
            </div>
          )}

          {phase === "downloading" && (
            <div className="space-y-2 rounded-2xl border border-indigo-500/30 bg-indigo-950/35 p-3.5">
              <div className="flex items-center justify-between text-xs font-bold text-indigo-200">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Téléchargement depuis GitHub...
                </span>
                <span>{progress.percent >= 0 ? `${progress.percent} %` : "..."}</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-400 transition-all duration-200"
                  style={{ width: `${Math.max(5, Math.min(100, progress.percent || 10))}%` }}
                />
              </div>
              {progress.totalBytes > 0 && (
                <div className="text-right text-[10px] text-slate-400">
                  {formatMb(progress.downloadedBytes)} / {formatMb(progress.totalBytes)}
                </div>
              )}
            </div>
          )}

          {phase === "permission" && (
            <div className="space-y-2 rounded-2xl border border-amber-500/35 bg-amber-950/35 p-3.5 text-xs text-amber-100">
              <div className="flex items-center gap-2 font-bold text-amber-300">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                Autorisation Android requise (1 seule fois)
              </div>
              <p className="text-[11px] text-amber-100/90">
                Active <strong>« Autoriser depuis cette source »</strong> dans l&apos;écran
                Android qui vient de s&apos;ouvrir, puis reviens ici et appuie sur{" "}
                <strong>Installer maintenant</strong>. L&apos;APK est déjà téléchargé !
              </p>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-2xl border border-rose-500/35 bg-rose-950/45 p-3 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-col gap-2">
            {phase === "permission" ? (
              <button
                type="button"
                data-focusable="true"
                onClick={handleInstallCached}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-3.5 text-sm font-black text-white shadow-lg active:scale-[0.98]"
              >
                <Download className="h-4 w-4" />
                Installer maintenant
              </button>
            ) : (
              <button
                type="button"
                data-focusable="true"
                disabled={phase === "downloading" || !update.apkUrl}
                onClick={handleDownloadAndInstall}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 py-3.5 text-sm font-black text-white shadow-lg shadow-indigo-600/30 active:scale-[0.98] disabled:opacity-50"
              >
                {phase === "downloading" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                {phase === "downloading"
                  ? "Téléchargement en cours..."
                  : "Télécharger et installer"}
              </button>
            )}

            {phase !== "downloading" && (
              <button
                type="button"
                data-focusable="true"
                onClick={onDismiss}
                className="w-full rounded-2xl border border-white/10 bg-white/5 py-2.5 text-xs font-bold text-slate-300"
              >
                Plus tard
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
