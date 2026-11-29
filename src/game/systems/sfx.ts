/**
 * Tiny synthesized sound effects (no audio files). The AudioContext is made
 * on first use, which is always right after a key press or tap, so browsers
 * allow it. Quiet by design; failures are ignored.
 */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let sfxBus: GainNode | null = null;
let musicBus: GainNode | null = null;

/** Volume settings, saved in this browser only. */
export type AudioSettings = { master: number; music: number; sfx: number; muted: boolean };
const SETTINGS_KEY = "ship.audio.v1";
const DEFAULTS: AudioSettings = { master: 0.8, music: 0.35, sfx: 0.8, muted: false };
let settings: AudioSettings = loadSettings();

function loadSettings(): AudioSettings {
  try {
    const raw = typeof window === "undefined" ? null : window.localStorage.getItem(SETTINGS_KEY);
    const v = raw ? (JSON.parse(raw) as Partial<AudioSettings>) : {};
    const clamp = (x: unknown, d: number) => (typeof x === "number" && x >= 0 && x <= 1 ? x : d);
    return {
      master: clamp(v.master, DEFAULTS.master),
      music: clamp(v.music, DEFAULTS.music),
      sfx: clamp(v.sfx, DEFAULTS.sfx),
      muted: typeof v.muted === "boolean" ? v.muted : DEFAULTS.muted,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function getAudioSettings(): AudioSettings {
  return { ...settings };
}

export function setAudioSettings(next: Partial<AudioSettings>): AudioSettings {
  settings = { ...settings, ...next };
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Not saved; fine.
  }
  applySettings();
  return getAudioSettings();
}

function applySettings() {
  if (!ctx || !master || !sfxBus || !musicBus) return;
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(settings.muted ? 0 : settings.master, t, 0.05);
  sfxBus.gain.setTargetAtTime(settings.sfx, t, 0.05);
  musicBus.gain.setTargetAtTime(settings.music, t, 0.05);
}

function audio(): AudioContext | null {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.connect(ctx.destination);
      sfxBus = ctx.createGain();
      sfxBus.connect(master);
      musicBus = ctx.createGain();
      musicBus.connect(master);
      applySettings();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Where sound effects go (through the effects and master volume). */
function out(a: AudioContext): AudioNode {
  return sfxBus ?? a.destination;
}

function noise(a: AudioContext, seconds: number): AudioBuffer {
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * seconds), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

/** A low cannon boom. */
export function boom(): void {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  const src = a.createBufferSource();
  src.buffer = noise(a, 1.2);
  const lp = a.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(900, t);
  lp.frequency.exponentialRampToValueAtTime(80, t + 1);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
  src.connect(lp).connect(g).connect(out(a));
  src.start(t);
  const thump = a.createOscillator();
  thump.frequency.setValueAtTime(90, t);
  thump.frequency.exponentialRampToValueAtTime(35, t + 0.4);
  const tg = a.createGain();
  tg.gain.setValueAtTime(0.3, t);
  tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
  thump.connect(tg).connect(out(a));
  thump.start(t);
  thump.stop(t + 0.5);
}

/** A splash: filtered noise with a quick swell. */
export function splash(delay = 0): void {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + delay;
  const src = a.createBufferSource();
  src.buffer = noise(a, 0.7);
  const bp = a.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(1800, t);
  bp.frequency.exponentialRampToValueAtTime(500, t + 0.6);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.18, t + 0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
  src.connect(bp).connect(g).connect(out(a));
  src.start(t);
}

/** Two glasses clinking. */
export function clink(): void {
  const a = audio();
  if (!a) return;
  for (const [delay, freq] of [[0, 2400], [0.09, 3100]] as const) {
    const t = a.currentTime + delay;
    const o = a.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(freq, t);
    const g = a.createGain();
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g).connect(out(a));
    o.start(t);
    o.stop(t + 0.4);
  }
}

/** A soft click (light switch, chest latch, dagger thunk). */
export function click(freq = 900): void {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  const o = a.createOscillator();
  o.type = "square";
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(freq / 3, t + 0.06);
  const g = a.createGain();
  g.gain.setValueAtTime(0.06, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
  o.connect(g).connect(out(a));
  o.start(t);
  o.stop(t + 0.1);
}

/** A few bright notes of a sea shanty (the musician's tune). */
export function shanty(): void {
  const a = audio();
  if (!a) return;
  const notes = [392, 440, 494, 587, 494, 440, 392, 494];
  const t0 = a.currentTime;
  notes.forEach((f, i) => {
    const t = t0 + i * 0.16;
    const o = a.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(f, t);
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.08, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.connect(g).connect(out(a));
    o.start(t);
    o.stop(t + 0.17);
  });
}

// --- Mission sounds (2026-11-29). All synthesized: no files, nothing to license. ---

/** A short tone with an envelope. */
function tone(a: AudioContext, freq: number, start: number, dur: number, type: OscillatorType = "sine", vol = 0.08, to?: number, dest?: AudioNode) {
  const o = a.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (to) o.frequency.exponentialRampToValueAtTime(to, start + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(dest ?? out(a));
  o.start(start);
  o.stop(start + dur + 0.02);
}

function noiseBurst(a: AudioContext, start: number, dur: number, freq: number, vol: number, type: BiquadFilterType = "bandpass") {
  const src = a.createBufferSource();
  src.buffer = noise(a, dur + 0.05);
  const f = a.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, start);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(f).connect(g).connect(out(a));
  src.start(start);
}

const play = (fn: (a: AudioContext, t: number) => void) => () => {
  const a = audio();
  if (a) fn(a, a.currentTime);
};

/** Picking something up: two bright rising notes and a sparkle. */
export const pickup = play((a, t) => {
  tone(a, 880, t, 0.12, "triangle", 0.08);
  tone(a, 1320, t + 0.08, 0.2, "triangle", 0.08);
  tone(a, 2640, t + 0.16, 0.25, "sine", 0.03);
});
/** A crate scraping one tile across the boards. */
export const scrape = play((a, t) => noiseBurst(a, t, 0.22, 380, 0.16, "lowpass"));
/** Walking into something that won't move. */
export const thunk = play((a, t) => tone(a, 140, t, 0.09, "sine", 0.12, 70));
/** Parrot wing flaps. */
export const wings = play((a, t) => {
  for (let i = 0; i < 4; i++) noiseBurst(a, t + i * 0.07, 0.05, 1600, 0.06);
});
/** A squawk. */
export const squawk = play((a, t) => {
  tone(a, 1400, t, 0.12, "sawtooth", 0.04, 900);
  tone(a, 1700, t + 0.13, 0.1, "sawtooth", 0.035, 1000);
});
/** Countdown tick (higher in the last seconds). */
export function tick(urgent = false): void {
  const a = audio();
  if (a) tone(a, urgent ? 1500 : 1100, a.currentTime, 0.06, "square", 0.04);
}
/** A key turning: two clicks and a low clunk. */
export const unlock = play((a, t) => {
  tone(a, 1800, t, 0.04, "square", 0.05, 900);
  tone(a, 1600, t + 0.12, 0.04, "square", 0.05, 800);
  tone(a, 180, t + 0.22, 0.25, "sine", 0.14, 90);
});
/** A door creaking open. */
export const creak = play((a, t) => tone(a, 260, t, 0.6, "sawtooth", 0.025, 120));
/** A puzzle button. */
export const press = play((a, t) => tone(a, 620, t, 0.07, "triangle", 0.07, 520));
/** Wrong combination: a short low buzz. */
export const wrong = play((a, t) => {
  tone(a, 220, t, 0.14, "square", 0.05, 160);
  tone(a, 165, t + 0.15, 0.2, "square", 0.05, 110);
});
/** Treasure chest lid and a chime. */
export const chestOpen = play((a, t) => {
  tone(a, 200, t, 0.35, "sawtooth", 0.02, 320);
  [523, 659, 784, 1047].forEach((f, i) => tone(a, f, t + 0.3 + i * 0.09, 0.5, "triangle", 0.06));
});
/** Discovering the compass: a shimmering major chord. */
export const discovery = play((a, t) => {
  [784, 988, 1175, 1568].forEach((f, i) => tone(a, f, t + i * 0.06, 1.2, "sine", 0.05));
});
/** Mission accepted: a short horn call. */
export const horn = play((a, t) => {
  tone(a, 196, t, 0.25, "sawtooth", 0.05);
  tone(a, 294, t + 0.22, 0.45, "sawtooth", 0.05);
});
/** Mission complete: a little victory tune. */
export const fanfare = play((a, t) => {
  [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(a, f, t + i * 0.12, i === 6 ? 0.7 : 0.18, "triangle", 0.08));
});
/** Gold coins clinking. */
export const coins = play((a, t) => {
  for (let i = 0; i < 6; i++) tone(a, 2200 + Math.random() * 1400, t + i * 0.06, 0.12, "sine", 0.04);
});
/** Level up: a fast rising arpeggio. */
export const levelUp = play((a, t) => {
  [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(a, f, t + i * 0.07, 0.3, "square", 0.04));
});
/** One "blip" per dialogue line. */
export const blip = play((a, t) => tone(a, 480 + Math.random() * 120, t, 0.05, "square", 0.03));
/** A footstep on wooden boards. */
export const footstep = play((a, t) => noiseBurst(a, t, 0.05, 260 + Math.random() * 120, 0.05, "lowpass"));
/** Capturing the parrot: a pop and a happy squawk. */
export const caught = play((a, t) => {
  tone(a, 600, t, 0.12, "sine", 0.1, 1400);
  tone(a, 1500, t + 0.12, 0.1, "sawtooth", 0.035, 1100);
  tone(a, 1900, t + 0.24, 0.12, "sawtooth", 0.035, 1200);
});

// --- Ambience and music --------------------------------------------------------------

let ambienceOn = false;

/**
 * Waves against the hull (looped filtered noise that swells slowly) and a
 * quiet shanty on the music channel. Starts on the first tap or key press,
 * as browsers require; safe to call more than once.
 */
export function startAmbience(): void {
  const a = audio();
  if (!a || ambienceOn || !musicBus) return;
  ambienceOn = true;
  // Waves: noise -> lowpass -> slow swell. Goes through the effects channel.
  const src = a.createBufferSource();
  src.buffer = noise(a, 4);
  src.loop = true;
  const lp = a.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 420;
  const swell = a.createGain();
  swell.gain.value = 0.035;
  const lfo = a.createOscillator();
  lfo.frequency.value = 0.12;
  const depth = a.createGain();
  depth.gain.value = 0.025;
  lfo.connect(depth).connect(swell.gain);
  src.connect(lp).connect(swell).connect(out(a));
  src.start();
  lfo.start();
  // Music: an eight-bar shanty, scheduled a bar ahead, forever.
  const melody = [392, 440, 494, 392, 587, 494, 440, 392, 330, 392, 440, 494, 440, 392, 330, 294];
  const bass = [196, 196, 147, 196, 196, 147, 165, 196];
  const beat = 0.42;
  let next = a.currentTime + 0.5;
  let step = 0;
  const schedule = () => {
    while (next < a.currentTime + 1.2) {
      const m = melody[step % melody.length];
      tone(a, m, next, beat * 0.9, "triangle", 0.05, undefined, musicBus!);
      if (step % 2 === 0) tone(a, bass[(step / 2) % bass.length], next, beat * 1.8, "sine", 0.06, undefined, musicBus!);
      next += beat;
      step++;
    }
  };
  schedule();
  window.setInterval(schedule, 400);
}
