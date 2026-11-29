import "server-only";
import { aesGcmDecryptHex, aesGcmEncryptHex, hexToBytes, hmacSha256Hex } from "../security/crypto";
import { normalizeCode, formatCode } from "../boarding/code";
import { secrets } from "../env";

/**
 * The boarding pass image link. Instagram fetches the picture from a URL,
 * and a code must never appear in a URL or a log, so the link carries the
 * code encrypted (AES-GCM, with a key of its own derived from
 * CODE_ENCRYPTION_KEY) together with an expiry. Without the key the token
 * is unreadable and can't be forged.
 */
export const PASS_TTL_MS = 60 * 60 * 1000;

async function passKey(): Promise<Uint8Array> {
  return hexToBytes(await hmacSha256Hex(secrets().encryptionKey, "boarding-pass-image:v1"));
}

export async function makePassToken(code: string, now = Date.now()): Promise<string> {
  return aesGcmEncryptHex(await passKey(), JSON.stringify({ c: code, e: now + PASS_TTL_MS }));
}

/** The code inside a valid, unexpired token, or null. */
export async function readPassToken(token: string, now = Date.now()): Promise<string | null> {
  if (!/^[0-9a-f]{40,400}$/.test(token)) return null;
  try {
    const { c, e } = JSON.parse(await aesGcmDecryptHex(await passKey(), token)) as { c?: unknown; e?: unknown };
    if (typeof c !== "string" || typeof e !== "number" || e < now) return null;
    const code = normalizeCode(c);
    return code ? formatCode(code) : null;
  } catch {
    return null;
  }
}
