import { authenticate } from "@/lib/player/service";
import { loadGame } from "@/lib/missions/service";
import { json } from "@/lib/http/request";

/**
 * GET /api/me/game: the signed-in player's pirate rank, gold, missions,
 * inventory, discoveries, achievements and unlocked areas, in one request.
 */
export async function GET(request: Request) {
  const player = await authenticate(request);
  if (!player) return json({ error: "UNAUTHENTICATED" }, 401);
  return json(await loadGame(player.player_id), 200, player.setCookie ? { "Set-Cookie": player.setCookie } : {});
}
