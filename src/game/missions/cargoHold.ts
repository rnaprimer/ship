/**
 * Layout of the cargo hold (mission_001), shared by the map painter
 * (scripts/maps/cargo.ts), the game and the server. Tile coordinates.
 *
 *   ┌──────── storage room (door at DOOR) ────────┐
 *   │ entrance hall │  crate maze  │  open hold    │
 *   │ (ladder up)   │ S ……………… E → │ (parrot chase)│
 */
import { parsePuzzle, type Puzzle } from "./sokoban.ts";

export const CARGO_MAP_ID = "cargo-hold";
export const CARGO_SIZE = { w: 40, h: 25 };

/** The crate maze (Sokoban rules), placed with its top-left corner at MAZE_ORIGIN. */
export const MAZE_ROWS: readonly string[] = [
  "###############",
  "#S..#.........#",
  "#.C.#.##.####.#",
  "#..C..#......C#",
  "###.###.#####.#",
  "#.....#.C.#...#",
  "#.###...#.#.#.#",
  "#...#.###...#.#",
  "###.#...#.###.#",
  "#.......#....E#",
  "###############",
];
export const MAZE_ORIGIN = { x: 8, y: 2 };
export const CARGO_MAZE: Puzzle = parsePuzzle(MAZE_ROWS);

/** Map tile of a maze tile, and back. */
export const mazeToMap = (t: { x: number; y: number }) => ({ x: t.x + MAZE_ORIGIN.x, y: t.y + MAZE_ORIGIN.y });
export const mapToMaze = (t: { x: number; y: number }) => ({ x: t.x - MAZE_ORIGIN.x, y: t.y - MAZE_ORIGIN.y });

/** Gaps in the maze's outer wall: in from the hall (left of S), out to the hold (right of E). */
export const MAZE_IN = { x: MAZE_ORIGIN.x, y: MAZE_ORIGIN.y + CARGO_MAZE.start.y };
export const MAZE_OUT = { x: MAZE_ORIGIN.x + CARGO_MAZE.w - 1, y: MAZE_ORIGIN.y + CARGO_MAZE.exit.y };

/** Entrance hall, left of the maze, from the hall's top down to the ladder. */
export const HALL = { x: 2, y: 3, w: 5, h: 20 };
export const SPAWN = { x: 4, y: 20 };
export const LADDER = { x: 2, y: 21, w: 2, h: 2 };
/** The open hold right of the maze, where the parrot is chased. */
export const OPEN_HOLD = { x: 24, y: 7, w: 14, h: 16 };
/** Storage room north of the open hold, entered through DOOR. */
export const STORAGE = { x: 26, y: 2, w: 10, h: 3 };
export const DOOR = { x: 30, y: 5, w: 1, h: 2 };
export const CHEST = { x: 30, y: 2, w: 2, h: 1 };
