import { readPassToken } from "@/lib/pass/token";
import { renderPass } from "@/lib/pass/render";

/**
 * GET /pass/:token — a passenger's boarding pass picture, for the Instagram
 * DM. The token is an encrypted, hour-long ticket (see lib/pass/token.ts);
 * anything else is a plain 404. Not cached by shared caches, never indexed.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const raw = (await params).token.replace(/\.png$/, "");
  const code = await readPassToken(raw);
  if (!code) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(renderPass(code)), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, max-age=3600",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    },
  });
}
