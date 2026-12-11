import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  type AngebotSeitenStand,
  type AnnahmeKunde,
  type AuftragKunde,
  auftragNeu,
  FRUEHER_BEGINNEN_KNOPF,
  SOFORT_TEXT,
  type Termin,
} from "../../lib/annahme.ts";
import { eingabeQuelle, gesperrtErklaeren } from "../../lib/annahme-wahl.ts";
import { AnnahmeSeite } from "./AnnahmeSeite.tsx";
import { AuftragSeite } from "./AuftragSeite.tsx";
import { Auskunft } from "./Auskunft.tsx";
import { Rechtstexte } from "./Rechtstexte.tsx";
import { Termine } from "./Termine.tsx";

const TOKEN = "t".repeat(43);
const FRUEH: Termin = { datum: "2027-01-12", block: "vormittag" };
const SPAET: Termin = { datum: "2027-01-25", block: "nachmittag" };
const ZEITEN = { vormittagAb: 480, nachmittagAb: 780, blockMinuten: 240 };

const stand = (o: Partial<AngebotSeitenStand> = {}): AngebotSeitenStand => ({
  stand: "offen",
  art: "privat",
  inhalt: {
    nummer: "AN-2027-0001",
    name: "Maria Huber",
    anrede: "Guten Tag Maria Huber",
    einsatzort: "Seestraße 12, 82319 Starnberg",
    zeilen: [
      { nr: 1, text: "Fensterreinigung", detail: "12 Fenster", bruttoCent: 25000, optional: false, arbeitskosten: true, ustBp: 1900 },
      { nr: 2, text: "Anfahrt", detail: null, bruttoCent: 7100, optional: false, arbeitskosten: true, ustBp: 1900 },
      { nr: 3, text: "Dachrinne leeren", detail: "ca. 6 m", bruttoCent: 2800, optional: true, arbeitskosten: false, ustBp: 1900 },
    ],
    summeCent: 32100,
    rechtstexte: { agb: "AGB <script>alert(1)</script>", widerruf: "Widerrufstext", datenschutz: "Datenschutztext", geprueft: false },
    zeiten: ZEITEN,
  },
  gueltigBis: "2027-02-01",
  termineSpaeter: false,
  termine: [FRUEH, SPAET],
  annahme: null,
  auftrag: null,
  heute: "2027-01-04",
  fruehester: "2027-01-19",
  anlage: true,
  nachweis: false,
  telefon: "08151 123456",
  ...o,
});
const seite = (s: AngebotSeitenStand) => renderToStaticMarkup(createElement(AnnahmeSeite, { token: TOKEN, stand: s }));
const termine = (sofort: boolean) =>
  renderToStaticMarkup(
    createElement(Termine, {
      termine: [FRUEH, SPAET],
      zeiten: ZEITEN,
      art: "privat",
      sofort,
      fruehester: "2027-01-19",
      gewaehlt: null,
      onWahl: () => {},
      onGesperrt: () => {},
    }),
  );
/** Das <label> eines Termins im Markup */
const chip = (html: string, text: string) => html.match(new RegExp(`<label[^>]*>(?:(?!</label>).)*${text}(?:(?!</label>).)*</label>`))?.[0] ?? "";

