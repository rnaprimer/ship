"use client";

import type { GameState } from "@/game/missions/store";
import { LookPreview, type Look } from "../WardrobePanel";
import { PixelIcon } from "./Panel";

/** Top left: avatar, name, level and pirate rank, XP bar and gold. */
export function PlayerCard({ username, look, game }: { username: string; look: Look; game: GameState }) {
  const p = game.progression;
  return (
    <div className="pointer-events-auto flex items-center gap-2 rounded-sm border-2 border-[#3b2414] bg-[#f4ead5]/95 py-1 pl-1 pr-3 text-[#3b2414] shadow-[0_3px_0_#3b2414] [text-shadow:none]">
      <span className="overflow-hidden rounded-sm border-2 border-[#3b2414]/40 bg-[#cfe3e8]" style={{ width: 40, height: 40 }}>
        <span className="block" style={{ marginTop: -6, marginLeft: -4 }}>
          <LookPreview look={look} scale={2} />
        </span>
      </span>
      <div className="min-w-0">
        <p className="font-display max-w-[9rem] truncate text-sm font-bold leading-tight sm:max-w-[12rem]">@{username}</p>
        <p className="font-heading text-xs leading-tight">
          Lv {p.level} · {p.rank}
        </p>
        <div className="mt-0.5 flex items-center gap-2">
          <div
            className="h-2 w-20 overflow-hidden rounded-full border border-[#3b2414]/60 bg-[#e8d7a6] sm:w-28"
            role="progressbar"
            aria-label={`XP: ${p.xp}${p.next ? ` of ${p.next}` : ""}`}
            aria-valuemin={p.floor}
            aria-valuemax={p.next ?? p.xp}
            aria-valuenow={p.xp}
          >
            <div className="h-full bg-[#d29a3a] transition-[width] duration-700" style={{ width: `${Math.round(p.fraction * 100)}%` }} />
          </div>
          <span className="flex items-center gap-0.5 text-xs font-bold" aria-label={`${p.gold} gold`}>
            <PixelIcon src="/game/mission/coin.png" size={14} />
            {p.gold}
          </span>
        </div>
      </div>
    </div>
  );
}
