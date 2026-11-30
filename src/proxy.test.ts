import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy, config } from "./proxy";

describe("admin proxy", () => {
  it("only runs on the home page and /admin paths", () => {
    expect(config.matcher).toEqual(["/", "/admin", "/admin/:path*"]);
  });

  it("sends the admin address's home page to the panel, and leaves the main site's alone", async () => {
    const admin = await proxy(new NextRequest("https://admin.peekatribe.online/"));
    expect(admin.status).toBe(307);
    expect(admin.headers.get("location")).toBe("https://admin.peekatribe.online/admin");
    const main = await proxy(new NextRequest("https://peekatribe.online/"));
    expect(main.status).toBe(200);
    expect(main.headers.get("location")).toBeNull();
  });

  it("returns 404 without a Cloudflare Access token, and with a garbage one", async () => {
    const bare = await proxy(new NextRequest("https://admin.peekatribe.online/admin"));
    expect(bare.status).toBe(404);
    const junk = await proxy(
      new NextRequest("https://admin.peekatribe.online/admin/players", { headers: { "cf-access-jwt-assertion": "a.b.c" } }),
    );
    expect(junk.status).toBe(404);
  });
});
