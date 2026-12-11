import { type AnchorHTMLAttributes, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { type EingangFakten, eingangStand, standOhneWiedervorlage } from "../../lib/eingang-stand.ts";
import { festgeschrieben, verschickt } from "../../lib/eingang-faktenlagen.ts";
import { mitEingang, tag } from "../../lib/vorgang-testdaten.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import { EinfacherVerweis } from "../verweis.tsx";
import { AngebotReiter } from "./AngebotReiter.tsx";
import { NaechstesKarte } from "./NaechstesKarte.tsx";
import type { ReiterId } from "./reiter.ts";
import type { VorgangSeite } from "./typen.ts";
import { Uebersicht } from "./Uebersicht.tsx";
import { type HauptAktionen, VorgangKopf } from "./VorgangKopf.tsx";

// Ohne Server Functions: die Karten rufen sie erst nach dem Zeichnen oder bei einer Bedienung; Links kommen als einfache <a>
vi.mock("../../server/functions/anfragen.ts", () => ({}));
vi.mock("../../server/functions/angebote.ts", () => ({}));

const jetzt = new Date("2026-12-10T09:00:00Z");
const nichts = () => {};
const seite: VorgangSeite = {
  neu: null,
  linkSenden: nichts,
  sperren: nichts,
  notizSpeichern: async () => true,
  hinweiseSpeichern: async () => true,
  kundeGeaendert: async () => {},
  angebotKalkulieren: nichts,
  notizOeffnen: nichts,
  notizLoeschen: nichts,
  wiedervorlageErledigt: nichts,
};
const run = async () => true;
const ReiterVerweis = ({ reiter, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { reiter: ReiterId }) =>
  createElement("a", { href: `?reiter=${reiter}`, ...rest });

const FOTOS_DA: Partial<EingangFakten> = { link: { stand: "erledigt", gueltigBis: null }, fotos: { alle: 5, inhaber: 0, zuletzt: tag("2026-12-03") } };

type Vorgang = AnfrageDetail & { mailEingerichtet: boolean };
const vorgang = (a: AnfrageDetail): Vorgang => ({ ...a, mailEingerichtet: true });

const uebersicht = (a: AnfrageDetail) =>
  renderToStaticMarkup(
    createElement(Uebersicht, {
      a: vorgang(a),
      stand: eingangStand(a.eingang, jetzt),
      arbeit: standOhneWiedervorlage(a.eingang, jetzt),
      seite,
      busy: false,
      run,
      Verweis: ReiterVerweis,
      SeitenVerweis: EinfacherVerweis,
    }),
  );

const aktionen: HauptAktionen = { Verweis: EinfacherVerweis, busy: false, onKalkulieren: nichts, onFotoLink: nichts, onZusammenfuehren: nichts };
const kopfHtml = (a: AnfrageDetail) =>
  renderToStaticMarkup(
    createElement(VorgangKopf, { anfrage: a, stand: eingangStand(a.eingang, jetzt), arbeit: standOhneWiedervorlage(a.eingang, jetzt), aktionen, mehr: null }),
  );

/** 80 Fotos des Kunden im Schritt „Fenster“ */
const achtzigFotos = (): Pick<AnfrageDetail, "fotoSchritte" | "fotoAnzahl"> => ({
  fotoAnzahl: 80,
  fotoSchritte: [
    {
      schluessel: "fenster",
      titel: "Fenster",
      fotos: Array.from({ length: 80 }, (_, i) => ({ id: `f${i}`, quelle: "kunde" as const, breite: 800, hoehe: 600 })),
    },
  ],
});

describe("Übersicht", () => {
  it("rendert ohne Telefon, E-Mail und Nachricht ohne leere Zeilen", () => {
    const html = uebersicht(mitEingang({}, { telefon: null, email: null, nachricht: null, wunschzeitraum: null }));
    expect(html).toContain("keine Telefonnummer");
    expect(html).toContain("keine E-Mail-Adresse");
    expect(html).not.toMatch(/<dd[^>]*><\/dd>/);
    expect(html).not.toMatch(/<dt[^>]*>Wunschzeitraum<\/dt>/);
  });

  it("zeigt von 80 Fotos fünf Vorschauen und „Alle 80 ansehen“", () => {
    const html = uebersicht(mitEingang({ ...FOTOS_DA, fotos: { alle: 80, inhaber: 0, zuletzt: tag("2026-12-03") } }, achtzigFotos()));
    expect(html.match(/<img\b/g)).toHaveLength(5);
    expect(html).toMatch(/<a href="\?reiter=fotos"[^>]*>Alle 80 ansehen<\/a>/);
  });

  it("nennt ohne Objekt den Ort der Anfrage, die Hinweise des Kunden und „Das Objekt legst du beim Angebot fest.“", () => {
    const html = uebersicht(mitEingang({}, { strasse: "Seestraße 12", plz: "83734", hinweise: "Hund im Garten" }));
    expect(html).toContain("Seestraße 12, 83734 Hausham");
    expect(html).toContain("Hund im Garten");
    expect(html).toContain("Das Objekt legst du beim Angebot fest.");
    expect(html).not.toContain("Hinweise (Zugang, Hund, Wasser, Parken)");
  });

  it("zeigt mit Objekt das Feld für die Hinweise statt des Satzes", () => {
    const objekt = { id: "o1", bezeichnung: null, strasse: "Seestraße 12", plz: "83734", ort: "Hausham", hinweise: "Tor klemmt" };
    const html = uebersicht(mitEingang({}, { objekt }));
    expect(html).toContain("Hinweise (Zugang, Hund, Wasser, Parken)");
    expect(html).toMatch(/<textarea[^>]*>Tor klemmt<\/textarea>/);
    expect(html).not.toContain("Das Objekt legst du beim Angebot fest.");
  });

  it("hat mit dem Kopf zusammen genau einen Hauptknopf", () => {
    const a = mitEingang(FOTOS_DA, { angebot: null });
    const html = kopfHtml(a) + uebersicht(a);
    expect(html.match(/class="[^"]*\bbtn-primary\b/g)).toHaveLength(1);
  });

  it("hat bei fälliger Wiedervorlage und Angebotsentwurf genau einen Hauptknopf „Weiterrechnen“", () => {
    const entwurf = { status: "entwurf" as const, geaendertAm: tag("2026-12-06"), festgeschriebenAm: null, bruttoCent: null };
    const a = mitEingang(
      { angebot: entwurf, wiedervorlage: "2026-12-08" },
      { angebot: { status: "entwurf", nummer: null, summeCent: 0, warnung: null, versand: null } },
    );
    const html = kopfHtml(a) + uebersicht(a);
    expect([...html.matchAll(/<(a|button)\b[^>]*class="[^"]*\bbtn-primary\b[^"]*"[^>]*>(.*?)<\/\1>/g)].map((m) => m[2])).toEqual(["Weiterrechnen"]);
  });

  it("hat bei „abgesagt“ auf der ganzen Seite keinen Hauptknopf", () => {
    for (const a of [mitEingang({ status: "abgesagt" }), mitEingang({ status: "abgesagt", wiedervorlage: "2026-12-08" })]) {
      expect(kopfHtml(a) + uebersicht(a)).not.toContain("btn-primary");
    }
  });

  it("nennt frühere Anfragen des Kunden mit Datum und Leistungen im Link", () => {
    const frueher = [{ anfrageId: "f1", am: tag("2026-04-02"), leistungen: ["fenster"], status: "erledigt" }];
    const html = uebersicht(mitEingang({}, { habenKontaktId: "k1", frueher }));
    expect(html).toMatch(/<a href="\/anfragen\/f1">02\.04\.2026 · Fenster<\/a><span class="muted"> · Erledigt<\/span>/);
  });

  it("führt vom kurzen Angebot in den Reiter Angebot", () => {
    const angebot = { status: "entwurf", nummer: null, summeCent: 32100, warnung: null, versand: null };
    const html = uebersicht(
      mitEingang({ angebot: { status: "entwurf", geaendertAm: tag("2026-12-06"), festgeschriebenAm: null, bruttoCent: null } }, { angebot }),
    );
    expect(html).toMatch(/<a href="\?reiter=angebot"[^>]*>Angebot ansehen<\/a>/);
    expect(html).toContain("321,00");
  });
});

describe("NaechstesKarte", () => {
  const karte = (a: AnfrageDetail) =>
    renderToStaticMarkup(
      createElement(NaechstesKarte, {
        a,
        stand: eingangStand(a.eingang, jetzt),
        arbeit: standOhneWiedervorlage(a.eingang, jetzt),
        Verweis: ReiterVerweis,
        onWiedervorlageErledigt: nichts,
      }),
    );
  const entwurf = { status: "entwurf" as const, geaendertAm: tag("2026-12-06"), festgeschriebenAm: null, bruttoCent: null };

  it("nennt eine fällige Wiedervorlage oben mit „Erledigt“, darunter den Schritt der Arbeit", () => {
    const html = karte(mitEingang({ angebot: entwurf, wiedervorlage: "2026-12-08" }));
    expect(html).toMatch(
      /Wiedervorlage: fällig seit 08\.12\.<\/span><button type="button" class="btn">Erledigt<\/button>.*<h2[^>]*>Als Nächstes: Angebot fertig rechnen<\/h2>/s,
    );
    expect(html).toContain("Der Entwurf wurde zuletzt am 06.12. geändert.");
    expect(karte(mitEingang({ angebot: entwurf, wiedervorlage: "2026-12-10" }))).toContain("Wiedervorlage: heute fällig");
    expect(html).not.toContain("btn-primary");
  });

  it("nennt eine künftige Wiedervorlage unten mit ihrem Tag, nicht im Satz", () => {
    const html = karte(mitEingang({ ...FOTOS_DA, wiedervorlage: "2026-12-20" }));
    expect(html).toContain("5 Fotos und die Angaben des Kunden sind da.");
    expect(html).toMatch(/<h2[^>]*>Als Nächstes: Angebot kalkulieren<\/h2>.*Wiedervorlage am 20\.12\./s);
  });

  it("nennt ohne E-Mail-Adresse „Foto-Link erstellen“", () => {
    expect(karte(mitEingang({ email: null }, { email: null }))).toContain("Als Nächstes: Foto-Link erstellen");
    expect(karte(mitEingang({}))).toContain("Als Nächstes: Foto-Link senden");
  });

  it("nennt den Schritt aus eingangStand als eine Überschrift, ohne Hauptknopf", () => {
    const html = karte(mitEingang(FOTOS_DA));
    expect(html).toMatch(/<h2[^>]*>Als Nächstes: Angebot kalkulieren<\/h2>/);
    expect(html).toContain("5 Fotos und die Angaben des Kunden sind da.");
    expect(html).not.toContain("btn-primary");
    expect(html.match(/<(a|button)\b/g) ?? []).toHaveLength(1);
  });

  it("hat bei „abgesagt“ nichts zu tun und keine Aktion", () => {
    const html = karte(mitEingang({ status: "abgesagt" }));
    expect(html).toMatch(/Als Nächstes: Nichts zu tun/);
    expect(html).not.toMatch(/<(a|button)\b/);
  });

  it("schließt Sätze mit Datum ohne doppelten Punkt", () => {
    expect(karte(mitEingang({ status: "abgesagt" }))).toMatch(/Abgesagt am \d\d\.\d\d\. Über/);
    const offen = {
      stand: "offen" as const,
      erstelltAm: tag("2026-12-02"),
      gueltigBis: tag("2026-12-16"),
      zuletztBenutztAm: null,
      erledigtAm: null,
      gesperrtAm: null,
    };
    const html = karte(mitEingang({ link: { stand: "offen", gueltigBis: tag("2026-12-16") } }, { link: offen }));
    expect(html).toContain("Als Nächstes: Auf die Fotos warten");
    expect(html).toContain("Der Foto-Link gilt bis 16.12. Sobald");
  });
});

describe("Reiter Angebot", () => {
  const reiter = (a: AnfrageDetail) => renderToStaticMarkup(createElement(AngebotReiter, { a: vorgang(a), seite, busy: false, Verweis: EinfacherVerweis }));

  it("bietet ohne Angebot „Angebot kalkulieren“ als einfachen Knopf", () => {
    const html = reiter(mitEingang({}));
    expect(html).toMatch(/<button type="button" class="btn">Angebot kalkulieren<\/button>/);
  });

  it("zeigt bei „abgesagt“ keinen Knopf „Angebot kalkulieren“", () => {
    const html = reiter(mitEingang({ status: "abgesagt" }));
    expect(html).not.toContain("Angebot kalkulieren");
    expect(html).not.toMatch(/<button\b/);
  });

  it("listet frühere Fassungen ohne das aktuelle Angebot", () => {
    const angebote = [
      { id: "n2", status: "entwurf", nummer: null, summeCent: 34900, erstelltAm: tag("2026-12-08") },
      { id: "n1", status: "ersetzt", nummer: "AN-2026-0147", summeCent: 29800, erstelltAm: tag("2026-12-04") },
    ];
    const html = reiter(mitEingang({}, { angebot: { status: "entwurf", nummer: null, summeCent: 34900, warnung: null, versand: null }, angebote }));
    expect(html).toContain("Frühere Fassungen");
    expect(html).toMatch(/AN-2026-0147.*298,00/);
    expect(html).not.toMatch(/Frühere Fassungen.*349,00/s);
    expect(html).toMatch(/<a href="\/anfragen\/a1\/angebot"[^>]*>Im Rechner öffnen<\/a>/);
    expect(html).toMatch(/<a href="\/anfragen\/a1\/angebot\/haben"[^>]*>In Haben ansehen<\/a>/);
  });

  it("frühere Fassungen nennen den Stand ihres Versands und verlinken Angebot und Nachweis, wie der Kunde sie bekam", () => {
    const angebote = [
      { id: "n2", status: "entwurf", nummer: null, summeCent: 34900, erstelltAm: tag("2026-12-08") },
      { id: "n1", status: "ersetzt", nummer: "AN-2026-0147", summeCent: 29800, erstelltAm: tag("2026-12-04") },
    ];
    const versaende = [
      {
        angebotId: "n1",
        versandId: "v1",
        nummer: "AN-2026-0147",
        verschicktAm: tag("2026-12-04"),
        anlage: false,
        ersetzt: true,
        annahme: { id: "x1", am: tag("2026-12-05"), weg: "telefon" as const, nachweis: true },
        storno: { am: tag("2026-12-07"), grund: "absage_kunde" as const },
      },
    ];
    const html = reiter(mitEingang({}, { angebot: { status: "entwurf", nummer: null, summeCent: 34900, warnung: null, versand: null }, angebote, versaende }));
    expect(html).toContain("storniert am 07.12.2026, ersetzt");
    expect(html).toMatch(/<a href="\/dateien\/versand\/v1\/pdf"[^>]*>Angebot, wie verschickt \(PDF\)<\/a>/);
    expect(html).toMatch(/<a href="\/dateien\/annahme\/x1\/nachweis"[^>]*>Nachweis der Annahme \(PDF\)<\/a>/);
  });

  it("festgeschrieben: eine Zeile zum Versand mit Stand und Link zur Seite, kein Hauptknopf", () => {
    const fest = { status: "festgeschrieben", nummer: "AN-1", summeCent: 32100, warnung: null };
    const offen = reiter(mitEingang({}, { angebot: { ...fest, versand: null } }));
    expect(offen).toMatch(/Noch nicht verschickt.*<a href="\/anfragen\/a1\/angebot\/haben"[^>]*>Zum Versenden<\/a>/s);
    const raus = reiter(mitEingang({}, { angebot: { ...fest, versand: { id: "v1", am: new Date("2026-12-10T13:32:00Z"), anlage: false } } }));
    expect(raus).toMatch(/Verschickt am 10\.12\.2026.*<a href="\/anfragen\/a1\/angebot\/haben"[^>]*>Versand ansehen<\/a>/s);
    expect(raus).not.toContain("btn-primary");
    const gescheitert = reiter(
      mitEingang(
        { angebot: festgeschrieben, versand: verschickt({ gescheitert: true }) },
        { angebot: { ...fest, versand: { id: "v1", am: new Date("2026-12-10T13:32:00Z"), anlage: false } } },
      ),
    );
    expect(gescheitert).toMatch(/status-danger[^"]*"><span class="status-label"><span class="status-text">Versand gescheitert<\/span>/);
    expect(gescheitert).not.toContain("Verschickt am");
    expect(reiter(mitEingang({}, { angebot: { ...fest, status: "entwurf", versand: null } }))).not.toContain("verschickt");
  });
});
