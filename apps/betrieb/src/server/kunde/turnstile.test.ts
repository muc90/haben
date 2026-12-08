import { describe, expect, it, vi } from "vitest";
import { turnstilePruefung } from "./turnstile.ts";

describe("turnstilePruefung", () => {
  it("schickt Geheimnis, Token und IP formularkodiert an siteverify", async () => {
    const abrufen = vi.fn(async () => Response.json({ success: true }));
    expect(await turnstilePruefung("geheim", abrufen as never)("tok", "1.2.3.4")).toBe(true);
    const [url, init] = abrufen.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(init.method).toBe("POST");
    expect(String(init.body)).toBe("secret=geheim&response=tok&remoteip=1.2.3.4");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    ["success false", async () => Response.json({ success: false })],
    ["HTTP-Fehler", async () => new Response("x", { status: 500 })],
    ["kein JSON", async () => new Response("x")],
    ["Netzfehler", async () => Promise.reject(new Error("offline"))],
  ])("gilt bei %s als nicht bestanden", async (_n, antwort) => {
    expect(await turnstilePruefung("g", antwort as never)("t", "1.1.1.1")).toBe(false);
  });
});
