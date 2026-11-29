"use client";

import { useEffect, useState } from "react";
import type { MissionReward } from "@/game/missions/store";
import { rankFor } from "@/game/progression";
import { coins as coinSound, levelUp as levelUpSound } from "@/game/systems/sfx";
import { Panel, PixelIcon } from "./Panel";

/** Counts up from 0 to `to` over about a second. */
function useCount(to: number, delay: number) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now() + delay;
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - start) / 900));
      setN(Math.round(to * k));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, delay]);
  return n;
}

export function MissionComplete({ title, reward, achievement, area, onClose }: { title: string; reward: MissionReward; achievement: { name: string; icon: string } | null; area: string | null; onClose: () => void }) {
  const xp = useCount(reward.granted ? reward.xp : 0, 300);
  const gold = useCount(reward.granted ? reward.gold : 0, 700);
  const before = rankFor(reward.xpBefore);
  const after = rankFor(reward.xpAfter);
  const levelled = after.level > before.level;
  useEffect(() => {
    const t1 = window.setTimeout(() => coinSound(), 800);
    const t2 = levelled ? window.setTimeout(() => levelUpSound(), 1800) : 0;
    return () => {
      window.clearTimeout(t1);
      if (t2) window.clearTimeout(t2);
    };
  }, [levelled]);

  return (
    <Panel title="Mission complete" subtitle={title} onClose={onClose} labelId="complete-title">
      <div className="reward-pop flex flex-col items-center text-center">
        <PixelIcon src="/game/mission/compass.png" size={72} alt="The Legendary Compass" />
        <p className="font-heading mt-1 text-sm font-bold uppercase tracking-widest text-[#9b2b26]">Legendary Compass recovered</p>
        {reward.granted ? (
          <div className="mt-3 flex gap-6">
            <p className="font-heading text-3xl font-black">+{xp} <span className="text-base">XP</span></p>
            <p className="font-heading flex items-center gap-1 text-3xl font-black">
              +{gold} <PixelIcon src="/game/mission/coin.png" size={24} alt="gold" />
            </p>
          </div>
        ) : (
          <p className="mt-3 text-sm">Rewards for this mission were already paid.</p>
        )}
        {levelled && (
          <div className="level-up mt-3 rounded-sm border-2 border-[#d29a3a] bg-[#fff4c8] px-4 py-2">
            <p className="font-heading text-xl font-black text-[#9b2b26]">LEVEL UP!</p>
            <p className="text-base">
              Level {after.level}: <span className="font-bold">{after.rank}</span>
            </p>
          </div>
        )}
        <ul className="mt-4 w-full space-y-2 text-left">
          {achievement && (
            <li className="flex items-center gap-3 rounded-sm border-2 border-[#3b2414]/30 bg-white/70 p-2">
              <PixelIcon src={achievement.icon} size={40} />
              <span>
                <span className="block text-xs font-bold uppercase tracking-wide text-[#9b2b26]">Achievement unlocked</span>
                <span className="font-heading text-lg font-bold">{achievement.name}</span>
              </span>
            </li>
          )}
          {area && (
            <li className="flex items-center gap-3 rounded-sm border-2 border-[#3b2414]/30 bg-white/70 p-2">
              <span aria-hidden className="flex size-10 items-center justify-center text-2xl">🗝️</span>
              <span>
                <span className="block text-xs font-bold uppercase tracking-wide text-[#9b2b26]">New area unlocked</span>
                <span className="font-heading text-lg font-bold">{area}</span>
              </span>
            </li>
          )}
        </ul>
        <button type="button" onClick={onClose} className="font-heading mt-4 w-full rounded-sm border-2 border-[#3b2414] bg-[#e0b266] py-2 text-lg font-bold shadow-[0_2px_0_#3b2414] active:translate-y-0.5 active:shadow-none">
          Keep exploring
        </button>
      </div>
    </Panel>
  );
}
