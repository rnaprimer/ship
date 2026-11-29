/**
 * The mischievous parrot's flight around the cargo hold (mission_001).
 * Deterministic: given the time since the chase started, everyone (the game
 * drawing it, the server checking a catch) agrees where it is. It flies a
 * fixed loop between perches over open floor, pausing at each one, a little
 * slower than a walking player, so it can always be caught by cutting it off.
 */
const TILE = 16;
/** Perches (tiles) in the open hold: the parrot lands on the floor at each one. */
export const PARROT_PERCHES: readonly [number, number][] = [
  [26, 9],
  [34, 8],
  [35, 15],
  [30, 19],
  [25, 17],
  [28, 13],
];
/** Where it starts: on the storage room door, right after the theft. */
export const PARROT_START: [number, number] = [30, 7];
export const PARROT_SPEED = 62; // px/s (players walk at 80)
export const PARROT_PAUSE_MS = 1100;

type Leg = { from: [number, number]; to: [number, number]; flyMs: number };

const px = ([tx, ty]: [number, number]) => [tx * TILE + TILE / 2, ty * TILE + TILE - 4] as [number, number];

function legs(): Leg[] {
  const points = [PARROT_START, ...PARROT_PERCHES].map(px);
  const out: Leg[] = [];
  for (let i = 0; i < points.length - 1; i++) out.push({ from: points[i], to: points[i + 1], flyMs: 0 });
  // Then loop the perches forever.
  const loop = PARROT_PERCHES.map(px);
  for (let i = 0; i < loop.length; i++) out.push({ from: loop[i], to: loop[(i + 1) % loop.length], flyMs: 0 });
  for (const l of out) l.flyMs = (Math.hypot(l.to[0] - l.from[0], l.to[1] - l.from[1]) / PARROT_SPEED) * 1000;
  return out;
}

const LEGS = legs();
const INTRO = PARROT_PERCHES.length; // legs before the loop starts (start → first perch is leg 0)
const introMs = LEGS.slice(0, INTRO).reduce((s, l) => s + PARROT_PAUSE_MS + l.flyMs, 0);
const loopLegs = LEGS.slice(INTRO);
const loopMs = loopLegs.reduce((s, l) => s + PARROT_PAUSE_MS + l.flyMs, 0);

/** Parrot ground position (pixels) `ms` after the chase began; `flying` while between perches. */
export function parrotAt(ms: number): { x: number; y: number; flying: boolean; facing: 1 | -1 } {
  let t = Math.max(0, ms);
  let list = LEGS.slice(0, INTRO);
  if (t >= introMs) {
    t = (t - introMs) % loopMs;
    list = loopLegs;
  }
  for (const l of list) {
    if (t < PARROT_PAUSE_MS) return { x: l.from[0], y: l.from[1], flying: false, facing: l.to[0] >= l.from[0] ? 1 : -1 };
    t -= PARROT_PAUSE_MS;
    if (t < l.flyMs) {
      const k = t / l.flyMs;
      return { x: l.from[0] + (l.to[0] - l.from[0]) * k, y: l.from[1] + (l.to[1] - l.from[1]) * k, flying: true, facing: l.to[0] >= l.from[0] ? 1 : -1 };
    }
    t -= l.flyMs;
  }
  const last = list[list.length - 1];
  return { x: last.to[0], y: last.to[1], flying: false, facing: 1 };
}
