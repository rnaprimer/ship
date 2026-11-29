# Missions

Owner decision, 2026-11-29: the ship gets real gameplay. There are missions with objectives, a pirate rank from XP, in-game gold, a small inventory, achievements, and areas that unlock. This overrides BRIEF §14 for quests, inventory and an in-game currency only. There is still no combat, no trading, no multiplayer networking and no real money. Gold can't be bought, sold or cashed out.

## Mission 01: The Captain's Missing Compass

Beginner. About 5–8 minutes. Rewards: 250 XP, 100 gold, the Legendary Compass (a permanent discovery), the Compass Finder achievement, and access to the Secret Deck.

| # | Objective | Type | Where | What the player does |
|---|---|---|---|---|
| 1 | Investigate the captain's cabin | COLLECT_ITEM | First Deck, stern cabin | Searches the furniture. Six clue objects plus the hint note; the key is under the desk. |
| 2 | Reach the cargo hold | VISIT_LOCATION | Second Deck hatch → Cargo Hold | Climbs down the hatch by the lower stairs. |
| 3 | Find a way through the cargo maze | COMPLETE_MAZE | Cargo Hold | Pushes crates (Sokoban rules) to clear the way. Reset crates if stuck. |
| 4 | Catch the parrot | CHASE_NPC (45 s) | Open hold | The parrot steals the key. The player cuts it off at a perch and presses E or taps Catch. Unlimited retries. |
| 5 | Unlock the storage room | UNLOCK_DOOR | Open hold, north wall | Uses the recovered key. |
| 6 | Open the treasure chest | SOLVE_PUZZLE | Storage room | Enters a four-turn compass lock from the clue. |
| 7 | Return the compass to the captain | RETURN_ITEM | First Deck, by the helm | Hands it over; rewards are paid. |

Screenshots from a full playthrough on the local copy are in `docs/screenshots/mission-001/`.

## How it fits together

```
 Phaser scene ──► MissionController ──bus "missionSend"──► GameStore ──POST──► /api/missions/:id/event
 (draws, detects)   (captain, crates,                      (client copy of      │
                     parrot, door, chest)                   the game state)      ▼
                                                                          lib/missions/service.ts
 React HUD ◄──bus "game" / "missionResult"── GameStore ◄── JSON ◄──       runs game/missions/engine.ts
 (tracker, dialogue, journal,                                              with the server clock and
  bag, lock, rewards)                                                      secret answers, then saves
                                                                           through Postgres functions
```

- **Mission data** (`src/game/missions/definitions.ts`): objectives, objects, NPCs, markers and rewards as typed data. The puzzle answers are kept elsewhere, in `src/lib/missions/secrets.ts`, which is server only.
- **Engine** (`src/game/missions/engine.ts`): pure functions that decide whether an event moves the mission forward. They check the stage, the player's position (on the map, walkable, within reach), the items held, the maze (by replaying the pushes), the chase (the server clock plus the parrot's deterministic position) and the lock. The same code runs in the tests.
- **Server** (`src/lib/missions/service.ts`, routes under `src/app/api/missions/` and `src/app/api/me/game/`): session only, same origin, strict Zod bodies, 120 requests per player per minute. The client never says "done" or "give me XP".
- **Database** (`supabase/migrations/20261129091410_missions.sql`): new tables only. Postgres functions make every change atomic:
  - `mission_transition`: version check, so a second tab can't overwrite newer progress; items are taken and given in the same transaction.
  - `complete_mission`: the reward ledger has a unique key per player and mission, so XP and gold are paid exactly once, even after retries, refreshes or an admin reset.
- **Game** (`src/game/missions/MissionController.ts`): draws the captain, the per-player crates, door and chest, the parrot and the objective marker. The Cargo Hold is a private, per-player instance: other passengers aren't shown there. Crate pushes are kept in the browser, so a refresh doesn't undo the maze; the server re-checks them anyway.
- **Progression** (`src/game/progression.ts`): XP thresholds for ranks 1–7 (New Recruit → Legendary Pirate). Change them there. Level and rank are derived from XP, never stored.
- **Items and achievements** (`src/game/items.ts`, plus rows in the migration): mission items live in `player_inventory` and are taken when used. Discoveries (`player_discoveries`) and achievements are permanent.
- **Locked areas**: the Secret Deck stays locked until mission 01 is done. The ship map shows it locked, the game refuses the trip, and the server refuses position saves there.

