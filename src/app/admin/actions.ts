"use server";

import { z } from "zod";
import { refresh } from "next/cache";
import { requireAdmin } from "@/lib/admin/session";
import { adminResetPlayerMission, adminRevokeInvite, adminSearchPlayers, adminSetPlayerStatus, adminSetShipStatus, adminUpdateMission } from "@/lib/db/rpc";
import { getMission } from "@/game/missions/definitions";
import { serverEnv } from "@/lib/env";

/*
 * Admin mutations. Server actions are reachable by direct POST, so each one
 * re-checks the Cloudflare Access token and validates its input with Zod.
 * Every change is written to admin_audit by the database function.
 */

export async function setBoardingStatus(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const status = z.enum(["active", "paused"]).parse(formData.get("status"));
  await adminSetShipStatus(serverEnv().SHIP_ID, status, admin.email);
  refresh();
}

export async function setPlayerStatus(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const { playerId, status } = z
    .object({ playerId: z.uuid(), status: z.enum(["active", "disabled"]) })
    .parse({ playerId: formData.get("playerId"), status: formData.get("status") });
  await adminSetPlayerStatus(serverEnv().SHIP_ID, playerId, status, admin.email);
  refresh();
}

export async function revokeInvite(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const invitationId = z.uuid().parse(formData.get("invitationId"));
  await adminRevokeInvite(serverEnv().SHIP_ID, invitationId, admin.email);
  refresh();
}

/** Switch a mission on or off and change its XP and gold (audited). */
export async function updateMission(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const input = z
    .object({
      missionId: z.string().refine((id) => getMission(id) !== null),
      active: z.enum(["on", "off"]),
      xp: z.coerce.number().int().min(0).max(100_000),
      gold: z.coerce.number().int().min(0).max(100_000),
    })
    .parse({ missionId: formData.get("missionId"), active: formData.get("active"), xp: formData.get("xp"), gold: formData.get("gold") });
  await adminUpdateMission(serverEnv().SHIP_ID, input.missionId, input.active === "on", input.xp, input.gold, admin.email);
  refresh();
}

/**
 * Restart one player's mission for support or testing (audited). Clears
 * progress and that mission's items; rewards already paid are never paid twice.
 */
export async function resetPlayerMission(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const { missionId, username } = z
    .object({ missionId: z.string().refine((id) => getMission(id) !== null), username: z.string().trim().min(1).max(40) })
    .parse({ missionId: formData.get("missionId"), username: formData.get("username") });
  const ship = serverEnv().SHIP_ID;
  const match = (await adminSearchPlayers(ship, username, 50)).find((p) => p.username.toLowerCase() === username.toLowerCase());
  if (match) await adminResetPlayerMission(ship, match.id, missionId, admin.email);
  refresh();
}
