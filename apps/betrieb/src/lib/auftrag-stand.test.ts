import { describe, expect, it } from "vitest";
import { type AuftragLage, kartenStatus, neueVorschlaegeMoeglich, stornoFolge, stornoVorwahl } from "./auftrag-stand.ts";

const MO = { datum: "2027-01-11", block: "vormittag" as const };
const lage = (teil: Partial<AuftragLage> = {}): AuftragLage => ({
  status: "eingeplant",
  storniertAm: null,
  termin: MO,
  ausgefallenAm: null,
  gewaehlt: null,
  vorschlaege: [],
  meldungen: [],
  ...teil,
});
const offen = (art: AuftragLage["meldungen"][number]["art"]) => ({ art, bearbeitetAm: null });

describe("Regeln der Karte „Auftrag“", () => {
  it("Statuswort: das des Eingangs; ein erledigter Auftrag (dort ohne Wort) heißt „Erledigt“", () => {
    expect(kartenStatus({ kennung: "termin_belegt", status: { wort: "Termin belegt", ton: "warn", stufe: "notice" } })).toEqual({
      wort: "Termin belegt",
      ton: "warn",
      stufe: "notice",
    });
    expect(kartenStatus({ kennung: "auftrag_erledigt", status: { wort: "", ton: "neutral" } })).toEqual({ wort: "Erledigt", ton: "ok" });
  });

  it("Widerruf offen: vorgewählt ist der Widerruf, keine neuen Vorschläge", () => {
    const l = lage({ meldungen: [offen("termin_passt_nicht"), offen("widerruf")] });
    expect(stornoVorwahl(l)).toBe("widerruf");
    expect(neueVorschlaegeMoeglich(l)).toBe(false);
  });

  it("Termin passt nicht: der Inhaber ist dran, neue Vorschläge gehen", () => {
    const l = lage({ meldungen: [offen("termin_passt_nicht")] });
    expect(neueVorschlaegeMoeglich(l)).toBe(true);
    expect(stornoVorwahl(l)).toBe("absage_kunde");
  });

  it("erledigte Meldungen zählen nicht", () => {
    const l = lage({ meldungen: [{ art: "widerruf", bearbeitetAm: "2027-01-05T10:00:00Z" }] });
    expect(neueVorschlaegeMoeglich(l)).toBe(false);
  });

  it("storniert und erledigt: Geschichte, keine Aktion", () => {
    const s = lage({ status: "storniert", storniertAm: "2027-01-05T10:00:00Z", termin: null });
    expect(neueVorschlaegeMoeglich(s)).toBe(false);
    expect(neueVorschlaegeMoeglich(lage({ status: "erledigt", termin: null }))).toBe(false);
  });

  it("neue Vorschläge ohne Termin immer, mit Termin nur auf Wunsch des Kunden oder nach einem Ausfall", () => {
    expect(neueVorschlaegeMoeglich(lage({ termin: null, status: "offen" }))).toBe(true);
    expect(neueVorschlaegeMoeglich(lage())).toBe(false);
    expect(neueVorschlaegeMoeglich(lage({ ausgefallenAm: "2027-01-08" }))).toBe(true);
    expect(neueVorschlaegeMoeglich(lage({ meldungen: [offen("neue_termine")] }))).toBe(true);
  });
});

describe("stornoFolge", () => {
  const termin = "Mo 11.01., 8–12 Uhr";
  it("je Grund ein Satz zur Mail, dazu Termin und Haben", () => {
    expect(stornoFolge("widerruf", { name: "Maria Huber", termin, mail: true })).toBe(
      "Der Termin am Mo 11.01., 8–12 Uhr wird frei. Maria Huber bekommt per E-Mail die Nachricht, dass der Widerruf bearbeitet ist. In Haben wird das Angebot als abgelehnt markiert.",
    );
    expect(stornoFolge("absage_kunde", { name: "Maria Huber", termin, mail: true })).toContain("bekommt eine Bestätigung der Absage per E-Mail.");
    expect(stornoFolge("absage_inhaber", { name: "Maria Huber", termin, mail: true })).toContain("bekommt eine E-Mail, dass du den Auftrag absagst.");
  });

  it("ohne Termin und ohne Adresse: was stattdessen geschieht", () => {
    expect(stornoFolge("absage_kunde", { name: "Maria Huber", termin: null, mail: false })).toBe(
      "Auf der Plantafel steht kein Termin. Maria Huber hat keine E-Mail-Adresse. Sag dem Kunden selbst Bescheid. In Haben wird das Angebot als abgelehnt markiert.",
    );
  });
});
