import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Volume2 } from "lucide-react";

export const AUDIO_OUT_KEY = "monhub_audio_output_device_id";

export function getSavedAudioOutputId(): string {
  try {
    return localStorage.getItem(AUDIO_OUT_KEY) || "";
  } catch {
    return "";
  }
}

export async function applyOutputSink(
  el: HTMLMediaElement | null,
  deviceId?: string
): Promise<void> {
  if (!el) return;
  const target = deviceId ?? getSavedAudioOutputId();
  if (!target) return;
  const sinkable = el as HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> };
  if (typeof sinkable.setSinkId === "function") {
    try {
      await sinkable.setSinkId(target);
    } catch {
      // ignore if device was unplugged
    }
  }
}

/** Generates a tiny in-memory stereo chime WAV so testing output device needs zero external assets or TTS */
function createTestChimeWavUrl(): string {
  const sampleRate = 44100;
  const durationSec = 0.45;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const freq = t < 0.18 ? 523.25 : 659.25; // C5 -> E5 pleasant chime
    const env = Math.exp(-t * 6.5);
    const sample = Math.sin(2 * Math.PI * freq * t) * env * 0.35;
    view.setInt16(44 + i * 2, Math.max(-32767, Math.min(32767, Math.round(sample * 32767))), true);
  }

  const blob = new Blob([buffer], { type: "audio/wav" });
  return URL.createObjectURL(blob);
}

interface AudioSettingsSectionProps {
  onNotify: (message: string, isError?: boolean) => void;
}

export function AudioSettingsSection({ onNotify }: AudioSettingsSectionProps) {
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedOut, setSelectedOut] = useState<string>(() => getSavedAudioOutputId());
  const [loading, setLoading] = useState(false);

  const loadDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    setLoading(true);
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setOutputs(list.filter((d) => d.kind === "audiooutput"));
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDevices();
  }, [loadDevices]);

  const handleSelectOut = (id: string) => {
    setSelectedOut(id);
    try {
      if (id) localStorage.setItem(AUDIO_OUT_KEY, id);
      else localStorage.removeItem(AUDIO_OUT_KEY);
    } catch {}
    window.dispatchEvent(new CustomEvent("monhub-audio-devices-changed"));
    onNotify("Périphérique de sortie audio sauvegardé !");
  };

  const handleTestSound = async () => {
    const url = createTestChimeWavUrl();
    try {
      const audio = new Audio(url);
      await applyOutputSink(audio, selectedOut);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch (err) {
      URL.revokeObjectURL(url);
      onNotify(`Impossible de lire le son test : ${String(err)}`, true);
    }
  };

  return (
    <section className="rounded-2xl border border-white/10 bg-[#101420]/85 p-6 backdrop-blur-xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/30">
            <Volume2 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">Sortie Audio du Launcher</h2>
            <p className="text-xs text-slate-400">
              Choisis le casque ou les enceintes utilisés par le lecteur vidéo intégré de MonHub
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadDevices}
          className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/12"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Actualiser
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/8 bg-[#0b0e18] p-4">
        <select
          value={selectedOut}
          onChange={(e) => handleSelectOut(e.target.value)}
          className="min-w-[240px] flex-1 rounded-xl border border-white/10 bg-[#121726] px-3 py-2.5 text-xs text-white focus:border-indigo-400 focus:outline-none"
        >
          <option value="">Périphérique par défaut de Windows</option>
          {outputs.map((d, idx) => (
            <option key={d.deviceId || idx} value={d.deviceId}>
              {d.label || `Sortie audio #${idx + 1}`}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleTestSound}
          className="rounded-xl border border-sky-400/35 bg-sky-500/15 px-4 py-2.5 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
        >
          Tester le son
        </button>
      </div>
    </section>
  );
}
