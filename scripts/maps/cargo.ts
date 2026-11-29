/**
 * The cargo hold below the Second Deck (mission_001, 2026-11-29): an
 * entrance hall with the ladder up, a maze of stacked cargo with pushable
 * crates, the open hold where the parrot is chased, and the locked storage
 * room. The layout numbers are shared with the game in
 * src/game/missions/cargoHold.ts. Pushable crates, the door and the chest
 * are drawn by the game (they differ per player), not painted here.
 */
import { MapBuilder, type BuiltMap } from "../paint/mapkit.ts";
import * as P from "../paint/props.ts";
import { C } from "../paint/materials.ts";
import {
  CARGO_MAP_ID,
  CARGO_MAZE,
  CARGO_SIZE,
  DOOR,
  HALL,
  LADDER,
  MAZE_IN,
  MAZE_ORIGIN,
  MAZE_OUT,
  MAZE_ROWS,
  OPEN_HOLD,
  SPAWN,
  STORAGE,
} from "../../src/game/missions/cargoHold.ts";

export function cargoHold(): BuiltMap {
  const m = new MapBuilder({
    id: CARGO_MAP_ID,
    ambient: 0.5,
    version: 1,
    name: "Cargo Hold",
    width: CARGO_SIZE.w,
    height: CARGO_SIZE.h,
    outdoor: false,
    dark: false,
    // Each player's own instance: other passengers are not shown down here.
    private: true,
    background: "#0b0a10",
  });

  // --- Floors --------------------------------------------------------------------
  m.floor("floor", HALL.x, HALL.y, HALL.w, HALL.h);
  // From the hall into the maze: one tile through the maze's west wall.
  m.floor("floor", HALL.x + HALL.w, MAZE_IN.y, MAZE_IN.x - HALL.x - HALL.w + 1, 1);
  MAZE_ROWS.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch !== "#") m.floor("floor", MAZE_ORIGIN.x + x, MAZE_ORIGIN.y + y, 1, 1, x * 7 + y);
    }),
  );
  // Out of the maze into the open hold.
  m.floor("floor", MAZE_OUT.x, MAZE_OUT.y, OPEN_HOLD.x - MAZE_OUT.x, 1);
  m.floor("floor", OPEN_HOLD.x, OPEN_HOLD.y, OPEN_HOLD.w, OPEN_HOLD.h);
  m.floor("floor", STORAGE.x, STORAGE.y, STORAGE.w, STORAGE.h);
  m.floor("floor", DOOR.x, DOOR.y, DOOR.w, DOOR.h);

  // --- Walls -----------------------------------------------------------------------
  m.wall(HALL.x, HALL.y - 2, HALL.w + 1, 2);
  m.wall(STORAGE.x, STORAGE.y - 2, STORAGE.w, 2);
  // Between the storage room and the open hold, with the doorway at DOOR.
  m.wall(OPEN_HOLD.x, DOOR.y, DOOR.x - OPEN_HOLD.x, DOOR.h);
  m.wall(DOOR.x + DOOR.w, DOOR.y, OPEN_HOLD.x + OPEN_HOLD.w - DOOR.x - DOOR.w, DOOR.h);
  m.wallLamp(27, DOOR.y);
  m.wallLamp(34, DOOR.y);
  m.wallLamp(28, STORAGE.y - 2);
  m.wallLamp(33, STORAGE.y - 2);
  m.wallLamp(HALL.x + 2, HALL.y - 2);

  // --- The maze: every wall tile is stacked cargo -----------------------------------
  const stack = [P.crate, P.barrel, P.crate, P.sack, P.crate, P.barrel, P.keg];
  let n = 0;
  MAZE_ROWS.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch !== "#") return;
      const tx = MAZE_ORIGIN.x + x;
      const ty = MAZE_ORIGIN.y + y;
      // Leave the openings in and out clear.
      if ((tx === MAZE_IN.x && ty === MAZE_IN.y) || (tx === MAZE_OUT.x && ty === MAZE_OUT.y)) return;
      const prop = stack[(x * 3 + y * 5 + n++) % stack.length];
      if (prop === P.keg) {
        m.place(P.crate, tx, ty);
        return;
      }
      m.place(prop, tx, ty);
    }),
  );
  m.blockRect(MAZE_ORIGIN.x, MAZE_ORIGIN.y, CARGO_MAZE.w, CARGO_MAZE.h);
  MAZE_ROWS.forEach((row, y) => [...row].forEach((ch, x) => ch !== "#" && m.walkRect(MAZE_ORIGIN.x + x, MAZE_ORIGIN.y + y, 1, 1)));
  m.walkRect(MAZE_IN.x, MAZE_IN.y, 1, 1);
  m.walkRect(MAZE_OUT.x, MAZE_OUT.y, 1, 1);
  // Light pools only (no posts), so lighting never blocks a corridor.
  for (const [x, y] of [[10, 4], [16, 3], [13, 8], [19, 11]]) m.light(x * 16 + 8, y * 16 + 8, 44, 0.32);

  // --- Entrance hall ----------------------------------------------------------------
  m.place(P.ladder, LADDER.x, LADDER.y);
  m.interact("travel", "Climb up to the Second Deck", LADDER.x, LADDER.y, LADDER.w, LADDER.h, "second-deck");
  for (const [x, y] of [[HALL.x + HALL.w - 1, 6], [HALL.x + HALL.w - 1, 7], [HALL.x, 9], [HALL.x + HALL.w - 1, 14]]) m.place(P.barrel, x, y);
  for (const [x, y] of [[HALL.x, 12], [HALL.x, 13], [HALL.x + HALL.w - 1, 18]]) m.place(P.sack, x, y);
  m.place(P.crate, HALL.x + HALL.w - 1, 15);
  m.lantern(HALL.x + 2, 10);
  m.lantern(HALL.x + 3, 17);

  // --- Open hold (keep the middle clear for the chase) ----------------------------
  m.place(P.cargoNet, OPEN_HOLD.x + 1, OPEN_HOLD.y);
  for (const [x, y] of [[24, 21], [25, 21], [24, 20], [37, 21], [37, 20], [36, 21], [37, 11]]) m.place(P.barrel, x, y);
  for (const [x, y] of [[32, 21], [33, 21], [37, 8], [37, 9]]) m.place(P.crate, x, y);
  for (const [x, y] of [[28, 21], [29, 21], [24, 13]]) m.place(P.sack, x, y);
  m.place(P.keg, 35, 21);
  m.interact("beer", "Tap the old keg", 35, 21, 2, 1);
  for (const [x, y] of [[24, 8], [37, 17], [31, 11]]) m.lantern(x, y, 48);

  // --- Storage room -------------------------------------------------------------------
  m.place(P.bottleShelf, STORAGE.x, STORAGE.y - 1);
  for (const [x, y] of [[STORAGE.x, 4], [STORAGE.x + 9, 2], [STORAGE.x + 9, 3]]) m.place(P.barrel, x, y);
  m.place(P.goldPile, STORAGE.x + 7, 3);
  m.interact("chest", "Count the gold", STORAGE.x + 7, 3, 1, 1);
  m.place(P.coins, STORAGE.x + 2, 3);
  m.place(P.skullPile, STORAGE.x + 1, 2);

  m.area("Storage room", STORAGE.x, STORAGE.y - 1, STORAGE.w, STORAGE.h + 1 + DOOR.h);
  m.area("Cargo maze", MAZE_ORIGIN.x, MAZE_ORIGIN.y, CARGO_MAZE.w, CARGO_MAZE.h);
  m.area("Open hold", MAZE_OUT.x, OPEN_HOLD.y, OPEN_HOLD.x + OPEN_HOLD.w - MAZE_OUT.x, OPEN_HOLD.h);
  m.area("Cargo hold", 0, 0, CARGO_SIZE.w, CARGO_SIZE.h);
  m.setSpawn(SPAWN.x, SPAWN.y);
  void C;
  return m.build();
}
