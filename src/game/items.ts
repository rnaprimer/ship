/**
 * Item, achievement and locked-area catalogue (owner decision 2026-11-29).
 * Ids are stored in the database (seeded by the missions migration), so
 * never rename them; add new ones instead.
 */
export type ItemCategory = "mission" | "collectible" | "key" | "artefact" | "cosmetic" | "consumable";
export type Rarity = "common" | "uncommon" | "rare" | "epic" | "legendary";

export type ItemDef = {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: ItemCategory;
  rarity: Rarity;
  stackable: boolean;
  missionId?: string;
};

export const ITEMS = {
  storage_key: {
    id: "storage_key",
    name: "Storage Room Key",
    description: "A small brass key, worn smooth. It opens the storage room in the cargo hold.",
    icon: "/game/mission/key.png",
    category: "key",
    rarity: "uncommon",
    stackable: false,
    missionId: "mission_001",
  },
  legendary_compass: {
    id: "legendary_compass",
    name: "Legendary Compass",
    description: "The captain's compass. Its needle never points north: it points to whatever you seek most.",
    icon: "/game/mission/compass.png",
    category: "artefact",
    rarity: "legendary",
    stackable: false,
    missionId: "mission_001",
  },
} as const satisfies Record<string, ItemDef>;

export type ItemId = keyof typeof ITEMS;
export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
export const isItemId = (v: unknown): v is ItemId => typeof v === "string" && Object.hasOwn(ITEMS, v);

export type AchievementDef = { id: string; name: string; description: string; icon: string };

export const ACHIEVEMENTS = {
  compass_finder: {
    id: "compass_finder",
    name: "Compass Finder",
    description: "Recovered the captain's legendary compass.",
    icon: "/game/mission/achievement_compass.png",
  },
} as const satisfies Record<string, AchievementDef>;

export type AchievementId = keyof typeof ACHIEVEMENTS;

/** Places that stay locked until a mission unlocks them for that player. */
export const LOCKED_AREAS: Readonly<Record<string, { name: string; unlockedBy: string }>> = {
  "secret-deck": { name: "Secret Deck", unlockedBy: "mission_001" },
};

export function isAreaLocked(mapId: string, unlocked: readonly string[]): boolean {
  return Object.hasOwn(LOCKED_AREAS, mapId) && !unlocked.includes(mapId);
}
