/**
 * The mission engine: decides whether a gameplay event moves a player's
 * mission forward. Pure (no clock, database or randomness of its own), so
 * the server can run it authoritatively and tests can drive it directly.
 *
 * Checks, in this order: the mission is active, the event fits the current
 * objective, the player is where they say they are allowed to be (on a
 * walkable spot within reach of the target), they hold the items needed,
 * and puzzle/maze/timing rules. The client is never trusted to say "done".
 */
import type { ItemId } from "../items";
import { isFootprintWalkable, type WalkableMap } from "../systems/walkability";
import { REACH } from "../systems/interactions";
import { replay, type Puzzle } from "./sokoban";
import type { At, Effect, MissionDef, MissionEvent, MissionState, Objective, Spot } from "./types";

export type EngineContext = {
  /** Server time, ms. */
  now: number;
  held: ReadonlySet<ItemId>;
  getMap: (id: string) => WalkableMap | null;
  /** Secret answers live on the server only. */
  checkPuzzle: (puzzle: string, answer: readonly string[]) => boolean;
  mazes: Readonly<Record<string, Puzzle>>;
  /** Where a chased NPC is, `ms` after its challenge started (feet, pixels). */
  chasePosition: (npc: string, ms: number) => { x: number; y: number };
};

export type EngineError =
  | "NOT_ACTIVE"
  | "ALREADY_STARTED"
  | "WRONG_STAGE"
  | "UNKNOWN_TARGET"
  | "OUT_OF_RANGE"
  | "MISSING_ITEM"
  | "BAD_SOLUTION"
  | "NO_CHALLENGE"
  | "TOO_SLOW"
  | "TOO_FAR"
  | "WRONG_ANSWER";

export type EngineResult =
  | {
      ok: true;
      /** False when nothing needs saving (a clue was read, a reminder said). */
      changed: boolean;
      state: MissionState;
      gives: ItemId[];
      takes: ItemId[];
      effects: Effect[];
      /** The last objective is done: grant the rewards. */
      complete: boolean;
    }
  | { ok: false; error: EngineError; effects?: Effect[] };

/** Extra pixels allowed beyond normal reach, for the time between the player's last frame and the request. */
export const POSITION_SLACK = 20;
/** How close (pixels) you must be to a chased NPC, plus allowance for network delay. */
export const CATCH_RANGE = 26;
export const CATCH_SLACK = 40;
/** Extra seconds allowed past a timer for the request to arrive. */
export const TIMER_GRACE_MS = 3000;

const TILE = 16;

export function currentObjective(def: MissionDef, state: MissionState): Objective | null {
  return def.objectives.find((o) => o.id === state.objective) ?? null;
}

/** Distance from the feet (tested a little above, like the game's reach check) to a spot. */
function distanceToSpot(at: At, s: Spot): number {
  const px = at.x;
  const py = at.y - 6;
  const x0 = s.x * TILE;
  const y0 = s.y * TILE;
  const x1 = (s.x + s.w) * TILE;
  const y1 = (s.y + s.h) * TILE;
  const dx = px < x0 ? x0 - px : px > x1 ? px - x1 : 0;
  const dy = py < y0 ? y0 - py : py > y1 ? py - y1 : 0;
  return Math.hypot(dx, dy);
}

/** The player is on this map, standing somewhere walkable, within reach of the spot. */
export function isAt(ctx: Pick<EngineContext, "getMap">, at: At, spot: Spot, reach = REACH + POSITION_SLACK): boolean {
  if (at.mapId !== spot.mapId) return false;
  const map = ctx.getMap(at.mapId);
  if (!map || !Number.isFinite(at.x) || !Number.isFinite(at.y)) return false;
  if (!isFootprintWalkable(map, at.x, at.y)) return false;
  return distanceToSpot(at, spot) <= reach;
}

export function newState(def: MissionDef): MissionState {
  return { status: "ACTIVE", objective: def.objectives[0]?.id ?? null, progress: { done: [], used: [] }, version: 0 };
}

