import { describe, expect, it, vi } from "vitest";
import { parseEnv, startPruefung } from "./env.ts";

const innen = {
  BETRIEB_TEIL: "innen",
  BETRIEB_DATABASE_URL: "postgres://betrieb_innen:x@db:5432/betrieb",
  BETRIEB_AUTH_URL: "http://localhost:3100",
  BETRIEB_AUTH_SECRET: "a".repeat(32),
  HABEN_API_URL: "http://app:3000/api",
  HABEN_API_TOKEN: "haben_token",
};
const kunde = {
  BETRIEB_TEIL: "kunde",
  BETRIEB_DATABASE_URL: "postgres://betrieb_kunde:x@db:5432/betrieb",
  BETRIEB_AUTH_URL: "http://localhost:3101",
};

describe("parseEnv", () => {
  it("liest den Innenteil mit allen Pflichtwerten", () => {
    const env = parseEnv(innen);
    expect(env).toMatchObject({ teil: "innen", databaseUrl: innen.BETRIEB_DATABASE_URL, habenApiToken: "haben_token", setupCode: undefined });
  });

  it("liest die öffentliche Adresse von Haben, leer gilt als nicht gesetzt", () => {
    expect(parseEnv({ ...innen, HABEN_OEFFENTLICHE_URL: "http://localhost:3000" })).toMatchObject({ habenOeffentlicheUrl: "http://localhost:3000" });
    expect(parseEnv({ ...innen, HABEN_OEFFENTLICHE_URL: "" })).toMatchObject({ habenOeffentlicheUrl: undefined });
    expect(parseEnv(innen)).toMatchObject({ habenOeffentlicheUrl: undefined });
  });

  it("weist eine ungültige öffentliche Adresse von Haben ab", () => {
    expect(() => parseEnv({ ...innen, HABEN_OEFFENTLICHE_URL: "kein url" })).toThrow(/HABEN_OEFFENTLICHE_URL/);
    expect(() => parseEnv({ ...innen, HABEN_OEFFENTLICHE_URL: "ftp://haben.test" })).toThrow(/HABEN_OEFFENTLICHE_URL/);
  });

  it("lässt den Kundenteil mit HABEN_OEFFENTLICHE_URL starten und ignoriert sie", () => {
    expect(parseEnv({ ...kunde, HABEN_OEFFENTLICHE_URL: "http://localhost:3000" })).toEqual({
      teil: "kunde",
      databaseUrl: kunde.BETRIEB_DATABASE_URL,
      authUrl: kunde.BETRIEB_AUTH_URL,
    });
  });

  it("liest den optionalen Einrichtungscode des Innenteils", () => {
    expect(parseEnv({ ...innen, BETRIEB_SETUP_CODE: "geheim-123456" })).toMatchObject({ setupCode: "geheim-123456" });
  });

  it("verlangt für den Einrichtungscode mindestens 12 Zeichen", () => {
    expect(() => parseEnv({ ...innen, BETRIEB_SETUP_CODE: "kurz-11-zei" })).toThrow(/BETRIEB_SETUP_CODE ist ungültig: mindestens 12 Zeichen/);
    expect(parseEnv({ ...innen, BETRIEB_SETUP_CODE: "zwoelf-zeich" })).toMatchObject({ setupCode: "zwoelf-zeich" });
  });

  it("liest den Kundenteil nur mit Datenbank und Adresse", () => {
    expect(parseEnv(kunde)).toEqual({ teil: "kunde", databaseUrl: kunde.BETRIEB_DATABASE_URL, authUrl: kunde.BETRIEB_AUTH_URL });
  });

  it("verlangt im Innenteil HABEN_API_TOKEN", () => {
    expect(() => parseEnv({ ...innen, HABEN_API_TOKEN: undefined })).toThrow("HABEN_API_TOKEN fehlt");
  });

  it("verbietet im Kundenteil HABEN_API_TOKEN", () => {
    expect(() => parseEnv({ ...kunde, HABEN_API_TOKEN: "haben_token" })).toThrow("Der Kundenteil darf kein HABEN_API_TOKEN haben");
  });

  it("verbietet im Kundenteil BETRIEB_AUTH_SECRET", () => {
    expect(() => parseEnv({ ...kunde, BETRIEB_AUTH_SECRET: "a".repeat(32) })).toThrow("Der Kundenteil darf kein BETRIEB_AUTH_SECRET haben");
  });

  it.each([undefined, "beides", ""])("lehnt BETRIEB_TEIL=%s ab", (teil) => {
    expect(() => parseEnv({ ...innen, BETRIEB_TEIL: teil })).toThrow("BETRIEB_TEIL muss innen oder kunde sein");
  });

  it("verlangt für BETRIEB_AUTH_SECRET mindestens 32 Zeichen", () => {
    expect(() => parseEnv({ ...innen, BETRIEB_AUTH_SECRET: "a".repeat(31) })).toThrow("BETRIEB_AUTH_SECRET");
    expect(parseEnv({ ...innen, BETRIEB_AUTH_SECRET: "a".repeat(32) }).teil).toBe("innen");
  });

  it("behandelt leere Strings als nicht gesetzt", () => {
    expect(() => parseEnv({ ...innen, HABEN_API_TOKEN: "" })).toThrow("HABEN_API_TOKEN fehlt");
    expect(parseEnv({ ...kunde, HABEN_API_TOKEN: "", BETRIEB_AUTH_SECRET: "" }).teil).toBe("kunde");
    expect(parseEnv({ ...innen, BETRIEB_SETUP_CODE: "" })).toMatchObject({ setupCode: undefined });
  });
});

describe("startPruefung", () => {
  it("beendet den Start des Kundenteils mit HABEN_API_TOKEN und nennt den Grund", () => {
    const beenden = vi.fn();
    const fehler = vi.spyOn(console, "error").mockImplementation(() => {});
    startPruefung({ ...kunde, HABEN_API_TOKEN: "x" }, beenden);
    expect(beenden).toHaveBeenCalledWith(1);
    expect(fehler).toHaveBeenCalledWith(expect.stringContaining("Der Kundenteil darf kein HABEN_API_TOKEN haben"));
    fehler.mockRestore();
  });

  it("beendet den Start des Kundenteils mit BETRIEB_AUTH_SECRET", () => {
    const beenden = vi.fn();
    const fehler = vi.spyOn(console, "error").mockImplementation(() => {});
    startPruefung({ ...kunde, BETRIEB_AUTH_SECRET: "a".repeat(32) }, beenden);
    expect(beenden).toHaveBeenCalledWith(1);
    fehler.mockRestore();
  });

  it("lässt eine gültige Umgebung durch", () => {
    const beenden = vi.fn();
    startPruefung(kunde, beenden);
    startPruefung(innen, beenden);
    expect(beenden).not.toHaveBeenCalled();
  });
});
