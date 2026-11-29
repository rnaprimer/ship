"use client";

/** Big centred announcement ("MISSION STARTED", "OH NO! ..."), with a line under it. */
export function MissionBanner({ title, line }: { title: string; line?: string }) {
  return (
    <div className="banner-pop pointer-events-none absolute inset-x-0 top-[30%] z-20 flex flex-col items-center px-4 text-center" aria-live="assertive">
      <p className="font-heading text-3xl font-black tracking-wide text-[#f6d27a] [text-shadow:0_3px_0_#3b2414,0_0_18px_rgba(0,0,0,0.6)] sm:text-5xl">{title}</p>
      {line && <p className="font-display mt-2 rounded-sm bg-[#1e1420]/75 px-3 py-1 text-base text-[#f4ead5] sm:text-xl">{line}</p>}
    </div>
  );
}
