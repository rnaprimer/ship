/**
 * Mission engine types (owner decision 2026-11-29). Missions are data: an
 * ordered list of objectives, the objects and NPCs they refer to, and the
 * rewards. The engine (engine.ts) decides whether a gameplay event moves a
 * player's mission forward. The server runs it with the real clock and the
 * secret puzzle answers; the client only renders the result.
 */
import type { ItemId, AchievementId } from "../items";

export type ObjectiveType =
  | "TALK_TO_NPC"
  | "VISIT_LOCATION"
  | "INTERACT_WITH_OBJECT"
  | "COLLECT_ITEM"
  | "SOLVE_PUZZLE"
  | "PUSH_CRATE"
  | "COMPLETE_MAZE"
  | "CHASE_NPC"
  | "TIMED_CHALLENGE"
  | "UNLOCK_DOOR"
  | "RETURN_ITEM"
  | "COMPLETE_MISSION";

export type MissionStatus = "LOCKED" | "AVAILABLE" | "ACTIVE" | "COMPLETED";
export type ObjectiveStatus = "LOCKED" | "ACTIVE" | "COMPLETED";

/** A rectangle on a map, in tiles. */
export type Spot = { mapId: string; x: number; y: number; w: number; h: number };

/** Something in the world the mission uses: a clue, a hiding place, a door, a chest. */
export type MissionObject = {
  id: string;
  /** Prompt shown when in reach, e.g. "Search the desk". */
  label: string;
  spot: Spot;
  /** What you read or find when you use it (shown in the dialogue box). */
  text?: string;
};

export type Objective = {
  id: string;
  type: ObjectiveType;
  /** Shown in the tracker, e.g. "Investigate the captain's cabin". */
  title: string;
  /** Where to go if stuck (never gives away a puzzle answer). */
  hint: string;
  /** The object, NPC or place this objective is done at. */
  object?: string;
  npc?: string;
  spot?: Spot;
  /** Items that must be held, items given, items taken. */
  requires?: ItemId[];
  gives?: ItemId[];
  takes?: ItemId[];
  /** SOLVE_PUZZLE / COMPLETE_MAZE: which puzzle. */
  puzzle?: string;
  /** TIMED_CHALLENGE / CHASE_NPC: seconds allowed. */
  seconds?: number;
  /** Shown in big letters when this objective starts (e.g. the parrot theft). */
  banner?: string;
  /** Where the bouncing mission marker points (never gives away a hidden item). */
  marker?: Spot;
};

export type NpcDef = { id: string; name: string; spot: Spot; facing: "down" | "left" | "right" | "up" };

export type MissionDef = {
  id: string;
  slug: string;
  title: string;
  description: string;
  difficulty: "Beginner" | "Intermediate" | "Hard";
  requiredLevel: number;
  prerequisites: string[];
  /** Who gives the mission and their lines. */
  giver: string;
  dialogue: { offer: string; reminder: string; complete: string };
  npcs: NpcDef[];
  objects: MissionObject[];
  objectives: Objective[];
  rewards: { xp: number; gold: number; achievements: AchievementId[]; areas: string[]; discoveries: ItemId[] };
  /** Bumped when objectives change in a way that invalidates saved progress. */
  version: number;
};

/** Saved per player and mission (player_missions.progress). */
export type MissionProgress = {
  /** Objectives finished, in order. */
  done: string[];
  /** Objects already used (so clues and finds are not repeated). */
  used: string[];
  /** Server clock (ms) when the current timed challenge started. */
  challengeStartedAt?: number;
};

export type MissionState = {
  status: MissionStatus;
  objective: string | null;
  progress: MissionProgress;
  /** Optimistic-concurrency counter: every change bumps it. */
  version: number;
};

/** Where the player says they are (feet, pixels). Checked against the map and the objective. */
export type At = { mapId: string; x: number; y: number };

export type MissionEvent =
  | { kind: "interact"; object: string; at: At }
  | { kind: "talk"; npc: string; at: At }
  | { kind: "enter"; at: At }
  | { kind: "maze"; pushes: { x: number; y: number; dir: "up" | "down" | "left" | "right" }[]; at: At }
  | { kind: "challenge-start"; at: At }
  | { kind: "catch"; at: At }
  | { kind: "unlock"; object: string; at: At }
  | { kind: "puzzle"; object: string; answer: string[]; at: At };

/** What the client should show after an event. */
export type Effect =
  | { type: "say"; text: string }
  | { type: "found"; item: ItemId }
  | { type: "lost"; item: ItemId; reason: string }
  | { type: "objective"; id: string }
  | { type: "banner"; text: string }
  | { type: "challenge"; seconds: number }
  | { type: "wrong" }
  | { type: "complete" };
