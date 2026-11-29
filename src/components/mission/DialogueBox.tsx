"use client";

import { useEffect, useRef, useState } from "react";

/** The captain's face: his front idle frame from the game's own sprite, cropped to head and shoulders. */
function Portrait() {
  const s = 4;
  return (
    <span
      aria-hidden
      className="block shrink-0 overflow-hidden rounded-sm border-2 border-[#3b2414] bg-[#7a5434]"
      style={{ width: 20 * s, height: 20 * s }}
    >
      <span
        className="block"
        style={{
          width: 24 * s,
          height: 32 * s,
          marginLeft: -2 * s,
          marginTop: -1 * s,
          backgroundImage: "url(/game/mission/captain.png)",
          backgroundSize: `${48 * s}px ${128 * s}px`,
          backgroundPosition: "0 0",
          imageRendering: "pixelated",
        }}
      />
    </span>
  );
}

/**
 * Speech at the bottom of the screen, typed out letter by letter (tap to
 * show it all). With an offer it shows Accept / Not now.
 */
export function DialogueBox({
  speaker,
  text,
  offer,
  onAccept,
  onClose,
}: {
  speaker: string;
  text: string;
  offer: boolean;
  onAccept: () => void;
  onClose: () => void;
}) {
  const [shown, setShown] = useState(0);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const id = window.setInterval(() => setShown((n) => (n >= text.length ? n : n + 2)), 22);
    return () => window.clearInterval(id);
  }, [text]);
  const finished = shown >= text.length;
  useEffect(() => {
    if (finished) first.current?.focus();
  }, [finished]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="pointer-events-auto absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+12px)] z-30 flex justify-center px-3 [text-shadow:none]">
      <div
        role="dialog"
        aria-label={`${speaker} says`}
        onClick={() => !finished && setShown(text.length)}
        className="dialogue-in font-display flex w-full max-w-xl gap-3 rounded-sm border-4 border-[#3b2414] bg-[#f4ead5] p-3 text-[#3b2414] shadow-[0_6px_0_#3b2414]"
      >
        <Portrait />
        <div className="min-w-0 flex-1">
          <p className="font-heading text-sm font-bold uppercase tracking-wide text-[#9b2b26]">{speaker}</p>
          <p className="min-h-[3.5rem] text-base leading-snug sm:text-lg" aria-live="polite">
            {text.slice(0, shown)}
            <span className="sr-only">{text.slice(shown)}</span>
          </p>
          <div className={`mt-2 flex gap-2 ${finished ? "" : "invisible"}`}>
            {offer ? (
              <>
                <button ref={first} type="button" onClick={onAccept} className="font-heading flex-1 rounded-sm border-2 border-[#3b2414] bg-[#e0b266] px-3 py-2 text-base font-bold shadow-[0_2px_0_#3b2414] active:translate-y-0.5 active:shadow-none">
                  Accept mission
                </button>
                <button type="button" onClick={onClose} className="font-heading rounded-sm border-2 border-[#3b2414] bg-white px-3 py-2 text-base font-bold">
                  Not now
                </button>
              </>
            ) : (
              <button ref={first} type="button" onClick={onClose} className="font-heading ml-auto rounded-sm border-2 border-[#3b2414] bg-[#e0b266] px-4 py-1.5 text-base font-bold shadow-[0_2px_0_#3b2414] active:translate-y-0.5 active:shadow-none">
                Aye!
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
