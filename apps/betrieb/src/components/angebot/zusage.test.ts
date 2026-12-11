import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { VersandSeite } from "../../server/versand/seite.ts";
import type { AnnahmeAnzeige } from "../../server/versand/seite-annahme.ts";
import { AnnahmeKarte } from "./AnnahmeKarte.tsx";
import { TerminFeld, ZusageInhalt, zusageTermine } from "./ZusageDialog.tsx";

/** Das Feld mit einem Block vor der Frist, wie nach dem Wechsel von „Firmenkunde“ zu „Privatkunde“ */
const TerminFeldTest = ({ s }: { s: VersandSeite }) =>
  createElement(TerminFeld, {
    s,
    art: "privat",
    termin: "2027-01-05-vormittag",
    gewaehlt: { datum: "2027-01-05", block: "vormittag" },
    busy: false,
    onWahl: () => {},
  });

// Die Server Functions brauchen die Umgebung des Servers; gerendert wird hier nur
vi.mock("../../server/functions/versand.ts", () => ({}));

const ZEITEN = { vormittagAb: 480, nachmittagAb: 780, blockMinuten: 240 };

const seite = (teil: Partial<VersandSeite> = {}, zusage: Partial<VersandSeite["zusage"]> = {}) =>
  ({
    angebotId: "a1",
    kundenart: "privat",
    heute: "2027-01-04",
    fruehester: "2027-01-19",
    gueltigBis: "2027-02-01",
    abgelaufen: false,
    ...teil,
    zusage: {
      name: "Maria Huber",
      optionen: [{ nr: 3, text: "Dachrinne leeren", bruttoCent: 2800 }],
      termine: [
        { datum: "2027-01-05", block: "vormittag" },
        { datum: "2027-01-19", block: "nachmittag" },
      ],
      an: "maria@example.org",
      zeiten: ZEITEN,
      ...zusage,
    },
  }) as VersandSeite;

const dialog = (s: VersandSeite) => renderToStaticMarkup(createElement(ZusageInhalt, { s, onClose: () => {}, onFertig: async () => {} }));

describe("Dialog „Kunde hat zugesagt“", () => {
  it("Weg, Kundenart, Optionen mit Preis, Termin oder später, was der Kunde bekommt; „Zusage eintragen“ als letzter Knopf", () => {
    const h = dialog(seite());
    expect(h).toContain("Wie hat der Kunde zugesagt?");
    expect(h).toMatch(/aria-pressed="true"[^>]*>Telefon</);
    expect(h).toMatch(/aria-pressed="true"[^>]*>Privatkunde</);
    expect(h).toMatch(/Dachrinne leeren \(\+ 28,00\s€\)/);
    expect(h).toContain(">Termin später festlegen</option>");
    expect(h).toContain("Privatkunde: frühestens am 19.01.");
    expect(h).toContain("bekommt eine Bestätigung per E-Mail an maria@example.org mit Angebot, Nachweis, Widerrufsbelehrung");
    expect(h).toMatch(/Abbrechen<\/button><button type="submit" class="btn btn-primary"[^>]*>Zusage eintragen<\/button><\/div>/);
  });

  it("Privatkunde: nur Blöcke ab dem ersten Tag nach der Frist; Firmenkunde: alle, auch morgen", () => {
    const h = dialog(seite());
    expect(h).toContain(">Di 19.01., 13–17 Uhr</option>");
    expect(h).not.toContain("Di 05.01.");
    expect(zusageTermine(seite(), "firma")).toHaveLength(2);
    expect(dialog(seite({ kundenart: "firma" }))).toContain(">Di 05.01., 8–12 Uhr</option>");
  });

  it("ein Block in der Frist bleibt nach dem Wechsel zu „Privatkunde“ gewählt, mit der Meldung samt Tag", () => {
    const h = renderToStaticMarkup(createElement(TerminFeldTest, { s: seite() }));
    expect(h).toContain(">Di 05.01., 8–12 Uhr</option>");
    expect(h).toContain("Vor dem 19.01.2027 geht es nur, wenn der Kunde den früheren Beginn verlangt.");
    expect(h).toMatch(/aria-invalid="true"/);
  });

  it("ohne Adresse: Hinweis aufs Drucken und Übergeben", () => {
    expect(dialog(seite({}, { an: null }))).toContain("Maria Huber hat keine E-Mail-Adresse. Nach dem Eintragen druckst du die Bestätigung aus");
  });

  it("abgelaufen: der Tag, der Ausweg „Neues Angebot daraus“ und „Trotzdem zum alten Preis annehmen“", () => {
    const h = dialog(seite({ abgelaufen: true }));
    expect(h).toContain("Das Angebot ist seit dem 02.02.2027 abgelaufen.");
    expect(h).toContain("„Neues Angebot daraus“");
    expect(h).toMatch(/btn-primary[^>]*>Trotzdem zum alten Preis annehmen<\/button>/);
  });
});

