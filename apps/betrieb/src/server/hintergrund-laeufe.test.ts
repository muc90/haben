import { describe, expect, it } from "vitest";
import { parseEnv } from "./env.ts";
import { laeufe } from "./hintergrund-laeufe.ts";

const innen = {
  BETRIEB_TEIL: "innen",
  BETRIEB_DATABASE_URL: "postgres://betrieb_innen:x@db:5432/betrieb",
  BETRIEB_AUTH_URL: "http://localhost:3100",
  BETRIEB_AUTH_SECRET: "a".repeat(32),
  HABEN_API_URL: "http://app:3000/api",
  HABEN_API_TOKEN: "haben_token",
  BETRIEB_DATEIEN: "/daten",
  BETRIEB_KUNDE_URL: "http://localhost:3101",
};

describe("Hintergrundläufe des Plugins", () => {
  it("ohne Schalter: Wetter und Versand, kein Anfragen-Lauf (keine Mails, kein Erneuern der Foto-Links)", () => {
    expect(laeufe(parseEnv(innen))).toEqual({ anfragen: false, wetter: true, versand: true });
    expect(laeufe(parseEnv({ ...innen, BETRIEB_ANFRAGEN_LAUF: "aus" }))).toEqual({ anfragen: false, wetter: true, versand: true });
  });

  it("mit BETRIEB_ANFRAGEN_LAUF=an: alle", () => {
    expect(laeufe(parseEnv({ ...innen, BETRIEB_ANFRAGEN_LAUF: "an" }))).toEqual({ anfragen: true, wetter: true, versand: true });
  });

  it("der Versand-Lauf hängt nicht am Schalter der Anfragen: innen immer, im Kundenteil nie", () => {
    expect(laeufe({ teil: "innen", anfragenLauf: false }).versand).toBe(true);
    expect(laeufe({ teil: "kunde" }).versand).toBe(false);
  });

  it("Kundenteil: keiner", () => {
    const kunde = parseEnv({
      BETRIEB_TEIL: "kunde",
      BETRIEB_DATABASE_URL: innen.BETRIEB_DATABASE_URL,
      BETRIEB_AUTH_URL: "http://localhost:3101",
      BETRIEB_DATEIEN: "/d",
    });
    expect(laeufe(kunde)).toEqual({ anfragen: false, wetter: false, versand: false });
  });

  it("das Plugin startet die Läufe nur nach `laeufe`", async () => {
    const { readFileSync } = await import("node:fs");
    const plugin = readFileSync(new URL("./plugins/hintergrund.ts", import.meta.url), "utf8");
    expect(plugin).toContain("laeufe(");
    expect(plugin).toMatch(/if \(wahl\.anfragen\)/);
    expect(plugin).toMatch(/if \(wahl\.versand\)/);
    expect(plugin).toContain("versandLaufGeschuetzt");
  });
});
