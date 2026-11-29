/**
 * Integration tests for missions (owner decision 2026-11-29) against the
 * real database, through the real routes: acceptance, every stage in order,
 * rewards exactly once, independent players, and the ways a client might
 * try to cheat (BRIEF §18 style negative tests).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, cookieFrom, createTestShip, deleteTestShip, hasDb, mintCode, req, sleep } from "../../../../test/db";
import { mazeSolution, parrotPerch, spots, standAt } from "../../../../test/missions";
import { POST as redeem } from "../boarding/redeem/route";
import { GET as getGame } from "../me/game/route";
import { GET as me } from "../me/route";
import { POST as savePos } from "../me/position/route";
import { POST as acceptRoute } from "./[id]/accept/route";
import { POST as eventRoute } from "./[id]/event/route";
import { MAPS } from "@/game/maps";

let ship = "";
let n = 0;
const ID = "mission_001";
const params = { params: Promise.resolve({ id: ID }) };

async function board() {
  const username = `sailor_${Date.now() % 100000}_${n++}`;
  const res = await redeem(req("/api/boarding/redeem", { body: { code: await mintCode(ship), username, characterVariant: 0 } }));
  if (res.status !== 201) throw new Error(`redeem ${res.status}`);
  const { data } = await admin().from("players").select("id").eq("ship_id", ship).eq("username", username).single();
  return { cookie: cookieFrom(res), username, playerId: data!.id as string };
}

type P = Awaited<ReturnType<typeof board>>;
const accept = (p: P, at = standAt(spots.captain), extra: Record<string, unknown> = {}) =>
  acceptRoute(req(`/api/missions/${ID}/accept`, { body: { at, ...extra }, cookie: p.cookie }), params);
const send = (p: P, body: Record<string, unknown>, opts: { origin?: string } = {}) =>
  eventRoute(req(`/api/missions/${ID}/event`, { body, cookie: p.cookie, ...opts }), params);
const game = async (p: P) => (await (await getGame(req("/api/me/game", { cookie: p.cookie }))).json());
const mission = async (p: P) => (await game(p)).missions.find((m: { id: string }) => m.id === ID);

/** Plays from the start up to (not including) the objective `until`. */
async function playUntil(p: P, until: string) {
  const steps: Array<[string, () => Promise<Response>]> = [
    ["find_key", () => send(p, { kind: "interact", object: "desk", at: standAt(spots.desk) })],
    ["reach_hold", () => send(p, { kind: "enter", at: spots.hall })],
    ["cargo_maze", () => send(p, { kind: "maze", pushes: mazeSolution(), at: standAt(spots.exit) })],
    ["catch_parrot", async () => {
      expect((await send(p, { kind: "challenge-start", at: standAt(spots.exit) })).status).toBe(200);
      return send(p, { kind: "catch", at: parrotPerch() });
    }],
    ["unlock_storage", () => send(p, { kind: "unlock", object: "storage_door", at: standAt(spots.door) })],
    ["open_chest", () => send(p, { kind: "puzzle", object: "treasure_chest", answer: ["north", "east", "south", "west"], at: standAt(spots.chest) })],
    ["return_compass", () => send(p, { kind: "talk", npc: "captain", at: standAt(spots.captain) })],
  ];
  expect((await accept(p)).status).toBe(200);
  for (const [id, run] of steps) {
    if (id === until) return;
    const res = await run();
    expect(res.status, `${id}: ${JSON.stringify(await res.clone().json())}`).toBe(200);
  }
}

