/**
 * Mission definitions (data, not code). Add a mission by adding an entry
 * here, its row in the missions table (migration), and any new map content.
 * Puzzle answers are NOT here: they live on the server (src/lib/missions/secrets.ts).
 */
import { CARGO_MAP_ID, CHEST, DOOR, HALL, MAZE_OUT, OPEN_HOLD } from "./cargoHold.ts";
import type { MissionDef } from "./types";

const deck = (x: number, y: number, w: number, h: number) => ({ mapId: "ship-main", x, y, w, h });
const hold = (r: { x: number; y: number; w: number; h: number }) => ({ mapId: CARGO_MAP_ID, ...r });

export const MISSION_001: MissionDef = {
  id: "mission_001",
  slug: "captains-missing-compass",
  title: "The Captain's Missing Compass",
  description:
    "The captain's legendary compass has mysteriously disappeared. Without it the ship cannot navigate to its destination. Every new pirate must prove themselves by recovering it before the voyage begins.",
  difficulty: "Beginner",
  requiredLevel: 1,
  prerequisites: [],
  giver: "captain",
  dialogue: {
    offer: "Ahoy, recruit! We've got a problem. My legendary compass has disappeared! Without it, we can't set sail. Think you've got what it takes to find it?",
    reminder: "Any luck with my compass, recruit? The voyage can't wait forever.",
    complete: "You found it! I knew you had the spirit of a true pirate! Now we can finally prepare for our grand voyage.",
  },
  npcs: [{ id: "captain", name: "Captain Marlowe", spot: deck(88, 19, 1, 2), facing: "left" }],
  objects: [
    { id: "desk", label: "Search under the desk", spot: deck(92, 25, 3, 2), text: "You feel under the desk… a small brass key is wedged into a crack in the wood!" },
    { id: "note", label: "Read the handwritten note", spot: deck(98, 14, 1, 1), text: "The note reads: \"What you seek lies beneath the deck, where forgotten supplies rest.\"" },
    { id: "bookshelf", label: "Search the bookshelf", spot: deck(92, 8, 2, 2), text: "Sea charts, a dusty atlas and a book called 'Parrots: Friend or Thief?'. Nothing hidden here." },
    { id: "bed", label: "Look under the bed", spot: deck(96, 11, 2, 3), text: "An old boot and one very startled mouse." },
    { id: "cabin_chest", label: "Open the cabin chest", spot: deck(97, 18, 2, 2), text: "Spare coats and a spyglass with no lenses. No compass." },
    { id: "cabinet", label: "Open the wooden cabinet", spot: deck(96, 8, 2, 2), text: "Bottles of something strong and a jar of ship's biscuits. No compass." },
    { id: "chart", label: "Study the nautical map", spot: deck(94, 20, 2, 1), text: "The course runs to the Lantern Isles. On the ship's plan, someone has circled the cargo hold in red ink." },
    { id: "storage_door", label: "Unlock the storage room", spot: hold(DOOR), text: "Locked tight. You'll need the storage room key." },
    { id: "treasure_chest", label: "Open the treasure chest", spot: hold(CHEST), text: "An ornate chest with a lock shaped like a compass rose." },
  ],
  objectives: [
    {
      id: "find_key",
      type: "COLLECT_ITEM",
      title: "Investigate the captain's cabin",
      hint: "The captain's cabin is at the stern of the First Deck. Search the furniture and read anything you find.",
      object: "desk",
      gives: ["storage_key"],
      marker: deck(91, 17, 1, 2),
    },
    {
      id: "reach_hold",
      type: "VISIT_LOCATION",
      title: "Reach the cargo hold",
      hint: "Take the hatch by the lower stairs on the Second Deck.",
      spot: hold(HALL),
      marker: { mapId: "second-deck", x: 79, y: 24, w: 2, h: 2 },
    },
    {
      id: "cargo_maze",
      type: "COMPLETE_MAZE",
      title: "Find a way through the cargo maze",
      hint: "Walk into a crate to push it. Pushed one into a corner? Use Reset crates.",
      puzzle: "cargo_maze",
      spot: hold({ x: MAZE_OUT.x, y: MAZE_OUT.y - 1, w: 3, h: 3 }),
      requires: ["storage_key"],
      takes: ["storage_key"],
      marker: hold({ x: MAZE_OUT.x + 1, y: MAZE_OUT.y, w: 1, h: 1 }),
    },
    {
      id: "catch_parrot",
      type: "CHASE_NPC",
      title: "Catch the parrot",
      hint: "It lands for a moment at each perch. Cut it off, get close and press E or tap Catch.",
      npc: "parrot",
      seconds: 45,
      spot: hold({ x: OPEN_HOLD.x - 2, y: OPEN_HOLD.y - 1, w: OPEN_HOLD.w + 2, h: OPEN_HOLD.h + 1 }),
      gives: ["storage_key"],
      banner: "OH NO! THE PARROT STOLE YOUR KEY!",
    },
    {
      id: "unlock_storage",
      type: "UNLOCK_DOOR",
      title: "Unlock the storage room",
      hint: "The storage room door is at the north wall of the open hold.",
      object: "storage_door",
      requires: ["storage_key"],
      takes: ["storage_key"],
      marker: hold(DOOR),
    },
    {
      id: "open_chest",
      type: "SOLVE_PUZZLE",
      title: "Open the treasure chest",
      hint: "Read the clue on the lock carefully.",
      object: "treasure_chest",
      puzzle: "compass_lock",
      gives: ["legendary_compass"],
      marker: hold(CHEST),
    },
    {
      id: "return_compass",
      type: "RETURN_ITEM",
      title: "Return the compass to the captain",
      hint: "The captain waits by the helm on the First Deck.",
      npc: "captain",
      requires: ["legendary_compass"],
      takes: ["legendary_compass"],
      marker: deck(88, 19, 1, 2),
    },
  ],
  rewards: { xp: 250, gold: 100, achievements: ["compass_finder"], areas: ["secret-deck"], discoveries: ["legendary_compass"] },
  version: 1,
};

/** The treasure chest's clue (the answer is on the server). */
export const COMPASS_LOCK_CLUE = "Begin where the compass points. Follow the rising sun. Turn towards the south, then chase the sunset.";

/** Every mission, in story order. Missions 02–07 come later. */
export const MISSIONS: readonly MissionDef[] = [MISSION_001];

export function getMission(id: string): MissionDef | null {
  return MISSIONS.find((m) => m.id === id) ?? null;
}

/** Future missions shown as "Upcoming" in the journal. */
export const UPCOMING = [
  "Escape the Prison",
  "Prepare for Departure",
  "Survive the Great Storm",
  "Escape the Kraken",
  "Explore the Forgotten Island",
  "Discover the Legendary Treasure",
];
