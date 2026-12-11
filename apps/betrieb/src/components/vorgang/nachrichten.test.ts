import { type AnchorHTMLAttributes, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { eingangStand, standOhneWiedervorlage } from "../../lib/eingang-stand.ts";
import type { Nachricht } from "../../lib/vorgang-nachrichten.ts";
import { mitEingang, tag } from "../../lib/vorgang-testdaten.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import { NachrichtenReiter } from "./NachrichtenReiter.tsx";
import { NaechstesKarte } from "./NaechstesKarte.tsx";
import { NotizInhalt } from "./NotizDialog.tsx";
import type { ReiterId } from "./reiter.ts";
import { VerlaufReiter } from "./VerlaufReiter.tsx";
import { WiedervorlageInhalt, wiedervorlageVorschlaege } from "./WiedervorlageDialog.tsx";

vi.mock("../../server/functions/anfragen.ts", () => ({}));

const nichts = () => {};
const ReiterVerweis = ({ reiter, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { reiter: ReiterId }) =>
  createElement("a", { href: `?reiter=${reiter}`, ...rest });

const nachricht = (i: number, teil: Partial<Nachricht> = {}): Nachricht => ({
  id: `n${i}`,
  richtung: "notiz",
  kanal: "Telefon",
  text: `Notiz ${i}`,
  neben: null,
  am: new Date(Date.UTC(2026, 11, 1, 9, i)),
  fehler: null,
  ...teil,
});

const nachrichten = (liste: Nachricht[]) =>
  renderToStaticMarkup(createElement(NachrichtenReiter, { nachrichten: liste, busy: false, onNotiz: nichts, onLoeschen: nichts }));

describe("Reiter Nachrichten", () => {
  it("rendert 60 Einträge, jede Notiz mit eigenem Knopf zum Löschen", () => {
    const html = nachrichten(Array.from({ length: 60 }, (_, i) => nachricht(i)));
    expect(html.match(/<li/g)).toHaveLength(60);
    expect(html.match(/Notiz löschen/g)).toHaveLength(60);
    expect(html).toContain("Notiz 59");
  });

  it("zeigt Kanal als Marke, Nebenzeile und Zeitpunkt; eine gescheiterte Mail mit ihrem Grund", () => {
    const html = nachrichten([
      nachricht(1, {
        id: "m1",
        richtung: "an_kunde",
        kanal: "E-Mail an Kunde",
        text: "Link zum Hochladen der Fotos",
        neben: "an maria@example.org",
        am: tag("2026-12-04"),
        fehler: "Postfach voll",
      }),
      nachricht(2, { id: "anfrage", richtung: "vom_kunden", kanal: "Vom Kunden", text: "Bitte im Mai", neben: "Website", am: tag("2026-12-01") }),
    ]);
    expect(html).toContain('class="vorgang-kanal">E-Mail an Kunde</span>');
    expect(html).toContain("an maria@example.org");
    expect(html).toContain("04.12., 11:00");
    expect(html).toMatch(/class="[^"]*fehler-text[^"]*">Nicht gesendet: Postfach voll</);
    // Mails und Einträge des Kunden lassen sich nicht löschen
    expect(html).not.toContain("Notiz löschen");
  });

  it("ohne Nachrichten ein Satz, der Knopf für die Telefonnotiz bleibt", () => {
    const html = nachrichten([]);
    expect(html).toContain("Noch keine Nachrichten.");
    expect(html).toContain("Telefonnotiz hinzufügen");
    expect(html).not.toContain("<ul");
  });
});

describe("Reiter Verlauf", () => {
  it("Zeitleiste, Einträge des Kunden hervorgehoben", () => {
    const html = renderToStaticMarkup(
      createElement(VerlaufReiter, {
        eintraege: [
          { am: tag("2026-12-04"), text: "Telefon: Rückruf", vomKunden: false },
          { am: tag("2026-12-01"), text: "Anfrage eingegangen", vomKunden: true },
        ],
      }),
    );
    expect(html).toContain('<ol class="vorgang-verlauf">');
    expect(html).toMatch(/<li class="kunde">Anfrage eingegangen/);
    expect(html).toMatch(/<li>Telefon: Rückruf <span class="vorgang-zeit">· 04\.12\., 11:00<\/span>/);
  });
});

describe("Wiedervorlage in „Als Nächstes“", () => {
  const jetzt = new Date("2026-12-10T09:00:00Z");
  const karte = (a: AnfrageDetail) =>
    renderToStaticMarkup(
      createElement(NaechstesKarte, {
        a,
        stand: eingangStand(a.eingang, jetzt),
        arbeit: standOhneWiedervorlage(a.eingang, jetzt),
        Verweis: ReiterVerweis,
        busy: false,
        onWiedervorlageErledigt: nichts,
      }),
    );

  it("fällig: oben „Wiedervorlage: fällig seit …“ mit einfachem Knopf „Erledigt“, der Schritt der Arbeit bleibt", () => {
    const html = karte(mitEingang({ wiedervorlage: "2026-12-09" }, { wiedervorlageAm: "2026-12-09" }));
    expect(html).toContain('<div class="vorgang-wiedervorlage faellig"><span>Wiedervorlage: fällig seit 09.12.</span>');
    expect(html).toContain('<button type="button" class="btn">Erledigt</button>');
    expect(html).toContain("Als Nächstes: Foto-Link senden");
  });

  it("künftig: der Schritt bleibt, darunter die Wiedervorlage mit „Erledigt“", () => {
    const html = karte(mitEingang({ wiedervorlage: "2026-12-15" }, { wiedervorlageAm: "2026-12-15" }));
    expect(html).toContain("Als Nächstes: Foto-Link senden");
    expect(html).toContain("Wiedervorlage am 15.12.");
    expect(html).toContain(">Erledigt</button>");
  });

  it("ohne Wiedervorlage kein Knopf", () => {
    expect(karte(mitEingang({}))).not.toContain("Erledigt");
  });
});

describe("Dialoge", () => {
  it("Vorschläge in Kalendertagen von Berlin: um 23:30 Uhr UTC ist dort schon der nächste Tag", () => {
    expect(wiedervorlageVorschlaege(new Date("2026-12-10T23:30:00Z"))).toEqual([
      { text: "morgen", am: "2026-12-12" },
      { text: "in 3 Tagen", am: "2026-12-14" },
      { text: "in einer Woche", am: "2026-12-18" },
    ]);
  });

  it("Wiedervorlage: Datum ab heute, „Entfernen“ nur, wenn eine gesetzt ist, „Speichern“ zuletzt", () => {
    const props = { jetzt: new Date("2026-12-10T09:00:00Z"), speichern: async () => {}, onDone: nichts, onClose: nichts };
    const neu = renderToStaticMarkup(createElement(WiedervorlageInhalt, { ...props, am: null }));
    expect(neu).toContain('min="2026-12-10"');
    expect(neu).toContain("Wiedervorlage setzen");
    expect(neu).not.toContain("Entfernen");
    expect(neu).toMatch(/>in einer Woche<\/button>/);
    const gesetzt = renderToStaticMarkup(createElement(WiedervorlageInhalt, { ...props, am: "2026-12-15" }));
    expect(gesetzt).toContain("Wiedervorlage ändern");
    expect(gesetzt).toContain('value="2026-12-15"');
    expect(gesetzt).toMatch(/Entfernen<\/button>.*Abbrechen<\/button>.*Speichern<\/button>/s);
  });

  it("Telefonnotiz: Art und Text, „Speichern“ zuletzt", () => {
    const html = renderToStaticMarkup(createElement(NotizInhalt, { speichern: async () => {}, onDone: nichts, onClose: nichts }));
    expect(html).toContain("Telefonnotiz hinzufügen");
    expect(html).toMatch(/aria-pressed="true"[^>]*>Telefon</);
    expect(html).toContain("Persönlich");
    expect(html).toContain("<textarea");
    expect(html).toMatch(/Abbrechen<\/button>.*Speichern<\/button>/s);
  });
});
