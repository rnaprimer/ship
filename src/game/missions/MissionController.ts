/**
 * Everything mission-related inside the ship scene (mission_001): the
 * captain, clue objects, pushable crates, the parrot, the storage door and
 * the chest, plus the bouncing objective marker. It only draws and detects;
 * every outcome comes from the server through the GameStore (bus events
 * "missionSend" / "missionAccept" out, "game" / "missionResult" back).
 *
 * Mission objects are per player: the crates, door and chest you see are
 * drawn from your own progress, so other passengers never affect them.
 */
import * as Phaser from "phaser";
import type { GameBus } from "../events";
import type { Player } from "../entities/Player";
import { NameLabel } from "../entities/NameLabel";
import type { ActivityEffects } from "../effects/ActivityEffects";
import type { WalkableMap } from "../systems/walkability";
import { distanceTo, REACH } from "../systems/interactions";
import type { Vec } from "../systems/movement";
import { MISSION_001 } from "./definitions";
import { CARGO_MAP_ID, CARGO_MAZE, CHEST, DOOR, mapToMaze, mazeToMap, OPEN_HOLD } from "./cargoHold";
import { DIRS, isOpen, reachable, solve, tryPush, type Dir, type Push, type Tile } from "./sokoban";
import { parrotAt, PARROT_START } from "./parrot";
import { CATCH_RANGE } from "./engine";
import type { GameState } from "./store";
import type { Effect, MissionDef, Spot, At } from "./types";
import * as sfx from "../systems/sfx";

const TILE = 16;
export const MISSION_TEXTURES = {
  captain: "npc-captain",
  door: "mission-door",
  chest: "mission-chest",
  crate: "mission-crate",
  marker: "mission-marker",
  sparkle: "mission-sparkle",
  key: "mission-key",
  compass: "mission-compass",
} as const;

export type MissionTarget = { id: string; label: string };

type Deps = {
  bus: GameBus;
  map: WalkableMap;
  player: Player;
  fx: ActivityEffects;
  depth: { characters: number; effects: number; decorAbove: number };
  username: string;
  game: GameState;
  say: (text: string) => void;
  /** The movement the player is asking for right now (keyboard or stick). */
  input: () => Vec;
  isFrozen: () => boolean;
};

type Zone = Phaser.GameObjects.Zone & { body: Phaser.Physics.Arcade.StaticBody };
type MazeSave = { v: 1; pushes: Push[] };

const def: MissionDef = MISSION_001;

/** Saved crate pushes (per player and browser) so a refresh doesn't undo the maze. */
const mazeKey = (username: string) => `ship.maze.v1:${username.toLowerCase()}`;

export class MissionController {
  private readonly scene: Phaser.Scene;
  private readonly d: Deps;
  private game: GameState;
  private cleanup: Array<() => void> = [];
  // First Deck
  private captain: Phaser.GameObjects.Sprite | null = null;
  private captainLabel: NameLabel | null = null;
  // Markers
  private marker: Phaser.GameObjects.Image | null = null;
  private markerSpot: Spot | null = null;
  // Cargo hold
  private crates: { tile: Tile; img: Phaser.GameObjects.Image; zone: Zone }[] = [];
  private pushes: Push[] = [];
  private pushHeld = 0;
  private pushDir: Dir | null = null;
  private bumpCooldown = 0;
  private door: Phaser.GameObjects.Sprite | null = null;
  private doorZone: Zone | null = null;
  private chest: Phaser.GameObjects.Sprite | null = null;
  private parrot: Phaser.GameObjects.Sprite | null = null;
  private parrotShadow: Phaser.GameObjects.Ellipse | null = null;
  /** Scene time when the current chase started (local clock), or null. */
  private chaseStart: number | null = null;
  private chaseLastTick = -1;
  private chaseFailed = false;
  private mazeSent = false;
  private mazeRetryWait = false;
  private enterSent = false;
  private theft = false;
  /** Scene time the theft began; the chase starts a moment later from update(). */
  private theftAt = 0;
  private startRequested = false;
  private elapsed = 0;

