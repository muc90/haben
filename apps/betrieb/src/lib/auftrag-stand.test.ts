import { describe, expect, it } from "vitest";
import { type AuftragLage, auftragStatus, neueVorschlaegeMoeglich, stornoFolge, stornoVorwahl } from "./auftrag-stand.ts";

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

describe("auftragStatus", () => {
  it("Widerruf offen: „Widerrufen, noch nicht storniert“, dringend; vorgewählt ist der Widerruf", () => {
    const l = lage({ meldungen: [offen("termin_passt_nicht"), offen("widerruf")] });
    expect(auftragStatus(l)).toEqual({ wort: "Widerrufen, noch nicht storniert", ton: "danger", stufe: "urgent" });
    expect(stornoVorwahl(l)).toBe("widerruf");
    expect(neueVorschlaegeMoeglich(l)).toBe(false);
  });

  it("Termin passt nicht: der Inhaber ist dran, neue Vorschläge gehen", () => {
    const l = lage({ meldungen: [offen("termin_passt_nicht")] });
    expect(auftragStatus(l)).toEqual({ wort: "Termin passt nicht", ton: "warn", stufe: "notice" });
    expect(neueVorschlaegeMoeglich(l)).toBe(true);
    expect(stornoVorwahl(l)).toBe("absage_kunde");
  });

  it("keiner der neuen passt, ausgefallen, Vorschläge offen, gewählt, ohne Termin", () => {
    expect(auftragStatus(lage({ termin: null, vorschlaege: [MO], meldungen: [offen("neue_termine")] })).wort).toBe("Keiner der Termine passt");
    expect(auftragStatus(lage({ termin: null, ausgefallenAm: "2027-01-08" }))).toEqual({ wort: "Termin ausgefallen", ton: "warn", stufe: "notice" });
    expect(auftragStatus(lage({ termin: null, status: "offen", vorschlaege: [MO] }))).toEqual({ wort: "Vorschläge verschickt", ton: "info" });
    expect(auftragStatus(lage({ termin: null, status: "offen", gewaehlt: MO }))).toEqual({ wort: "Termin gewählt", ton: "info" });
    expect(auftragStatus(lage({ termin: null, status: "offen" }))).toEqual({ wort: "Noch einzuplanen", ton: "neutral" });
    expect(auftragStatus(lage())).toEqual({ wort: "Eingeplant", ton: "ok" });
  });

  it("erledigte Meldungen zählen nicht", () => {
    const l = lage({ meldungen: [{ art: "widerruf", bearbeitetAm: "2027-01-05T10:00:00Z" }] });
    expect(auftragStatus(l).wort).toBe("Eingeplant");
    expect(neueVorschlaegeMoeglich(l)).toBe(false);
  });

  it("storniert und erledigt: Geschichte, keine Aktion", () => {
    const s = lage({ status: "storniert", storniertAm: "2027-01-05T10:00:00Z", termin: null });
    expect(auftragStatus(s)).toEqual({ wort: "Storniert", ton: "danger" });
    expect(neueVorschlaegeMoeglich(s)).toBe(false);
    expect(auftragStatus(lage({ status: "erledigt" }))).toEqual({ wort: "Erledigt", ton: "ok" });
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
