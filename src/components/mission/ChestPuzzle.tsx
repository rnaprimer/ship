"use client";

import { useCallback, useEffect, useState } from "react";
import { COMPASS_LOCK_CLUE } from "@/game/missions/definitions";
import { press } from "@/game/systems/sfx";
import { Panel } from "./Panel";

type Dir = "north" | "east" | "south" | "west";
const LABEL: Record<Dir, string> = { north: "N", east: "E", south: "S", west: "W" };
const KEYS: Record<string, Dir> = { ArrowUp: "north", ArrowRight: "east", ArrowDown: "south", ArrowLeft: "west", n: "north", e: "east", s: "south", w: "west" };

/**
 * The compass lock on the treasure chest. Four presses fill the four slots,
 * then the guess goes to the server (the answer never reaches the browser).
 * Mouse, touch, arrow keys or N/E/S/W.
 */
export function ChestPuzzle({ onSubmit, onClose, feedback }: { onSubmit: (answer: Dir[]) => void; onClose: () => void; feedback: "idle" | "checking" | "wrong" | "right" }) {
  const [slots, setSlots] = useState<Dir[]>([]);
  const [shake, setShake] = useState(0);

  const add = useCallback(
    (d: Dir) => {
      if (feedback === "checking" || feedback === "right" || slots.length >= 4) return;
      press();
      const next = [...slots, d];
      setSlots(next);
      // Submitted here, not inside a state updater (React may run those twice).
      if (next.length === 4) onSubmit(next);
    },
    [feedback, onSubmit, slots],
  );

  // A wrong guess: shake, clear, try again.
  useEffect(() => {
    if (feedback !== "wrong") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShake((k) => k + 1);
    const t = window.setTimeout(() => setSlots([]), 600);
    return () => window.clearTimeout(t);
  }, [feedback]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const d = KEYS[e.key] ?? KEYS[e.key.toLowerCase()];
      if (d) {
        e.preventDefault();
        add(d);
      } else if (e.key === "Backspace") setSlots((s) => s.slice(0, -1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [add]);

  const btn = (d: Dir, extra = "") => (
    <button
      type="button"
      onClick={() => add(d)}
      aria-label={d}
      className={`font-heading flex size-16 items-center justify-center rounded-full border-4 border-[#3b2414] bg-[#e0b266] text-2xl font-black shadow-[0_3px_0_#3b2414] active:translate-y-0.5 active:shadow-none sm:size-[4.5rem] ${extra}`}
    >
      {LABEL[d]}
    </button>
  );

  return (
    <Panel title="The Compass Lock" subtitle="An ornate chest. The lock turns like a compass." onClose={onClose} labelId="chest-title">
      <div className="flex flex-col items-center">
        <div key={shake} className={`relative ${feedback === "wrong" ? "lock-shake" : ""}`}>
          <span
            aria-hidden
            className="block"
            style={{
              width: 26 * 4,
              height: 22 * 4,
              backgroundImage: "url(/game/mission/chest.png)",
              backgroundSize: `${26 * 4 * 4}px ${22 * 4}px`,
              backgroundPosition: feedback === "right" ? `-${26 * 4 * 3}px 0` : "0 0",
              imageRendering: "pixelated",
            }}
          />
        </div>
        <blockquote className="font-display mt-3 rounded-sm border-l-4 border-[#9b2b26] bg-white/60 px-3 py-2 text-center text-base italic leading-snug">
          “{COMPASS_LOCK_CLUE}”
        </blockquote>
        <div className="mt-3 flex gap-2" aria-label="Your combination">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="font-heading flex size-11 items-center justify-center rounded-sm border-2 border-[#3b2414] bg-white text-xl font-black">
              {slots[i] ? LABEL[slots[i]] : ""}
            </span>
          ))}
        </div>
        <p className="mt-2 h-6 text-sm font-bold" aria-live="polite">
          {feedback === "checking" ? "The lock clicks…" : feedback === "wrong" ? "The lock rattles but holds. Try again." : feedback === "right" ? "Click! The lock springs open!" : "Turn the dial four times."}
        </p>
        <div className="mt-2 grid grid-cols-3 grid-rows-3 place-items-center gap-1">
          <span />
          {btn("north")}
          <span />
          {btn("west")}
          <span className="font-heading text-xs text-[#5a3a22]">turn</span>
          {btn("east")}
          <span />
          {btn("south")}
          <span />
        </div>
        <button type="button" onClick={() => setSlots([])} disabled={feedback === "checking"} className="mt-3 rounded-sm border-2 border-[#3b2414] bg-white px-4 py-1.5 text-sm font-bold">
          ↺ Reset
        </button>
      </div>
    </Panel>
  );
}
