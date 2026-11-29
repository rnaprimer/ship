import { missionPost } from "@/lib/missions/route";
import { AcceptBody, acceptMission } from "@/lib/missions/service";

/** POST /api/missions/:id/accept — start a mission, standing next to whoever gives it. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return missionPost(request, AcceptBody, (player, body) => acceptMission(player.player_id, id, body));
}
