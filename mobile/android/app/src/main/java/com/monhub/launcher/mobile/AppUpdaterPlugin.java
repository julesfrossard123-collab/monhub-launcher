package com.monhub.launcher.mobile;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private static final String APK_CACHE_NAME = "monhub-update.apk";
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private boolean isAllowedDownloadUrl(String url) {
        if (url == null) return false;
        return url.startsWith("https://github.com/julesfrossard123-collab/monhub-launcher/")
            || url.startsWith("https://objects.githubusercontent.com/")
            || url.startsWith("https://release-assets.githubusercontent.com/");
    }

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        try {
            PackageManager pm = getContext().getPackageManager();
            PackageInfo info = pm.getPackageInfo(getContext().getPackageName(), 0);
            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? info.getLongVersionCode()
                : info.versionCode;
            JSObject ret = new JSObject();
            ret.put("versionName", info.versionName != null ? info.versionName : "0.0.0");
            ret.put("versionCode", versionCode);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Impossible de lire la version de l'application : " + e.getMessage());
        }
    }

    @PluginMethod
    public void canInstallPackages(PluginCall call) {
        boolean allowed = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            allowed = getContext().getPackageManager().canRequestPackageInstalls();
        }
        JSObject ret = new JSObject();
        ret.put("allowed", allowed);
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        JSObject ret = new JSObject();
        ret.put("opened", true);
        call.resolve(ret);
    }

    private void launchApkInstaller(File apkFile) {
        Uri apkUri = FileProvider.getUriForFile(
            getContext(),
            getContext().getPackageName() + ".fileprovider",
            apkFile
        );
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
    }

    @PluginMethod
    public void installDownloadedApk(PluginCall call) {
        File apkFile = new File(getContext().getCacheDir(), APK_CACHE_NAME);
        if (!apkFile.exists() || apkFile.length() < 100_000) {
            call.reject("Aucun fichier APK téléchargé trouvé dans le cache.");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent settingsIntent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(settingsIntent);

            JSObject ret = new JSObject();
            ret.put("status", "permission_required");
            call.resolve(ret);
            return;
        }
        try {
            launchApkInstaller(apkFile);
            JSObject ret = new JSObject();
            ret.put("status", "installing");
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Impossible de lancer l'installateur Android : " + e.getMessage());
        }
    }

    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        String downloadUrl = call.getString("url");
        if (!isAllowedDownloadUrl(downloadUrl)) {
            call.reject("URL de téléchargement non autorisée.");
            return;
        }

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                String currentUrl = downloadUrl;
                for (int redirect = 0; redirect < 6; redirect++) {
                    if (!isAllowedDownloadUrl(currentUrl)) {
                        call.reject("Redirection vers un domaine non autorisé.");
                        return;
                    }
                    URL urlObj = new URL(currentUrl);
                    conn = (HttpURLConnection) urlObj.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15_000);
                    conn.setReadTimeout(30_000);
                    conn.setRequestProperty("User-Agent", "MonHub-Mobile-Updater");
                    int code = conn.getResponseCode();
                    if (code == HttpURLConnection.HTTP_MOVED_TEMP
                            || code == HttpURLConnection.HTTP_MOVED_PERM
                            || code == HttpURLConnection.HTTP_SEE_OTHER
                            || code == 307
                            || code == 308) {
                        String next = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (next == null || next.isEmpty()) {
                            call.reject("Redirection GitHub invalide.");
                            return;
                        }
                        currentUrl = next;
                        continue;
                    }
                    if (code != HttpURLConnection.HTTP_OK) {
                        call.reject("Erreur téléchargement GitHub (HTTP " + code + ").");
                        return;
                    }
                    break;
                }

                if (conn == null) {
                    call.reject("Connexion impossible au serveur GitHub.");
                    return;
                }

                long totalBytes = conn.getContentLengthLong();
                File tmpFile = new File(getContext().getCacheDir(), APK_CACHE_NAME + ".tmp");
                File outFile = new File(getContext().getCacheDir(), APK_CACHE_NAME);

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(tmpFile)) {
                    byte[] buffer = new byte[16_384];
                    long downloaded = 0;
                    long lastEmit = 0;
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        downloaded += read;
                        long now = System.currentTimeMillis();
                        if (now - lastEmit >= 120) {
                            lastEmit = now;
                            JSObject prog = new JSObject();
                            int pct = totalBytes > 0
                                ? (int) Math.min(99, (downloaded * 100L) / totalBytes)
                                : -1;
                            prog.put("percent", pct);
                            prog.put("downloadedBytes", downloaded);
                            prog.put("totalBytes", totalBytes);
                            notifyListeners("downloadProgress", prog);
                        }
                    }
                    out.flush();
                }

                if (outFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                }
                if (!tmpFile.renameTo(outFile)) {
                    call.reject("Impossible de finaliser le fichier APK dans le cache.");
                    return;
                }

                JSObject doneProg = new JSObject();
                doneProg.put("percent", 100);
                doneProg.put("downloadedBytes", outFile.length());
                doneProg.put("totalBytes", outFile.length());
                notifyListeners("downloadProgress", doneProg);

                // Check Android 8+ "Install unknown apps" permission
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                        && !getContext().getPackageManager().canRequestPackageInstalls()) {
                    Intent settingsIntent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getContext().getPackageName())
                    );
                    settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(settingsIntent);

                    JSObject ret = new JSObject();
                    ret.put("status", "permission_required");
                    call.resolve(ret);
                    return;
                }

                launchApkInstaller(outFile);
                JSObject ret = new JSObject();
                ret.put("status", "installing");
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Échec de la mise à jour : " + e.getMessage());
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }
}
