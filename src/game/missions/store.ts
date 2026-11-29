/**
 * The client's copy of the player's game state (rank, gold, missions,
 * inventory...) and the only place that talks to the mission API. The game
 * scene and the HUD both ask it to act through the bus, and both redraw
 * from the state it broadcasts. It never decides an outcome itself: every
 * change comes back from the server.
 */
import type { GameBus } from "../events";
import type { ClientGame } from "@/lib/missions/service";
import type { Effect, MissionEvent, At } from "./types";

export type GameState = ClientGame;
export type MissionReward = { xp: number; gold: number; xpBefore: number; xpAfter: number; granted: boolean };

export class GameStore {
  private readonly bus: GameBus;
  private busy = false;
  private queue: Array<() => Promise<void>> = [];
  game: GameState;

  constructor(bus: GameBus, initial: GameState) {
    this.bus = bus;
    this.game = initial;
  }

  /** Requests run one at a time, so two quick taps never race each other. */
  private run(task: () => Promise<void>): void {
    this.queue.push(task);
    if (!this.busy) void this.drain();
  }

  private async drain(): Promise<void> {
    this.busy = true;
    while (this.queue.length) {
      const task = this.queue.shift()!;
      try {
        await task();
      } catch {
        this.bus.emit("missionResult", { ok: false, error: "OFFLINE", effects: [], request: "unknown" });
      }
    }
    this.busy = false;
  }

  private set(game: GameState | null | undefined) {
    if (!game) return;
    this.game = game;
    this.bus.emit("game", { game });
  }

  private async post(path: string, body: unknown, request: string) {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as { error?: string; effects?: Effect[]; game?: GameState | null; reward?: MissionReward | null };
    this.set(data.game);
    if (res.status === 401) {
      this.bus.emit("missionResult", { ok: false, error: "UNAUTHENTICATED", effects: [], request });
      return;
    }
    this.bus.emit("missionResult", {
      ok: res.ok,
      error: res.ok ? undefined : (data.error ?? `HTTP_${res.status}`),
      effects: data.effects ?? [],
      reward: data.reward ?? undefined,
      request,
    });
  }

  accept(missionId: string, at: At): void {
    this.run(() => this.post(`/api/missions/${missionId}/accept`, { at }, "accept"));
  }

  send(missionId: string, ev: MissionEvent): void {
    this.run(() => this.post(`/api/missions/${missionId}/event`, ev, ev.kind));
  }

  /** Re-reads everything (after a conflict, or when the tab comes back). */
  refresh(): void {
    this.run(async () => {
      const res = await fetch("/api/me/game", { cache: "no-store" });
      if (res.ok) this.set((await res.json()) as GameState);
    });
  }
}
