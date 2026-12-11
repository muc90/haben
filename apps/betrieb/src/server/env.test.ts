import { describe, expect, it, vi } from "vitest";
import { parseEnv, startPruefung } from "./env.ts";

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
const kunde = {
  BETRIEB_TEIL: "kunde",
  BETRIEB_DATABASE_URL: "postgres://betrieb_kunde:x@db:5432/betrieb",
  BETRIEB_AUTH_URL: "http://localhost:3101",
  BETRIEB_DATEIEN: "/daten",
};

const ABSENDER = { BETRIEB_MAIL_ABSENDER: "Tectovia <info@tectovia.de>" };

describe("parseEnv", () => {
  it("BETRIEB_ANFRAGEN_LAUF: im Innenteil optional und aus, nur „an“ schaltet ein; im Kundenteil verboten", () => {
    expect(parseEnv(innen)).toMatchObject({ anfragenLauf: false });
    expect(parseEnv({ ...innen, BETRIEB_ANFRAGEN_LAUF: "aus" })).toMatchObject({ anfragenLauf: false });
    expect(parseEnv({ ...innen, BETRIEB_ANFRAGEN_LAUF: "an" })).toMatchObject({ anfragenLauf: true });
    expect(() => parseEnv({ ...innen, BETRIEB_ANFRAGEN_LAUF: "ja" })).toThrow("BETRIEB_ANFRAGEN_LAUF ist ungültig");
    expect(() => parseEnv({ ...kunde, BETRIEB_ANFRAGEN_LAUF: "an" })).toThrow("BETRIEB_ANFRAGEN_LAUF");
  });

  it("ORS_API_KEY ist im Innenteil optional und im Kundenteil verboten", () => {
    expect(parseEnv(innen)).toMatchObject({ orsApiKey: undefined });
    expect(parseEnv({ ...innen, ORS_API_KEY: "k" })).toMatchObject({ orsApiKey: "k" });
    expect(parseEnv({ ...innen, ORS_API_KEY: "" })).toMatchObject({ orsApiKey: undefined });
    expect(parseEnv({ ...innen, ORS_API_KEY: "  " })).toMatchObject({ orsApiKey: undefined });
    expect(() => parseEnv({ ...kunde, ORS_API_KEY: "k" })).toThrow("ORS_API_KEY");
  });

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
      dateien: "/daten",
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
    expect(parseEnv(kunde)).toEqual({ teil: "kunde", databaseUrl: kunde.BETRIEB_DATABASE_URL, authUrl: kunde.BETRIEB_AUTH_URL, dateien: "/daten" });
  });

  it("liest die Telefonnummer für die Kundenseiten und lehnt anderes als eine Nummer ab", () => {
    expect(parseEnv({ ...kunde, BETRIEB_TELEFON: "08151 123456" })).toMatchObject({ teil: "kunde", telefon: "08151 123456" });
    expect(parseEnv({ ...kunde, BETRIEB_TELEFON: "+49 (8151) 12-34/56" })).toMatchObject({ telefon: "+49 (8151) 12-34/56" });
    expect(parseEnv(kunde)).toMatchObject({ telefon: undefined });
    for (const falsch of ["javascript:alert(1)", "0815", "08151 123456 <b>", "1".repeat(31)]) {
      expect(() => parseEnv({ ...kunde, BETRIEB_TELEFON: falsch })).toThrow(/BETRIEB_TELEFON ist ungültig/);
    }
  });

  it("liest Formular-Herkunft und Turnstile-Geheimnis nur im Kundenteil", () => {
    const formular = { BETRIEB_FORMULAR_HERKUNFT: "https://www.tectovia.de", BETRIEB_TURNSTILE_SECRET: "geheim" };
    expect(parseEnv({ ...kunde, ...formular })).toMatchObject({ teil: "kunde", formularHerkunft: "https://www.tectovia.de", turnstileSecret: "geheim" });
    expect(parseEnv({ ...kunde, BETRIEB_FORMULAR_HERKUNFT: "http://localhost:4321", BETRIEB_TURNSTILE_SECRET: "g" }).teil).toBe("kunde");
    expect(parseEnv(kunde)).toMatchObject({ formularHerkunft: undefined, turnstileSecret: undefined });
    expect(parseEnv({ ...innen, ...formular })).not.toHaveProperty("formularHerkunft");
  });

  it("verlangt für die Formular-Herkunft eine reine Origin und ein Turnstile-Geheimnis", () => {
    const geheim = { BETRIEB_TURNSTILE_SECRET: "g" };
    expect(() => parseEnv({ ...kunde, BETRIEB_FORMULAR_HERKUNFT: "https://www.tectovia.de" })).toThrow("BETRIEB_TURNSTILE_SECRET fehlt");
    for (const falsch of ["https://www.tectovia.de/", "https://www.tectovia.de/form", "www.tectovia.de", "ftp://tectovia.de", "https://x.de?a=1"]) {
      expect(() => parseEnv({ ...kunde, ...geheim, BETRIEB_FORMULAR_HERKUNFT: falsch })).toThrow(/BETRIEB_FORMULAR_HERKUNFT ist ungültig/);
    }
    expect(parseEnv({ ...kunde, ...geheim, BETRIEB_FORMULAR_HERKUNFT: "http://localhost:4321" })).toMatchObject({ formularHerkunft: "http://localhost:4321" });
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

describe("Dateien, Kundenadresse und Mail", () => {
  it("verlangt BETRIEB_DATEIEN in beiden Teilen", () => {
    expect(() => parseEnv({ ...innen, BETRIEB_DATEIEN: undefined })).toThrow("BETRIEB_DATEIEN fehlt");
    expect(() => parseEnv({ ...kunde, BETRIEB_DATEIEN: "" })).toThrow("BETRIEB_DATEIEN fehlt");
    expect(parseEnv(innen)).toMatchObject({ dateien: "/daten", kundeUrl: "http://localhost:3101" });
  });

  it("verlangt im Innenteil BETRIEB_KUNDE_URL als http(s)-Adresse", () => {
    expect(() => parseEnv({ ...innen, BETRIEB_KUNDE_URL: undefined })).toThrow("BETRIEB_KUNDE_URL fehlt");
    expect(() => parseEnv({ ...innen, BETRIEB_KUNDE_URL: "ftp://kunde.test" })).toThrow(/BETRIEB_KUNDE_URL ist ungültig/);
  });

  it("lässt die Mail im Innenteil weg, ohne Host gibt es keinen SMTP-Zugang", () => {
    expect(parseEnv(innen)).toMatchObject({ smtp: undefined, mailAbsender: undefined, mailInhaber: undefined });
  });

  it("liest den SMTP-Zugang und die Mail-Adressen", () => {
    const e = parseEnv({
      ...innen,
      BETRIEB_SMTP_HOST: "smtp.example.org",
      BETRIEB_SMTP_PORT: "465",
      BETRIEB_SMTP_SICHERHEIT: "tls",
      BETRIEB_SMTP_BENUTZER: "info",
      BETRIEB_SMTP_PASSWORT: "geheim",
      BETRIEB_MAIL_ABSENDER: "Tectovia <info@tectovia.de>",
      BETRIEB_MAIL_INHABER: "chef@tectovia.de",
    });
    expect(e).toMatchObject({
      smtp: { host: "smtp.example.org", port: 465, sicherheit: "tls", benutzer: "info", passwort: "geheim" },
      mailAbsender: "Tectovia <info@tectovia.de>",
      mailInhaber: "chef@tectovia.de",
    });
  });

  it("verlangt mit SMTP-Host einen Absender", () => {
    expect(() => parseEnv({ ...innen, ...ABSENDER, BETRIEB_SMTP_HOST: "smtp.example.org", BETRIEB_MAIL_ABSENDER: undefined })).toThrow(
      "BETRIEB_MAIL_ABSENDER fehlt: Mit BETRIEB_SMTP_HOST braucht Betrieb einen Absender, z. B. Tectovia <info@tectovia.de>",
    );
  });

  it("nimmt tls und Port 465 als Standard, starttls mit 587", () => {
    expect(parseEnv({ ...innen, ...ABSENDER, BETRIEB_SMTP_HOST: "smtp.example.org" })).toMatchObject({ smtp: { port: 465, sicherheit: "tls" } });
    expect(parseEnv({ ...innen, ...ABSENDER, BETRIEB_SMTP_HOST: "smtp.example.org", BETRIEB_SMTP_SICHERHEIT: "starttls" })).toMatchObject({
      smtp: { port: 587 },
    });
  });

  it("lässt keine Verschlüsselung nur bei mailpit und localhost zu", () => {
    expect(() => parseEnv({ ...innen, ...ABSENDER, BETRIEB_SMTP_HOST: "smtp.example.org", BETRIEB_SMTP_SICHERHEIT: "keine" })).toThrow(
      /BETRIEB_SMTP_SICHERHEIT/,
    );
    expect(parseEnv({ ...innen, ...ABSENDER, BETRIEB_SMTP_HOST: "mailpit", BETRIEB_SMTP_PORT: "1025", BETRIEB_SMTP_SICHERHEIT: "keine" })).toMatchObject({
      smtp: { host: "mailpit", port: 1025, sicherheit: "keine" },
    });
    expect(parseEnv({ ...innen, ...ABSENDER, BETRIEB_SMTP_HOST: "localhost", BETRIEB_SMTP_SICHERHEIT: "keine" })).toMatchObject({
      smtp: { sicherheit: "keine" },
    });
  });

  it("weist ungültige Sicherheit und ungültigen Port ab", () => {
    expect(() => parseEnv({ ...innen, ...ABSENDER, BETRIEB_SMTP_HOST: "h", BETRIEB_SMTP_SICHERHEIT: "ssl" })).toThrow(/BETRIEB_SMTP_SICHERHEIT/);
    expect(() => parseEnv({ ...innen, ...ABSENDER, BETRIEB_SMTP_HOST: "h", BETRIEB_SMTP_PORT: "abc" })).toThrow(/BETRIEB_SMTP_PORT/);
    expect(() => parseEnv({ ...innen, ...ABSENDER, BETRIEB_SMTP_HOST: "h", BETRIEB_SMTP_PORT: "70000" })).toThrow(/BETRIEB_SMTP_PORT/);
  });

  it("verlangt Benutzer und Passwort nur zusammen", () => {
    expect(() => parseEnv({ ...innen, ...ABSENDER, BETRIEB_SMTP_HOST: "h", BETRIEB_SMTP_BENUTZER: "info" })).toThrow(/BETRIEB_SMTP_PASSWORT/);
  });

  it("prüft das Format von Absender und Empfänger", () => {
    expect(parseEnv({ ...innen, BETRIEB_MAIL_ABSENDER: "info@tectovia.de" })).toMatchObject({ mailAbsender: "info@tectovia.de" });
    expect(() => parseEnv({ ...innen, BETRIEB_MAIL_ABSENDER: "Tectovia info@tectovia.de" })).toThrow(/BETRIEB_MAIL_ABSENDER ist ungültig/);
    expect(() => parseEnv({ ...innen, BETRIEB_MAIL_ABSENDER: "Tectovia <info@tectovia>" })).toThrow(/BETRIEB_MAIL_ABSENDER/);
    expect(() => parseEnv({ ...innen, BETRIEB_MAIL_ABSENDER: "Evil\r\nBcc: x@y.de <a@b.de>" })).toThrow(/BETRIEB_MAIL_ABSENDER/);
    expect(() => parseEnv({ ...innen, BETRIEB_MAIL_INHABER: "keine-adresse" })).toThrow("BETRIEB_MAIL_INHABER ist ungültig: keine gültige E-Mail-Adresse");
    expect(() => parseEnv({ ...innen, BETRIEB_MAIL_INHABER: "Chef <chef@tectovia.de>" })).toThrow(/BETRIEB_MAIL_INHABER/);
  });

  it.each(["BETRIEB_SMTP_HOST", "BETRIEB_SMTP_PORT", "BETRIEB_SMTP_SICHERHEIT", "BETRIEB_SMTP_BENUTZER", "BETRIEB_SMTP_PASSWORT"])(
    "verbietet im Kundenteil %s",
    (name) => {
      expect(() => parseEnv({ ...kunde, [name]: "x" })).toThrow("Der Kundenteil darf keinen SMTP-Zugang haben");
    },
  );

  it("beendet den Start des Kundenteils mit SMTP-Host", () => {
    const beenden = vi.fn();
    const fehler = vi.spyOn(console, "error").mockImplementation(() => {});
    startPruefung({ ...kunde, BETRIEB_SMTP_HOST: "smtp.example.org" }, beenden);
    expect(beenden).toHaveBeenCalledWith(1);
    fehler.mockRestore();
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