  constructor(scene: Phaser.Scene, deps: Deps) {
    this.scene = scene;
    this.d = deps;
    this.game = deps.game;
    this.createAnims();
    if (deps.map.mapId === "ship-main") this.createCaptain();
    if (deps.map.mapId === CARGO_MAP_ID) this.createCargo();
    this.marker = scene.add.image(0, 0, MISSION_TEXTURES.marker).setOrigin(0.5, 1).setDepth(deps.depth.effects).setVisible(false);
    this.cleanup.push(deps.bus.on("game", ({ game }) => this.onGame(game)));
    this.cleanup.push(deps.bus.on("missionResult", (r) => this.onResult(r.ok, r.request, r.effects, r.error)));
    this.cleanup.push(deps.bus.on("challengeRetry", () => this.startChase()));
    this.cleanup.push(deps.bus.on("resetCrates", () => this.resetCrates()));
    this.syncWorld();
    // Arriving in the hold for the "reach the cargo hold" objective.
    if (deps.map.mapId === CARGO_MAP_ID && this.objective() === "reach_hold") this.sendEnter();
  }

  // --- State helpers -------------------------------------------------------------

  private mission() {
    return this.game.missions.find((m) => m.id === def.id);
  }

  private objective(): string | null {
    const m = this.mission();
    return m?.status === "ACTIVE" ? m.objective : null;
  }

  private done(id: string): boolean {
    const m = this.mission();
    return m?.status === "COMPLETED" || !!m?.objectives.find((o) => o.id === id && o.status === "COMPLETED");
  }

  private at(): At {
    return { mapId: this.d.map.mapId, x: Math.round(this.d.player.x), y: Math.round(this.d.player.y) };
  }

  private send(event: import("./types").MissionEvent) {
    this.d.bus.emit("missionSend", { missionId: def.id, event });
  }

  /** True when this map is locked for the player (the Secret Deck before mission 1). */
  isLocked(mapId: string): boolean {
    return mapId === "secret-deck" && !this.game.areas.includes("secret-deck");
  }

  private onGame(game: GameState) {
    this.game = game;
    this.syncWorld();
  }

  // --- Building the world -----------------------------------------------------------

  private createAnims() {
    const a = this.scene.anims;
    if (!a.exists("captain-idle-left")) {
      (["down", "left", "right", "up"] as const).forEach((dir, row) =>
        a.create({
          key: `captain-idle-${dir}`,
          frames: [0, 1].map((c) => ({ key: MISSION_TEXTURES.captain, frame: row * 2 + c })),
          frameRate: 2,
          repeat: -1,
        }),
      );
      a.create({ key: "mission-door-open", frames: a.generateFrameNumbers(MISSION_TEXTURES.door, { start: 0, end: 2 }), frameRate: 8 });
      a.create({ key: "mission-chest-open", frames: a.generateFrameNumbers(MISSION_TEXTURES.chest, { start: 0, end: 3 }), frameRate: 7 });
      a.create({ key: "mission-sparkle", frames: a.generateFrameNumbers(MISSION_TEXTURES.sparkle, { start: 0, end: 3 }), frameRate: 12, repeat: -1 });
    }
  }

  private staticZone(x: number, y: number, w: number, h: number): Zone {
    const z = this.scene.add.zone(x, y, w, h) as Zone;
    this.scene.physics.add.existing(z, true);
    this.scene.physics.add.collider(this.d.player.sprite, z);
    return z;
  }

  private createCaptain() {
    const npc = def.npcs[0];
    const x = npc.spot.x * TILE + 8;
    const y = (npc.spot.y + npc.spot.h - 1) * TILE + 12;
    this.captain = this.scene.add.sprite(x, y + 4, MISSION_TEXTURES.captain, 2).setOrigin(0.5, 1);
    this.captain.play(`captain-idle-${npc.facing}`);
    this.captain.setDepth(this.d.depth.characters + y / 10000);
    this.staticZone(x, y - 2, 12, 8);
    this.captainLabel = new NameLabel(this.scene, npc.name, false);
    this.captainLabel.follow(x, y - 26);
  }

