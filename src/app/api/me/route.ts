import { authenticate, isMapLockedFor, lookOf, usablePosition } from "@/lib/player/service";
import { json } from "@/lib/http/request";

/** GET /api/me: the signed-in player and their saved position (null = use spawn). */
export async function GET(request: Request) {
  const player = await authenticate(request);
  if (!player) return json({ error: "UNAUTHENTICATED" }, 401);
  let position = usablePosition(player);
  // Saved somewhere that is now locked for this player (the Secret Deck): start at the spawn.
  if (position && (await isMapLockedFor(player.player_id, position.mapId))) position = null;
  return json(
    {
      player: { username: player.username, ...lookOf(player) },
      position,
    },
    200,
    player.setCookie ? { "Set-Cookie": player.setCookie } : {},
  );
}
