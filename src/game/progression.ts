/**
 * Pirate ranks (owner decision 2026-11-29): cumulative XP from missions,
 * stored on the server. Separate from the browser-only sea skills.
 * Thresholds are configuration: change them here.
 */
export const RANKS: readonly { level: number; rank: string; xp: number }[] = [
  { level: 1, rank: "New Recruit", xp: 0 },
  { level: 2, rank: "Deckhand", xp: 100 },
  { level: 3, rank: "Sailor", xp: 300 },
  { level: 4, rank: "Navigator", xp: 700 },
  { level: 5, rank: "Treasure Hunter", xp: 1500 },
  { level: 6, rank: "Pirate Captain", xp: 3000 },
  { level: 7, rank: "Legendary Pirate", xp: 6000 },
];

export type RankInfo = {
  level: number;
  rank: string;
  xp: number;
  /** XP at the start of this level and of the next (null at the top). */
  floor: number;
  next: number | null;
  /** 0..1 through the current level (1 at the top). */
  fraction: number;
};

export function rankFor(xp: number): RankInfo {
  const total = Number.isFinite(xp) && xp > 0 ? Math.floor(xp) : 0;
  let i = 0;
  for (let k = 0; k < RANKS.length; k++) if (total >= RANKS[k].xp) i = k;
  const cur = RANKS[i];
  const next = RANKS[i + 1]?.xp ?? null;
  return {
    level: cur.level,
    rank: cur.rank,
    xp: total,
    floor: cur.xp,
    next,
    fraction: next === null ? 1 : (total - cur.xp) / (next - cur.xp),
  };
}
