import { decodePng, encodePng } from "../../../scripts/lib/png.ts";
import { drawText, textWidth } from "@/game/pixelFont";
import { PASS_CODE_BOX, PASS_TEMPLATE_PNG_BASE64 } from "./template.generated";

/** Each template pixel becomes a SCALE×SCALE block: 240×120 → 1200×600. */
export const PASS_SCALE = 5;
const INK = [0x4a, 0x30, 0x20, 0xff];

let template: ReturnType<typeof decodePng> | null = null;

/**
 * Draws a boarding pass PNG with this code in the code box. Pure and fast
 * (no fonts or browsers): the template is pixel art and the code is drawn
 * with the ship's own pixel font, then everything is scaled up crisply.
 */
export function renderPass(code: string): Buffer {
  template ??= decodePng(Buffer.from(PASS_TEMPLATE_PNG_BASE64, "base64"));
  const { width, height } = template;
  const small = new Uint8Array(template.data);
  const box = PASS_CODE_BOX;
  const x0 = Math.round(box.x + (box.w - textWidth(code)) / 2);
  const y0 = Math.round(box.y + (box.h - 7) / 2);
  drawText(code, x0, y0, 1, (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    small.set(INK, (y * width + x) * 4);
  });
  const W = width * PASS_SCALE;
  const H = height * PASS_SCALE;
  const big = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const sy = Math.floor(y / PASS_SCALE);
    for (let x = 0; x < W; x++) {
      const si = (sy * width + Math.floor(x / PASS_SCALE)) * 4;
      big.set(small.subarray(si, si + 4), (y * W + x) * 4);
    }
  }
  return encodePng(W, H, big);
}
