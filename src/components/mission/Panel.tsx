"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * A parchment dialog: dimmed backdrop (tap to close), a header that stays
 * pinned while the body scrolls, an always-visible Close button and Escape.
 */
export function Panel({
  title,
  subtitle,
  onClose,
  children,
  wide = false,
  labelId,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  labelId: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelId}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="pointer-events-auto absolute inset-0 z-30 flex justify-center overflow-y-auto bg-black/55 px-3 py-6 [text-shadow:none]"
    >
      <div
        className={`font-display relative my-auto h-fit w-full ${wide ? "max-w-2xl" : "max-w-lg"} rounded-sm border-4 border-[#3b2414] bg-[#f4ead5] p-4 text-[#3b2414] shadow-[0_6px_0_#3b2414] sm:p-6`}
      >
        <div className="sticky -top-6 z-10 -mx-4 -mt-4 mb-3 flex items-start justify-between gap-3 border-b-2 border-[#3b2414]/20 bg-[#f4ead5] px-4 pb-2 pt-4 sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-6">
          <div>
            <h2 id={labelId} className="font-heading text-2xl font-bold">
              {title}
            </h2>
            {subtitle && <p className="text-base leading-snug">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="shrink-0 rounded-full border-2 border-[#3b2414] bg-white px-3 py-1 text-sm font-bold shadow-[0_2px_0_#3b2414] hover:bg-[#fff8e6] active:translate-y-0.5 active:shadow-none"
          >
            <span aria-hidden="true">✕</span> Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** A pixel icon from the game's own sprites, scaled with crisp edges. */
export function PixelIcon({ src, size = 32, alt = "" }: { src: string; size?: number; alt?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} width={size} height={size} className="inline-block object-contain" style={{ imageRendering: "pixelated", width: size, height: size }} />;
}
