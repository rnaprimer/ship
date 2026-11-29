import { describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { decodePng } from "../../../scripts/lib/png.ts";
import { renderPass, PASS_SCALE } from "./render";
import { makePassToken, readPassToken, PASS_TTL_MS } from "./token";
import { GET } from "@/app/pass/[token]/route";

const CODE = "K7QF-2M9X-HB4T-8RZC";

describe("boarding pass image", () => {
  it("is a 1200×600 PNG, and different codes draw different pixels", () => {
    const a = decodePng(renderPass(CODE));
    const b = decodePng(renderPass("AAAA-BBBB-CCCC-DDDD"));
    expect([a.width, a.height]).toEqual([240 * PASS_SCALE, 120 * PASS_SCALE]);
    expect(Buffer.compare(Buffer.from(a.data), Buffer.from(b.data))).not.toBe(0);
    if (process.env.PASS_PREVIEW) writeFileSync(process.env.PASS_PREVIEW, renderPass(CODE));
  });
});

describe("boarding pass link token", () => {
  it("round-trips the code, never shows it, and expires", async () => {
    const token = await makePassToken(CODE, 1_000);
    expect(token).not.toContain("K7QF");
    expect(token).toMatch(/^[0-9a-f]+$/);
    expect(await readPassToken(token, 2_000)).toBe(CODE);
    expect(await readPassToken(token, 1_000 + PASS_TTL_MS + 1)).toBeNull();
  });

  it("rejects tampered, foreign and malformed tokens", async () => {
    const token = await makePassToken(CODE);
    const flipped = token.slice(0, -2) + (token.endsWith("00") ? "11" : "00");
    expect(await readPassToken(flipped)).toBeNull();
    expect(await readPassToken("deadbeef".repeat(10))).toBeNull();
    expect(await readPassToken("../../etc/passwd")).toBeNull();
    expect(await readPassToken("")).toBeNull();
  });
});

describe("GET /pass/:token", () => {
  const get = (token: string) => GET(new Request(`http://ship.test/pass/${token}`), { params: Promise.resolve({ token }) });

  it("draws the pass for a valid link, never cached by shared caches or indexed", async () => {
    const res = await get(`${await makePassToken(CODE)}.png`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toMatch(/^private/);
    expect(res.headers.get("x-robots-tag")).toMatch(/noindex/);
  });

  it("is a plain 404 for expired, tampered or made-up links", async () => {
    expect((await get(await makePassToken(CODE, Date.now() - PASS_TTL_MS - 1000))).status).toBe(404);
    expect((await get("0".repeat(80))).status).toBe(404);
    expect((await get("K7QF-2M9X-HB4T-8RZC")).status).toBe(404);
  });
});
