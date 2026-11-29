"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { GameBus, GameEvents } from "@/game/events";
import { LocationPicker } from "./LocationPicker";
import { BarMenu, ChartPanel } from "./ActivityPanels";
import { SkillsPanel } from "./SkillsPanel";
import { levelFor, type AbilityId } from "@/game/systems/skills";
import type { DrinkId } from "@/game/systems/interactions";
import type { PlayerProfile } from "@/game/types";
import { cleanOutfit, roleOf } from "@/game/outfits";
import { WardrobePanel, type Look } from "./WardrobePanel";
import type { GameState, MissionReward } from "@/game/missions/store";
import { ITEMS, LOCKED_AREAS, isItemId } from "@/game/items";
import { MISSION_001 } from "@/game/missions/definitions";
import { PlayerCard } from "./mission/PlayerCard";
import { MissionTracker } from "./mission/MissionTracker";
import { DialogueBox } from "./mission/DialogueBox";
import { MissionBanner } from "./mission/MissionBanner";
import { ChestPuzzle } from "./mission/ChestPuzzle";
import { MissionComplete } from "./mission/MissionComplete";
import { JournalPanel } from "./mission/JournalPanel";
import { InventoryPanel } from "./mission/InventoryPanel";
import { SoundPanel } from "./mission/SoundPanel";

type Banner = { title: string; line?: string; key: number };
type Dialogue = NonNullable<GameEvents["dialogue"]>;
type Challenge = GameEvents["challenge"];

/** A round HUD button: icon always, label from tablet width up. */
function HudButton({ label, icon, onClick, disabled, badge }: { label: string; icon: ReactNode; onClick: () => void; disabled?: boolean; badge?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-haspopup="dialog"
      aria-label={label}
      className="font-heading pointer-events-auto relative flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full border-2 border-[#3b2414] bg-[#f4ead5] px-2.5 text-sm font-bold tracking-wide text-[#3b2414] shadow-[0_3px_0_#3b2414] [text-shadow:none] active:translate-y-0.5 active:shadow-none disabled:opacity-0 sm:px-3.5"
    >
      <span aria-hidden className="text-base leading-none">{icon}</span>
      <span className="hidden sm:inline">{label}</span>
      {badge && <span aria-hidden className="absolute -right-0.5 -top-0.5 size-3 rounded-full border-2 border-[#3b2414] bg-[#c8443a]" />}
    </button>
  );
}

/**
 * Overlay: player card and mission tracker (top left), menu buttons (top
 * right), area name, speech, prompts, dialogue, banners and every panel.
 */
