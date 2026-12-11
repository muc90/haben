import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { plusTage } from "../../lib/plan/datum.ts";
import type { VersandSeite } from "../../server/versand/seite.ts";
import type { AnnahmeAnzeige } from "../../server/versand/seite-annahme.ts";
import { AnnahmeKarte } from "./AnnahmeKarte.tsx";
import { TerminFeld, wegFehlt, ZusageInhalt, zusageTermine } from "./ZusageDialog.tsx";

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
    rechtstexteGeprueft: true,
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
    // Kein Weg vorgewählt: der Inhaber sagt, wie es war
    expect(h).not.toMatch(/aria-pressed="true"[^>]*>(Telefon|E-Mail|Persönlich)</);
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

  it("Termin: nur die nächsten 4 Wochen, darunter „Weitere Wochen“", () => {
    const termine = Array.from({ length: 40 }, (_, i) => ({ datum: plusTage("2027-01-05", i), block: "vormittag" as const }));
    const h = dialog(seite({ kundenart: "firma" }, { termine }));
    expect(h).toContain(">Di 05.01., 8–12 Uhr</option>");
    expect(h).toContain(">So 31.01., 8–12 Uhr</option>");
    expect(h).not.toContain("Mo 01.02.");
    expect(h).toMatch(/<button type="button" class="btn btn-sm zs-mehr"[^>]*>Weitere Wochen<\/button>/);
  });

  it("ohne gewählten Weg nennt der Dialog, was fehlt", () => {
    expect(wegFehlt(null)).toBe("Wähle, wie der Kunde zugesagt hat.");
    expect(wegFehlt("telefon")).toBeNull();
  });

  it("Rechtstexte nicht geprüft: derselbe Hinweis wie vor dem Senden, Eintragen bleibt möglich", () => {
    const h = dialog(seite({ rechtstexteGeprueft: false }));
    expect(h).toContain("Die Rechtstexte sind noch nicht geprüft; dein Kunde sieht Platzhalter.");
    expect(h).toMatch(/btn-primary[^>]*>Zusage eintragen<\/button>/);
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
  haengt: null,
  optionen: [],
  summeCent: 34900,
  habenGemeldet: true,
  gewaehlt: { datum: "2027-01-19", block: "vormittag" },
  belegt: false,
  nachAblauf: false,
  ...teil,
  bestaetigung: { stand: "zugestellt", am: new Date("2027-01-04T09:01:00Z"), an: "maria@example.org", fehler: null, ...b },
});
const knoepfe = (html: string) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1]?.replace(/<[^>]+>/g, ""));
const karte = (a: AnnahmeAnzeige, frisch: { auftragId: string | null; bestaetigung: "verschickt" | "offen"; belegt: boolean } | null = null) =>
  renderToStaticMarkup(createElement(AnnahmeKarte, { a, angebotId: "a1", zeiten: ZEITEN, onGeaendert: async () => {}, frisch }));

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

  it("Bestätigung entfallen (Auftrag storniert, bevor sie hinausging): kein „übergeben am“, keine Knöpfe", () => {
    const h = karte(annahme({}, { stand: "entfallen", am: null, an: null }));
    expect(h).toContain("Nicht verschickt, der Auftrag wurde storniert.");
    expect(h).not.toContain("übergeben am");
    expect(h).not.toContain("Bestätigung noch nicht zugestellt");
    expect(h).not.toMatch(/<button/);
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

  it("gewählter Termin war belegt: das steht beim Termin, gleich welcher Weg", () => {
    const h = karte(annahme({ weg: "online", termin: null, belegt: true }));
    expect(h).toContain("Gewählter Termin war belegt (Di 19.01., 8–12 Uhr)");
  });

  it("nach Ablauf zum alten Preis angenommen: steht bei „Angenommen“", () => {
    expect(karte(annahme({ nachAblauf: true }))).toContain("nach Ablauf angenommen");
  });

  it("gerade eingetragen: Satz je nach Ergebnis (belegt, Auftrag folgt)", () => {
    const belegt = karte(annahme({ termin: null, belegt: true }), { auftragId: "x", bestaetigung: "verschickt", belegt: true });
    expect(belegt).toContain(
      "Der Auftrag ist angelegt, aber der Termin Di 19.01., 8–12 Uhr war inzwischen belegt. Schicke neue Terminvorschläge oder plane ihn auf der Plantafel ein.",
    );
    const folgt = karte(annahme({ verarbeitet: false }), { auftragId: null, bestaetigung: "offen", belegt: false });
    expect(folgt).toContain("Die Zusage ist eingetragen; der Auftrag wird gleich angelegt.");
  });

  it("Auftrag nach zwei Minuten nicht angelegt: klarer Satz mit Grund, „Jetzt noch einmal versuchen“ als einzige Hauptaktion", () => {
    const h = karte(
      annahme(
        { weg: "online", verarbeitet: false, haengt: { grund: "In der Kalkulation fehlt die Arbeitszeit; ohne sie legt Betrieb keinen Auftrag an." } },
        { stand: "unterwegs", am: null, an: null },
      ),
    );
    expect(h).toContain("Der Auftrag konnte noch nicht angelegt werden. In der Kalkulation fehlt die Arbeitszeit; ohne sie legt Betrieb keinen Auftrag an.");
    expect(knoepfe(h)).toEqual(["Jetzt noch einmal versuchen"]);
    expect(h).toMatch(/btn btn-primary[^>]*>Jetzt noch einmal versuchen<\/button>/);
    expect(h).not.toContain("folgt, sobald der Auftrag angelegt ist");
    const ohneGrund = karte(annahme({ verarbeitet: false, haengt: { grund: null } }, { stand: "unterwegs", am: null, an: null }));
    expect(ohneGrund).toContain("Der Auftrag konnte noch nicht angelegt werden. Betrieb versucht es weiter.");
    const eben = karte(annahme({ verarbeitet: false, haengt: null }, { stand: "unterwegs", am: null, an: null }));
    expect(eben).toContain("folgt, sobald der Auftrag angelegt ist");
    expect(knoepfe(eben)).toEqual([]);
  });

  it("gewählte Optionen: je eine Zeile „Dazu gewählt“, die Summe inkl. gewählter Optionen", () => {
    const h = karte(annahme({ summeCent: 10240, optionen: [{ nr: 3, text: "Dachrinne leeren", bruttoCent: 3750 }] }));
    expect(h).toContain("Dazu gewählt: Dachrinne leeren (+ 37,50 €)");
    expect(h).toContain("102,40 € inkl. gewählter Optionen");
    expect(karte(annahme())).not.toContain("Dazu gewählt");
  });

  it("übergeben: „übergeben am …“", () => {
    expect(karte(annahme({}, { an: null }))).toContain("übergeben am 04.01.2027, 10:01");
  });
});
