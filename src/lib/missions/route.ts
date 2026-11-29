import "server-only";
import type { z } from "zod";
import { authenticate, type AuthedPlayer } from "../player/service";
import { rateLimitHit } from "../db/rpc";
import { isSameOrigin, json, readJson } from "../http/request";
import type { MissionResult } from "./service";

/** Mission requests per player per minute: generous for play, a ceiling for scripts. */
const LIMIT = { windowSeconds: 60, max: 120 };

/**
 * Shared handling for mission POSTs: same origin, a valid session, a strict
 * body and a per-player rate limit. The player comes only from the session.
 */
export async function missionPost<T extends z.ZodType>(
  request: Request,
  schema: T,
  run: (player: AuthedPlayer, body: z.infer<T>) => Promise<MissionResult>,
): Promise<Response> {
  if (!isSameOrigin(request)) return json({ error: "FORBIDDEN" }, 403);
  const player = await authenticate(request);
  if (!player) return json({ error: "UNAUTHENTICATED" }, 401);
  const parsed = schema.safeParse(await readJson(request, 8192));
  if (!parsed.success) return json({ error: "BAD_REQUEST" }, 400);
  if (!(await rateLimitHit(`${player.ship_id}:mission:${player.player_id}`, LIMIT.windowSeconds, LIMIT.max))) {
    return json({ error: "RATE_LIMITED" }, 429);
  }
  const result = await run(player, parsed.data);
  if (!result.ok) return json({ error: result.error, effects: result.effects ?? [], game: result.game ?? null }, result.status);
  return json({ effects: result.effects, game: result.game, reward: result.reward ?? null });
}
