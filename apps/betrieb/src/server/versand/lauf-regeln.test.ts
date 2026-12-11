import { describe, expect, it } from "vitest";
import {
  bestaetigungLage,
  haengtAuftragFaellig,
  haengtBestaetigungFaellig,
  inhaberMailFaellig,
  type MailStand,
  OHNE_MAIL,
  versuchFaellig,
  versuchMerken,
  versuchVergessen,
  wiederFaellig,
} from "./lauf-regeln.ts";

const T0 = new Date("2027-01-04T08:00:00Z");
const min = (n: number) => new Date(T0.getTime() + n * 60_000);
const fehler = (erster: number, letzter: number, anzahl: number, grund: string | null = "Verbindung abgelehnt"): MailStand => ({
  ...OHNE_MAIL,
  fehlversuche: anzahl,
  ersterFehler: min(erster),
  letzterFehler: min(letzter),
  letzterGrund: grund,
});
const gesendet = (am: number): MailStand => ({ ...OHNE_MAIL, ok: true, okAm: min(am) });

describe("Regeln des Versand-Laufs", () => {
  it("wiederFaellig: ohne Fehlversuch sofort, dann 5 Minuten, ab einer Stunde nach dem ersten stündlich", () => {
    expect(wiederFaellig(OHNE_MAIL, T0)).toBe(true);
    expect(wiederFaellig(fehler(0, 0, 1), min(4))).toBe(false);
    expect(wiederFaellig(fehler(0, 0, 1), min(5))).toBe(true);
    expect(wiederFaellig(fehler(0, 61, 12), min(70))).toBe(false);
    expect(wiederFaellig(fehler(0, 61, 12), min(121))).toBe(true);
  });

  it("Mail an den Inhaber: wie wiederFaellig, angekommen nie mehr, 24 Stunden nach dem ersten Fehlschlag auch nicht", () => {
    expect(inhaberMailFaellig(OHNE_MAIL, T0)).toBe(true);
    expect(inhaberMailFaellig(gesendet(0), min(10))).toBe(false);
    expect(inhaberMailFaellig(fehler(0, 0, 1), min(5))).toBe(true);
    expect(inhaberMailFaellig(fehler(0, 1380, 20), min(1439))).toBe(false);
    expect(inhaberMailFaellig(fehler(0, 1380, 20), min(1440))).toBe(false);
    expect(inhaberMailFaellig(fehler(0, 1320, 20), min(1439))).toBe(true);
  });

  it("Bestätigung: gesendet → nur markieren; ohne Adresse wartet sie auf den Inhaber; sonst 5 Minuten Abstand", () => {
    const basis = { bestaetigung: OHNE_MAIL, hinweis: OHNE_MAIL, adresse: true };
    expect(bestaetigungLage(basis, T0)).toBe("senden");
    expect(bestaetigungLage({ ...basis, bestaetigung: gesendet(0) }, T0)).toBe("markieren");
    expect(bestaetigungLage({ ...basis, adresse: false }, T0)).toBe("ohne_adresse");
    expect(bestaetigungLage({ ...basis, bestaetigung: fehler(0, 10, 2) }, min(14))).toBe("warten");
    expect(bestaetigungLage({ ...basis, bestaetigung: fehler(0, 10, 2) }, min(15))).toBe("senden");
  });

  it("Bestätigung nach dem Hinweis „hängt“: stündlich, nach 24 Stunden eingestellt", () => {
    const basis = { bestaetigung: fehler(0, 10, 3), hinweis: gesendet(10), adresse: true };
    expect(bestaetigungLage(basis, min(30))).toBe("warten");
    expect(bestaetigungLage(basis, min(70))).toBe("senden");
    expect(bestaetigungLage({ ...basis, bestaetigung: fehler(0, 70, 4) }, min(100))).toBe("warten");
    expect(bestaetigungLage(basis, min(10 + 24 * 60))).toBe("eingestellt");
  });

  it("Hinweis „hängt“ beim Auftrag: erst nach 10 Minuten ohne Verarbeitung, einmal", () => {
    const a = { angenommenAm: T0, verarbeitetAm: null, hinweis: OHNE_MAIL };
    expect(haengtAuftragFaellig(a, min(10))).toBe(false);
    expect(haengtAuftragFaellig(a, min(11))).toBe(true);
    expect(haengtAuftragFaellig({ ...a, hinweis: gesendet(11) }, min(30))).toBe(false);
    expect(haengtAuftragFaellig({ ...a, verarbeitetAm: min(5) }, min(30))).toBe(false);
    expect(haengtAuftragFaellig({ ...a, hinweis: fehler(11, 11, 1) }, min(13))).toBe(false);
  });

  it("Hinweis „hängt“ bei der Bestätigung: nach 3 Fehlversuchen, einmal", () => {
    expect(haengtBestaetigungFaellig({ bestaetigung: fehler(0, 10, 2), hinweis: OHNE_MAIL }, min(20))).toBe(false);
    expect(haengtBestaetigungFaellig({ bestaetigung: fehler(0, 10, 3), hinweis: OHNE_MAIL }, min(10))).toBe(true);
    expect(haengtBestaetigungFaellig({ bestaetigung: fehler(0, 10, 3), hinweis: gesendet(10) }, min(20))).toBe(false);
    expect(haengtBestaetigungFaellig({ bestaetigung: gesendet(5), hinweis: OHNE_MAIL }, min(20))).toBe(false);
  });

  it("Versuche im Speicher (Haben, Auftrag): nach einem Fehlschlag 5 Minuten, ab einer Stunde stündlich; Erfolg vergisst", () => {
    const id = crypto.randomUUID();
    expect(versuchFaellig("haben", id, T0)).toBe(true);
    versuchMerken("haben", id, T0);
    expect(versuchFaellig("haben", id, min(4))).toBe(false);
    expect(versuchFaellig("auftrag", id, min(4))).toBe(true);
    expect(versuchFaellig("haben", id, min(5))).toBe(true);
    versuchMerken("haben", id, min(65));
    expect(versuchFaellig("haben", id, min(100))).toBe(false);
    expect(versuchFaellig("haben", id, min(125))).toBe(true);
    versuchVergessen("haben", id);
    expect(versuchFaellig("haben", id, min(66))).toBe(true);
  });
});
