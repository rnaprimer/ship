import { describe, expect, it } from "vitest";
import { applyEvent, accept, CATCH_RANGE, isAt, newState, type EngineContext } from "./engine";
import { MISSION_001 } from "./definitions";
import { CARGO_MAZE, MAZE_ORIGIN, MAZE_IN, MAZE_OUT, CARGO_MAP_ID, DOOR, CHEST, HALL } from "./cargoHold";
import { parsePuzzle, replay, solve, tryPush, reachable } from "./sokoban";
import { parrotAt, PARROT_PAUSE_MS } from "./parrot";
import { getMap } from "../maps";
import { isFootprintWalkable } from "../systems/walkability";
import { rankFor, RANKS } from "../progression";
import type { ItemId } from "../items";
import type { At, MissionEvent, MissionState, Spot } from "./types";

const def = MISSION_001;
const ANSWER = ["north", "east", "south", "west"];

function ctx(held: ItemId[] = [], now = 1_000_000): EngineContext {
  return {
    now,
    held: new Set(held),
    getMap,
    checkPuzzle: (puzzle, answer) => puzzle === "compass_lock" && answer.join() === ANSWER.join(),
    mazes: { cargo_maze: CARGO_MAZE },
    chasePosition: (_, ms) => parrotAt(ms),
  };
}

/** A walkable standing spot next to a target (feet, pixels). */
function standAt(spot: Spot): At {
  const map = getMap(spot.mapId)!;
  for (let r = 0; r <= 3; r++)
    for (let ty = spot.y - r; ty <= spot.y + spot.h + r; ty++)
      for (let tx = spot.x - r; tx <= spot.x + spot.w + r; tx++) {
        const at = { mapId: spot.mapId, x: tx * 16 + 8, y: ty * 16 + 12 };
        if (isFootprintWalkable(map, at.x, at.y) && isAt({ getMap }, at, spot)) return at;
      }
  throw new Error(`no standing spot near ${JSON.stringify(spot)}`);
}

const objectSpot = (id: string) => def.objects.find((o) => o.id === id)!.spot;
const captain = def.npcs[0].spot;
const exitSpot = def.objectives.find((o) => o.id === "cargo_maze")!.spot!;

/** Runs events in order, feeding each result's items into the next step. */
function play(steps: { ev: MissionEvent; now?: number }[], start?: MissionState, held0: ItemId[] = []) {
  let state = start ?? newState(def);
  const held = new Set<ItemId>(held0);
  const results = [];
  for (const { ev, now } of steps) {
    const r = applyEvent(def, state, ev, ctx([...held], now));
    results.push(r);
    if (r.ok) {
      state = r.state;
      for (const t of r.takes) held.delete(t);
      for (const g of r.gives) held.add(g);
    }
  }
  return { state, held, results };
}

