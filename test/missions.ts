/** Shared spots and steps for mission tests: where to stand for each objective. */
import { getMap } from "@/game/maps";
import { isFootprintWalkable } from "@/game/systems/walkability";
import { isAt } from "@/game/missions/engine";
import { MISSION_001 } from "@/game/missions/definitions";
import { CARGO_MAP_ID, CARGO_MAZE, CHEST, DOOR, HALL } from "@/game/missions/cargoHold";
import { solve } from "@/game/missions/sokoban";
import { PARROT_PAUSE_MS, parrotAt } from "@/game/missions/parrot";
import type { At, Spot } from "@/game/missions/types";

/** A walkable spot within reach of a target (feet, pixels). */
export function standAt(spot: Spot): At {
  const map = getMap(spot.mapId)!;
  for (let r = 0; r <= 3; r++)
    for (let ty = spot.y - r; ty <= spot.y + spot.h + r; ty++)
      for (let tx = spot.x - r; tx <= spot.x + spot.w + r; tx++) {
        const at = { mapId: spot.mapId, x: tx * 16 + 8, y: ty * 16 + 12 };
        if (isFootprintWalkable(map, at.x, at.y) && isAt({ getMap }, at, spot)) return at;
      }
  throw new Error(`no standing spot near ${JSON.stringify(spot)}`);
}

const def = MISSION_001;
export const spots = {
  captain: def.npcs[0].spot,
  desk: def.objects.find((o) => o.id === "desk")!.spot,
  note: def.objects.find((o) => o.id === "note")!.spot,
  hall: { mapId: CARGO_MAP_ID, x: (HALL.x + 2) * 16 + 8, y: (HALL.y + 15) * 16 + 12 },
  exit: def.objectives.find((o) => o.id === "cargo_maze")!.spot!,
  door: { mapId: CARGO_MAP_ID, ...DOOR },
  chest: { mapId: CARGO_MAP_ID, ...CHEST },
};
export const mazeSolution = () => solve(CARGO_MAZE)!;
/** Standing right on the parrot during its first landing. */
export const parrotPerch = () => {
  const p = parrotAt(PARROT_PAUSE_MS / 2);
  return { mapId: CARGO_MAP_ID, x: p.x, y: p.y };
};
