package com.monhub.launcher.mobile;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "CloudLauncher")
public class CloudLauncherPlugin extends Plugin {

    private static final String[][] MOONLIGHT_PACKAGES = new String[][] {
        { "com.limelight.artemis", "Artemis (Moonlight)" },
        { "com.limelight", "Moonlight" },
        { "com.limelight.noir", "Moonlight Noir" },
        { "com.limelight.root", "Moonlight (Root)" }
    };

    private String[] findInstalledMoonlight() {
        PackageManager pm = getContext().getPackageManager();
        for (String[] entry : MOONLIGHT_PACKAGES) {
            Intent launchIntent = pm.getLaunchIntentForPackage(entry[0]);
            if (launchIntent != null) {
                return entry;
            }
        }
        return null;
    }

    @PluginMethod
    public void checkMoonlight(PluginCall call) {
        String[] found = findInstalledMoonlight();
        JSObject ret = new JSObject();
        if (found != null) {
            ret.put("installed", true);
            ret.put("packageName", found[0]);
            ret.put("appName", found[1]);
        } else {
            ret.put("installed", false);
            ret.put("packageName", JSObject.NULL);
            ret.put("appName", JSObject.NULL);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void launchMoonlight(PluginCall call) {
        PackageManager pm = getContext().getPackageManager();
        String[] found = findInstalledMoonlight();
        JSObject ret = new JSObject();

        if (found != null) {
            Intent launchIntent = pm.getLaunchIntentForPackage(found[0]);
            if (launchIntent != null) {
                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(launchIntent);
                ret.put("launched", true);
                ret.put("installed", true);
                ret.put("packageName", found[0]);
                ret.put("appName", found[1]);
                call.resolve(ret);
                return;
            }
        }

        // Moonlight not installed: open Google Play Store directly on Moonlight page
        try {
            Intent marketIntent = new Intent(
                Intent.ACTION_VIEW,
                Uri.parse("market://details?id=com.limelight")
            );
            marketIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(marketIntent);
        } catch (Exception e) {
            Intent webIntent = new Intent(
                Intent.ACTION_VIEW,
                Uri.parse("https://play.google.com/store/apps/details?id=com.limelight")
            );
            webIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(webIntent);
        }

        ret.put("launched", false);
        ret.put("installed", false);
        ret.put("openedStore", true);
        call.resolve(ret);
    }
}
