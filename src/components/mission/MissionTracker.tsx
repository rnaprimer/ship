"use client";

import { useState } from "react";
import type { GameState } from "@/game/missions/store";

type Challenge = { state: "running"; leftMs: number } | { state: "failed" } | { state: "idle" };

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

/** The active mission, its current objective and timer. Can be folded away. */
export function MissionTracker({
  game,
  challenge,
  mapId,
  onRetry,
  onResetCrates,
}: {
  game: GameState;
  challenge: Challenge;
  mapId: string | null;
  onRetry: () => void;
  onResetCrates: () => void;
}) {
  const [folded, setFolded] = useState(false);
  const m = game.missions.find((x) => x.status === "ACTIVE");
  if (!m) return null;
  const obj = m.objectives.find((o) => o.id === m.objective);
  const done = m.objectives.filter((o) => o.status === "COMPLETED").length;
  return (
    <div className="pointer-events-auto w-[min(18rem,calc(100vw-24px))] rounded-sm border-2 border-[#3b2414] bg-[#f4ead5]/95 text-[#3b2414] shadow-[0_3px_0_#3b2414] [text-shadow:none]">
      <button
        type="button"
        onClick={() => setFolded((f) => !f)}
        aria-expanded={!folded}
        className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left"
      >
        <span className="font-heading truncate text-xs font-bold uppercase tracking-wide">{m.title}</span>
        <span className="shrink-0 text-xs" aria-hidden>
          {done}/{m.objectives.length} {folded ? "▸" : "▾"}
        </span>
      </button>
      {!folded && (
        <div className="border-t border-[#3b2414]/20 px-3 pb-2 pt-1.5">
          <p className="font-display text-sm font-bold leading-snug">
            <span className="text-[#9b2b26]">Objective:</span> {obj?.title}
          </p>
          {m.hint && <p className="mt-0.5 text-xs leading-snug text-[#5a3a22]">{m.hint}</p>}
          {m.objective === "catch_parrot" && challenge.state === "running" && (
            <p className={`mt-1 font-heading text-base font-bold ${challenge.leftMs < 10_000 ? "text-[#9b2b26]" : ""}`} aria-live="polite">
              Time remaining: {clock(challenge.leftMs)}
            </p>
          )}
          {m.objective === "catch_parrot" && challenge.state === "failed" && (
            <button type="button" onClick={onRetry} className="font-heading mt-1.5 w-full rounded-sm border-2 border-[#3b2414] bg-[#e0b266] py-1 text-sm font-bold shadow-[0_2px_0_#3b2414] active:translate-y-0.5 active:shadow-none">
              Try again
            </button>
          )}
          {m.objective === "cargo_maze" && mapId === "cargo-hold" && (
            <button type="button" onClick={onResetCrates} className="mt-1.5 w-full rounded-sm border-2 border-[#3b2414] bg-white py-1 text-sm font-bold">
              ↺ Reset crates
            </button>
          )}
        </div>
      )}
    </div>
  );
}
