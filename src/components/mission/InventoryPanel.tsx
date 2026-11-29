"use client";

import type { GameState } from "@/game/missions/store";
import { Panel, PixelIcon } from "./Panel";

const RARITY: Record<string, string> = { common: "#7a6a58", uncommon: "#2f7a45", rare: "#2f4f86", epic: "#6a3a9a", legendary: "#b3741a" };

/** What you carry for missions, what you've discovered, and your achievements. */
export function InventoryPanel({ game, onClose }: { game: GameState; onClose: () => void }) {
  const section = "font-heading mb-2 mt-4 text-lg font-bold first:mt-0";
  return (
    <Panel title="Sea Bag" subtitle={`${game.progression.gold} gold · Level ${game.progression.level} ${game.progression.rank}`} onClose={onClose} labelId="bag-title" wide>
      <h3 className={section}>Mission items</h3>
      {game.inventory.length === 0 ? (
        <p className="text-sm text-[#5a3a22]">Nothing in your bag right now.</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {game.inventory.map((i) => (
            <li key={i.id} className="flex gap-3 rounded-sm border-2 border-[#3b2414]/40 bg-white/70 p-2">
              <PixelIcon src={i.icon} size={40} />
              <span>
                <span className="font-heading block font-bold">{i.name}</span>
                <span className="block text-xs font-bold uppercase" style={{ color: RARITY[i.rarity] }}>
                  {i.rarity} {i.category}
                </span>
                <span className="block text-sm leading-snug">{i.description}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <h3 className={section}>Discoveries</h3>
      {game.discoveries.length === 0 ? (
        <p className="text-sm text-[#5a3a22]">Legendary finds are recorded here forever.</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {game.discoveries.map((i) => (
            <li key={i.id} className="flex gap-3 rounded-sm border-2 border-[#d29a3a] bg-[#fff4c8] p-2">
              <PixelIcon src={i.icon} size={40} />
              <span>
                <span className="font-heading block font-bold">{i.name}</span>
                <span className="block text-xs font-bold uppercase" style={{ color: RARITY[i.rarity] }}>{i.rarity}</span>
                <span className="block text-sm leading-snug">{i.description}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <h3 className={section}>Achievements</h3>
      {game.achievements.length === 0 ? (
        <p className="text-sm text-[#5a3a22]">None yet. Complete missions to earn them.</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {game.achievements.map((a) => (
            <li key={a.id} className="flex items-center gap-3 rounded-sm border-2 border-[#3b2414]/40 bg-white/70 p-2">
              <PixelIcon src={a.icon} size={40} />
              <span>
                <span className="font-heading block font-bold">{a.name}</span>
                <span className="block text-sm leading-snug">{a.description}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
