import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  RemoteApiClient,
  connectToPc,
  loadPairingProfile,
  savePairingProfile,
} from "./api/remoteClient";
import { AppShell } from "./components/AppShell";
import { CloudStreamPlayer } from "./components/CloudStreamPlayer";
import { ComingSoonTab } from "./components/ComingSoonTab";
import { GamesTab } from "./components/GamesTab";
import { MobilePlayer } from "./components/MobilePlayer";
import { PairingScreen } from "./components/PairingScreen";
import { PcStatusTab } from "./components/PcStatusTab";
import { UpdateModal } from "./components/UpdateModal";
import { VideosTab } from "./components/VideosTab";
import { useMobileGamepad } from "./hooks/useMobileGamepad";
import { checkMobileAppUpdate, type MobileUpdateInfo } from "./plugins/appUpdater";
import type {
  ConnectionState,
  MobileTab,
  PairingProfile,
  RemoteMediaItem,
  StreamQuality,
  VideoWatchProgress,
} from "./types";

const TAB_ORDER: MobileTab[] = ["videos", "games", "music", "mods", "pc"];

export function App() {
  const [profile, setProfile] = useState<PairingProfile | null>(() => loadPairingProfile());
  const [repairing, setRepairing] = useState(false);
  const [activeTab, setActiveTab] = useState<MobileTab>("videos");
  const [reconnecting, setReconnecting] = useState(false);
  const [connection, setConnection] = useState<ConnectionState>({
    route: "offline",
    activeBaseUrl: null,
    latencyMs: null,
    pcName: loadPairingProfile()?.pcName || "MonHub PC",
    ffmpegAvailable: false,
    hwEncoder: "none",
  });
  const [mediaItems, setMediaItems] = useState<RemoteMediaItem[]>([]);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [activeVideo, setActiveVideo] = useState<RemoteMediaItem | null>(null);
  const [cloudStreamTitle, setCloudStreamTitle] = useState<string | null>(null);
  const [pendingUpdate, setPendingUpdate] = useState<MobileUpdateInfo | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);

  const playerHandlersRef = useRef<{
    onPlayPause?: () => void;
    onSeekDelta?: (secs: number) => void;
    onBack?: () => void;
    onActionY?: () => void;
  }>({});
  const gamesModalCloseRef = useRef<(() => void) | null>(null);

  const client = useMemo(() => {
    if (!profile || !connection.activeBaseUrl) return null;
    return new RemoteApiClient(connection.activeBaseUrl, profile.token);
  }, [profile, connection.activeBaseUrl]);

  const performConnect = useCallback(async (targetProfile: PairingProfile) => {
    setReconnecting(true);
    try {
      const conn = await connectToPc(targetProfile);
      setConnection(conn);
    } finally {
      setReconnecting(false);
    }
  }, []);

  // Auto-check GitHub Releases for a newer MonHub Mobile APK shortly after launch
  useEffect(() => {
    const timer = window.setTimeout(() => {
      checkMobileAppUpdate()
        .then((info) => {
          if (info.hasUpdate) {
            setPendingUpdate(info);
            setShowUpdateModal(true);
          }
        })
        .catch(() => {
          // silent if offline on startup
        });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  // Auto-connect on startup and when network comes back online
  useEffect(() => {
    if (!profile) return;
    performConnect(profile);
    const onOnline = () => performConnect(profile);
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [profile, performConnect]);

  // Fetch media list whenever connected
  const loadMedia = useCallback(async () => {
    if (!client) return;
    setLoadingMedia(true);
    try {
      const list = await client.getMediaList();
      setMediaItems(list);
    } catch {
      // handled via offline status on reconnect
    } finally {
      setLoadingMedia(false);
    }
  }, [client]);

  useEffect(() => {
    if (client) loadMedia();
  }, [client, loadMedia]);

  const handleRescan = useCallback(async () => {
    if (!client) return;
    const list = await client.rescanMedia();
    setMediaItems(list);
  }, [client]);

  const handleProgressUpdated = useCallback(
    (mediaId: string, progress: VideoWatchProgress | null) => {
      setMediaItems((prev) =>
        prev.map((m) => (m.mediaId === mediaId ? { ...m, progress } : m))
      );
    },
    []
  );

  const handleUpdateDefaultQuality = (defaultQuality: StreamQuality) => {
    if (!profile) return;
    const next = { ...profile, defaultQuality };
    setProfile(next);
    savePairingProfile(next);
  };

  const handlePaired = (nextProfile: PairingProfile, conn: ConnectionState) => {
    savePairingProfile(nextProfile);
    setProfile(nextProfile);
    setConnection(conn);
    setRepairing(false);
  };

  const handleDisconnect = () => {
    savePairingProfile(null);
    setProfile(null);
    setMediaItems([]);
    setActiveVideo(null);
    setConnection({
      route: "offline",
      activeBaseUrl: null,
      latencyMs: null,
      pcName: "MonHub PC",
      ffmpegAvailable: false,
      hwEncoder: "none",
    });
  };

  const gamepad = useMobileGamepad({
    disabled: !profile || repairing || Boolean(cloudStreamTitle),
    playerActive: Boolean(activeVideo),
    onNextTab: () =>
      setActiveTab((prev) => TAB_ORDER[(TAB_ORDER.indexOf(prev) + 1) % TAB_ORDER.length]),
    onPrevTab: () =>
      setActiveTab(
        (prev) => TAB_ORDER[(TAB_ORDER.indexOf(prev) - 1 + TAB_ORDER.length) % TAB_ORDER.length]
      ),
    onPlayPause: () => playerHandlersRef.current.onPlayPause?.(),
    onSeekDelta: (s) => playerHandlersRef.current.onSeekDelta?.(s),
    onBack: () => {
      if (activeVideo) {
        playerHandlersRef.current.onBack?.();
      } else if (gamesModalCloseRef.current) {
        gamesModalCloseRef.current();
      }
    },
    onActionY: () => {
      if (activeVideo) playerHandlersRef.current.onActionY?.();
    },
  });

  if (!profile || repairing) {
    return (
      <PairingScreen
        existingProfile={profile}
        onPaired={handlePaired}
        onCancel={profile ? () => setRepairing(false) : undefined}
      />
    );
  }

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        connection={connection}
        reconnecting={reconnecting}
        onReconnect={() => performConnect(profile)}
        gamepadConnected={gamepad.connected}
      >
        {activeTab === "videos" && (
          <VideosTab
            client={client}
            items={mediaItems}
            loading={loadingMedia}
            onRescan={handleRescan}
            onPlayItem={setActiveVideo}
          />
        )}

        {activeTab === "games" && (
          <GamesTab
            client={client}
            route={connection.route}
            gamepadConnected={gamepad.connected}
            onStartCloudStream={(title) => setCloudStreamTitle(title)}
            onModalStateChange={(open, closeFn) => {
              gamesModalCloseRef.current = open && closeFn ? closeFn : null;
            }}
          />
        )}

        {(activeTab === "music" || activeTab === "mods") && (
          <ComingSoonTab tab={activeTab} />
        )}

        {activeTab === "pc" && (
          <PcStatusTab
            profile={profile}
            connection={connection}
            client={client}
            reconnecting={reconnecting}
            onReconnect={() => performConnect(profile)}
            onUpdateDefaultQuality={handleUpdateDefaultQuality}
            onOpenRepair={() => setRepairing(true)}
            onDisconnect={handleDisconnect}
            onUpdateAvailable={(info) => {
              setPendingUpdate(info);
              setShowUpdateModal(true);
            }}
          />
        )}
      </AppShell>

      {cloudStreamTitle && client && (
        <CloudStreamPlayer
          client={client}
          title={cloudStreamTitle}
          initialPreset={connection.route === "lan" ? "1080p60" : "720p60"}
          onClose={() => setCloudStreamTitle(null)}
        />
      )}

      {showUpdateModal && pendingUpdate && (
        <UpdateModal
          update={pendingUpdate}
          onDismiss={() => setShowUpdateModal(false)}
        />
      )}

      {activeVideo && client && (
        <MobilePlayer
          client={client}
          route={connection.route}
          item={activeVideo}
          defaultQuality={profile.defaultQuality}
          onProgressUpdated={handleProgressUpdated}
          onClose={() => setActiveVideo(null)}
          registerGamepadHandlers={(h) => {
            playerHandlersRef.current = h;
          }}
        />
      )}
    </>
  );
}

export default App;
