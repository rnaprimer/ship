/**
 * Captain Marlowe, the mission-giver (mission_001): built from the same body,
 * Captain outfit and hat layers as passengers, plus a grey beard, so he
 * matches every other character. 24×32 frames like the outfit layers.
 * Rows: down, left, right, up. Columns: idle0, idle1.
 */
import { Canvas } from "../lib/canvas.ts";
import { DIRECTION_ORDER, FRAME_H, FRAME_W, OUTLINE, drawFrame, paletteFor, type Palette } from "./characters.ts";
import { blit, drawHatFrame, drawOutfitFrame, Layer, LAYER_H, LAYER_W } from "./outfits.ts";

const BEARD = "#d8d4cc";
const BEARD_D = "#a8a49c";

const base: Palette = paletteFor({
  c: "#b33a35", C: "#7f2524", h: "#d8d4cc", H: "#a8a49c", s: "#d99c70", S: "#b87a52", p: "#2b2b33", P: "#1c1c22",
});

function bodyLayer(dir: (typeof DIRECTION_ORDER)[number], frame: number): Layer {
  const view = dir === "right" ? "left" : dir;
  const c = new Canvas(FRAME_W, FRAME_H);
  drawFrame(c.cell(0, 0, FRAME_W, FRAME_H), view, frame, base);
  const L = new Layer();
  for (let y = 0; y < FRAME_H; y++)
    for (let x = 0; x < FRAME_W; x++) {
      const i = (y * FRAME_W + x) * 4;
      if (!c.data[i + 3]) continue;
      L.set(x, y, `#${[0, 1, 2].map((k) => c.data[i + k].toString(16).padStart(2, "0")).join("")}`);
    }
  // The beard: over the chin and jaw, in front and side views.
  const b = frame === 1 ? 1 : 0;
  if (view === "down") {
    for (let x = 4; x <= 11; x++) L.set(x, 11 + b, x === 4 || x === 11 ? BEARD_D : BEARD);
    for (let x = 5; x <= 10; x++) L.set(x, 12 + b, BEARD);
    for (let x = 6; x <= 9; x++) L.set(x, 13 + b, x === 6 || x === 9 ? BEARD_D : BEARD);
    L.set(7, 14 + b, BEARD_D);
    L.set(8, 14 + b, BEARD_D);
    L.set(7, 10 + b, OUTLINE); // mouth
    L.set(8, 10 + b, OUTLINE);
  } else if (view === "left") {
    for (const [x, y] of [[3, 10], [4, 10], [2, 11], [3, 11], [4, 11], [5, 11], [3, 12], [4, 12], [5, 12], [4, 13]]) L.set(x, y + b, y === 13 ? BEARD_D : BEARD);
  }
  return L;
}

/** Composes body + outfit + hat (+ beard) into one sheet, mirrored for "right". */
export function drawCaptain(): Canvas {
  const sheet = new Canvas(2 * LAYER_W, DIRECTION_ORDER.length * LAYER_H);
  DIRECTION_ORDER.forEach((dir, d) => {
    for (let f = 0; f < 2; f++) {
      const mirror = dir === "right";
      const cell = new Canvas(LAYER_W, LAYER_H);
      const put = (L: Layer) => cell.drawFrom(L.canvas, 0, 0, LAYER_W, LAYER_H, 0, 0);
      put(bodyLayer(dir, f));
      put(drawOutfitFrame("captain", 0, dir, f).layer);
      put(drawHatFrame("feathered", dir, f));
      const L = new Layer();
      L.canvas.data.set(cell.data);
      blit(sheet, L, f, d, mirror);
    }
  });
  return sheet;
}