  private createCargo() {
    // Door (closed until you unlock it) and the chest.
    const dx = DOOR.x * TILE;
    const dy = DOOR.y * TILE;
    this.door = this.scene.add.sprite(dx, dy, MISSION_TEXTURES.door, 0).setOrigin(0, 0).setDepth(this.d.depth.characters - 0.5);
    this.doorZone = this.staticZone(dx + 8, dy + 16, 16, 32);
    const cx = (CHEST.x + CHEST.w / 2) * TILE;
    const cy = (CHEST.y + CHEST.h) * TILE + 2;
    this.chest = this.scene.add.sprite(cx, cy, MISSION_TEXTURES.chest, 0).setOrigin(0.5, 1).setDepth(this.d.depth.characters + cy / 10000);
    this.staticZone(cx, cy - 6, 30, 12);
    // Crates: from this browser's saved pushes, else where they start.
    this.pushes = this.loadPushes();
    const tiles = this.cratesAfter(this.pushes) ?? [...CARGO_MAZE.crates];
    if (!this.cratesAfter(this.pushes)) this.pushes = [];
    for (const t of tiles) this.addCrate(t);
    this.checkMazePosition();
  }

  private addCrate(t: Tile) {
    const m = mazeToMap(t);
    const img = this.scene.add.image(m.x * TILE + 8, m.y * TILE + 16, MISSION_TEXTURES.crate).setOrigin(0.5, 1);
    img.setDepth(this.d.depth.characters + (m.y * TILE + 15) / 10000);
    const zone = this.staticZone(m.x * TILE + 8, m.y * TILE + 8, 16, 16);
    this.crates.push({ tile: { ...t }, img, zone });
  }

  // --- Maze -------------------------------------------------------------------------

  private loadPushes(): Push[] {
    try {
      const raw = window.localStorage.getItem(mazeKey(this.d.username));
      const v = raw ? (JSON.parse(raw) as MazeSave) : null;
      if (v?.v === 1 && Array.isArray(v.pushes) && v.pushes.length <= 300) return v.pushes;
    } catch {
      // Start fresh.
    }
    return [];
  }

  private savePushes() {
    try {
      window.localStorage.setItem(mazeKey(this.d.username), JSON.stringify({ v: 1, pushes: this.pushes } satisfies MazeSave));
    } catch {
      // Not saved: a refresh puts the crates back. Fine.
    }
  }

  /** Crate tiles after these pushes (ignoring where the player walked), or null if any push is impossible. */
  private cratesAfter(pushes: Push[]): Tile[] | null {
    let crates = [...CARGO_MAZE.crates];
    for (const p of pushes) {
      const i = crates.findIndex((c) => c.x === p.x && c.y === p.y);
      const [dx, dy] = DIRS[p.dir];
      const to = { x: p.x + dx, y: p.y + dy };
      if (i < 0 || !isOpen(CARGO_MAZE, crates, to)) return null;
      crates = crates.map((c, j) => (j === i ? to : c));
    }
    return crates;
  }

  private resetCrates() {
    if (this.d.map.mapId !== CARGO_MAP_ID || this.done("cargo_maze")) return;
    this.pushes = [];
    this.savePushes();
    this.crates.forEach((c, i) => {
      const t = CARGO_MAZE.crates[i];
      c.tile = { ...t };
      const m = mazeToMap(t);
      c.img.setPosition(m.x * TILE + 8, m.y * TILE + 16).setDepth(this.d.depth.characters + (m.y * TILE + 15) / 10000);
      c.zone.setPosition(m.x * TILE + 8, m.y * TILE + 8);
      c.zone.body.updateFromGameObject();
    });
    // Back to the maze entrance too, so the crates and your route start over together.
    this.moveToMazeStart();
    this.mazeRetryWait = false;
    this.d.say("The crates slide back to where they started, and so do you.");
  }

  private moveToMazeStart() {
    const s = mazeToMap(CARGO_MAZE.start);
    const x = s.x * TILE + 8;
    const y = s.y * TILE + 12;
    this.d.player.sprite.setPosition(x, y);
    (this.d.player.sprite.body as Phaser.Physics.Arcade.Body).reset(x, y);
  }