describe("cargo maze (Sokoban rules)", () => {
  it("has a solution, and the exit is closed until crates are pushed", () => {
    const start = CARGO_MAZE.start;
    expect(reachable(CARGO_MAZE, CARGO_MAZE.crates, start).has(CARGO_MAZE.exit.y * CARGO_MAZE.w + CARGO_MAZE.exit.x)).toBe(false);
    const sol = solve(CARGO_MAZE);
    expect(sol).not.toBeNull();
    expect(sol!.length).toBeGreaterThanOrEqual(3);
    expect(replay(CARGO_MAZE, sol!)).toBe(true);
  });

  it("every maze tile matches the painted map (floor where the maze is open, plus the way in and out)", () => {
    const map = getMap(CARGO_MAP_ID)!;
    for (let y = 0; y < CARGO_MAZE.h; y++)
      for (let x = 0; x < CARGO_MAZE.w; x++) {
        const gap = [MAZE_IN, MAZE_OUT].some((g) => g.x === MAZE_ORIGIN.x + x && g.y === MAZE_ORIGIN.y + y);
        const open = gap || !CARGO_MAZE.walls.has(y * CARGO_MAZE.w + x);
        expect(map.rows[MAZE_ORIGIN.y + y][MAZE_ORIGIN.x + x] === "1", `${x},${y}`).toBe(open);
      }
  });

  it("only pushes into open floor, from a tile the player can reach", () => {
    const p = parsePuzzle(["#####", "#SC.#", "#.#E#", "#####"]);
    expect(tryPush(p, p.crates, p.start, { x: 2, y: 1, dir: "right" })).not.toBeNull(); // into floor
    expect(tryPush(p, p.crates, p.start, { x: 2, y: 1, dir: "up" })).toBeNull(); // into a wall
    expect(tryPush(p, p.crates, p.start, { x: 2, y: 1, dir: "left" })).toBeNull(); // can't stand behind it
    expect(tryPush(p, p.crates, p.start, { x: 3, y: 1, dir: "right" })).toBeNull(); // no crate there
    const twoCrates = parsePuzzle(["######", "#SCC.#", "######"].concat(["#E####"]));
    expect(tryPush(twoCrates, twoCrates.crates, twoCrates.start, { x: 2, y: 1, dir: "right" })).toBeNull(); // into a crate
  });

  it("accepts a cleared path even when the route was interrupted (reset or reload), but not impossible moves", () => {
    const sol = solve(CARGO_MAZE)!;
    // The same crate moves in another order: the strict replay can't walk it, the game's check accepts it.
    const reordered = [...sol.slice(1), sol[0]];
    expect(replay(CARGO_MAZE, reordered, { strict: true })).toBe(false);
    expect(replay(CARGO_MAZE, reordered)).toBe(true);
    // Clearing the first gate another way (pushing it aside) also counts.
    expect(replay(CARGO_MAZE, [{ x: 3, y: 3, dir: "left" }, ...sol.slice(1)])).toBe(true);
    // A crate pushed into a wall, a push with no crate, or moves that leave the way blocked never count.
    expect(replay(CARGO_MAZE, [...sol, { x: 13, y: 6, dir: "right" }])).toBe(false);
    expect(replay(CARGO_MAZE, [{ x: 5, y: 5, dir: "down" }, ...sol])).toBe(false);
    expect(replay(CARGO_MAZE, [{ x: 2, y: 2, dir: "left" }])).toBe(false);
  });

  it("rejects made-up solutions", () => {
    expect(replay(CARGO_MAZE, [])).toBe(false);
    expect(replay(CARGO_MAZE, [{ x: 13, y: 3, dir: "down" }])).toBe(false); // can't reach it yet
    expect(replay(CARGO_MAZE, [{ x: 1, y: 1, dir: "down" }])).toBe(false); // not a crate
  });
});

describe("the parrot's flight", () => {
  it("is the same for everyone at the same moment, stays on walkable floor, and lands at each perch", () => {
    expect(parrotAt(12_345)).toEqual(parrotAt(12_345));
    const map = getMap(CARGO_MAP_ID)!;
    for (let t = 0; t < 120_000; t += 250) {
      const p = parrotAt(t);
      expect(isFootprintWalkable(map, p.x, p.y), `t=${t} ${p.x},${p.y}`).toBe(true);
    }
    expect(parrotAt(PARROT_PAUSE_MS / 2).flying).toBe(false);
  });
});

