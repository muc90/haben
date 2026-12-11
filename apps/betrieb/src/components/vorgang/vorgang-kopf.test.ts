import { readFileSync } from "node:fs";
import { type AnchorHTMLAttributes, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { tag } from "../../lib/eingang-faktenlagen.ts";
import { type EingangFakten, eingangStand, standOhneWiedervorlage } from "../../lib/eingang-stand.ts";
import { mitEingang } from "../../lib/vorgang-testdaten.ts";
import { vorgangWeg } from "../../lib/vorgang-weg.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import { EinfacherVerweis } from "../verweis.tsx";
import { MehrMenue, zusammenfuehrbar } from "./MehrMenue.tsx";
import { Reiter } from "./Reiter.tsx";
import type { ReiterId } from "./reiter.ts";
import { type HauptAktionen, VorgangKopf } from "./VorgangKopf.tsx";
import { VorgangWeg } from "./VorgangWeg.tsx";

const jetzt = new Date("2026-12-10T09:00:00Z");
const nichts = () => {};
const aktionen: HauptAktionen = { Verweis: EinfacherVerweis, busy: false, onKalkulieren: nichts, onFotoLink: nichts, onZusammenfuehren: nichts };

const FOTOS_DA: Partial<EingangFakten> = { link: { stand: "erledigt", gueltigBis: null }, fotos: { alle: 5, inhaber: 0, zuletzt: tag("2026-12-03") } };

function kopf(a: AnfrageDetail) {
  return renderToStaticMarkup(
    createElement(VorgangKopf, {
      anfrage: a,
      stand: eingangStand(a.eingang, jetzt),
      arbeit: standOhneWiedervorlage(a.eingang, jetzt),
      aktionen,
      mehr: createElement("span", null, "Menü"),
    }),
  );
}

const primaer = (html: string) => [...html.matchAll(/<(a|button)\b[^>]*class="[^"]*\bbtn-primary\b[^"]*"[^>]*>(.*?)<\/\1>/g)].map((m) => m[2]);

describe("Hauptknopf zum Reiter, der gerade offen ist", () => {
  it("ist ein Knopf, der zum Bereich rollt und den Fokus dorthin setzt, kein Verweis auf dieselbe Seite", async () => {
    const { HauptKnopf } = await import("./VorgangKopf.tsx");
    const schritt = { art: "seite" as const, text: "Auftrag öffnen", textSeite: "Widerruf bearbeiten", ziel: "termine" as const };
    let gerufen = 0;
    const im = {
      ...aktionen,
      reiter: "termine",
      onZumReiter: () => {
        gerufen += 1;
      },
    };
    const knopf = renderToStaticMarkup(createElement(HauptKnopf, { schritt, anfrage: { id: "a1", angebot: null }, aktionen: im }));
    expect(knopf).toMatch(/^<button type="button" class="btn btn-primary"[^>]*>Widerruf bearbeiten<\/button>$/);
    const anders = renderToStaticMarkup(
      createElement(HauptKnopf, { schritt, anfrage: { id: "a1", angebot: null }, aktionen: { ...im, reiter: "uebersicht" } }),
    );
    expect(anders).toMatch(/^<a[^>]*href="\/anfragen\/a1\?reiter=termine"/);
    expect(gerufen).toBe(0);
  });
});

describe("VorgangKopf", () => {
  it("zeigt bei „Fotos da“ genau einen Hauptknopf mit dem Schritt aus eingangStand", () => {
    const a = mitEingang(FOTOS_DA);
    const html = kopf(a);
    expect(eingangStand(a.eingang, jetzt).schritt?.text).toBe("Kalkulieren");
    expect(primaer(html)).toEqual(["Kalkulieren"]);
    expect(html).toContain('<span class="status-text">Fotos da</span>');
  });

  it("zeigt bei „abgesagt“ keinen Hauptknopf, aber den Status", () => {
    const html = kopf(mitEingang({ status: "abgesagt" }));
    expect(primaer(html)).toEqual([]);
    expect(html).not.toContain("btn-primary");
    expect(html).toContain('<span class="status-text">Abgesagt</span>');
  });

  it("zeigt die Auskunft zum Status, die die Unterzeile nicht schon nennt", () => {
    const html = kopf(mitEingang(FOTOS_DA));
    expect(html).toMatch(/<span class="status-text">Fotos da<\/span><\/span><span class="status-detail" title="5 Fotos">5 Fotos<\/span>/);
    const entwurf = { status: "entwurf" as const, geaendertAm: tag("2026-12-06"), festgeschriebenAm: null, bruttoCent: null };
    expect(kopf(mitEingang({ angebot: entwurf, wiedervorlage: "2026-12-08" }))).toContain(">fällig seit 08.12.</span>");
  });

  it("behält bei fälliger Wiedervorlage den Hauptknopf der Arbeit, das Statuswort bleibt „Wiedervorlage“", () => {
    const entwurf = { status: "entwurf" as const, geaendertAm: tag("2026-12-06"), festgeschriebenAm: null, bruttoCent: null };
    const a = mitEingang(
      { angebot: entwurf, wiedervorlage: "2026-12-10" },
      { angebot: { status: "entwurf", nummer: null, summeCent: 0, warnung: null, versand: null } },
    );
    const html = kopf(a);
    expect(primaer(html)).toEqual(["Weiterrechnen"]);
    expect(html).toContain('<span class="status-text">Wiedervorlage</span>');
    expect(primaer(kopf(mitEingang({ status: "abgesagt", wiedervorlage: "2026-12-08" })))).toEqual([]);
  });

  it("nennt den Hauptknopf ohne E-Mail-Adresse „Foto-Link erstellen“", () => {
    expect(primaer(kopf(mitEingang({}, {})))).toEqual(["Foto-Link senden"]);
    expect(primaer(kopf(mitEingang({ email: null }, { email: null })))).toEqual(["Foto-Link erstellen"]);
  });

  it("führt ein vorhandenes Angebot als Link, „Anrufen“ als tel:-Link", () => {
    const entwurf = { status: "entwurf" as const, geaendertAm: tag("2026-12-06"), festgeschriebenAm: null, bruttoCent: null };
    const mitAngebot = kopf(mitEingang({ angebot: entwurf }, { angebot: { status: "entwurf", nummer: null, summeCent: 0, warnung: null, versand: null } }));
    expect(mitAngebot).toMatch(/<a href="\/anfragen\/a1\/angebot" class="btn btn-primary">Weiterrechnen<\/a>/);
    const anrufen = kopf(mitEingang({ gelesen: false, telefon: "0160 4471208" }));
    expect(anrufen).toMatch(/<a href="tel:01604471208" class="btn btn-primary">.*Anrufen<\/a>/);
  });

  it("zeigt Zurück-Link, Unterzeile und das Menü", () => {
    const html = kopf(mitEingang(FOTOS_DA));
    expect(html).toContain('<a href="/eingang" class="zurueck">‹ Eingang</a>');
    expect(html).toContain("Hausham · Fenster · Website · Eingang 01.12.2026, 11:00");
    expect(html).toContain("<span>Menü</span>");
  });

  it("bricht einen Namen mit 80 Zeichen um, statt seitlich überzulaufen", () => {
    const name = "Maximiliane Theresia Wilhelmine von Hohenzollern-Sigmaringen-Oberschwaben-Altbay";
    expect(name).toHaveLength(80);
    const html = kopf(mitEingang(FOTOS_DA, { name }));
    expect(html).toContain(`<h1 class="vorgang-name">${name}</h1>`);
    const css = readFileSync(new URL("../../styles/vorgang.css", import.meta.url), "utf8");
    expect(css).toMatch(/\.vorgang-name \{[^}]*overflow-wrap: anywhere/);
  });
});

describe("VorgangWeg", () => {
  it("zeigt acht Schritte, genau einer ist der aktuelle", () => {
    const html = renderToStaticMarkup(createElement(VorgangWeg, { schritte: vorgangWeg(mitEingang(FOTOS_DA), jetzt) }));
    // Benannter Rahmen; in den Tab-Weg kommt er erst, wenn die Leiste im Browser wirklich rollt (am Handy)
    expect(html).toMatch(/^<div class="vorgang-weg-rahmen" role="group" aria-label="Weg des Vorgangs"><ol class="vorgang-weg">/);
    expect(html.match(/<li\b/g)).toHaveLength(8);
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    expect(html).toMatch(/<li class="weg-jetzt" aria-current="step"><b>Angebot<\/b>/);
  });

  it("ohne aktuellen Schritt (abgesagt) trägt keiner aria-current", () => {
    const html = renderToStaticMarkup(createElement(VorgangWeg, { schritte: vorgangWeg(mitEingang({ status: "abgesagt" }), jetzt) }));
    expect(html.match(/<li\b/g)).toHaveLength(8);
    expect(html).not.toContain("aria-current");
  });
});

const ReiterVerweis = ({ reiter, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { reiter: ReiterId }) =>
  createElement("a", { href: `?reiter=${reiter}`, ...rest });

describe("Reiter", () => {
  const html = renderToStaticMarkup(createElement(Reiter, { aktiv: "fotos", fotoAnzahl: 5, Verweis: ReiterVerweis, onTaste: nichts }));

  it("sind Links mit role=tab, nur der gewählte ist ausgewählt und im Tab-Weg", () => {
    expect(html).toMatch(/^<div class="vorgang-reiter" role="tablist" aria-label="Bereiche der Anfrage">/);
    expect(html.match(/role="tab"/g)).toHaveLength(7);
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(html).toMatch(/<a href="\?reiter=fotos" role="tab" id="reiter-fotos" aria-selected="true" aria-controls="reiter-inhalt" tabindex="0"[^>]*>Fotos/);
    expect(html).toMatch(/<a href="\?reiter=verlauf" role="tab" id="reiter-verlauf" aria-selected="false" tabindex="-1"[^>]*>Verlauf<\/a>/);
    expect(html).not.toContain("Nachkalkulation");
  });

  it("nennt die Zahl der Fotos am Reiter", () => {
    expect(html).toMatch(/Fotos<span class="reiter-zahl">5<\/span><\/a>/);
  });
});

describe("MehrMenue", () => {
  const menue = (status: string) =>
    renderToStaticMarkup(
      createElement(MehrMenue, {
        status,
        name: "Maria Huber",
        busy: false,
        zusammenfuehrbar: true,
        wiedervorlage: null,
        onSetzen: nichts,
        onZusammenfuehren: nichts,
        onNotiz: nichts,
        onWiedervorlage: nichts,
      }),
    );

  it("ist ein Menüknopf „Mehr …“", () => {
    expect(menue("offen")).toMatch(/<button[^>]*class="btn"[^>]*aria-haspopup="menu" aria-expanded="false"[^>]*>Mehr …<\/button>/);
  });

  it("lässt nur Anfragen ohne Angebot, Auftrag und Besichtigungstermin zusammenführen", () => {
    const f = mitEingang({}).eingang;
    expect(zusammenfuehrbar(f)).toBe(true);
    expect(zusammenfuehrbar({ ...f, status: "besichtigung" })).toBe(true);
    expect(zusammenfuehrbar({ ...f, status: "abgesagt" })).toBe(false);
    expect(zusammenfuehrbar({ ...f, angebot: { status: "entwurf", geaendertAm: jetzt, festgeschriebenAm: null, bruttoCent: null } })).toBe(false);
    expect(zusammenfuehrbar({ ...f, besichtigung: { datum: "2026-12-14", block: "vormittag" } })).toBe(false);
  });
});
