/** Keys for values handed from React to the scenes through the Phaser game registry. */
export const REGISTRY = {
  bus: "bus",
  player: "player",
  passengers: "passengers",
  initialPosition: "initialPosition",
  savePosition: "savePosition",
  /** The player's game state at load (missions, rank, inventory); updates arrive as "game" events. */
  game: "game",
} as const;
