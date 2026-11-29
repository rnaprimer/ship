import { missionPost } from "@/lib/missions/route";
import { EventBody, missionEvent } from "@/lib/missions/service";

/**
 * POST /api/missions/:id/event — something the player did (searched a desk,
 * cleared the maze, caught the parrot, tried the lock...). The server checks
 * it against the current objective and saves the result; the client never
 * marks anything done itself.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return missionPost(request, EventBody, (player, body) => missionEvent(player.player_id, id, body));
}