  /**
   * Arriving in the hold mid-maze: if you're standing somewhere the crates as
   * they are now wouldn't let you reach (the browser lost its saved crates,
   * say), start the maze again from the entrance.
   */
  private checkMazePosition() {
    if (this.objective() !== "cargo_maze") return;
    const crates = this.crates.map((c) => c.tile);
    const open = reachable(CARGO_MAZE, crates, CARGO_MAZE.start);
    const me = mapToMaze(this.playerTile());
    const inMaze = me.x >= 0 && me.y >= 0 && me.x < CARGO_MAZE.w && me.y < CARGO_MAZE.h;
    const pastMaze = this.playerTile().x >= mazeToMap({ x: CARGO_MAZE.w - 1, y: 0 }).x;
    const ok = inMaze ? open.has(me.y * CARGO_MAZE.w + me.x) : !pastMaze || open.has(CARGO_MAZE.exit.y * CARGO_MAZE.w + CARGO_MAZE.exit.x);
    if (ok) return;
    this.moveToMazeStart();
    this.d.say("The crates are back where they started. Find your way through the maze again!");
  }

  private playerTile(): Tile {
    return { x: Math.floor(this.d.player.x / TILE), y: Math.floor((this.d.player.y - 3) / TILE) };
  }

  /** Walking into a crate for a moment pushes it one tile, if the tile beyond is free. */
  private updatePushing(delta: number) {
    if (this.done("cargo_maze") || this.d.isFrozen()) {
      this.pushHeld = 0;
      return;
    }
    const input = this.d.input();
    const dir: Dir | null =
      Math.abs(input.x) > Math.abs(input.y) ? (input.x > 0.3 ? "right" : input.x < -0.3 ? "left" : null) : input.y > 0.3 ? "down" : input.y < -0.3 ? "up" : null;
    if (!dir) {
      this.pushHeld = 0;
      return;
    }
    const me = mapToMaze(this.playerTile());
    const [dx, dy] = DIRS[dir];
    const crate = this.crates.find((c) => c.tile.x === me.x + dx && c.tile.y === me.y + dy);
    // Must be lined up with the crate (feet within the tile's middle) and pressing into it.
    const px = this.d.player.x - (Math.floor(this.d.player.x / TILE) * TILE + 8);
    const lined = dir === "up" || dir === "down" ? Math.abs(px) <= 4 : true;
    if (!crate || !lined) {
      this.pushHeld = 0;
      return;
    }
    this.pushHeld = this.pushDir === dir ? this.pushHeld + delta : delta;
    this.pushDir = dir;
    if (this.pushHeld < 160) return;
    this.pushHeld = 0;
    const r = tryPush(CARGO_MAZE, this.crates.map((c) => c.tile), me, { x: crate.tile.x, y: crate.tile.y, dir });
    if (!r) {
      if (this.bumpCooldown <= 0) {
        sfx.thunk();
        this.bumpCooldown = 500;
      }
      return;
    }
    this.pushes.push({ x: crate.tile.x, y: crate.tile.y, dir });
    crate.tile = { x: crate.tile.x + dx, y: crate.tile.y + dy };
    const m = mazeToMap(crate.tile);
    sfx.scrape();
    this.scene.tweens.add({
      targets: crate.img,
      x: m.x * TILE + 8,
      y: m.y * TILE + 16,
      duration: 170,
      ease: "Quad.Out",
      onComplete: () => crate.img.setDepth(this.d.depth.characters + (m.y * TILE + 15) / 10000),
    });
    crate.zone.setPosition(m.x * TILE + 8, m.y * TILE + 8);
    crate.zone.body.updateFromGameObject();
    this.d.fx.burst(m.x * TILE + 8, m.y * TILE + 15, { count: 5, colors: [0xb89a6a, 0x8a6a48], spread: 8, life: 300 });
    this.savePushes();
  }