const annahme = (teil: Partial<AnnahmeAnzeige> = {}, b: Partial<AnnahmeAnzeige["bestaetigung"]> = {}): AnnahmeAnzeige => ({
  id: "n1",
  name: "Maria Huber",
  weg: "telefon",
  angenommenAm: new Date("2027-01-04T09:00:00Z"),
  termin: { datum: "2027-01-19", block: "vormittag" },
  verarbeitet: true,
  habenGemeldet: true,
  ...teil,
  bestaetigung: { stand: "zugestellt", am: new Date("2027-01-04T09:01:00Z"), an: "maria@example.org", fehler: null, ...b },
});
const karte = (a: AnnahmeAnzeige) => renderToStaticMarkup(createElement(AnnahmeKarte, { a, zeiten: ZEITEN, onGeaendert: async () => {}, frisch: null }));

describe("Karte „Annahme“", () => {
  it("wer, wann, Weg, Termin, Haben informiert, Bestätigung verschickt, Nachweis; keine Knöpfe", () => {
    const h = karte(annahme());
    expect(h).toContain("Maria Huber");
    expect(h).toContain("am Telefon");
    expect(h).toContain("Di 19.01., 8–12 Uhr · auf der Plantafel");
    expect(h).toContain("Haben informiert");
    expect(h).toContain("verschickt am 04.01.2027, 10:01 an maria@example.org");
    expect(h).toContain('href="/dateien/annahme/n1/nachweis"');
    expect(h).not.toMatch(/<button/);
  });

  it("ohne Termin „Termin folgt“, Haben noch nicht informiert", () => {
    const h = karte(annahme({ termin: null, habenGemeldet: false }));
    expect(h).toContain("Termin folgt");
    expect(h).toContain("Haben noch nicht informiert");
  });

  it("ohne Adresse: „Bestätigung noch nicht zugestellt“, drucken und „Übergeben“ als Hauptaktion, kein erneutes Senden", () => {
    const h = karte(annahme({}, { stand: "ohne_adresse", am: null, an: null }));
    expect(h).toContain("Bestätigung noch nicht zugestellt");
    expect(h).toMatch(/<a class="btn" href="\/dateien\/annahme\/n1\/nachweis"[^>]*>Bestätigung drucken<\/a>/);
    expect(h).toMatch(/btn btn-primary[^>]*>Übergeben<\/button>/);
    expect(h).not.toContain("erneut senden");
  });

  it("vom Lauf aufgegeben: drucken, „Übergeben“ und „Bestätigung erneut senden“ als Hauptaktion, mit dem letzten Grund", () => {
    const h = karte(annahme({ weg: "online" }, { stand: "aufgegeben", am: null, an: "maria@example.org", fehler: "Mailbox voll" }));
    expect(h).toContain("Zuletzt: Mailbox voll.");
    expect(h).toMatch(/class="btn"[^>]*>Übergeben<\/button><button[^>]*btn-primary[^>]*>Bestätigung erneut senden<\/button>/);
    expect(h.match(/btn-primary/g)).toHaveLength(1);
  });

  it("übergeben: „übergeben am …“", () => {
    expect(karte(annahme({}, { an: null }))).toContain("übergeben am 04.01.2027, 10:01");
  });
});
