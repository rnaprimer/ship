import "server-only";
import { z } from "zod";
import { completeMission, missionTransition, playerGameState, type GameStateRow, type MissionRow } from "../db/rpc";
import { checkPuzzle } from "./secrets";
import { accept, applyEvent, objectiveStatuses, type EngineContext, type EngineError } from "@/game/missions/engine";
import { getMission, MISSIONS, UPCOMING } from "@/game/missions/definitions";
import { CARGO_MAZE } from "@/game/missions/cargoHold";
import { parrotAt } from "@/game/missions/parrot";
import type { Effect, MissionDef, MissionEvent, MissionProgress, MissionState } from "@/game/missions/types";
import { getMap } from "@/game/maps";
import { ACHIEVEMENTS, ITEMS, isItemId, type ItemId } from "@/game/items";
import { rankFor } from "@/game/progression";

/** What the browser gets: everything needed to draw the HUD, journal and mission, and nothing secret. */
export type ClientGame = ReturnType<typeof toClientGame>;

function stateFrom(row: MissionRow | undefined): MissionState | null {
  if (!row) return null;
  const p = row.progress as Partial<MissionProgress>;
  return {
    status: row.status,
    objective: row.objective,
    progress: {
      done: Array.isArray(p.done) ? p.done.filter((d): d is string => typeof d === "string") : [],
      used: Array.isArray(p.used) ? p.used.filter((d): d is string => typeof d === "string") : [],
      challengeStartedAt: typeof p.challengeStartedAt === "number" ? p.challengeStartedAt : undefined,
    },
    version: row.version,
  };
}

function rewardsOf(def: MissionDef, row: GameStateRow["catalogue"][number] | undefined) {
  const cfg = row?.configuration ?? {};
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  return { ...def.rewards, xp: num(cfg.xp, def.rewards.xp), gold: num(cfg.gold, def.rewards.gold) };
}

export function toClientGame(g: GameStateRow, now = Date.now()) {
  const completed = new Set(g.missions.filter((m) => m.status === "COMPLETED").map((m) => m.mission_id));
  const rank = rankFor(g.progression.xp);
  return {
    progression: { ...rank, gold: g.progression.gold },
    missions: MISSIONS.map((def) => {
      const row = g.missions.find((m) => m.mission_id === def.id);
      const cat = g.catalogue.find((c) => c.id === def.id);
      const state = stateFrom(row);
      const active = cat?.is_active ?? false;
      const unlocked = def.prerequisites.every((p) => completed.has(p)) && rank.level >= def.requiredLevel;
      const status = state?.status ?? (active && unlocked ? "AVAILABLE" : "LOCKED");
      const objective = state ? def.objectives.find((o) => o.id === state.objective) : undefined;
      const started = state?.progress.challengeStartedAt;
      return {
        id: def.id,
        title: def.title,
        description: def.description,
        difficulty: def.difficulty,
        requiredLevel: def.requiredLevel,
        prerequisites: def.prerequisites,
        status,
        objective: state?.objective ?? null,
        objectives: objectiveStatuses(def, state),
        hint: objective?.hint ?? null,
        rewards: rewardsOf(def, cat),
        /** Ms left on a running timed challenge, if any. */
        challengeLeftMs: started !== undefined && objective?.seconds ? Math.max(0, objective.seconds * 1000 - (now - started)) : null,
        challengeElapsedMs: started !== undefined ? Math.max(0, now - started) : null,
        acceptedAt: row?.accepted_at ?? null,
        completedAt: row?.completed_at ?? null,
      };
    }),
    upcoming: UPCOMING,
    inventory: g.inventory.filter((i) => isItemId(i.item_id)).map((i) => ({ ...ITEMS[i.item_id as ItemId], quantity: i.quantity })),
    discoveries: g.discoveries.filter(isItemId).map((id) => ITEMS[id]),
    achievements: g.achievements.filter((a) => Object.hasOwn(ACHIEVEMENTS, a)).map((a) => ACHIEVEMENTS[a as keyof typeof ACHIEVEMENTS]),
    areas: g.areas,
  };
}

export async function loadGame(playerId: string): Promise<ClientGame> {
  return toClientGame(await playerGameState(playerId));
}

// --- Requests -------------------------------------------------------------------

const At = z.object({ mapId: z.string().max(40), x: z.number().finite(), y: z.number().finite() }).strict();
const Dir = z.enum(["up", "down", "left", "right"]);

export const AcceptBody = z.object({ at: At }).strict();

