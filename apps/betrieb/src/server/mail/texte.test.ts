import { describe, expect, it } from "vitest";
import { FRUEHER_BEGINNEN_KNOPF } from "../../lib/annahme.ts";
import {
  angebotBetreff,
  angebotMailText,
  annahmeBestaetigungText,
  annahmeBetreff,
  annahmeInhaberBetreff,
  annahmeInhaberText,
  haengtBetreff,
  haengtText,
  fotoLinkNachfassText,
  fotoLinkText,
  fotosDaText,
  neueAnfrageText,
  zusageBestaetigungText,
} from "./texte.ts";

const DU = /\b(du|dein|deine|deinen|deinem|dir|dich)\b/i;

describe("Mailtexte", () => {
  it("Foto-Link: Adresse, Datum lang, Sie-Form, Antwort möglich", () => {
    const text = fotoLinkText({
      anrede: "Guten Tag Frau Muster",
      adresse: "http://x/k/abc",
      gueltigBis: new Date("2027-01-07T10:00:00Z"),
      absender: "Tectovia",
    });
    expect(text).toContain("http://x/k/abc");
    expect(text).toContain("7. Januar 2027");
    expect(text).toContain("Guten Tag Frau Muster");
    expect(text).toMatch(/antworten Sie/i);
    expect(text.trimEnd().endsWith("Freundliche Grüße\nTectovia")).toBe(true);
    expect(text).not.toMatch(DU);
  });

  it("Datum in Europe/Berlin: kurz nach Mitternacht Ortszeit", () => {
    const text = fotoLinkText({ anrede: "Guten Tag", adresse: "a", gueltigBis: new Date("2027-01-06T23:30:00Z"), absender: "Tectovia" });
    expect(text).toContain("7. Januar 2027");
  });

  it("Benachrichtigungen enthalten Daten und Adresse", () => {
    const a = neueAnfrageText({ name: "Max Muster", ort: "Hamburg", leistungen: ["Fenster", "Solar"], adresseInnen: "http://i/anfragen/1" });
    expect(a).toContain("Max Muster");
    expect(a).toContain("Hamburg");
    expect(a).toContain("Fenster, Solar");
    expect(a).toContain("http://i/anfragen/1");
    const f = fotosDaText({ name: "Max Muster", anzahl: 3, adresseInnen: "http://i/anfragen/1" });
    expect(f).toContain("3 Fotos");
    expect(fotosDaText({ name: "M", anzahl: 1, adresseInnen: "x" })).toContain("1 Foto ");
  });

  it("Neue Anfrage: Leistungen mit Kurznamen aus dem Katalog statt Schlüsseln", () => {
    const a = neueAnfrageText({ name: "M", ort: "O", leistungen: ["solar", "dachrinne", "fenster"], adresseInnen: "x" });
    expect(a).toContain("Leistungen: Fenster, Solar, Dachrinne");
    expect(a).not.toContain("solar");
  });

  it("Nachfassen: passt mit und ohne bisherige Fotos, Sie-Form, Inhaber als ich", () => {
    const text = fotoLinkNachfassText({
      anrede: "Guten Tag Frau Muster",
      adresse: "http://x/k/f/abc",
      gueltigBis: new Date("2027-01-07T10:00:00Z"),
      absender: "Tectovia",
    });
    expect(text).toContain("http://x/k/f/abc");
    expect(text).toContain("7. Januar 2027");
    expect(text).toContain("noch nicht bei mir angekommen");
    expect(text).toContain("dort weitermachen, wo Sie aufgehört haben");
    expect(text).not.toMatch(/noch keine Fotos/i);
    expect(text).not.toMatch(DU);
    expect(text.trimEnd().endsWith("Freundliche Grüße\nTectovia")).toBe(true);
  });

  it("Angebot mit Vorschlägen: Anrede, Anhänge mit Mengen, Link, gültig bis, Termine solange frei; Sie-Form", () => {
    const text = angebotMailText({
      anrede: "Guten Tag Maria Huber",
      nummer: "AN-2027-0001",
      summeCent: 32100,
      adresse: "https://kunde.example.org/k/a/abc",
      gueltigBis: "2027-02-01",
      termine: 3,
      absender: "Tectovia",
    });
    expect(text.startsWith("Guten Tag Maria Huber,\n\n")).toBe(true);
    expect(text).toMatch(/Angebot AN-2027-0001 über 321,00\s€ als PDF/);
    expect(text).toContain("Aufstellung der Mengen");
    expect(text).toContain("Annehmen und einen der vorgeschlagenen Termine wählen können Sie hier:\n\nhttps://kunde.example.org/k/a/abc");
    expect(text).toContain("Das Angebot gilt bis zum 1. Februar 2027.");
    expect(text).toContain("solange sie frei sind");
    expect(text).not.toMatch(DU);
    expect(text.trimEnd().endsWith("Freundliche Grüße\nTectovia")).toBe(true);
    expect(angebotBetreff("AN-2027-0001", "Tectovia")).toBe("Ihr Angebot AN-2027-0001 von Tectovia");
  });

  it("Angebot ohne Vorschläge: nur annehmen, der Termin folgt", () => {
    const text = angebotMailText({ anrede: "Guten Tag", nummer: "AN-1", summeCent: 100, adresse: "x", gueltigBis: "2027-02-01", termine: 0, absender: "T" });
    expect(text).toContain("Annehmen können Sie hier:");
    expect(text).not.toContain("solange sie frei sind");
    expect(text).toContain("Einen Termin schlage ich Ihnen nach Ihrer Annahme vor.");
  });

  it("Bestätigung der Annahme: Festpreis, gewählte Zusatzleistung, Termin, beide Anhänge; Sie-Form", () => {
    const text = annahmeBestaetigungText({
      anrede: "Guten Tag Maria Huber",
      nummer: "AN-2027-0001",
      summeCent: 35900,
      optionen: ["Dachrinne leeren"],
      termin: { art: "eingeplant", text: "Montag, 11. Januar 2027, 8–12 Uhr" },
      absender: "Tectovia",
    });
    expect(text.startsWith("Guten Tag Maria Huber,\n\n")).toBe(true);
    expect(text).toContain("Angebot AN-2027-0001");
    expect(text).toMatch(/Festpreis: 359,00\s€/);
    expect(text).toContain("Zusätzlich gewählt: Dachrinne leeren");
    expect(text).toContain("Ihr Termin: Montag, 11. Januar 2027, 8–12 Uhr");
    expect(text).toContain("das Angebot, wie Sie es angenommen haben, und den Nachweis Ihrer Annahme");
    expect(text).not.toMatch(DU);
    expect(text.trimEnd().endsWith("Freundliche Grüße\nTectovia")).toBe(true);
    expect(annahmeBetreff("AN-2027-0001")).toBe("Bestätigung Ihres Auftrags zum Angebot AN-2027-0001");
  });

  it("Bestätigung ohne Termin: er folgt; mit vergebenem Termin: neue Vorschläge kommen", () => {
    const basis = { anrede: "Guten Tag", nummer: "AN-1", summeCent: 100, optionen: [], absender: "T" };
    const folgt = annahmeBestaetigungText({ ...basis, termin: { art: "folgt" } });
    expect(folgt).toContain("Einen Termin schlage ich Ihnen in den nächsten Tagen vor.");
    expect(folgt).not.toContain("Zusätzlich gewählt");
    const belegt = annahmeBestaetigungText({ ...basis, termin: { art: "belegt", text: "Montag, 11. Januar 2027, vormittags" } });
    expect(belegt).toContain("Der gewählte Termin (Montag, 11. Januar 2027, vormittags) ist leider doch schon vergeben.");
    expect(belegt).toContain("neue Terminvorschläge");
    expect(belegt).not.toMatch(DU);
  });

  it("Mail an den Inhaber: wer, welches Angebot, wann, Termin oder Kollision, ohne Adresse, Link; Du-Form", () => {
    const basis = {
      name: "Maria Huber",
      nummer: "AN-2027-0001",
      angenommenAm: new Date("2027-01-04T13:05:00Z"),
      weg: "online" as const,
      summeCent: 35900,
      optionen: ["Dachrinne leeren"],
      sofort: "Nein, frühestens ab 19.01.2027",
      ohneAdresse: false,
      beendet: null,
      adresseInnen: "http://i/anfragen/1",
    };
    const text = annahmeInhaberText({ ...basis, termin: { art: "eingeplant", text: "Mo 11.01., vormittags" } });
    expect(text).toContain("Maria Huber hat das Angebot AN-2027-0001 angenommen (online, 4. Januar 2027 um 14:05 Uhr).");
    expect(text).toMatch(/Festpreis: 359,00\s€/);
    expect(text).toContain("Zusätzlich gewählt: Dachrinne leeren");
    expect(text).toContain("Termin: Mo 11.01., vormittags (steht auf der Plantafel)");
    expect(text).toContain("Sofort beginnen: Nein, frühestens ab 19.01.2027");
    expect(text).not.toContain("Haben");
    expect(text).toContain("Anfrage öffnen: http://i/anfragen/1");
    expect(annahmeInhaberBetreff("AN-2027-0001")).toBe("Angebot AN-2027-0001 angenommen");

    const belegt = annahmeInhaberText({
      ...basis,
      sofort: null,
      ohneAdresse: true,
      beendet: "ersetzt",
      termin: { art: "belegt", text: "Mo 11.01., vormittags" },
    });
    expect(belegt).toContain("Der gewählte Termin (Mo 11.01., vormittags) war nicht mehr frei");
    expect(belegt).toContain("bitte neue Terminvorschläge schicken");
    expect(belegt).not.toContain("Sofort beginnen");
    expect(belegt).not.toContain("Haben");
    expect(belegt).toContain("Der Kunde hat keine E-Mail-Adresse");
    expect(belegt).toContain("ersetzt");
    const folgt = annahmeInhaberText({ ...basis, termin: { art: "folgt" } });
    expect(folgt).toContain("Termin: keiner gewählt");
  });

  it("Eine Annahme hängt: welches Angebot, welcher Schritt, was zu tun ist; Du-Form ohne Kundendaten im Betreff", () => {
    const basis = { nummer: "AN-2027-0001", name: "Maria Huber", adresseInnen: "http://i/anfragen/1" };
    expect(haengtBetreff("AN-2027-0001")).toBe("Eine Annahme hängt: Angebot AN-2027-0001");
    const auftrag = haengtText({ ...basis, schritt: "auftrag", grund: null });
    expect(auftrag).toContain("Maria Huber");
    expect(auftrag).toContain("AN-2027-0001");
    expect(auftrag).toContain("Öffne die Anfrage; die Kalkulation hat keine Arbeitszeit oder der Auftrag lässt sich nicht anlegen.");
    expect(auftrag).toContain("Anfrage öffnen: http://i/anfragen/1");
    const mail = haengtText({ ...basis, schritt: "bestaetigung", grund: null });
    expect(mail).toContain("Die Bestätigung an den Kunden kam nicht an; prüfe die E-Mail-Adresse.");
    expect(mail).toContain("24 Stunden");
    const datei = haengtText({ ...basis, schritt: "bestaetigung", grund: "pruefsumme" });
    expect(datei).toContain("Die gespeicherte Angebotsdatei passt nicht zur Prüfsumme");
  });
  it("Bestätigung einer Zusage, Privatkunde: Weg, Festpreis, Termin, Link zu „Ihr Auftrag“ mit dem Knopf, frühester Beginn, Widerrufsbelehrung; Sie-Form", () => {
    const text = zusageBestaetigungText({
      anrede: "Guten Tag Maria Huber",
      nummer: "AN-2027-0001",
      weg: "telefon",
      summeCent: 35900,
      optionen: ["Dachrinne leeren"],
      termin: { art: "eingeplant", text: "Dienstag, 19. Januar 2027, 8–12 Uhr" },
      privat: { adresse: "https://kunde.example.org/k/a/abc", fruehestens: "2027-01-19", widerruf: "Sie haben das Recht, binnen vierzehn Tagen …" },
      absender: "Tectovia",
    });
    expect(text.startsWith("Guten Tag Maria Huber,\n\n")).toBe(true);
    expect(text).toContain("vielen Dank für Ihre Zusage am Telefon");
    expect(text).toMatch(/Festpreis: 359,00\s€/);
    expect(text).toContain("Zusätzlich gewählt: Dachrinne leeren");
    expect(text).toContain("Ihr Termin: Dienstag, 19. Januar 2027, 8–12 Uhr");
    expect(text).toContain("https://kunde.example.org/k/a/abc");
    expect(text).toContain(`„${FRUEHER_BEGINNEN_KNOPF}“`);
    expect(text).toContain("frühestens am 19. Januar 2027");
    expect(text).toContain("Widerrufsbelehrung\n\nSie haben das Recht, binnen vierzehn Tagen …");
    expect(text).toContain("das Angebot und den Nachweis Ihrer Zusage");
    expect(text).not.toMatch(DU);
    expect(text.indexOf("Freundliche Grüße")).toBeLessThan(text.indexOf("Widerrufsbelehrung"));
  });

  it("Bestätigung einer Zusage, Firmenkunde: ohne Link, ohne Widerruf; die Wege per E-Mail und persönlich", () => {
    const basis = { anrede: "Guten Tag", nummer: "AN-1", summeCent: 100, optionen: [], termin: { art: "folgt" as const }, privat: null, absender: "T" };
    const mail = zusageBestaetigungText({ ...basis, weg: "email" });
    expect(mail).toContain("Ihre Zusage per E-Mail");
    expect(mail).not.toContain("Widerruf");
    expect(mail).not.toContain("http");
    expect(mail).toContain("Einen Termin schlage ich Ihnen in den nächsten Tagen vor.");
    expect(mail.trimEnd().endsWith("Freundliche Grüße\nT")).toBe(true);
    expect(zusageBestaetigungText({ ...basis, weg: "persoenlich" })).toContain("Ihre persönliche Zusage");
  });

  it("Eine Annahme hängt, weil sich die Bestätigung nicht vorbereiten ließ", () => {
    const text = haengtText({ nummer: "AN-1", name: "M", adresseInnen: "x", schritt: "bestaetigung", grund: "vorbereitung" });
    expect(text).toContain("ließ sich nicht vorbereiten");
  });

  it("der Knopf für den früheren Beginn heißt überall gleich (Seite „Ihr Auftrag“, Task 7)", () => {
    expect(FRUEHER_BEGINNEN_KNOPF).toBe("Bitte schon vor Ablauf der 14 Tage beginnen");
  });
});