## Adding a mission

1. Add a `MissionDef` to `MISSIONS` in `definitions.ts`, reusing the objective types. Put any puzzle answer in `secrets.ts`.
2. Add its row (and any new items or achievements) in a new migration. Rewards live in `missions.configuration` and are adjustable from `/admin/missions`.
3. Paint any new map content in `scripts/maps/`. If an objective needs a new kind of interaction, add it to `MissionController` and the engine, with tests.

Planned next: Escape the Prison, Prepare for Departure, Survive the Great Storm, Escape the Kraken, Explore the Forgotten Island, Discover the Legendary Treasure. These show as "Upcoming" in the journal.

## Art and sound

- `art/mission.px.js` (pxl): pushable crate, storage door (3-frame opening), ornate chest (4-frame opening), key, compass, note, coin, achievement medallion, marker and sparkle. Build it, then copy the output into `public/game/mission/`:

  ```bash
  node ~/.claude/skills/pxl-pixel-art/bin/pxl.js build art/mission.px.js --out art/out-mission
  ```

  ```bash
  node scripts/sync-sprites.ts
  ```

- Captain Marlowe (`scripts/art/captain.ts`) is built from the same body, Captain outfit and hat layers as passengers, plus a beard. His dialogue portrait is a crop of the same sprite.
- The Cargo Hold map is `scripts/maps/cargo.ts`; its layout numbers are shared with the game in `src/game/missions/cargoHold.ts`. The maze is solved by `solve()` in the tests, so it always has a solution.
- Sounds are synthesized in the browser (`src/game/systems/sfx.ts`): ocean ambience, a shanty loop, footsteps, and every mission sound. There are no audio files and nothing to license. The 🔊 Sound panel has master, music and effects volume and mute, saved per browser. Sound starts on the first tap or key press, as browsers require.

## Admin

`/admin/missions` (Cloudflare Access, like the rest of the admin area) shows:

- how many players accepted and completed each mission, the completion rate and the average time
- how many players are currently on each objective (where they get stuck)

It can switch a mission on or off, change its XP and gold, and reset one player's mission. Every change is written to the audit log.

## Testing

Run the whole suite (the database tests use throwaway ships in the project from `.env.local`):

```bash
npm test
```

- `src/game/missions/missions.test.ts`: the maze is solvable and matches the painted map, push rules, the parrot always flies over walkable floor, every stage in order, wrong stage, out of reach, missing item, the key only once, chase timing and retries, lock answers, and rank thresholds.
- `src/app/api/missions/missions.db.test.ts`, through the real routes:
  - unauthenticated, cross-site and extra-field requests
  - acceptance only at the captain
  - a full playthrough that pays exactly once
  - server-side maze, chase and lock checks
  - two players kept independent
  - simultaneous duplicate requests
  - refresh recovery
  - the Secret Deck lock
  - admin reset, and switched-off missions
- `src/lib/db/anon.db.test.ts`: the public key can't read any new table or call any new function.

Locally:

```bash
npm run invite:mint
```

```bash
npm run dev
```

Board with the code at `/board`, then find Captain Marlowe by the helm on the First Deck.

## Staging and release

Work is on the `feature/missions` branch. Pushing it makes Vercel build a preview deployment. The preview uses the preview environment variables, so check they point at the database you mean before playing there.

The database migration has already been applied to the production database (approved, additive only). Undo it, if ever needed, with `supabase/20261129091410_missions.down.sql`.

To release, merge `feature/missions` into `main`.

## Known limits

- Movement is client-side, as everywhere on the ship. The server checks that positions are walkable and in reach of the target, and checks the parrot catch against where the parrot is on the server's clock. A determined cheater could still fake positions, so this isn't cheat-proof, but rewards can only be earned once and only in order.
- Crate positions while the maze is in progress are kept in the browser. On another device the maze starts again, which is harmless: only the final pushes are checked.
