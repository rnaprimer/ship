/**
 * The boarding pass image (2026-11-29): a parchment ticket in the ship's
 * pixel-art style, painted once at build time. The server stamps each
 * passenger's code into CODE_BOX (src/lib/pass/render.ts) and scales it up.
 */
import { Painter, rng } from "../paint/painter.ts";
import { C, EMBLEM } from "../paint/materials.ts";
import { drawText, textWidth } from "../../src/game/pixelFont.ts";

export const PASS_W = 240;
export const PASS_H = 120;
/** Where the code goes (pixels, before scaling). */
export const CODE_BOX = { x: 16, y: 66, w: 152, h: 20 };
const SEA = "#0e2236";
const SEA_LIGHT = "#1a3a58";

function text(p: Painter, s: string, x: number, y: number, color: string, scale = 1) {
  drawText(s, x, y, scale, (px, py) => p.px(px, py, color));
}

const centred = (s: string, x0: number, x1: number, scale = 1) => Math.round((x0 + x1 - textWidth(s) * scale) / 2);

export function drawPassTemplate(): Painter {
  const p = new Painter(PASS_W, PASS_H);
  // The sea behind the ticket, with a few wave marks.
  p.rect(0, 0, PASS_W, PASS_H, SEA);
  const r = rng(7);
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(r() * PASS_W);
    const y = Math.floor(r() * PASS_H);
    p.hline(x, y, 3, SEA_LIGHT);
    p.px(x + 1, y - 1, SEA_LIGHT);
  }

  // The ticket: paper, dark outline, gold inner line.
  const T = { x: 8, y: 8, w: 224, h: 104 };
  p.rect(T.x + 2, T.y + 3, T.w, T.h, "#06121e"); // drop shadow
  p.box(T.x, T.y, T.w, T.h, C.paper, C.outline);
  p.hline(T.x + 2, T.y + T.h - 3, T.w - 4, C.paperDark);
  for (let y = T.y + 24; y < T.y + T.h - 3; y += 5) p.hline(T.x + 1, y, T.w - 2, C.paper, 1);
  // Paper grain: a few fibres.
  for (let i = 0; i < 70; i++) p.px(T.x + 2 + Math.floor(r() * (T.w - 4)), T.y + 24 + Math.floor(r() * (T.h - 28)), C.linenDark, 0.5);

  // Perforation between ticket and stub, with notches top and bottom.
  const perf = 176;
  for (let y = T.y + 3; y < T.y + T.h - 3; y += 4) p.vline(perf, y, 2, C.paperDark);
  for (const ny of [T.y, T.y + T.h - 1]) {
    p.ellipse(perf, ny, 5, 5, SEA);
    p.ring(perf, ny, 5, 1, C.outline);
  }

  // Header bands.
  p.rect(T.x + 1, T.y + 1, perf - T.x - 6, 22, C.red);
  p.hline(T.x + 1, T.y + 1, perf - T.x - 6, C.redLight);
  p.hline(T.x + 1, T.y + 23, perf - T.x - 6, C.gold);
  p.rect(perf + 6, T.y + 1, T.x + T.w - perf - 7, 22, C.redDark);
  p.hline(perf + 6, T.y + 23, T.x + T.w - perf - 7, C.gold);
  text(p, "BOARDING PASS", centred("BOARDING PASS", T.x + 1, perf - 5, 2), T.y + 5, C.cream, 2);
  text(p, "ADMIT", centred("ADMIT", perf + 6, T.x + T.w - 1), T.y + 4, C.goldLight);
  text(p, "ONE", centred("ONE", perf + 6, T.x + T.w - 1), T.y + 13, C.goldLight);

  // Details.
  const label = (s: string, x: number, y: number) => text(p, s, x, y, "#a08550");
  const value = (s: string, x: number, y: number) => text(p, s, x, y, C.ink);
  label("SHIP", 16, 38);
  value("PEEKATRIBE", 16, 47);
  label("DESTINATION", 92, 38);
  value("THE OPEN SEA", 92, 47);
  label("YOUR BOARDING CODE", 16, 55);

  // The code box (the code is stamped in at send time).
  p.box(CODE_BOX.x - 2, CODE_BOX.y - 2, CODE_BOX.w + 4, CODE_BOX.h + 4, C.linen, C.goldDark);
  p.hline(CODE_BOX.x - 1, CODE_BOX.y - 1, CODE_BOX.w + 2, "#ffffff", 0.6);

  value("Board at peekatribe.online", 16, 95);
  // Skull-and-swords stamp in the corner.
  EMBLEM.forEach((row, dy) =>
    [...row].forEach((ch, dx) => {
      if (ch === ".") return;
      p.px(152 + dx, 91 + dy, ch === "a" ? C.red : ch === "x" ? C.redDark : C.gold);
    }),
  );

  // Stub: class, seat, and a barcode.
  label("CLASS", 184, 38);
  value("PIRATE", 184, 47);
  label("SEAT", 184, 58);
  value("ANY", 184, 67);
  let bx = 184;
  while (bx < 224) {
    const w = r() < 0.35 ? 2 : 1;
    p.rect(bx, 80, w, 22, C.ink);
    bx += w + 1 + (r() < 0.3 ? 1 : 0);
  }
  return p;
}