describe("mission engine", () => {
  it("is accepted only next to the captain, and only once", () => {
    const far: At = { mapId: "ship-main", x: 400, y: 400 };
    expect(accept(def, null, far, { getMap })).toEqual({ ok: false, error: "OUT_OF_RANGE" });
    const ok = accept(def, null, standAt(captain), { getMap });
    expect(ok.ok && ok.state.objective).toBe("find_key");
    expect(accept(def, newState(def), standAt(captain), { getMap })).toEqual({ ok: false, error: "ALREADY_STARTED" });
  });

  it("plays through every stage in order and completes", () => {
    const solution = solve(CARGO_MAZE)!;
    const chaseStart = 2_000_000;
    // Catch it standing where it is during its first landing.
    const perch = parrotAt(PARROT_PAUSE_MS / 2);
    const { state, held, results } = play([
      { ev: { kind: "interact", object: "note", at: standAt(objectSpot("note")) } },
      { ev: { kind: "interact", object: "desk", at: standAt(objectSpot("desk")) } },
      { ev: { kind: "enter", at: { mapId: CARGO_MAP_ID, x: (HALL.x + 2) * 16 + 8, y: (HALL.y + 15) * 16 + 12 } } },
      { ev: { kind: "maze", pushes: solution, at: standAt(exitSpot) } },
      { ev: { kind: "challenge-start", at: standAt(exitSpot) }, now: chaseStart },
      { ev: { kind: "catch", at: { mapId: CARGO_MAP_ID, x: perch.x, y: perch.y } }, now: chaseStart + PARROT_PAUSE_MS / 2 },
      { ev: { kind: "unlock", object: "storage_door", at: standAt({ mapId: CARGO_MAP_ID, ...DOOR }) } },
      { ev: { kind: "puzzle", object: "treasure_chest", answer: ANSWER, at: standAt({ mapId: CARGO_MAP_ID, ...CHEST }) } },
      { ev: { kind: "talk", npc: "captain", at: standAt(captain) } },
    ]);
    results.forEach((r, i) => expect(r.ok, `step ${i}: ${JSON.stringify(r)}`).toBe(true));
    expect(results[0].ok && results[0].changed).toBe(false); // reading the note is a clue only
    expect(state.status).toBe("COMPLETED");
    expect(state.progress.done).toEqual(def.objectives.map((o) => o.id));
    expect([...held]).toEqual([]); // the key and the compass were handed over
    expect(results.at(-1)!.ok && results.at(-1)!.ok && (results.at(-1) as { complete: boolean }).complete).toBe(true);
  });

  it("refuses events for the wrong stage, out of reach, or without the item", () => {
    const s = newState(def);
    expect(applyEvent(def, s, { kind: "unlock", object: "storage_door", at: standAt({ mapId: CARGO_MAP_ID, ...DOOR }) }, ctx(["storage_key"]))).toMatchObject({ ok: false, error: "WRONG_STAGE" });
    expect(applyEvent(def, s, { kind: "interact", object: "desk", at: { mapId: "ship-main", x: 900, y: 300 } }, ctx())).toMatchObject({ ok: false, error: "OUT_OF_RANGE" });
    expect(applyEvent(def, s, { kind: "interact", object: "desk", at: { ...standAt(objectSpot("desk")), mapId: "second-deck" } }, ctx())).toMatchObject({ ok: false, error: "OUT_OF_RANGE" });
    expect(applyEvent(def, s, { kind: "interact", object: "nope", at: standAt(captain) }, ctx())).toMatchObject({ ok: false, error: "UNKNOWN_TARGET" });
    const atDoor: MissionState = { ...s, objective: "unlock_storage" };
    expect(applyEvent(def, atDoor, { kind: "unlock", object: "storage_door", at: standAt({ mapId: CARGO_MAP_ID, ...DOOR }) }, ctx())).toMatchObject({ ok: false, error: "MISSING_ITEM" });
    const done: MissionState = { ...s, status: "COMPLETED", objective: null };
    expect(applyEvent(def, done, { kind: "talk", npc: "captain", at: standAt(captain) }, ctx())).toMatchObject({ ok: false, error: "NOT_ACTIVE" });
  });

  it("finds the key only once", () => {
    const first = applyEvent(def, newState(def), { kind: "interact", object: "desk", at: standAt(objectSpot("desk")) }, ctx());
    expect(first.ok && first.gives).toEqual(["storage_key"]);
    const again = applyEvent(def, first.ok ? first.state : newState(def), { kind: "interact", object: "desk", at: standAt(objectSpot("desk")) }, ctx(["storage_key"]));
    expect(again.ok && again.changed).toBe(false);
    expect(again.ok && again.gives).toEqual([]);
  });

  it("checks the maze by replaying the pushes", () => {
    const s: MissionState = { ...newState(def), objective: "cargo_maze" };
    const at = standAt(exitSpot);
    expect(applyEvent(def, s, { kind: "maze", pushes: [], at }, ctx(["storage_key"]))).toMatchObject({ ok: false, error: "BAD_SOLUTION" });
    const ok = applyEvent(def, s, { kind: "maze", pushes: solve(CARGO_MAZE)!, at }, ctx(["storage_key"]));
    expect(ok).toMatchObject({ ok: true, takes: ["storage_key"] });
    expect(ok.ok && ok.effects).toContainEqual({ type: "banner", text: "OH NO! THE PARROT STOLE YOUR KEY!" });
  });

  it("parrot chase: needs a started timer, a close player and time left; retries are free", () => {
    const s: MissionState = { ...newState(def), objective: "catch_parrot" };
    const perch = parrotAt(500);
    const near = { mapId: CARGO_MAP_ID, x: perch.x, y: perch.y };
    expect(applyEvent(def, s, { kind: "catch", at: near }, ctx())).toMatchObject({ ok: false, error: "NO_CHALLENGE" });
    const started = applyEvent(def, s, { kind: "challenge-start", at: standAt(exitSpot) }, ctx([], 10_000));
    expect(started.ok).toBe(true);
    const running = started.ok ? started.state : s;
    // Too far from where the parrot is.
    expect(applyEvent(def, running, { kind: "catch", at: { ...near, x: perch.x + CATCH_RANGE * 4 } }, ctx([], 10_500))).toMatchObject({ ok: false, error: "TOO_FAR" });
    // Time's up (45 s + grace).
    const later = parrotAt(50_000);
    expect(applyEvent(def, running, { kind: "catch", at: { mapId: CARGO_MAP_ID, x: later.x, y: later.y } }, ctx([], 10_000 + 50_000))).toMatchObject({ ok: false, error: "TOO_SLOW" });
    // Try again: a fresh start, then a catch.
    const retry = applyEvent(def, running, { kind: "challenge-start", at: standAt(exitSpot) }, ctx([], 100_000));
    const again = retry.ok ? retry.state : running;
    const caught = applyEvent(def, again, { kind: "catch", at: near }, ctx([], 100_500));
    expect(caught).toMatchObject({ ok: true, gives: ["storage_key"] });
  });

  it("chest lock: wrong answers shake, the right one gives the compass", () => {
    const s: MissionState = { ...newState(def), objective: "open_chest" };
    const at = standAt({ mapId: CARGO_MAP_ID, ...CHEST });
    expect(applyEvent(def, s, { kind: "puzzle", object: "treasure_chest", answer: ["east", "north", "south", "west"], at }, ctx())).toMatchObject({
      ok: false,
      error: "WRONG_ANSWER",
      effects: [{ type: "wrong" }],
    });
    expect(applyEvent(def, s, { kind: "puzzle", object: "treasure_chest", answer: ANSWER, at }, ctx())).toMatchObject({ ok: true, gives: ["legendary_compass"] });
  });

  it("the captain only accepts the compass when you have it", () => {
    const s: MissionState = { ...newState(def), objective: "return_compass" };
    const without = applyEvent(def, s, { kind: "talk", npc: "captain", at: standAt(captain) }, ctx());
    expect(without).toMatchObject({ ok: true, changed: false, complete: false });
    expect(applyEvent(def, s, { kind: "talk", npc: "captain", at: standAt(captain) }, ctx(["legendary_compass"]))).toMatchObject({ ok: true, complete: true });
  });

  it("every mission object and NPC can be reached on foot", () => {
    for (const spot of [...def.objects.map((o) => o.spot), captain]) expect(() => standAt(spot)).not.toThrow();
  });
});

describe("pirate ranks", () => {
  it("levels up at the configured thresholds", () => {
    expect(RANKS.map((r) => r.xp)).toEqual([0, 100, 300, 700, 1500, 3000, 6000]);
    expect(rankFor(0)).toMatchObject({ level: 1, rank: "New Recruit", fraction: 0 });
    expect(rankFor(250)).toMatchObject({ level: 2, rank: "Deckhand", floor: 100, next: 300, fraction: 0.75 });
    expect(rankFor(6000)).toMatchObject({ level: 7, rank: "Legendary Pirate", next: null, fraction: 1 });
    expect(rankFor(-5).level).toBe(1);
  });
});
