"use client";

import { useState } from "react";
import type { GameState } from "@/game/missions/store";
import { Panel, PixelIcon } from "./Panel";

type Tab = "active" | "completed" | "upcoming";

/** Missions by state. Shows objectives done so far and rewards, never puzzle answers. */
export function JournalPanel({ game, onClose }: { game: GameState; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>(game.missions.some((m) => m.status === "ACTIVE") ? "active" : "upcoming");
  const active = game.missions.filter((m) => m.status === "ACTIVE");
  const completed = game.missions.filter((m) => m.status === "COMPLETED");
  const available = game.missions.filter((m) => m.status === "AVAILABLE" || m.status === "LOCKED");
  const list = tab === "active" ? active : tab === "completed" ? completed : available;

  return (
    <Panel title="Mission Journal" subtitle="Your voyage so far." onClose={onClose} labelId="journal-title" wide>
      <div role="tablist" className="mb-3 flex gap-2">
        {(["active", "completed", "upcoming"] as Tab[]).map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`font-heading flex-1 rounded-sm border-2 border-[#3b2414] py-1.5 text-sm font-bold capitalize ${tab === t ? "bg-[#e0b266] shadow-[0_2px_0_#3b2414]" : "bg-white/70"}`}
          >
            {t} ({t === "active" ? active.length : t === "completed" ? completed.length : available.length + game.upcoming.length})
          </button>
        ))}
      </div>
      <div className="space-y-3">
        {list.map((m) => (
          <article key={m.id} className="rounded-sm border-2 border-[#3b2414]/60 bg-white/60 p-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-heading text-lg font-bold">{m.title}</h3>
              <span className="text-xs font-bold uppercase">{m.difficulty} · {m.status.toLowerCase()}</span>
            </div>
            <p className="text-sm leading-snug text-[#5a3a22]">{m.description}</p>
            {m.status !== "AVAILABLE" && m.status !== "LOCKED" && (
              <ol className="mt-2 space-y-1 text-sm">
                {m.objectives
                  .filter((o) => o.status !== "LOCKED")
                  .map((o) => (
                    <li key={o.id} className={o.status === "COMPLETED" ? "text-[#5a3a22] line-through decoration-2" : "font-bold"}>
                      {o.status === "COMPLETED" ? "✓" : "▸"} {o.title}
                    </li>
                  ))}
              </ol>
            )}
            {m.status === "ACTIVE" && m.hint && <p className="mt-1 text-xs italic">Hint: {m.hint}</p>}
            {m.status === "AVAILABLE" && <p className="mt-2 text-sm font-bold">Talk to Captain Marlowe by the helm on the First Deck to begin.</p>}
            {m.status === "LOCKED" && <p className="mt-2 text-sm">Unlocks at level {m.requiredLevel}{m.prerequisites.length ? " after earlier missions" : ""}.</p>}
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span className="font-bold">Rewards:</span> {m.rewards.xp} XP
              <span className="flex items-center gap-1">
                {m.rewards.gold} <PixelIcon src="/game/mission/coin.png" size={12} alt="gold" />
              </span>
              {m.rewards.areas.includes("secret-deck") && <span>Secret Deck access</span>}
              {m.rewards.achievements.length > 0 && <span>an achievement</span>}
            </p>
            {m.completedAt && <p className="mt-1 text-xs">Completed {new Date(m.completedAt).toLocaleDateString()}</p>}
          </article>
        ))}
        {tab === "upcoming" &&
          game.upcoming.map((t, i) => (
            <article key={t} className="rounded-sm border-2 border-dashed border-[#3b2414]/40 bg-white/30 p-3 opacity-80">
              <h3 className="font-heading text-lg font-bold">
                Mission {String(i + 2).padStart(2, "0")} — {t}
              </h3>
              <p className="text-sm">Coming soon. Finish earlier missions to unlock it.</p>
            </article>
          ))}
        {list.length === 0 && tab !== "upcoming" && <p className="text-sm">{tab === "active" ? "No mission in progress. The captain is waiting by the helm." : "Nothing finished yet."}</p>}
      </div>
    </Panel>
  );
}
