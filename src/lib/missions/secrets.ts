import "server-only";

/**
 * Puzzle answers. Server only: never imported by client code and never sent
 * to the browser (the journal and the lock show only the clue).
 */
const PUZZLE_ANSWERS: Readonly<Record<string, readonly string[]>> = {
  // "Begin where the compass points (north). Follow the rising sun (east).
  //  Turn towards the south, then chase the sunset (west)."
  compass_lock: ["north", "east", "south", "west"],
};

export function checkPuzzle(puzzle: string, answer: readonly string[]): boolean {
  const want = PUZZLE_ANSWERS[puzzle];
  if (!want || answer.length !== want.length) return false;
  return want.every((w, i) => typeof answer[i] === "string" && answer[i].toLowerCase() === w);
}