  private checkMazeExit() {
    if (this.objective() !== "cargo_maze" || this.mazeSent) return;
    const obj = def.objectives.find((o) => o.id === "cargo_maze")!;
    const d = distanceTo({ ...obj.spot!, id: "", kind: "chart", label: "" }, this.d.player.x, this.d.player.y - 3);
    // After a refusal, try again only once you've stepped away and come back.
    if (this.mazeRetryWait) {
      if (d > 24) this.mazeRetryWait = false;
      return;
    }
    if (d > 2) return;
    this.mazeSent = true;
    this.send({ kind: "maze", pushes: this.pushes, at: this.at() });
  }

  // --- Parrot ---------------------------------------------------------------------

  private ensureParrot(): Phaser.GameObjects.Sprite {
    if (!this.parrot) {
      this.parrotShadow = this.scene.add.ellipse(0, 0, 10, 4, 0x000000, 0.3).setDepth(this.d.depth.characters - 0.1);
      this.parrot = this.scene.add.sprite(0, 0, "parrot", 0).setOrigin(0.5, 1).setDepth(this.d.depth.effects - 1);
      this.parrot.play("parrot");
    }
    return this.parrot;
  }

  private placeParrot(x: number, y: number, flying: boolean, facing: number) {
    const p = this.ensureParrot();
    const lift = flying ? 16 + Math.sin(this.elapsed / 120) * 2 : 4;
    p.setPosition(Math.round(x), Math.round(y - lift)).setFlipX(facing < 0);
    this.parrotShadow!.setPosition(Math.round(x), Math.round(y)).setScale(flying ? 0.7 : 1);
  }

  /** The parrot swoops down, grabs the key and flies to the storage door. */
  private playTheft() {
    if (this.theft) return;
    this.theft = true;
    this.theftAt = this.scene.time.now;
    this.startRequested = false;
    const p = this.ensureParrot();
    const head = { x: this.d.player.x, y: this.d.player.y - 26 };
    const [sx, sy] = PARROT_START;
    p.setPosition(head.x - 60, head.y - 50);
    this.parrotShadow!.setVisible(false);
    sfx.squawk();
    const key = this.scene.add.image(head.x, head.y, MISSION_TEXTURES.key).setDepth(this.d.depth.effects);
    this.scene.tweens.add({
      targets: p,
      x: head.x,
      y: head.y - 2,
      duration: 450,
      ease: "Sine.In",
      onComplete: () => {
        sfx.wings();
        this.scene.tweens.add({ targets: key, x: sx * TILE + 8, y: sy * TILE - 6, duration: 900, ease: "Sine.InOut" });
        this.scene.tweens.add({
          targets: p,
          x: sx * TILE + 8,
          y: sy * TILE + 8,
          duration: 900,
          ease: "Sine.InOut",
          onComplete: () => {
            key.destroy();
            this.parrotShadow?.setVisible(true);
            sfx.squawk();
          },
        });
      },
    });
  }

  startChase() {
    if (this.d.map.mapId !== CARGO_MAP_ID || this.objective() !== "catch_parrot") return;
    this.startRequested = true;
    this.chaseFailed = false;
    this.d.bus.emit("challenge", { state: "idle" });
    this.send({ kind: "challenge-start", at: this.at() });
  }

  private onChaseStarted() {
    this.startRequested = false;
    this.chaseStart = this.scene.time.now;
    this.chaseLastTick = -1;
    this.chaseFailed = false;
    sfx.wings();
  }

  private chaseSeconds() {
    return def.objectives.find((o) => o.id === "catch_parrot")!.seconds!;
  }

