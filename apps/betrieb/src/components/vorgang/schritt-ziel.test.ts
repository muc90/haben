import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { auftragAusAnnahme, fakten } from "../../lib/eingang-faktenlagen.ts";
import { standOhneWiedervorlage } from "../../lib/eingang-stand.ts";
import type { AuftragKarteDaten } from "../../server/versand/auftrag-karte.ts";
import { AuftragKarte } from "../anfragen/AuftragKarte.tsx";
import { fokusZiel, schrittZielVon } from "./schritt-ziel.ts";

vi.mock("../../server/functions/versand.ts", () => ({}));

const jetzt = new Date("2026-12-10T09:00:00Z");
const k = (teil: Partial<AuftragKarteDaten>): AuftragKarteDaten =>
  ({
    id: "a1",
    angebotId: "g1",
    versandId: "v1",
    annahmeId: "n1",
    status: "offen",
    storniertAm: null,
    stornoGrund: null,
    habenGemeldet: true,
    nummer: "AN-1",
    name: "Maria Huber",
    summeCent: 32100,
    optionen: [],
    kundenart: "privat",
    angenommenAm: new Date("2026-12-09T10:00:00Z"),
    weg: "online",
    nachweis: true,
    anlage: false,
    sofortBeginnen: true,
    fruehestens: null,
    widerrufBis: "2026-12-23",
    termin: null,
    ausgefallenAm: null,
    gewaehlt: null,
    vorschlaege: [],
    meldungen: [],
    zeiten: undefined,
    kundeMail: "maria@example.org",
    stornoMail: null,
    vorschlaegeAb: "2026-12-11",
    habenFehler: null,
    ...teil,
  }) as AuftragKarteDaten;
const meldung = (art: "termin_passt_nicht" | "widerruf") => ({
  id: `m-${art}`,
  art,
  erstelltAm: new Date("2026-12-10T08:00:00Z"),
  name: "Maria Huber",
  text: art === "widerruf" ? null : "lieber später",
  bearbeitetAm: null,
});
const nichts = () => {};
const karte = (d: AuftragKarteDaten, kennung: Parameters<typeof standOhneWiedervorlage>[0]) =>
  renderToStaticMarkup(
    createElement(AuftragKarte, {
      k: d,
      stand: standOhneWiedervorlage(kennung, jetzt),
      busy: false,
      onStornieren: nichts,
      onVorschlaege: nichts,
      onErledigt: nichts,
      onWiderrufBleibt: nichts,
    }),
  );
/** Das Element mit dem Ziel des Schritts im Markup (öffnendes Tag und Text) */
const zielIm = (html: string, ziel: string) => html.match(new RegExp(`<(button|a)[^>]*data-schritt-ziel="${ziel}"[^>]*>([^<]*)<`))?.[2];

describe("Hauptknopf zum offenen Reiter: wohin der Fokus geht", () => {
  it("Termin passt nicht: auf „Neue Terminvorschläge schicken …“, nie auf „Erledigt“", () => {
    const f = fakten({ ...auftragAusAnnahme(), meldungen: [{ art: "termin_passt_nicht", am: jetzt }] });
    expect(schrittZielVon(standOhneWiedervorlage(f, jetzt).kennung)).toBe("vorschlaege");
    const html = karte(k({ meldungen: [meldung("termin_passt_nicht")] }), f);
    expect(zielIm(html, "vorschlaege")).toBe("Neue Terminvorschläge schicken …");
    expect(html).not.toMatch(/data-schritt-ziel="[^"]*"[^>]*>Erledigt</);
  });

  it("Termin belegt: auf „Neue Terminvorschläge schicken …“, nicht auf den Link zum Nachweis", () => {
    const f = fakten(auftragAusAnnahme({ annahme: { belegt: { datum: "2026-12-16", block: "vormittag" } } }));
    expect(schrittZielVon(standOhneWiedervorlage(f, jetzt).kennung)).toBe("vorschlaege");
    expect(zielIm(karte(k({}), f), "vorschlaege")).toBe("Neue Terminvorschläge schicken …");
  });

  it("Widerruf: auf „Widerruf bestätigen und stornieren …“", () => {
    const f = fakten({ ...auftragAusAnnahme(), meldungen: [{ art: "widerruf", am: jetzt }] });
    expect(schrittZielVon(standOhneWiedervorlage(f, jetzt).kennung)).toBe("widerruf");
    expect(zielIm(karte(k({ meldungen: [meldung("widerruf")] }), f), "widerruf")).toBe("Widerruf bestätigen und stornieren …");
  });

  it("ohne passendes Bedienelement die Überschrift, nie ein anderer Knopf", () => {
    const ueberschrift = { tagName: "H2" };
    const bereich = {
      querySelector: (sel: string) => (sel.startsWith("[data-schritt-ziel=") ? null : sel === "h2" ? ueberschrift : { tagName: "BUTTON" }),
    };
    expect(fokusZiel(bereich as unknown as ParentNode, "vorschlaege")).toBe(ueberschrift);
    expect(fokusZiel(bereich as unknown as ParentNode, null)).toBe(ueberschrift);
  });
});
