import { Capacitor, registerPlugin } from "@capacitor/core";

export interface MoonlightCheckResult {
  installed: boolean;
  packageName?: string | null;
  appName?: string | null;
}

export interface MoonlightLaunchResult {
  launched: boolean;
  installed: boolean;
  packageName?: string | null;
  appName?: string | null;
  openedStore?: boolean;
}

interface CloudLauncherPluginInterface {
  checkMoonlight(): Promise<MoonlightCheckResult>;
  launchMoonlight(): Promise<MoonlightLaunchResult>;
}

const CloudLauncherNative = registerPlugin<CloudLauncherPluginInterface>("CloudLauncher");

export async function checkMoonlightInstalled(): Promise<MoonlightCheckResult> {
  if (!Capacitor.isNativePlatform()) {
    return { installed: false, packageName: null, appName: null };
  }
  try {
    return await CloudLauncherNative.checkMoonlight();
  } catch {
    return { installed: false, packageName: null, appName: null };
  }
}

export async function openMoonlightApp(): Promise<MoonlightLaunchResult> {
  if (!Capacitor.isNativePlatform()) {
    window.open("https://play.google.com/store/apps/details?id=com.limelight", "_blank");
    return { launched: false, installed: false, openedStore: true };
  }
  try {
    return await CloudLauncherNative.launchMoonlight();
  } catch {
    window.open("https://play.google.com/store/apps/details?id=com.limelight", "_blank");
    return { launched: false, installed: false, openedStore: true };
  }
}