  private updateChase() {
    if (this.d.map.mapId !== CARGO_MAP_ID) return;
    const obj = this.objective();
    if (obj !== "catch_parrot") {
      if (this.parrot && !this.theft) {
        this.parrot.destroy();
        this.parrotShadow?.destroy();
        this.parrot = null;
      }
      return;
    }
    if (this.theft && this.chaseStart === null && !this.chaseFailed) {
      // After the swoop and a breath to read the banner, the chase is on.
      if (!this.startRequested && this.scene.time.now - this.theftAt > 2600) this.startChase();
      return;
    }
    if (this.chaseStart === null) {
      const [sx, sy] = PARROT_START;
      this.placeParrot(sx * TILE + 8, sy * TILE + 12, false, 1);
      return;
    }
    const elapsed = this.scene.time.now - this.chaseStart;
    const left = this.chaseSeconds() * 1000 - elapsed;
    if (left <= 0) {
      this.chaseStart = null;
      this.chaseFailed = true;
      this.d.bus.emit("challenge", { state: "failed" });
      this.d.say("The parrot flaps up to the rafters, cackling. Try again!");
      return;
    }
    const pos = parrotAt(elapsed);
    this.placeParrot(pos.x, pos.y, pos.flying, pos.facing);
    const sec = Math.ceil(left / 1000);
    if (sec !== this.chaseLastTick) {
      this.chaseLastTick = sec;
      this.d.bus.emit("challenge", { state: "running", leftMs: left });
      if (sec <= 10) sfx.tick(sec <= 5);
    }
  }

  private parrotInReach(): boolean {
    if (this.chaseStart === null || this.d.map.mapId !== CARGO_MAP_ID) return false;
    const pos = parrotAt(this.scene.time.now - this.chaseStart);
    return Math.hypot(pos.x - this.d.player.x, pos.y - this.d.player.y) <= CATCH_RANGE;
  }

  private playCatch() {
    const p = this.parrot;
    this.chaseStart = null;
    this.d.bus.emit("challenge", { state: "idle" });
    sfx.caught();
    if (!p) return;
    this.d.fx.burst(p.x, p.y, { count: 22, colors: [0x5aa8f0, 0xf6d27a, 0xffffff], spread: 18, life: 700 });
    this.scene.tweens.add({ targets: p, angle: 360, scale: 0.2, alpha: 0, duration: 600, onComplete: () => p.destroy() });
    this.parrotShadow?.destroy();
    this.parrot = null;
    this.theft = false;
    this.flyIcon(MISSION_TEXTURES.key);
  }

  // --- Feedback ---------------------------------------------------------------------

  /** An item icon pops up over the player with gold sparkles. */
  private flyIcon(key: string) {
    const head = { x: this.d.player.x, y: this.d.player.y - 28 };
    const icon = this.scene.add.image(head.x, head.y, key).setDepth(this.d.depth.effects).setScale(0.5).setAlpha(0);
    this.scene.tweens.add({ targets: icon, alpha: 1, scale: 1, y: head.y - 14, duration: 450, ease: "Back.Out" });
    this.scene.tweens.add({ targets: icon, alpha: 0, delay: 1300, duration: 400, onComplete: () => icon.destroy() });
    this.d.fx.burst(head.x, head.y - 8, { count: 18, colors: [0xf6d27a, 0xffffff, 0xd9a441], spread: 14, rise: 10, life: 800 });
    for (let i = 0; i < 5; i++) {
      const s = this.scene.add
        .sprite(head.x + (Math.random() - 0.5) * 24, head.y - 6 + (Math.random() - 0.5) * 16, MISSION_TEXTURES.sparkle)
        .setDepth(this.d.depth.effects)
        .play("mission-sparkle");
      this.scene.time.delayedCall(700 + i * 80, () => s.destroy());
    }
  }

