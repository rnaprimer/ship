"use client";

import { useState } from "react";
import { getAudioSettings, setAudioSettings, startAmbience, type AudioSettings } from "@/game/systems/sfx";
import { Panel } from "./Panel";

/** Master, music and effects volume, and mute. Saved in this browser. */
export function SoundPanel({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState<AudioSettings>(() => getAudioSettings());
  const update = (next: Partial<AudioSettings>) => {
    startAmbience();
    setS(setAudioSettings(next));
  };
  const slider = (key: "master" | "music" | "sfx", label: string) => (
    <label className="block">
      <span className="flex justify-between text-sm font-bold">
        {label} <span>{Math.round(s[key] * 100)}%</span>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(s[key] * 100)}
        onChange={(e) => update({ [key]: Number(e.target.value) / 100 })}
        className="mt-1 w-full accent-[#9b2b26]"
      />
    </label>
  );
  return (
    <Panel title="Sound" subtitle="Saved in this browser." onClose={onClose} labelId="sound-title">
      <div className="space-y-4">
        <label className="flex items-center justify-between rounded-sm border-2 border-[#3b2414]/40 bg-white/70 px-3 py-2 text-base font-bold">
          Mute everything
          <input type="checkbox" checked={s.muted} onChange={(e) => update({ muted: e.target.checked })} className="size-5 accent-[#9b2b26]" />
        </label>
        {slider("master", "Master volume")}
        {slider("music", "Music")}
        {slider("sfx", "Sound effects and ocean")}
      </div>
    </Panel>
  );
}
