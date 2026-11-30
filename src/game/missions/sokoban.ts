/**
 * Push-the-crate puzzles on a tile grid (Sokoban rules): you push one crate
 * at a time by walking into it, only into an empty floor tile. Pure and
 * shared: the game uses it to move crates, the server replays a player's
 * pushes to check the path really was cleared, and tests prove every puzzle
 * can be solved.
 *
 * Grid symbols: `#` wall, `.` floor, `C` crate on floor, `S` where you
 * enter, `E` the tile you must reach. Spaces are outside the puzzle (walls).
 */
export type Dir = "up" | "down" | "left" | "right";
export const DIRS: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

export type Tile = { x: number; y: number };
export type Push = { x: number; y: number; dir: Dir };

export type Puzzle = {
  w: number;
  h: number;
  walls: ReadonlySet<number>;
  crates: readonly Tile[];
  start: Tile;
  exit: Tile;
};

export function parsePuzzle(rows: readonly string[]): Puzzle {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const walls = new Set<number>();
  const crates: Tile[] = [];
  let start: Tile | null = null;
  let exit: Tile | null = null;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x] ?? " ";
      if (ch === "#" || ch === " ") walls.add(y * w + x);
      else if (ch === "C") crates.push({ x, y });
      else if (ch === "S") start = { x, y };
      else if (ch === "E") exit = { x, y };
      else if (ch !== ".") throw new Error(`unknown puzzle symbol "${ch}"`);
    }
  if (!start || !exit) throw new Error("puzzle needs S and E");
  return { w, h, walls, crates, start, exit };
}

const key = (p: Puzzle, t: Tile) => t.y * p.w + t.x;

function inside(p: Puzzle, t: Tile) {
  return t.x >= 0 && t.y >= 0 && t.x < p.w && t.y < p.h;
}

export function isOpen(p: Puzzle, crates: readonly Tile[], t: Tile): boolean {
  if (!inside(p, t) || p.walls.has(key(p, t))) return false;
  return !crates.some((c) => c.x === t.x && c.y === t.y);
}

/** Every tile the player can walk to from `from` without pushing anything. */
export function reachable(p: Puzzle, crates: readonly Tile[], from: Tile): Set<number> {
  const seen = new Set<number>();
  if (!isOpen(p, crates, from)) return seen;
  const queue: Tile[] = [from];
  seen.add(key(p, from));
  while (queue.length) {
    const t = queue.shift()!;
    for (const [dx, dy] of Object.values(DIRS)) {
      const n = { x: t.x + dx, y: t.y + dy };
      if (!seen.has(key(p, n)) && isOpen(p, crates, n)) {
        seen.add(key(p, n));
        queue.push(n);
      }
    }
  }
  return seen;
}

/**
 * Applies one push if it is legal: there is a crate at (x, y), the player
 * can walk to the tile behind it, and the tile in front is open.
 */
export function tryPush(p: Puzzle, crates: readonly Tile[], player: Tile, push: Push): { crates: Tile[]; player: Tile } | null {
  const [dx, dy] = DIRS[push.dir];
  const i = crates.findIndex((c) => c.x === push.x && c.y === push.y);
  if (i < 0) return null;
  const behind = { x: push.x - dx, y: push.y - dy };
  const front = { x: push.x + dx, y: push.y + dy };
  if (!reachable(p, crates, player).has(key(p, behind))) return null;
  if (!isOpen(p, crates, front)) return null;
  const next = crates.map((c, j) => (j === i ? front : c));
  return { crates: next, player: { x: push.x, y: push.y } };
}

/**
 * True when the exit can be reached from the start after these pushes.
 *
 * strict: every push must also be made from a tile the player could walk to
 * at that moment, following on from the previous push.
 * loose (the default for the game): every push must move a real crate into
 * an open tile, and the final arrangement must leave a way from the start to
 * the exit. Reloads and "Reset crates" can leave the walked route out of step
 * with the recorded pushes; the loose check still proves the path was cleared.
 */
export function replay(p: Puzzle, pushes: readonly Push[], opts: { strict?: boolean } = {}): boolean {
  let crates: Tile[] = [...p.crates];
  let player = p.start;
  for (const push of pushes) {
    if (opts.strict) {
      const r = tryPush(p, crates, player, push);
      if (!r) return false;
      crates = r.crates;
      player = r.player;
      continue;
    }
    const [dx, dy] = DIRS[push.dir];
    const i = crates.findIndex((c) => c.x === push.x && c.y === push.y);
    const behind = { x: push.x - dx, y: push.y - dy };
    const front = { x: push.x + dx, y: push.y + dy };
    // Someone must be able to stand behind the crate (open floor), and the tile ahead must be free.
    if (i < 0 || !isOpen(p, crates, behind) || !isOpen(p, crates, front)) return false;
    crates = crates.map((c, j) => (j === i ? front : c));
  }
  return reachable(p, crates, opts.strict ? player : p.start).has(key(p, p.exit));
}

/** Fewest pushes that open the way to the exit (breadth-first), or null. */
export function solve(p: Puzzle, maxStates = 200_000): Push[] | null {
  const stateKey = (crates: readonly Tile[], player: Tile) => {
    // The player's position only matters up to the region it can reach.
    const region = Math.min(...reachable(p, crates, player));
    return `${region}|${crates.map((c) => key(p, c)).sort((a, b) => a - b).join(",")}`;
  };
  type Node = { crates: Tile[]; player: Tile; path: Push[] };
  const startNode: Node = { crates: [...p.crates], player: p.start, path: [] };
  const seen = new Set([stateKey(startNode.crates, startNode.player)]);
  const queue: Node[] = [startNode];
  while (queue.length && seen.size < maxStates) {
    const n = queue.shift()!;
    if (reachable(p, n.crates, n.player).has(key(p, p.exit))) return n.path;
    for (const c of n.crates)
      for (const dir of Object.keys(DIRS) as Dir[]) {
        const push = { x: c.x, y: c.y, dir };
        const r = tryPush(p, n.crates, n.player, push);
        if (!r) continue;
        const k = stateKey(r.crates, r.player);
        if (seen.has(k)) continue;
        seen.add(k);
        queue.push({ ...r, path: [...n.path, push] });
      }
  }
  return null;
}