  private onResult(ok: boolean, request: string, effects: Effect[], error?: string) {
    for (const e of effects) {
      // The captain speaks in the dialogue box (the HUD shows it); everything else is a speech bubble.
      if (e.type === "say" && request !== "talk") this.d.say(e.text);
      if (e.type === "found") {
        sfx.pickup();
        if (request !== "catch") this.flyIcon(e.item === "legendary_compass" ? MISSION_TEXTURES.compass : MISSION_TEXTURES.key);
      }
      if (e.type === "challenge") this.onChaseStarted();
    }
    if (!ok) {
      if (request === "maze") {
        this.mazeSent = false;
        this.mazeRetryWait = true;
        this.d.say("The crates don't match your path. Tap Reset crates to start the maze again from the entrance.");
      }
      if (request === "catch" && error === "TOO_FAR") this.d.say("So close! Get right next to it.");
      if (request === "catch" && error === "TOO_SLOW") {
        this.chaseStart = null;
        this.chaseFailed = true;
        this.d.bus.emit("challenge", { state: "failed" });
      }
      if (request === "enter") this.enterSent = false;
      if (request === "challenge-start") {
        this.startRequested = false;
        this.chaseFailed = true;
        this.d.bus.emit("challenge", { state: "failed" });
      }
      if (error === "CONFLICT") this.d.say("Your progress changed in another tab; picking up from there.");
      return;
    }
    switch (request) {
      case "accept":
        sfx.horn();
        break;
      case "maze":
        this.playTheft();
        break;
      case "catch":
        this.playCatch();
        break;
      case "unlock":
        sfx.unlock();
        this.scene.time.delayedCall(250, () => {
          sfx.creak();
          this.door?.play("mission-door-open");
        });
        break;
      case "puzzle":
        sfx.chestOpen();
        this.chest?.play("mission-chest-open");
        this.scene.time.delayedCall(600, () => {
          sfx.discovery();
          if (this.chest) this.d.fx.burst(this.chest.x, this.chest.y - 12, { count: 30, colors: [0xf6d27a, 0xffffff, 0x5aa8f0], spread: 20, rise: 20, life: 1100 });
        });
        break;
      case "talk":
        if (effects.some((e) => e.type === "complete")) {
          sfx.fanfare();
          for (let i = 0; i < 4; i++)
            this.scene.time.delayedCall(i * 250, () =>
              this.d.fx.burst(this.d.player.x + (Math.random() - 0.5) * 40, this.d.player.y - 30, { count: 20, colors: [0xf6d27a, 0xc8443a, 0x5aa8f0, 0xffffff], spread: 24, life: 1000, gravity: 8 }),
            );
        }
        break;
    }
  }

  private sendEnter() {
    if (this.enterSent) return;
    this.enterSent = true;
    this.scene.time.delayedCall(400, () => this.send({ kind: "enter", at: this.at() }));
  }

  // --- Per-frame and per-change ---------------------------------------------------------

  /** Redraws door, chest, crates and markers from the latest state. */
  private syncWorld() {
    const status = this.mission()?.status;
    if (this.door && this.doorZone) {
      const open = this.done("unlock_storage");
      if (open && this.door.anims.currentAnim?.key !== "mission-door-open") this.door.setFrame(2);
      this.doorZone.body.enable = !open;
    }
    if (this.chest && this.done("open_chest") && !this.chest.anims.isPlaying) this.chest.setFrame(3);
    if (this.crates.length && this.done("cargo_maze")) {
      // Finished: crates stay where the solution left them.
      const fallback = this.cratesAfter(this.pushes) ?? this.cratesAfter(solve(CARGO_MAZE) ?? []) ?? [...CARGO_MAZE.crates];
      fallback.forEach((t, i) => {
        const c = this.crates[i];
        if (!c || (c.tile.x === t.x && c.tile.y === t.y)) return;
        c.tile = { ...t };
        const m = mazeToMap(t);
        c.img.setPosition(m.x * TILE + 8, m.y * TILE + 16);
        c.zone.setPosition(m.x * TILE + 8, m.y * TILE + 8);
        c.zone.body.updateFromGameObject();
      });
    }
    // Marker: the giver while the mission is on offer, else the current objective's marker spot.
    const obj = def.objectives.find((o) => o.id === this.objective());
    let spot: Spot | null = null;
    if (status === "AVAILABLE") spot = def.npcs[0].spot;
    else if (obj?.marker) spot = obj.marker;
    this.markerSpot = spot && spot.mapId === this.d.map.mapId ? spot : null;
    this.marker?.setVisible(!!this.markerSpot);
    if (this.d.map.mapId === CARGO_MAP_ID && this.objective() === "reach_hold") this.sendEnter();
  }

  update(delta: number) {
    this.elapsed += delta;
    this.bumpCooldown -= delta;
    if (this.d.map.mapId === CARGO_MAP_ID) {
      this.updatePushing(delta);
      this.checkMazeExit();
      this.updateChase();
    }
    if (this.marker && this.markerSpot) {
      const s = this.markerSpot;
      const x = (s.x + s.w / 2) * TILE;
      const y = s.y * TILE - 8 + Math.round(Math.sin(this.elapsed / 220) * 2);
      this.marker.setPosition(x, s.mapId === "ship-main" && s === def.npcs[0].spot ? y - 14 : y);
    }
  }