export function PlayerHUD({ bus, player, initialGame }: { bus: GameBus; player: PlayerProfile; initialGame: GameState }) {
  const [look, setLook] = useState<Look>(() => ({ characterVariant: player.characterVariant, outfit: cleanOutfit(player.outfit) }));
  const [game, setGame] = useState<GameState>(initialGame);
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [soundOpen, setSoundOpen] = useState(false);
  const [location, setLocation] = useState<GameEvents["location"] | null>(null);
  const [arrival, setArrival] = useState<{ name: string; key: number } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [said, setSaid] = useState<{ text: string; key: number } | null>(null);
  const [panel, setPanel] = useState<GameEvents["activity"] | null>(null);
  const [touch, setTouch] = useState(false);
  const [skills, setSkills] = useState<GameEvents["skills"]>({ xp: {}, parrot: false });
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const [welcome, setWelcome] = useState<string | null>(null);
  const [area, setArea] = useState<string | null>(null);
  const [areaKey, setAreaKey] = useState(0);
  const [showKeysHint, setShowKeysHint] = useState(false);
  const [stats, setStats] = useState<GameEvents["stats"] | null>(null);
  const [debug, setDebug] = useState(false);
  // Missions
  const [dialogue, setDialogue] = useState<Dialogue | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [chest, setChest] = useState<NonNullable<GameEvents["chestPuzzle"]> | null>(null);
  const [chestFeedback, setChestFeedback] = useState<"idle" | "checking" | "wrong" | "right">("idle");
  const [challenge, setChallenge] = useState<Challenge>({ state: "idle" });
  const [complete, setComplete] = useState<MissionReward | null>(null);
  const [showComplete, setShowComplete] = useState(false);
  const [newStuff, setNewStuff] = useState(false);
  const counter = useRef(0);

  useEffect(() => {
    // Read once on the client; avoids a dynamic API in a static page.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDebug(new URLSearchParams(window.location.search).has("debug"));
    const timers: number[] = [];
    const next = () => ++counter.current;
    let arrivals = 0;
    const offs = [
      bus.on("ready", ({ username }) => {
        setWelcome(`Welcome aboard, @${username}!`);
        timers.push(window.setTimeout(() => setWelcome(null), 4000));
        if (!window.matchMedia("(pointer: coarse)").matches) {
          setShowKeysHint(true);
          timers.push(window.setTimeout(() => setShowKeysHint(false), 7000));
        }
      }),
      bus.on("area", ({ name }) => {
        setArea(name);
        setAreaKey((k) => k + 1);
      }),
      bus.on("stats", setStats),
      bus.on("prompt", (p) => setPrompt(p?.label ?? null)),
      bus.on("say", ({ text }) => setSaid({ text, key: next() })),
      bus.on("activity", setPanel),
      bus.on("skills", setSkills),
      bus.on("xp", ({ skill, gained }) => setToast({ text: `+${gained} ${skill}`, key: next() })),
      bus.on("game", ({ game: g }) => setGame(g)),
      bus.on("dialogue", (d) => setDialogue(d)),
      bus.on("chestPuzzle", (c) => {
        setChest(c);
        setChestFeedback("idle");
      }),
      bus.on("challenge", setChallenge),
      bus.on("missionResult", (r) => {
        for (const e of r.effects) {
          if (e.type === "banner") {
            const obj = MISSION_001.objectives.find((o) => o.banner === e.text);
            if (e.text === "MISSION STARTED") setBanner({ title: "MISSION STARTED", line: `${MISSION_001.title} — ${MISSION_001.objectives[0].title}`, key: next() });
            else setBanner({ title: e.text, line: obj ? obj.title : undefined, key: next() });
          }
          if (e.type === "found" && isItemId(e.item)) {
            setNewStuff(true);
            if (e.item === "legendary_compass") setBanner({ title: "LEGENDARY COMPASS DISCOVERED!", line: "Return the compass to the captain", key: next() });
            else setToast({ text: `${ITEMS[e.item].name} added to your bag`, key: next() });
          }
        }
        if (r.request === "puzzle") {
          setChestFeedback(r.ok ? "right" : "wrong");
          if (r.ok) timers.push(window.setTimeout(() => setChest(null), 1400));
        }
        if (r.request === "talk" && r.effects.some((e) => e.type === "complete") && r.reward) {
          setComplete(r.reward);
          const line = r.effects.find((e) => e.type === "say");
          setDialogue({ speaker: MISSION_001.npcs[0].name, text: line && line.type === "say" ? line.text : MISSION_001.dialogue.complete });
        } else if (r.request === "talk") {
          const line = r.effects.find((e) => e.type === "say");
          if (line && line.type === "say") setDialogue({ speaker: MISSION_001.npcs[0].name, text: line.text });
        }
      }),
      bus.on("location", (loc) => {
        setLocation(loc);
        // The first arrival is covered by the welcome toast.
        if (arrivals++ > 0) setArrival({ name: loc.name, key: next() });
      }),
    ];
    setTouch(window.matchMedia("(pointer: coarse)").matches);
    return () => {
      offs.forEach((off) => off());
      timers.forEach(clearTimeout);
    };
  }, [bus]);

  const closePicker = useCallback(() => setPickerOpen(false), []);
  const closePanel = useCallback(() => setPanel(null), []);
  const pickDrink = useCallback(
    (drink: DrinkId) => {
      setPanel(null);
      bus.emit("drink", { drink });
    },
    [bus],
  );
  const closeDialogue = useCallback(() => {
    setDialogue(null);
    // The captain's thanks first, then the rewards.
    if (complete) setShowComplete(true);
  }, [complete]);
  const acceptMission = useCallback(() => {
    if (dialogue?.offer) bus.emit("missionAccept", dialogue.offer);
    setDialogue(null);
  }, [bus, dialogue]);
  const closeChest = useCallback(() => setChest(null), []);
  const submitChest = useCallback(
    (answer: string[]) => {
      if (!chest) return;
      setChestFeedback("checking");
      bus.emit("missionSend", { missionId: chest.missionId, event: { kind: "puzzle", object: chest.object, answer, at: chest.at } });
    },
    [bus, chest],
  );
  const closeComplete = useCallback(() => {
    setShowComplete(false);
    setComplete(null);
  }, []);
  // Freeze walking while any panel is open.
  const anyPanel = pickerOpen || skillsOpen || wardrobeOpen || journalOpen || bagOpen || soundOpen || panel !== null || dialogue !== null || chest !== null || showComplete;
  const closeWardrobe = useCallback(() => setWardrobeOpen(false), []);
  const closeJournal = useCallback(() => setJournalOpen(false), []);
  const closeBag = useCallback(() => setBagOpen(false), []);
  const closeSound = useCallback(() => setSoundOpen(false), []);
  const wearLook = useCallback(
    (nextLook: Look) => {
      setLook(nextLook);
      setWardrobeOpen(false);
      bus.emit("look", nextLook);
    },
    [bus],
  );
  const role = roleOf(look.outfit);
  const closeSkills = useCallback(() => setSkillsOpen(false), []);
  const useAbility = useCallback(
    (id: AbilityId) => {
      setSkillsOpen(false);
      bus.emit("ability", { id });
    },
    [bus],
  );
  useEffect(() => {
    bus.emit("pause", { paused: anyPanel });
  }, [bus, anyPanel]);
  const travel = useCallback(
    (mapId: string) => {
      setPickerOpen(false);
      bus.emit("travel", { mapId });
    },
    [bus],
  );
  const locked = Object.keys(LOCKED_AREAS).filter((id) => !game.areas.includes(id));
  const offered = game.missions.some((m) => m.status === "AVAILABLE");
  const completedMission = game.missions.find((m) => m.id === MISSION_001.id);

  return (
    <div className="font-pixel pointer-events-none absolute inset-0 text-[#f4ead5] [text-shadow:0_2px_0_#1e1420]">
      {/* Top left: who you are, and what you're doing. */}
      {location && (
        <div className="absolute left-[calc(env(safe-area-inset-left)+12px)] top-[calc(env(safe-area-inset-top)+12px)] flex flex-col items-start gap-2">
          <PlayerCard username={player.username} look={look} game={game} />
          <MissionTracker
            game={game}
            challenge={challenge}
            mapId={location.mapId}
            onRetry={() => bus.emit("challengeRetry", {})}
            onResetCrates={() => bus.emit("resetCrates", {})}
          />
        </div>
      )}

      {/* Top right: menus. */}
      <div className="absolute right-[calc(env(safe-area-inset-right)+12px)] top-[calc(env(safe-area-inset-top)+12px)] flex flex-col items-end gap-2">
        <HudButton label="Ship map" icon="🗺️" onClick={() => setPickerOpen(true)} disabled={!location} />
        <HudButton label="Journal" icon="📜" onClick={() => setJournalOpen(true)} disabled={!location} badge={offered} />
        <HudButton
          label="Bag"
          icon="🎒"
          onClick={() => {
            setNewStuff(false);
            setBagOpen(true);
          }}
          disabled={!location}
          badge={newStuff}
        />
        <HudButton label="Wardrobe" icon="👒" onClick={() => setWardrobeOpen(true)} disabled={!location} />
        <HudButton label="Skills" icon="⭐" onClick={() => setSkillsOpen(true)} disabled={!location} />
        <HudButton label="Sound" icon="🔊" onClick={() => setSoundOpen(true)} disabled={!location} />
      </div>

      {arrival && (
        <div key={`arrival-${arrival.key}`} className="hud-fade font-heading absolute inset-x-0 top-[38%] text-center text-2xl font-bold tracking-wide sm:text-4xl" aria-live="polite">
          {arrival.name}
        </div>
      )}
      {area && (
        <div key={`area-${areaKey}`} className="hud-fade absolute inset-x-0 top-[calc(env(safe-area-inset-top)+16px)] px-28 text-center text-sm tracking-wide sm:text-lg">
          {area}
        </div>
      )}
      {toast && (
        <div key={`toast-${toast.key}`} className="hud-fade absolute inset-x-0 top-[calc(env(safe-area-inset-top)+44px)] flex justify-center">
          <span className="rounded-full bg-[#3b2414]/85 px-3 py-1 text-sm text-[#f6d27a] [text-shadow:none]">{toast.text}</span>
        </div>
      )}
      {welcome && (
        <div className="absolute inset-x-0 top-[24%] flex justify-center px-4">
          <div className="rounded-sm border-4 border-[#3b2414] bg-[#f4ead5] px-4 py-3 text-center text-base leading-snug text-[#3b2414] shadow-[0_4px_0_#3b2414] [text-shadow:none] sm:text-lg">
            {welcome}
            {offered && <span className="mt-1 block text-sm">The captain by the helm needs a word with you.</span>}
          </div>
        </div>
      )}
      {showKeysHint && <div className="absolute inset-x-0 bottom-6 text-center text-sm">WASD or arrow keys to walk · E to use</div>}
      {said && !dialogue && (
        <div key={`say-${said.key}`} className="say-fade absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+150px)] flex justify-center px-4 sm:bottom-28" aria-live="polite">
          <div className="max-w-md rounded-sm border-2 border-[#3b2414] bg-[#f4ead5]/95 px-4 py-2 text-center text-base leading-snug text-[#3b2414] [text-shadow:none] sm:text-lg">
            {said.text}
          </div>
        </div>
      )}
      {banner && <MissionBanner key={`banner-${banner.key}`} title={banner.title} line={banner.line} />}
      {prompt && !anyPanel && (
        <div className="absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+92px)] flex justify-center px-4 sm:bottom-14">
          <button
            type="button"
            onClick={() => bus.emit("use", {})}
            className="pointer-events-auto flex items-center gap-2 rounded-full border-2 border-[#3b2414] bg-[#f4ead5] py-1.5 pl-1.5 pr-4 text-base text-[#3b2414] shadow-[0_3px_0_#3b2414] [text-shadow:none] active:translate-y-0.5 active:shadow-none sm:text-lg"
          >
            <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-[#3b2414] px-2 text-sm text-[#f4ead5]">{touch ? "Tap" : "E"}</span>
            {prompt}
          </button>
        </div>
      )}
      {role && location && !anyPanel && (
        <button
          type="button"
          onClick={() => bus.emit("roleAction", {})}
          aria-label={`${role.action}${touch ? "" : " (R)"}`}
          className="font-heading pointer-events-auto absolute bottom-[calc(env(safe-area-inset-bottom)+24px)] right-[calc(env(safe-area-inset-right)+12px)] flex items-center gap-2 rounded-full border-2 border-[#3b2414] bg-[#e0b266] py-1.5 pl-1.5 pr-4 text-sm font-bold text-[#3b2414] shadow-[0_3px_0_#3b2414] [text-shadow:none] active:translate-y-0.5 active:shadow-none sm:text-base"
        >
          <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-[#f4ead5] text-base">
            {role.icon}
          </span>
          {role.action}
          {!touch && <span className="rounded-sm bg-[#3b2414] px-1.5 text-xs text-[#f4ead5]">R</span>}
        </button>
      )}

      {/* Panels and dialogue (each pauses the game). */}
      {panel?.kind === "chart" && <ChartPanel title={panel.title} text={panel.text} onClose={closePanel} />}
      {panel?.kind === "bar" && <BarMenu onPick={pickDrink} onClose={closePanel} secret={levelFor(skills.xp.brewing ?? 0) >= 2} />}
      {skillsOpen && <SkillsPanel xp={skills.xp} parrot={skills.parrot} onAbility={useAbility} onClose={closeSkills} />}
      {wardrobeOpen && <WardrobePanel look={look} onSaved={wearLook} onClose={closeWardrobe} />}
      {journalOpen && <JournalPanel game={game} onClose={closeJournal} />}
      {bagOpen && <InventoryPanel game={game} onClose={closeBag} />}
      {soundOpen && <SoundPanel onClose={closeSound} />}
      {chest && <ChestPuzzle onSubmit={submitChest} onClose={closeChest} feedback={chestFeedback} />}
      {dialogue && <DialogueBox speaker={dialogue.speaker} text={dialogue.text} offer={!!dialogue.offer} onAccept={acceptMission} onClose={closeDialogue} />}
      {showComplete && complete && (
        <MissionComplete
          title={MISSION_001.title}
          reward={complete}
          achievement={game.achievements.find((a) => a.id === "compass_finder") ?? null}
          area={completedMission?.status === "COMPLETED" && game.areas.includes("secret-deck") ? "Secret Deck" : null}
          onClose={closeComplete}
        />
      )}
      {pickerOpen && <LocationPicker current={location?.mapId ?? null} onPick={travel} onClose={closePicker} locked={locked} />}
      {debug && stats && (
        <div className="absolute bottom-2 left-2 bg-black/60 px-2 py-1 font-mono text-[11px] [text-shadow:none]">
          {stats.fps} fps · {Math.round(stats.x)},{Math.round(stats.y)} · {stats.direction}
        </div>
      )}
    </div>
  );
}