/** Accepting at the mission giver. */
export function accept(
  def: MissionDef,
  existing: MissionState | null,
  at: At,
  ctx: Pick<EngineContext, "getMap">,
): { ok: true; state: MissionState; effects: Effect[] } | { ok: false; error: EngineError } {
  if (existing) return { ok: false, error: "ALREADY_STARTED" };
  const giver = def.npcs.find((n) => n.id === def.giver);
  if (!giver) return { ok: false, error: "UNKNOWN_TARGET" };
  if (!isAt(ctx, at, giver.spot)) return { ok: false, error: "OUT_OF_RANGE" };
  const state = newState(def);
  return { ok: true, state, effects: [{ type: "banner", text: "MISSION STARTED" }, { type: "objective", id: state.objective! }] };
}

function advance(def: MissionDef, state: MissionState, obj: Objective, extra: Effect[] = []): EngineResult {
  const i = def.objectives.findIndex((o) => o.id === obj.id);
  const next = def.objectives[i + 1] ?? null;
  const done = [...state.progress.done, obj.id];
  const effects: Effect[] = [...extra];
  for (const item of obj.takes ?? []) if (!(obj.gives ?? []).includes(item)) effects.push({ type: "lost", item, reason: obj.id });
  for (const item of obj.gives ?? []) effects.push({ type: "found", item });
  const complete = next === null;
  if (complete) effects.push({ type: "complete" });
  else {
    if (next.banner) effects.push({ type: "banner", text: next.banner });
    effects.push({ type: "objective", id: next.id });
  }
  return {
    ok: true,
    changed: true,
    complete,
    gives: [...(obj.gives ?? [])],
    takes: [...(obj.takes ?? [])],
    effects,
    state: {
      status: complete ? "COMPLETED" : "ACTIVE",
      objective: next?.id ?? null,
      // A new objective starts without a running challenge.
      progress: { done, used: state.progress.used },
      version: state.version + 1,
    },
  };
}

const unchanged = (state: MissionState, effects: Effect[]): EngineResult => ({
  ok: true,
  changed: false,
  complete: false,
  gives: [],
  takes: [],
  effects,
  state,
});

function hasAll(ctx: EngineContext, items: readonly ItemId[] | undefined) {
  return (items ?? []).every((i) => ctx.held.has(i));
}