describe.skipIf(!hasDb)("missions (database)", () => {
  beforeAll(async () => {
    ship = await createTestShip();
  });
  afterAll(async () => {
    if (ship) await deleteTestShip(ship);
  });

  it("is offered to a new passenger with nothing started, and the Secret Deck locked", async () => {
    const p = await board();
    const g = await game(p);
    expect(g.progression).toMatchObject({ xp: 0, gold: 0, level: 1, rank: "New Recruit" });
    expect(g.missions[0]).toMatchObject({ id: ID, status: "AVAILABLE", objective: null });
    expect(g.inventory).toEqual([]);
    expect(g.areas).toEqual([]);
    // The answer to the chest is never sent to the browser.
    expect(JSON.stringify(g)).not.toMatch(/"north","east"/);
  });

  it("refuses requests without a session, from other sites, or with extra fields", async () => {
    const p = await board();
    expect((await acceptRoute(req(`/api/missions/${ID}/accept`, { body: { at: standAt(spots.captain) } }), params)).status).toBe(401);
    expect((await getGame(req("/api/me/game"))).status).toBe(401);
    expect((await send(p, { kind: "enter", at: spots.hall }, { origin: "https://evil.example" })).status).toBe(403);
    // A client can't name a player, award XP, or skip ahead.
    expect((await accept(p, standAt(spots.captain), { playerId: "00000000-0000-4000-8000-000000000000" })).status).toBe(400);
    expect((await send(p, { kind: "complete", xp: 9999 })).status).toBe(400);
    expect((await send(p, { kind: "talk", npc: "captain", at: standAt(spots.captain), reward: 250 })).status).toBe(400);
    expect((await mission(p)).status).toBe("AVAILABLE");
  });

  it("must be accepted next to the captain, and only once", async () => {
    const p = await board();
    expect((await accept(p, { mapId: "ship-main", x: 400, y: 400 })).status).toBe(422);
    expect((await accept(p)).status).toBe(200);
    expect((await accept(p)).status).toBe(409);
    expect(await mission(p)).toMatchObject({ status: "ACTIVE", objective: "find_key" });
  });

  it("plays through every stage and pays the rewards exactly once", async () => {
    const p = await board();
    await playUntil(p, "never");
    const g = await game(p);
    expect(g.missions[0]).toMatchObject({ status: "COMPLETED", objective: null });
    expect(g.progression).toMatchObject({ xp: 250, gold: 100, level: 2, rank: "Deckhand" });
    expect(g.inventory).toEqual([]); // key and compass handed over
    expect(g.discoveries.map((d: { id: string }) => d.id)).toEqual(["legendary_compass"]);
    expect(g.achievements.map((a: { id: string }) => a.id)).toEqual(["compass_finder"]);
    expect(g.areas).toEqual(["secret-deck"]);

    // Asking again, from the same or another "tab", pays nothing more.
    expect((await send(p, { kind: "talk", npc: "captain", at: standAt(spots.captain) })).status).toBe(409);
    const again = await admin().rpc("complete_mission", { p_player_id: p.playerId, p_mission_id: ID, p_expected_version: 99, p_progress: {}, p_takes: [] });
    expect(again.data).toMatchObject({ status: "ALREADY", granted: false });
    const { count } = await admin().from("reward_transactions").select("*", { count: "exact", head: true }).eq("player_id", p.playerId);
    expect(count).toBe(1);
    expect((await game(p)).progression).toMatchObject({ xp: 250, gold: 100 });
  }, 120_000);

  it("refuses events for later stages, wrong answers and missing items", async () => {
    const p = await board();
    expect((await accept(p)).status).toBe(200);
    const early = await send(p, { kind: "unlock", object: "storage_door", at: standAt(spots.door) });
    expect(early.status).toBe(409);
    expect((await early.json()).error).toBe("WRONG_STAGE");
    expect((await send(p, { kind: "maze", pushes: mazeSolution(), at: standAt(spots.exit) })).status).toBe(409);
    expect((await send(p, { kind: "interact", object: "desk", at: { mapId: "ship-main", x: 400, y: 400 } })).status).toBe(422);
    // The clue changes nothing.
    const note = await send(p, { kind: "interact", object: "note", at: standAt(spots.note) });
    expect((await note.json()).effects[0].text).toMatch(/beneath the deck/);
    expect((await mission(p)).objective).toBe("find_key");
  });

  it("checks the maze, the chase timer and the lock on the server", async () => {
    const p = await board();
    await playUntil(p, "cargo_maze");
    expect((await send(p, { kind: "maze", pushes: [], at: standAt(spots.exit) })).status).toBe(422);
    expect((await send(p, { kind: "maze", pushes: [{ x: 1, y: 1, dir: "down" }], at: standAt(spots.exit) })).status).toBe(422);
    expect((await send(p, { kind: "maze", pushes: mazeSolution(), at: standAt(spots.exit) })).status).toBe(200);
    // The parrot took the key.
    expect((await game(p)).inventory).toEqual([]);
    // No catching before the chase starts, or far from the parrot.
    expect((await send(p, { kind: "catch", at: parrotPerch() })).status).toBe(409);
    expect((await send(p, { kind: "challenge-start", at: standAt(spots.exit) })).status).toBe(200);
    const far = { ...parrotPerch(), x: parrotPerch().x + 120 };
    expect((await send(p, { kind: "catch", at: far })).status).toBe(422);
    // Time runs out on the server's clock, not the client's.
    const row = await admin().from("player_missions").select("progress").eq("player_id", p.playerId).single();
    await admin().from("player_missions").update({ progress: { ...row.data!.progress, challengeStartedAt: Date.now() - 60_000 } }).eq("player_id", p.playerId);
    const late = await send(p, { kind: "catch", at: parrotPerch() });
    expect((await late.json()).error).toBe("TOO_SLOW");
    // Unlimited retries.
    expect((await send(p, { kind: "challenge-start", at: standAt(spots.exit) })).status).toBe(200);
    expect((await send(p, { kind: "catch", at: parrotPerch() })).status).toBe(200);
    expect((await game(p)).inventory.map((i: { id: string }) => i.id)).toEqual(["storage_key"]);
    expect((await send(p, { kind: "unlock", object: "storage_door", at: standAt(spots.door) })).status).toBe(200);
    const wrong = await send(p, { kind: "puzzle", object: "treasure_chest", answer: ["east", "north", "south", "west"], at: standAt(spots.chest) });
    expect(wrong.status).toBe(422);
    expect((await wrong.json()).effects).toEqual([{ type: "wrong" }]);
    expect((await mission(p)).objective).toBe("open_chest");
  }, 120_000);

  it("keeps two passengers' progress apart", async () => {
    const a = await board();
    const b = await board();
    await playUntil(a, "cargo_maze");
    expect((await accept(b)).status).toBe(200);
    expect(await mission(a)).toMatchObject({ objective: "cargo_maze" });
    expect(await mission(b)).toMatchObject({ objective: "find_key" });
    expect((await game(b)).inventory).toEqual([]);
    expect((await game(a)).inventory.map((i: { id: string }) => i.id)).toEqual(["storage_key"]);
  }, 120_000);

  it("never duplicates items when the same request arrives twice at once", async () => {
    const p = await board();
    expect((await accept(p)).status).toBe(200);
    const both = await Promise.all([1, 2].map(() => send(p, { kind: "interact", object: "desk", at: standAt(spots.desk) })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const { data } = await admin().from("player_inventory").select("item_id, quantity").eq("player_id", p.playerId);
    expect(data).toEqual([{ item_id: "storage_key", quantity: 1 }]);
  });

  it("survives a refresh: progress comes back from the server", async () => {
    const p = await board();
    await playUntil(p, "catch_parrot");
    await sleep(50);
    const g = await game(p);
    expect(g.missions[0]).toMatchObject({ status: "ACTIVE", objective: "catch_parrot" });
    expect(g.missions[0].objectives.filter((o: { status: string }) => o.status === "COMPLETED").map((o: { id: string }) => o.id)).toEqual(["find_key", "reach_hold", "cargo_maze"]);
  }, 120_000);

  it("keeps the Secret Deck locked until the mission is done", async () => {
    const p = await board();
    const deck = MAPS["secret-deck"];
    const pos = { mapId: deck.mapId, mapVersion: deck.mapVersion, x: deck.spawn.x, y: deck.spawn.y, direction: "up" };
    const locked = await savePos(req("/api/me/position", { body: pos, cookie: p.cookie }));
    expect(locked.status).toBe(403);
    // Saved there before the lock existed? /api/me starts them at the spawn instead.
    await admin().from("player_positions").update({ map_id: deck.mapId, map_version: deck.mapVersion, x: deck.spawn.x, y: deck.spawn.y }).eq("player_id", p.playerId);
    expect((await (await me(req("/api/me", { cookie: p.cookie }))).json()).position).toBeNull();
    await playUntil(p, "never");
    await sleep(1100); // position saves are rate limited to one a second
    expect((await savePos(req("/api/me/position", { body: pos, cookie: p.cookie }))).status).toBe(204);
  }, 120_000);

  it("admin reset restarts the mission but never pays twice; switched-off missions can't start", async () => {
    const p = await board();
    await playUntil(p, "never");
    expect((await admin().rpc("admin_reset_player_mission", { p_ship_id: ship, p_player_id: p.playerId, p_mission_id: ID, p_actor: "test@example.com" })).data).toBe(true);
    expect((await mission(p)).status).toBe("AVAILABLE");
    await playUntil(p, "never");
    expect((await game(p)).progression).toMatchObject({ xp: 250, gold: 100 });
    const { data: audit } = await admin().from("admin_audit").select("action").eq("ship_id", ship);
    expect(audit!.map((a) => a.action)).toContain("mission_reset");

    // A separate, switched-off test mission (the real one is never toggled here).
    const testId = `mission_t${Date.now() % 1e8}`;
    await admin().from("missions").insert({ id: testId, slug: testId, title: "Test", description: "Test", difficulty: "Beginner", configuration: { xp: 1, gold: 1 }, is_active: false });
    try {
      const r = await admin().rpc("mission_transition", { p_player_id: p.playerId, p_mission_id: testId, p_expected_version: -1, p_objective: "x", p_progress: {}, p_gives: [], p_takes: [] });
      expect(r.data).toBe("INACTIVE");
    } finally {
      await admin().from("missions").delete().eq("id", testId);
    }
  }, 120_000);
});
