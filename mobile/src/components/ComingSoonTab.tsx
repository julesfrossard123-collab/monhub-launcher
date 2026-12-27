import { Disc3, Gamepad2, Layers, Sparkles } from "lucide-react";
import type { MobileTab } from "../types";

interface ComingSoonTabProps {
  tab: Exclude<MobileTab, "videos" | "pc">;
}

const META = {
  music: {
    phase: "Phase 2",
    icon: Disc3,
    title: "Platine Vinyle 3D Tactile",
    desc: "Contrôle Spotify et Deezer sur ton PC depuis ton téléphone avec la vraie platine vinyle 3D interactive, tes playlists, albums et titres likés.",
    highlights: [
      "Platine vinyle 3D tactile adaptée au format mobile",
      "Lecture / Pause / Volume / Shuffle / Cœur Spotify en direct",
      "Navigation dans tes albums, playlists et découvertes",
    ],
  },
  mods: {
    phase: "Phase 2",
    icon: Layers,
    title: "Gestionnaire de Mods à distance",
    desc: "Gère tes profils Nexus Mods et Minecraft CurseForge directement depuis ton téléphone avant même de rentrer chez toi.",
    highlights: [
      "Bascule instantanée Vanilla / Moddé (GTA V, Fallout, Minecraft...)",
      "Activation / désactivation de chaque mod en 1 tap",
      "Envoi de fichiers mods et édition de configurations à distance",
    ],
  },
  games: {
    phase: "Phase 3",
    icon: Gamepad2,
    title: "Bibliothèque 3D & Cloud Gaming",
    desc: "Parcours tes jeux PC, lance tes téléchargements Steam à distance et streame tes jeux en 60 fps sur ton téléphone avec ta manette Bluetooth.",
    highlights: [
      "Lancement de jeux & suivi des téléchargements Steam en direct",
      "Pont automatique Sunshine / Moonlight pour jouer partout",
      "Support natif manette Bluetooth (Xbox, DualSense, Backbone, Kishi)",
    ],
  },
};

export function ComingSoonTab({ tab }: ComingSoonTabProps) {
  const m = META[tab];
  const Icon = m.icon;

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center justify-center py-10 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl border border-indigo-400/35 bg-indigo-500/15 text-indigo-300 shadow-xl">
        <Icon className="h-8 w-8" />
      </div>
      <span className="mb-2 inline-flex items-center gap-1 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-indigo-200">
        <Sparkles className="h-3 w-3" />
        Prévu en {m.phase}
      </span>
      <h2 className="text-lg font-black text-white">{m.title}</h2>
      <p className="mt-2 text-xs leading-relaxed text-slate-400">{m.desc}</p>

      <div className="mt-6 w-full space-y-2 text-left">
        {m.highlights.map((h) => (
          <div
            key={h}
            className="rounded-xl border border-white/8 bg-[#101422]/85 px-4 py-3 text-xs font-medium text-slate-200"
          >
            • {h}
          </div>
        ))}
      </div>
    </div>
  );
}
