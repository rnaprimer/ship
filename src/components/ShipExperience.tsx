"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { GameBus } from "@/game/events";
import type { PassengerProfile, PlayerProfile, StartPosition } from "@/game/types";
import { sendPosition } from "@/lib/client/positionApi";
import { GameCanvas } from "./GameCanvas";
import { PlayerHUD } from "./PlayerHUD";
import { VirtualJoystick } from "./VirtualJoystick";
import { GameStore, type GameState } from "@/game/missions/store";
import { startAmbience } from "@/game/systems/sfx";

type Loaded = { player: PlayerProfile; position: StartPosition; passengers: PassengerProfile[]; game: GameState };

/** Loads the signed-in player (or sends them to /board), then starts the game. */
export function ShipExperience() {
  const router = useRouter();
  const [bus] = useState(() => new GameBus());
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const meRes = await fetch("/api/me", { cache: "no-store" });
        if (meRes.status === 401) {
          router.replace("/");
          return;
        }
        if (!meRes.ok) throw new Error(`me ${meRes.status}`);
        const me = (await meRes.json()) as { player: PlayerProfile; position: StartPosition };
        const [passengersRes, gameRes] = await Promise.all([
          fetch("/api/ship/passengers", { cache: "no-store" }),
          fetch("/api/me/game", { cache: "no-store" }),
        ]);
        const passengers = passengersRes.ok
          ? ((await passengersRes.json()) as { passengers: PassengerProfile[] }).passengers
          : [];
        if (!gameRes.ok) throw new Error(`game ${gameRes.status}`);
        const game = (await gameRes.json()) as GameState;
        if (!cancelled) setData({ player: me.player, position: me.position, passengers, game });
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  // The mission store: the one place that talks to the mission API.
  const [store, setStore] = useState<GameStore | null>(null);
  useEffect(() => {
    if (!data) return;
    const st = new GameStore(bus, data.game);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStore(st);
    const offs = [
      bus.on("missionAccept", ({ missionId, at }) => st.accept(missionId, at)),
      bus.on("missionSend", ({ missionId, event }) => st.send(missionId, event)),
      bus.on("missionResult", (r) => {
        if (r.error === "UNAUTHENTICATED") router.replace("/");
      }),
    ];
    // Back from another tab or app: pick up any progress made elsewhere.
    const onVisible = () => {
      if (document.visibilityState === "visible") st.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    // Sound can only start after the player touches or presses something.
    const firstTouch = () => startAmbience();
    window.addEventListener("pointerdown", firstTouch, { once: true });
    window.addEventListener("keydown", firstTouch, { once: true });
    return () => {
      offs.forEach((off) => off());
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pointerdown", firstTouch);
      window.removeEventListener("keydown", firstTouch);
    };
  }, [bus, data, router]);

  // Every minute while the page is visible, refresh who is active or stale.
  useEffect(() => {
    if (!data) return;
    const timer = window.setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/ship/passengers", { cache: "no-store" });
        if (!res.ok) return;
        const { passengers } = (await res.json()) as { passengers: PassengerProfile[] };
        bus.emit("passengers", { passengers: passengers.map((p) => ({ username: p.username, active: p.active })) });
      } catch {
        // Offline for a moment: keep the last known state.
      }
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [bus, data]);

  if (failed) {
    return (
      <div className="font-pixel absolute inset-0 flex items-center justify-center px-6 text-center text-base leading-relaxed text-[#f4ead5]">
        Couldn&apos;t reach the ship. Check your connection and reload.
      </div>
    );
  }
  if (!data) {
    return (
      <div className="font-pixel absolute inset-0 flex items-center justify-center text-lg text-[#f4ead5]">
        Boarding…
      </div>
    );
  }

  return (
    <>
      <GameCanvas
        bus={bus}
        player={data.player}
        passengers={data.passengers}
        initialPosition={data.position}
        savePosition={sendPosition}
        game={data.game}
      />
      <VirtualJoystick bus={bus} />
      <PlayerHUD bus={bus} player={data.player} initialGame={store?.game ?? data.game} />
    </>
  );
}