export const EventBody = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("interact"), object: z.string().max(40), at: At }).strict(),
  z.object({ kind: z.literal("talk"), npc: z.string().max(40), at: At }).strict(),
  z.object({ kind: z.literal("enter"), at: At }).strict(),
  z
    .object({
      kind: z.literal("maze"),
      pushes: z.array(z.object({ x: z.number().int().min(0).max(100), y: z.number().int().min(0).max(100), dir: Dir }).strict()).max(300),
      at: At,
    })
    .strict(),
  z.object({ kind: z.literal("challenge-start"), at: At }).strict(),
  z.object({ kind: z.literal("catch"), at: At }).strict(),
  z.object({ kind: z.literal("unlock"), object: z.string().max(40), at: At }).strict(),
  z.object({ kind: z.literal("puzzle"), object: z.string().max(40), answer: z.array(z.string().max(10)).max(12), at: At }).strict(),
]);

export type MissionResult =
  | { ok: true; effects: Effect[]; game: ClientGame; reward?: { xp: number; gold: number; xpBefore: number; xpAfter: number; granted: boolean } }
  | { ok: false; status: number; error: EngineError | "UNKNOWN_MISSION" | "CONFLICT" | "INACTIVE" | "MISSING_ITEM"; effects?: Effect[]; game?: ClientGame };

const STATUS: Record<string, number> = {
  UNKNOWN_MISSION: 404,
  NOT_ACTIVE: 409,
  ALREADY_STARTED: 409,
  CONFLICT: 409,
  INACTIVE: 409,
  WRONG_STAGE: 409,
  UNKNOWN_TARGET: 400,
  OUT_OF_RANGE: 422,
  MISSING_ITEM: 422,
  BAD_SOLUTION: 422,
  NO_CHALLENGE: 409,
  TOO_SLOW: 422,
  TOO_FAR: 422,
  WRONG_ANSWER: 422,
};

function engineContext(g: GameStateRow): EngineContext {
  return {
    now: Date.now(),
    held: new Set(g.inventory.map((i) => i.item_id).filter(isItemId)),
    getMap,
    checkPuzzle,
    mazes: { cargo_maze: CARGO_MAZE },
    chasePosition: (npc, ms) => (npc === "parrot" ? parrotAt(ms) : { x: Number.NaN, y: Number.NaN }),
  };
}

export async function acceptMission(playerId: string, missionId: string, body: z.infer<typeof AcceptBody>): Promise<MissionResult> {
  const def = getMission(missionId);
  if (!def) return { ok: false, status: 404, error: "UNKNOWN_MISSION" };
  const g = await playerGameState(playerId);
  const cat = g.catalogue.find((c) => c.id === def.id);
  if (!cat?.is_active) return { ok: false, status: 409, error: "INACTIVE" };
  const result = accept(def, stateFrom(g.missions.find((m) => m.mission_id === def.id)), body.at, engineContext(g));
  if (!result.ok) return { ok: false, status: STATUS[result.error] ?? 400, error: result.error };
  const saved = await missionTransition({
    playerId,
    missionId: def.id,
    expectedVersion: -1,
    objective: result.state.objective,
    progress: result.state.progress,
    gives: [],
    takes: [],
  });
  if (saved !== "OK") return { ok: false, status: 409, error: saved, game: await loadGame(playerId) };
  return { ok: true, effects: result.effects, game: await loadGame(playerId) };
}

export async function missionEvent(playerId: string, missionId: string, ev: MissionEvent): Promise<MissionResult> {
  const def = getMission(missionId);
  if (!def) return { ok: false, status: 404, error: "UNKNOWN_MISSION" };
  const g = await playerGameState(playerId);
  const state = stateFrom(g.missions.find((m) => m.mission_id === def.id));
  if (!state) return { ok: false, status: 409, error: "NOT_ACTIVE" };
  const result = applyEvent(def, state, ev, engineContext(g));
  if (!result.ok) return { ok: false, status: STATUS[result.error] ?? 400, error: result.error, effects: result.effects };
  if (!result.changed) return { ok: true, effects: result.effects, game: toClientGame(g) };

  if (result.complete) {
    const done = await completeMission({
      playerId,
      missionId: def.id,
      expectedVersion: state.version,
      progress: result.state.progress,
      takes: result.takes,
    });
    if (done.status === "CONFLICT" || done.status === "MISSING_ITEM") {
      return { ok: false, status: 409, error: done.status, game: await loadGame(playerId) };
    }
    const game = await loadGame(playerId);
    const reward = game.missions.find((m) => m.id === def.id)!.rewards;
    return {
      ok: true,
      effects: result.effects,
      game,
      reward: { xp: reward.xp, gold: reward.gold, xpBefore: done.xp_before ?? 0, xpAfter: done.xp_after ?? 0, granted: done.granted ?? false },
    };
  }

  const saved = await missionTransition({
    playerId,
    missionId: def.id,
    expectedVersion: state.version,
    objective: result.state.objective,
    progress: result.state.progress,
    gives: result.gives,
    takes: result.takes,
  });
  if (saved !== "OK") return { ok: false, status: 409, error: saved, game: await loadGame(playerId) };
  return { ok: true, effects: result.effects, game: await loadGame(playerId) };
}