describe("Annahmeseite", () => {
  it("Privatkunde: Haken „Sofort beginnen“ mit dem Datum vom Server und Knopf „Zahlungspflichtig beauftragen“", () => {
    const html = seite(stand());
    expect(html).toContain("Sie haben 14 Tage Widerrufsrecht. Termine vor dem 19.01. gehen nur, wenn Sie „Sofort beginnen“ ankreuzen.");
    expect(html).toMatch(/<input type="checkbox"[^>]*>(<span>)?<b>Sofort beginnen, auch vor dem 19\.01\.<\/b>/);
    expect(html).toContain("Ich verlange ausdrücklich, dass die Arbeiten vor Ablauf der Widerrufsfrist beginnen.");
    expect(html).toContain("Zahlungspflichtig beauftragen");
    expect(html).not.toContain("Verbindlich annehmen");
    expect(html).toContain("Widerrufsbelehrung");
  });

  it("Firmenkunde: kein Haken, kein Widerruf, Knopf „Verbindlich annehmen“", () => {
    const html = seite(stand({ art: "firma" }));
    expect(html).not.toContain("Sofort beginnen");
    expect(html).not.toContain("Widerruf");
    expect(html).toContain("Verbindlich annehmen");
    expect(html).not.toContain("Zahlungspflichtig beauftragen");
  });

  it("der Preis steht direkt über dem Knopf, mit Umsatzsteuer; der Knopf ist aktiv", () => {
    const html = seite(stand());
    expect(html).toMatch(/<div class="preis"><span>Festpreis inkl\. 19 % USt<\/span><b>321,00 €<\/b><\/div><button type="button" class="btn btn-breit"/);
    expect(html).not.toMatch(/<button[^>]*disabled[^>]*>Zahlungspflichtig/);
    expect(html).toContain("Im Betrag enthalten: 51,25 € Umsatzsteuer.");
  });

  it("optionale Positionen zum Ankreuzen im Blatt und in der Handy-Liste; Name vorbelegt", () => {
    const html = seite(stand());
    expect(html.match(/<input type="checkbox"[^>]*\/?>(<span>)?Dachrinne leeren/g)).toHaveLength(2);
    expect(html).toMatch(/<label class="feld-klein" for="[^"]+">Vor- und Nachname<\/label><input type="text" id="[^"]+"[^>]*value="Maria Huber"/);
    expect(html).toContain('href="/api/kunde/angebot/tttt');
    expect(html).toContain("Aufstellung der Mengen");
  });

  it("zeigt Blöcke als Zeitspanne und die Telefonnummer als Link", () => {
    const html = seite(stand());
    expect(html).toContain("13–17 Uhr");
    expect(html).toContain('href="tel:08151123456"');
    expect(seite(stand({ telefon: null }))).toContain("antworten Sie einfach auf meine E-Mail");
  });

  it("alle Termine vergeben (ohne „Termine später“): Hinweis statt Annehmen", () => {
    const html = seite(stand({ termine: [] }));
    expect(html).toContain("Die vorgeschlagenen Termine sind inzwischen alle vergeben.");
    expect(html).toContain("Bitte rufen Sie mich an");
    expect(html).not.toContain("Zahlungspflichtig beauftragen");
  });

  it("Termine erst nach der Annahme: annehmen ohne Termin", () => {
    const html = seite(stand({ termine: [], termineSpaeter: true }));
    expect(html).toContain("Zahlungspflichtig beauftragen");
    expect(html).toContain("Mit „Sofort beginnen“ dürfen die Termine auch vor dem 19.01. liegen.");
  });

  it("der Betrieb spricht als „ich“: „Wann soll ich kommen?“", () => {
    expect(seite(stand())).toContain("Wann soll ich kommen?");
    expect(seite(stand())).not.toContain("Wann sollen wir kommen?");
  });

  it("spricht den Kunden mit Sie an", () => {
    expect(seite(stand())).not.toMatch(/\b(du|dich|dir|dein\w*)\b/i);
  });
});

describe("Termine", () => {
  it("gesperrter Termin bleibt erreichbar: aria-disabled und der Grund; mit Haken frei", () => {
    const ohne = termine(false);
    expect(chip(ohne, "12.01.")).toContain('aria-disabled="true"');
    expect(chip(ohne, "12.01.")).toContain("nur mit „Sofort beginnen“");
    expect(chip(ohne, "12.01.")).toContain("gesperrt");
    expect(chip(ohne, "12.01.")).not.toContain('disabled=""');
    expect(chip(ohne, "25.01.")).not.toContain('aria-disabled="true"');
    const mit = termine(true);
    expect(mit).not.toContain('aria-disabled="true"');
    expect(mit).not.toContain("nur mit „Sofort beginnen“");
  });
});