export function applyEvent(def: MissionDef, state: MissionState, ev: MissionEvent, ctx: EngineContext): EngineResult {
  if (state.status !== "ACTIVE") return { ok: false, error: "NOT_ACTIVE" };
  const obj = currentObjective(def, state);
  if (!obj) return { ok: false, error: "NOT_ACTIVE" };

  switch (ev.kind) {
    case "interact": {
      const target = def.objects.find((o) => o.id === ev.object);
      if (!target) return { ok: false, error: "UNKNOWN_TARGET" };
      if (!isAt(ctx, ev.at, target.spot)) return { ok: false, error: "OUT_OF_RANGE" };
      const isGoal = obj.object === target.id && (obj.type === "INTERACT_WITH_OBJECT" || obj.type === "COLLECT_ITEM");
      if (isGoal) {
        if (!hasAll(ctx, obj.requires)) return { ok: false, error: "MISSING_ITEM" };
        return advance(def, state, obj, target.text ? [{ type: "say", text: target.text }] : []);
      }
      // Anything else is a clue or a bit of flavour: show it, change nothing.
      return unchanged(state, target.text ? [{ type: "say", text: target.text }] : []);
    }
    case "talk": {
      const npc = def.npcs.find((n) => n.id === ev.npc);
      if (!npc) return { ok: false, error: "UNKNOWN_TARGET" };
      if (!isAt(ctx, ev.at, npc.spot)) return { ok: false, error: "OUT_OF_RANGE" };
      if ((obj.type === "RETURN_ITEM" || obj.type === "TALK_TO_NPC") && obj.npc === npc.id) {
        if (!hasAll(ctx, obj.requires)) return unchanged(state, [{ type: "say", text: def.dialogue.reminder }]);
        return advance(def, state, obj, [{ type: "say", text: def.dialogue.complete }]);
      }
      return unchanged(state, npc.id === def.giver ? [{ type: "say", text: def.dialogue.reminder }] : []);
    }
    case "enter": {
      if (obj.type !== "VISIT_LOCATION" || !obj.spot) return { ok: false, error: "WRONG_STAGE" };
      if (!isAt(ctx, ev.at, obj.spot, POSITION_SLACK)) return { ok: false, error: "OUT_OF_RANGE" };
      return advance(def, state, obj);
    }
    case "maze": {
      if (obj.type !== "COMPLETE_MAZE" || !obj.puzzle || !obj.spot) return { ok: false, error: "WRONG_STAGE" };
      const puzzle = ctx.mazes[obj.puzzle];
      if (!puzzle) return { ok: false, error: "UNKNOWN_TARGET" };
      if (!Array.isArray(ev.pushes) || ev.pushes.length > 300) return { ok: false, error: "BAD_SOLUTION" };
      if (!replay(puzzle, ev.pushes)) return { ok: false, error: "BAD_SOLUTION" };
      if (!isAt(ctx, ev.at, obj.spot, POSITION_SLACK)) return { ok: false, error: "OUT_OF_RANGE" };
      if (!hasAll(ctx, obj.requires)) return { ok: false, error: "MISSING_ITEM" };
      return advance(def, state, obj);
    }
    case "challenge-start": {
      if ((obj.type !== "CHASE_NPC" && obj.type !== "TIMED_CHALLENGE") || !obj.seconds || !obj.spot) return { ok: false, error: "WRONG_STAGE" };
      if (!isAt(ctx, ev.at, obj.spot, 3 * TILE)) return { ok: false, error: "OUT_OF_RANGE" };
      return {
        ok: true,
        changed: true,
        complete: false,
        gives: [],
        takes: [],
        effects: [{ type: "challenge", seconds: obj.seconds }],
        state: { ...state, progress: { ...state.progress, challengeStartedAt: ctx.now }, version: state.version + 1 },
      };
    }
    case "catch": {
      if (obj.type !== "CHASE_NPC" || !obj.npc || !obj.seconds) return { ok: false, error: "WRONG_STAGE" };
      const started = state.progress.challengeStartedAt;
      if (started === undefined) return { ok: false, error: "NO_CHALLENGE" };
      const elapsed = ctx.now - started;
      if (elapsed < 0 || elapsed > obj.seconds * 1000 + TIMER_GRACE_MS) return { ok: false, error: "TOO_SLOW" };
      const map = ctx.getMap(ev.at.mapId);
      if (!obj.spot || ev.at.mapId !== obj.spot.mapId || !map || !isFootprintWalkable(map, ev.at.x, ev.at.y)) return { ok: false, error: "OUT_OF_RANGE" };
      const npc = ctx.chasePosition(obj.npc, elapsed);
      if (Math.hypot(npc.x - ev.at.x, npc.y - ev.at.y) > CATCH_RANGE + CATCH_SLACK) return { ok: false, error: "TOO_FAR" };
      return advance(def, state, obj);
    }
    case "unlock": {
      if (obj.type !== "UNLOCK_DOOR" || obj.object !== ev.object) return { ok: false, error: "WRONG_STAGE" };
      const door = def.objects.find((o) => o.id === ev.object);
      if (!door) return { ok: false, error: "UNKNOWN_TARGET" };
      if (!isAt(ctx, ev.at, door.spot)) return { ok: false, error: "OUT_OF_RANGE" };
      if (!hasAll(ctx, obj.requires)) return { ok: false, error: "MISSING_ITEM" };
      return advance(def, state, obj);
    }
    case "puzzle": {
      if (obj.type !== "SOLVE_PUZZLE" || obj.object !== ev.object || !obj.puzzle) return { ok: false, error: "WRONG_STAGE" };
      const chest = def.objects.find((o) => o.id === ev.object);
      if (!chest) return { ok: false, error: "UNKNOWN_TARGET" };
      if (!isAt(ctx, ev.at, chest.spot)) return { ok: false, error: "OUT_OF_RANGE" };
      if (!Array.isArray(ev.answer) || ev.answer.length > 12) return { ok: false, error: "WRONG_ANSWER", effects: [{ type: "wrong" }] };
      if (!ctx.checkPuzzle(obj.puzzle, ev.answer)) return { ok: false, error: "WRONG_ANSWER", effects: [{ type: "wrong" }] };
      return advance(def, state, obj);
    }
  }
}

/** Objective statuses for the journal and tracker. */
export function objectiveStatuses(def: MissionDef, state: MissionState | null) {
  return def.objectives.map((o) => ({
    id: o.id,
    title: o.title,
    status: !state
      ? ("LOCKED" as const)
      : state.progress.done.includes(o.id)
        ? ("COMPLETED" as const)
        : state.objective === o.id
          ? ("ACTIVE" as const)
          : ("LOCKED" as const),
  }));
}
