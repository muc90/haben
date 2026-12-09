import { isCsrfRequestAllowed } from "@tanstack/react-start";
import { beforeAll, describe, expect, it } from "vitest";
import { csrfOptions } from "./csrf.ts";

describe("Schutz vor Anfragen fremder Seiten", () => {
  beforeAll(() => {
    Object.assign(process.env, {
      BETRIEB_TEIL: "innen",
      BETRIEB_DATABASE_URL: "postgres://localhost/betrieb",
      BETRIEB_AUTH_URL: "https://betrieb.example.de",
      BETRIEB_AUTH_SECRET: "x".repeat(32),
      HABEN_API_URL: "http://localhost:3000",
      HABEN_API_TOKEN: "t",
      BETRIEB_DATEIEN: "/tmp/betrieb-test",
      BETRIEB_KUNDE_URL: "http://localhost:3101",
    });
  });

  // Hinter dem Proxy sieht die App eine interne Adresse, die Herkunft ist trotzdem BETRIEB_AUTH_URL
  const allowed = async (method: string, pathname: string, headers: Record<string, string>) => {
    const request = new Request(`http://app:3100${pathname}`, { method, headers });
    const ctx = { request, pathname } as Parameters<typeof isCsrfRequestAllowed>[1];
    if (!(await csrfOptions.filter?.(ctx))) return true;
    return isCsrfRequestAllowed(csrfOptions, ctx);
  };
  const serverFn = "/_serverFn/abc";

  it("lässt schreibende Anfragen nur von der eigenen Seite zu", async () => {
    expect(await allowed("POST", serverFn, { "sec-fetch-site": "same-origin" })).toBe(true);
    expect(await allowed("POST", serverFn, { "sec-fetch-site": "cross-site" })).toBe(false);
    expect(await allowed("POST", serverFn, { "sec-fetch-site": "same-site" })).toBe(false);
    expect(await allowed("POST", serverFn, { origin: "https://betrieb.example.de" })).toBe(true);
    expect(await allowed("POST", serverFn, { origin: "https://evil.example" })).toBe(false);
    expect(await allowed("POST", serverFn, { referer: "https://evil.example/seite" })).toBe(false);
    expect(await allowed("POST", "/api/auth/sign-out", { origin: "https://evil.example" })).toBe(false);
  });

  it("prüft keine lesenden Anfragen und nicht den Kundenteil-Pfad /api/kunde/", async () => {
    expect(await allowed("GET", serverFn, { "sec-fetch-site": "cross-site" })).toBe(true);
    expect(await allowed("POST", "/api/kunde/anfrage", { origin: "https://evil.example" })).toBe(true);
    // Nur genau dieser Präfix
    expect(await allowed("POST", "/api/kunden", { origin: "https://evil.example" })).toBe(false);
    // Ohne jeden Herkunfts-Header (kein Browser) entscheidet die Anmeldung
    expect(await allowed("POST", serverFn, {})).toBe(true);
  });

  it("antwortet bei Ablehnung mit 403", () => {
    const { failureResponse } = csrfOptions;
    const antwort =
      typeof failureResponse === "function" ? failureResponse({ request: new Request("http://app/x"), pathname: "/x" } as never) : failureResponse;
    expect((antwort as Response).status).toBe(403);
  });
});