describe("Rechtstexte", () => {
  const html = (geprueft: boolean, art: "privat" | "firma" = "privat") =>
    renderToStaticMarkup(createElement(Rechtstexte, { texte: { agb: "AGB <b>fett</b>", widerruf: "W", datenschutz: "D", geprueft }, art }));

  it("tragen „Entwurf, noch nicht rechtlich geprüft“, solange sie nicht geprüft sind", () => {
    expect(html(false).match(/Entwurf, noch nicht rechtlich geprüft/g)).toHaveLength(3);
    expect(html(true)).not.toContain("Entwurf");
  });

  it("Text nur als Text, „Schließen“ in jedem Fenster; Firmenkunden ohne Widerrufsbelehrung", () => {
    expect(html(true)).toContain("AGB &lt;b&gt;fett&lt;/b&gt;");
    expect(html(true).match(/>Schließen</g)?.length).toBeGreaterThanOrEqual(3);
    expect(html(true, "firma")).not.toContain("Widerrufsbelehrung");
  });
});

describe("Ihr Auftrag", () => {
  const annahme: AnnahmeKunde = {
    name: "Maria Huber",
    angenommenAm: "2027-01-04T10:00:00Z",
    weg: "online",
    sofortBeginnen: false,
    termin: SPAET,
    optionen: [3],
  };
  const NEU: Termin = { datum: "2027-01-27", block: "vormittag" };
  type Wie = { a?: Partial<AnnahmeKunde>; auftrag?: Partial<AuftragKunde>; art?: "privat" | "firma"; heute?: string; geprueft?: boolean };
  const auftrag = (o: Wie = {}) => {
    const a = { ...annahme, ...o.a };
    const s = stand({ stand: "angenommen", art: o.art ?? "privat", annahme: a, heute: o.heute ?? "2027-01-05" });
    const rechtstexte = { ...s.inhalt.rechtstexte, geprueft: o.geprueft ?? false };
    const geplant = { terminStand: a.termin ? ("geplant" as const) : ("offen" as const), geplant: a.termin };
    const zustand = { ...auftragNeu(o.art ?? "privat", a.angenommenAm), ...geplant, ...o.auftrag };
    return renderToStaticMarkup(createElement(AuftragSeite, { token: TOKEN, stand: { ...s, inhalt: { ...s.inhalt, rechtstexte }, auftrag: zustand } }));
  };
  const leiserKnopf = (text: string) => new RegExp(`<button type="button" class="btn btn-leise btn-klein"[^>]*>${text}</button>`);

  it("bestätigt, zeigt den Termin groß mit der Zeitspanne und den Ort, verlinkt die PDFs", () => {
    const html = auftrag();
    expect(html).toContain("Ihr Auftrag");
    expect(html).toContain("Vielen Dank, Maria Huber. Sie haben das Angebot AN-2027-0001 am 4. Januar 2027 angenommen.");
    expect(html).toContain("Montag, 25. Januar, nachmittags");
    expect(html).toContain("Wir sind zwischen 13 und 17 Uhr bei Ihnen · Seestraße 12, 82319 Starnberg");
    expect(html).not.toMatch(/Dauer|Stunden/);
    expect(html).toContain("349,00 €");
    expect(html).toContain(`href="/api/kunde/angebot/${TOKEN}/pdf"`);
  });

  it("„Termin passt nicht“ ist ein leiser Textlink, kein Knopf", () => {
    expect(auftrag()).toMatch(
      /Kommt Ihnen später etwas dazwischen\? <button type="button" class="textlink"[^>]*>Bescheid geben, dass der Termin nicht passt<\/button>/,
    );
  });

  it("Zusage am Telefon: „telefonisch angenommen“", () => {
    expect(auftrag({ a: { weg: "telefon" } })).toContain("am 4. Januar 2027 telefonisch angenommen.");
  });

  it("verspricht bei einer Terminänderung keine E-Mail: Die Seite weiß nicht, ob der Kunde eine Adresse hat (Zusage am Telefon)", () => {
    for (const weg of ["online", "telefon"] as const) {
      const html = auftrag({ a: { weg } });
      expect(html).toContain("Ändert sich der Termin, sage ich Ihnen Bescheid.");
      expect(html).not.toContain("bekommen Sie von mir eine E-Mail");
    }
  });

  it("ohne Termin: „Termin folgt“, kein „passt nicht“", () => {
    const html = auftrag({ a: { termin: null } });
    expect(html).toContain("Termin folgt");
    expect(html).not.toContain("Bescheid geben, dass der Termin nicht passt");
  });

  it("Widerruf nur für Privatkunden innerhalb der Frist, mit Frist und Entwurfsmarke, solange nicht geprüft", () => {
    const html = auftrag();
    expect(html).toContain("Sie können diesen Vertrag bis zum 18. Januar 2027 ohne Angabe von Gründen widerrufen.");
    expect(html).toMatch(leiserKnopf("Vertrag widerrufen"));
    expect(html).toContain("Entwurf, noch nicht rechtlich geprüft");
    expect(html).toContain("Widerrufstext");
    expect(auftrag({ geprueft: true })).not.toContain("Entwurf, noch nicht rechtlich geprüft");
    expect(auftrag({ heute: "2027-01-18" })).toMatch(leiserKnopf("Vertrag widerrufen"));
    // Nach dem letzten Tag bleibt der Weg offen, nur leiser und mit dem Datum
    const spaet = auftrag({ heute: "2027-01-19" });
    expect(spaet).not.toMatch(leiserKnopf("Vertrag widerrufen"));
    expect(spaet).toContain("Die Frist von 14 Tagen endete am 18. Januar 2027.");
    expect(spaet).toMatch(/<button type="button" class="textlink"[^>]*>Trotzdem Widerruf erklären<\/button>/);
    expect(spaet).toContain("Hiermit widerrufe ich");
    const firma = auftrag({ art: "firma", a: { sofortBeginnen: null } });
    expect(firma).not.toMatch(/widerruf/i);
  });

  it("„früher beginnen“ nur für Privatkunden ohne „Sofort beginnen“, mit dem ersten Tag nach der Frist", () => {
    const html = auftrag();
    expect(html).toContain("Wegen Ihres Widerrufsrechts beginne ich frühestens am 19. Januar 2027.");
    expect(html).toContain("Wenn Sie es wünschen, komme ich auch davor.");
    expect(html).toMatch(leiserKnopf(FRUEHER_BEGINNEN_KNOPF));
    expect(html).toContain(SOFORT_TEXT);
    expect(auftrag({ a: { sofortBeginnen: true } })).not.toContain(FRUEHER_BEGINNEN_KNOPF);
    expect(auftrag({ art: "firma", a: { sofortBeginnen: null } })).not.toContain(FRUEHER_BEGINNEN_KNOPF);
    expect(auftrag({ heute: "2027-01-19" })).not.toContain(FRUEHER_BEGINNEN_KNOPF);
    const verlangt = auftrag({ auftrag: { frueherVerlangt: "2027-01-05T18:04:00Z" } });
    expect(verlangt).not.toMatch(leiserKnopf(FRUEHER_BEGINNEN_KNOPF));
    expect(verlangt).toContain("Ihre Bitte, früher zu beginnen, ist am 5. Januar 2027 um 19:04 Uhr eingegangen.");
  });

  it("nach „Termin passt nicht“: „Ich melde mich bei Ihnen“ statt des Links (einheitlich „ich“)", () => {
    const html = auftrag({ auftrag: { terminPasstNicht: "2027-01-05T18:04:00Z" } });
    expect(html).toContain("Sie haben mir am ");
    expect(html).toContain("Ich melde mich bei Ihnen.");
    expect(html).not.toContain("Wir melden uns");
    expect(html).not.toContain(">Bescheid geben, dass der Termin nicht passt<");
  });

  it("nach dem Widerruf: „Ihr Widerruf ist eingegangen am …“, keine Knöpfe mehr", () => {
    const html = auftrag({ auftrag: { widerruf: "2027-01-05T18:04:00Z", widerrufOffen: true } });
    expect(html).toContain("Ihr Widerruf ist eingegangen am 5. Januar 2027 um 19:04 Uhr.");
    expect(html).not.toMatch(leiserKnopf("Vertrag widerrufen"));
    expect(html).not.toMatch(leiserKnopf(FRUEHER_BEGINNEN_KNOPF));
    expect(html).not.toContain(">Bescheid geben, dass der Termin nicht passt<");
  });

  it("Widerruf vom Inhaber erledigt, Auftrag besteht: Eingang ohne Versprechen, ein neuer Widerruf in der Frist geht, „passt nicht“ geht wieder", () => {
    const html = auftrag({ auftrag: { widerruf: "2027-01-05T18:04:00Z", widerrufOffen: false } });
    expect(html).toContain("Ihr Widerruf vom 5. Januar 2027 ist eingegangen.");
    expect(html).not.toContain("Ihr Widerruf ist eingegangen am");
    expect(html).not.toContain('<p class="klein">Der Eingang wird Ihnen bestätigt.</p>');
    expect(html).toContain("Sie können diesen Vertrag bis zum 18. Januar 2027 ohne Angabe von Gründen widerrufen.");
    expect(html).toMatch(leiserKnopf("Vertrag widerrufen"));
    // Der Dialog ist da, damit der Knopf etwas öffnet
    expect(html).toContain("Hiermit widerrufe ich");
    expect(html).toContain(">Bescheid geben, dass der Termin nicht passt<");
  });

  it("Widerruf erledigt, Frist vorbei: der leise Link „Trotzdem Widerruf erklären“ statt des Knopfs", () => {
    const html = auftrag({ heute: "2027-01-19", auftrag: { widerruf: "2027-01-05T18:04:00Z", widerrufOffen: false } });
    expect(html).toContain("Ihr Widerruf vom 5. Januar 2027 ist eingegangen.");
    expect(html).not.toMatch(leiserKnopf("Vertrag widerrufen"));
    expect(html).toMatch(/<button type="button" class="textlink"[^>]*>Trotzdem Widerruf erklären<\/button>/);
    expect(html).toContain("Hiermit widerrufe ich");
  });

  it("Widerruf offen: der Satz mit Uhrzeit und der Bestätigung, kein Knopf und kein Dialog", () => {
    const html = auftrag({ auftrag: { widerruf: "2027-01-05T18:04:00Z", widerrufOffen: true } });
    expect(html).toContain("Ihr Widerruf ist eingegangen am 5. Januar 2027 um 19:04 Uhr.");
    expect(html).toContain('<p class="klein">Der Eingang wird Ihnen bestätigt.</p>');
    expect(html).not.toMatch(leiserKnopf("Vertrag widerrufen"));
    expect(html).not.toContain("Trotzdem Widerruf erklären");
    expect(html).not.toContain("Hiermit widerrufe ich");
  });

  it("Widerruf offen: die Terminkarte sagt das statt „Termin folgt“; ein geplanter Termin steht als „Bisher geplant“ darunter", () => {
    const html = auftrag({ auftrag: { widerruf: "2027-01-05T18:04:00Z", widerrufOffen: true } });
    expect(html).toContain("Ihr Widerruf ist eingegangen. Ich melde mich bei Ihnen.");
    expect(html).toContain("Bisher geplant: Montag, 25.\u00a0Januar, nachmittags");
    expect(html).not.toContain("Termin folgt");
    expect(html).not.toContain("Ich melde mich mit einem Termin bei Ihnen.");
    const ohne = auftrag({ a: { termin: null }, auftrag: { widerruf: "2027-01-05T18:04:00Z", widerrufOffen: true } });
    expect(ohne).toContain("Ihr Widerruf ist eingegangen. Ich melde mich bei Ihnen.");
    expect(ohne).not.toContain("Bisher geplant");
    expect(ohne).not.toContain("Termin folgt");
  });

  it("neu gewählter Termin, noch nicht bestätigt: groß, mit dem Hinweis auf die Mail", () => {
    const html = auftrag({ auftrag: { gewaehlt: NEU } });
    expect(html).toContain("Ihr gewählter Termin");
    expect(html).toContain("Mittwoch, 27. Januar, vormittags");
    expect(html).toContain("Die Bestätigung folgt in Kürze.");
  });

  it("neue Vorschläge: Seite „Neuer Termin“ mit Wahl, „Termin bestätigen“ und „Keiner passt“", () => {
    const html = auftrag({ auftrag: { neueTermine: [NEU] } });
    expect(html).toContain("Neuer Termin");
    expect(html).toMatch(/<input type="radio"[^>]*>/);
    expect(html).toContain("8–12 Uhr");
    expect(html).toMatch(/>Termin bestätigen<\/button>/);
    expect(html).toMatch(/>Keiner passt<\/button>/);
    const keiner = auftrag({ auftrag: { neueTermine: [NEU], keinerPasst: "2027-01-05T18:04:00Z" } });
    expect(keiner).not.toContain("Termin bestätigen");
    // Nach „Keiner passt“: kein „bitte wählen“ mehr, und „ich“ statt „wir“
    expect(keiner).toMatch(/<h1[^>]*>Ihr Auftrag<\/h1>/);
    expect(keiner).not.toContain("bitte wählen");
    expect(keiner).toContain("Ich melde mich bei Ihnen.");
    expect(keiner).not.toContain("Wir melden uns");
  });

  it("Dialoge: „Schließen“ in jedem, Widerruf mit Namen, früher beginnen mit Haken und Namen", () => {
    const html = auftrag();
    expect(html.match(/<dialog/g)?.length).toBeGreaterThanOrEqual(3);
    expect(html.match(/>Schließen</g)?.length).toBeGreaterThanOrEqual(3);
    expect(html).toContain("Hiermit widerrufe ich den Vertrag über das Angebot AN-2027-0001 vom 4. Januar 2027.");
    expect(html).toMatch(/<input type="checkbox"[^>]*\/?>(<span>)?Ich verlange ausdrücklich/);
    expect(html).toMatch(/>Ja, bitte früher beginnen<\/button>/);
    expect(html).toContain("Wann passt es Ihnen besser? (freiwillig)");
  });

  it("der geltende Termin kommt aus dem Versand: geplant zeigt dessen Datum, offen „Termin folgt“, nicht den gewählten", () => {
    const verschoben = auftrag({ auftrag: { terminStand: "geplant", geplant: NEU } });
    expect(verschoben).toContain("Mittwoch, 27. Januar, vormittags");
    expect(verschoben).not.toContain("Montag, 25. Januar");
    const offen = auftrag({ auftrag: { terminStand: "offen", geplant: null } });
    expect(offen).toContain("Termin folgt");
    expect(offen).not.toContain("Montag, 25. Januar");
    expect(offen).toContain("Ich melde mich mit einem Termin bei Ihnen.");
    expect(offen).not.toContain("Bescheid geben, dass der Termin nicht passt");
    const vorher = auftrag({ auftrag: { terminStand: null, geplant: null } });
    expect(vorher).toContain("Ihr gewählter Termin");
    expect(vorher).toContain("Montag, 25. Januar, nachmittags");
    expect(vorher).toContain("Die Bestätigung folgt in Kürze.");
  });

  it("neue Vorschläge: Unterlagen und Widerruf stehen auch unter der Wahl", () => {
    const html = auftrag({ auftrag: { neueTermine: [NEU], terminStand: "offen", geplant: null } });
    expect(html).toContain("Termin bestätigen");
    expect(html).toContain("Ihre Unterlagen");
    expect(html).toMatch(leiserKnopf("Vertrag widerrufen"));
  });

  it("Nachweis der Annahme als PDF, sobald er abgelegt ist", () => {
    const html = (nachweis: boolean) =>
      renderToStaticMarkup(
        createElement(AuftragSeite, {
          token: TOKEN,
          stand: { ...stand({ stand: "angenommen", annahme, heute: "2027-01-05", nachweis }), auftrag: auftragNeu("privat", annahme.angenommenAm) },
        }),
      );
    expect(html(true)).toContain(`href="/api/kunde/angebot/${TOKEN}/nachweis"`);
    expect(html(true)).toContain("Nachweis Ihrer Annahme (PDF)");
    expect(html(false)).not.toContain("Nachweis Ihrer Annahme");
  });

  it("Widerruf: verspricht keine Mail, nur dass der Eingang bestätigt wird; Entwurfsmarke an der Erklärung; Fokus auf der Überschrift", () => {
    const html = auftrag();
    expect(html).toContain("Der Eingang wird Ihnen bestätigt.");
    expect(html).not.toContain("Sie erhalten sofort eine Bestätigung per E-Mail");
    expect(html).toMatch(/Entwurf, noch nicht rechtlich geprüft<\/span><\/p><p>Hiermit widerrufe ich/);
    expect(html).toMatch(/<h2 id="[^"]+" tabindex="-1">Vertrag widerrufen<\/h2>/);
    const nach = auftrag({ auftrag: { widerruf: "2027-01-05T18:04:00Z", widerrufOffen: true } });
    expect(nach).toContain("Der Eingang wird Ihnen bestätigt.");
    expect(nach).not.toContain("per E-Mail");
  });

  it("spricht den Kunden mit Sie an", () => {
    expect(auftrag()).not.toMatch(/\b(du|dich|dir|dein\w*)\b/i);
    expect(auftrag({ auftrag: { neueTermine: [NEU] } })).not.toMatch(/\b(du|dich|dir|dein\w*)\b/i);
  });
});

