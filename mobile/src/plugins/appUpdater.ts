import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

const GITHUB_LATEST_RELEASE_API =
  "https://api.github.com/repos/julesfrossard123-collab/monhub-launcher/releases/latest";

export interface AppVersionInfo {
  versionName: string;
  versionCode: number;
}

export interface UpdateDownloadProgress {
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
}

export interface MobileUpdateInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseName: string;
  releaseNotes: string;
  apkUrl: string | null;
  apkSizeBytes: number;
  releaseHtmlUrl: string;
}

interface AppUpdaterPluginInterface {
  getAppVersion(): Promise<AppVersionInfo>;
  canInstallPackages(): Promise<{ allowed: boolean }>;
  openInstallPermissionSettings(): Promise<{ opened: boolean }>;
  downloadAndInstallApk(options: { url: string }): Promise<{ status: "installing" | "permission_required" }>;
  installDownloadedApk(): Promise<{ status: "installing" | "permission_required" }>;
  addListener(
    eventName: "downloadProgress",
    listenerFunc: (progress: UpdateDownloadProgress) => void
  ): Promise<PluginListenerHandle>;
}

const AppUpdaterNative = registerPlugin<AppUpdaterPluginInterface>("AppUpdater");

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, "").split("-")[0] || "0.0.0";
}

export function compareSemver(a: string, b: string): number {
  const pa = normalizeVersion(a)
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  const pb = normalizeVersion(b)
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

export async function getInstalledAppVersion(): Promise<AppVersionInfo> {
  if (!Capacitor.isNativePlatform()) {
    return { versionName: "0.4.0", versionCode: 4 };
  }
  try {
    return await AppUpdaterNative.getAppVersion();
  } catch {
    return { versionName: "0.4.0", versionCode: 4 };
  }
}

export async function checkMobileAppUpdate(): Promise<MobileUpdateInfo> {
  const current = await getInstalledAppVersion();
  const res = await fetch(GITHUB_LATEST_RELEASE_API, {
    headers: { Accept: "application/vnd.github+json" },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Impossible de contacter GitHub (HTTP ${res.status})`);
  }
  const data = await res.json();
  const latestVersion = normalizeVersion(String(data.tag_name || ""));
  const assets: Array<{ name?: string; browser_download_url?: string; size?: number }> =
    Array.isArray(data.assets) ? data.assets : [];
  const apkAsset =
    assets.find((a) => typeof a.name === "string" && a.name.toLowerCase().endsWith(".apk")) || null;

  const hasUpdate = Boolean(
    latestVersion &&
      apkAsset?.browser_download_url &&
      compareSemver(latestVersion, current.versionName) > 0
  );

  return {
    hasUpdate,
    currentVersion: normalizeVersion(current.versionName),
    latestVersion: latestVersion || normalizeVersion(current.versionName),
    releaseName: String(data.name || `MonHub Mobile v${latestVersion}`),
    releaseNotes: String(data.body || ""),
    apkUrl: apkAsset?.browser_download_url || null,
    apkSizeBytes: typeof apkAsset?.size === "number" ? apkAsset.size : 0,
    releaseHtmlUrl: String(
      data.html_url || "https://github.com/julesfrossard123-collab/monhub-launcher/releases/latest"
    ),
  };
}

export async function downloadAndInstallMobileUpdate(
  apkUrl: string,
  onProgress?: (p: UpdateDownloadProgress) => void
): Promise<{ status: "installing" | "permission_required" | "web_opened" }> {
  if (!Capacitor.isNativePlatform()) {
    window.open(apkUrl, "_blank");
    return { status: "web_opened" };
  }
  let handle: PluginListenerHandle | null = null;
  if (onProgress) {
    handle = await AppUpdaterNative.addListener("downloadProgress", onProgress);
  }
  try {
    return await AppUpdaterNative.downloadAndInstallApk({ url: apkUrl });
  } finally {
    if (handle) {
      await handle.remove().catch(() => {});
    }
  }
}

export async function installAlreadyDownloadedApk(): Promise<{
  status: "installing" | "permission_required";
}> {
  return AppUpdaterNative.installDownloadedApk();
}