  // --- What's in reach ----------------------------------------------------------------

  /** The mission thing within reach, if any (wins over ordinary activities). */
  nearest(x: number, y: number): MissionTarget | null {
    const map = this.d.map.mapId;
    const m = this.mission();
    const reach = (s: Spot) => s.mapId === map && distanceTo({ ...s, id: "", kind: "chart", label: "" }, x, y - 6) <= REACH;
    const npc = def.npcs[0];
    if (reach(npc.spot)) return { id: "npc:captain", label: m?.status === "AVAILABLE" ? "Talk to the captain" : "Talk to Captain Marlowe" };
    if (this.parrotInReach()) return { id: "parrot:catch", label: "Catch the parrot!" };
    if (map === CARGO_MAP_ID && this.objective() === "catch_parrot" && this.chaseStart === null && !this.theft) {
      const [sx, sy] = PARROT_START;
      if (Math.hypot(sx * TILE + 8 - x, sy * TILE + 12 - y) < 40) return { id: "parrot:start", label: "Chase the parrot" };
    }
    for (const o of def.objects) {
      if (!reach(o.spot)) continue;
      if (o.id === "storage_door") {
        if (this.done("unlock_storage")) continue;
        return { id: `obj:${o.id}`, label: this.objective() === "unlock_storage" ? o.label : "Locked door" };
      }
      if (o.id === "treasure_chest") {
        if (this.done("open_chest")) continue;
        return { id: `obj:${o.id}`, label: this.objective() === "open_chest" ? o.label : "Look at the chest" };
      }
      if (m?.status === "ACTIVE") return { id: `obj:${o.id}`, label: o.label };
    }
    return null;
  }

  activate(id: string) {
    const m = this.mission();
    if (id === "npc:captain") {
      sfx.blip();
      const name = def.npcs[0].name;
      if (m?.status === "AVAILABLE") this.d.bus.emit("dialogue", { speaker: name, text: def.dialogue.offer, offer: { missionId: def.id, at: this.at() } });
      else if (m?.status === "ACTIVE" && this.objective() === "return_compass") this.send({ kind: "talk", npc: "captain", at: this.at() });
      else if (m?.status === "ACTIVE") this.d.bus.emit("dialogue", { speaker: name, text: `${def.dialogue.reminder} ${m.hint ?? ""}`.trim() });
      else if (m?.status === "COMPLETED") this.d.bus.emit("dialogue", { speaker: name, text: "Thanks to you, the compass is back where it belongs. The Secret Deck is yours to explore, sailor!" });
      else this.d.bus.emit("dialogue", { speaker: name, text: "Not now, recruit. Come back when the ship needs you." });
      return;
    }
    if (id === "parrot:catch") {
      this.send({ kind: "catch", at: this.at() });
      return;
    }
    if (id === "parrot:start") {
      this.startChase();
      return;
    }
    const objId = id.slice(4);
    const o = def.objects.find((x) => x.id === objId);
    if (!o) return;
    if (o.id === "storage_door") {
      if (this.objective() === "unlock_storage") this.send({ kind: "unlock", object: o.id, at: this.at() });
      else {
        sfx.thunk();
        this.d.say(o.text ?? "Locked.");
      }
      return;
    }
    if (o.id === "treasure_chest") {
      if (this.objective() === "open_chest") this.d.bus.emit("chestPuzzle", { missionId: def.id, object: o.id, at: this.at() });
      else this.d.say(o.text ?? "");
      return;
    }
    sfx.click(700);
    this.send({ kind: "interact", object: o.id, at: this.at() });
  }

  /** Accepting from the dialogue box. */
  static accept(bus: GameBus, missionId: string, at: At) {
    bus.emit("missionAccept", { missionId, at });
  }

  destroy() {
    this.cleanup.forEach((fn) => fn());
    this.cleanup = [];
    this.captainLabel?.destroy();
    void OPEN_HOLD;
  }
}