describe("Termine: Pfeiltasten über gesperrte Termine", () => {
  it("nur Zeiger, Leertaste oder Eingabe erklären einen gesperrten Termin; Pfeiltasten nicht", () => {
    expect(gesperrtErklaeren("zeiger")).toBe(true);
    expect(gesperrtErklaeren("taste")).toBe(true);
    expect(gesperrtErklaeren("pfeil")).toBe(false);
    expect(eingabeQuelle("ArrowDown")).toBe("pfeil");
    expect(eingabeQuelle("Home")).toBe("pfeil");
    expect(eingabeQuelle(" ")).toBe("taste");
    expect(eingabeQuelle("Enter")).toBe("taste");
  });
});

describe("Auskunft", () => {
  const html = (s: AngebotSeitenStand["stand"]) => renderToStaticMarkup(createElement(Auskunft, { stand: stand({ stand: s }), token: TOKEN }));

  it("abgelaufen: bis wann es galt und wie es weitergeht", () => {
    expect(html("abgelaufen")).toContain("Dieses Angebot ist abgelaufen");
    expect(html("abgelaufen")).toContain("Das Angebot AN-2027-0001 war bis zum 1.\u00a0Februar 2027 gültig");
    expect(html("abgelaufen")).toContain('href="tel:08151123456"');
  });

  it("ersetzt: eigene Auskunft „Es gibt ein neueres Angebot“, ohne Link und ohne Daten des neuen, nichts zum Annehmen", () => {
    const h = html("ersetzt");
    expect(h).toMatch(/<h1[^>]*>Es gibt ein neueres Angebot<\/h1>/);
    expect(h).toContain("Zu Ihrer Anfrage habe ich Ihnen ein neueres Angebot geschickt. Bitte nutzen Sie den Link aus der neuen E-Mail.");
    expect(h).not.toContain("ungültig");
    expect(h).not.toContain("beauftragen");
    expect(h).not.toContain("/api/kunde/angebot/");
  });

  it("storniert: die Unterlagen bleiben verlinkt (Angebot, Aufstellung, Nachweis, soweit vorhanden)", () => {
    const h = renderToStaticMarkup(createElement(Auskunft, { stand: stand({ stand: "storniert", nachweis: true }), token: TOKEN }));
    expect(h).toContain("Dieser Auftrag wurde storniert");
    expect(h).toContain(`href="/api/kunde/angebot/${TOKEN}/pdf"`);
    expect(h).toContain(`href="/api/kunde/angebot/${TOKEN}/anlage"`);
    expect(h).toContain(`href="/api/kunde/angebot/${TOKEN}/nachweis"`);
    const ohne = renderToStaticMarkup(createElement(Auskunft, { stand: stand({ stand: "storniert", anlage: false }), token: TOKEN }));
    expect(ohne).not.toContain("/anlage");
    expect(ohne).not.toContain("/nachweis");
  });
});
