import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AusschnittTag } from "../../server/versand/vorschlaege.ts";
import { TerminWahl } from "./TerminWahl.tsx";

const block = (teil: Partial<AusschnittTag["bloecke"]["vormittag"]> = {}) => ({ frei: true, ort: null, wunsch: false, inFrist: false, ...teil });
const tag = (datum: string, teil: Partial<AusschnittTag> = {}): AusschnittTag => ({
  datum,
  gesperrt: null,
  bloecke: { vormittag: block(), nachmittag: block() },
  ...teil,
});

const TAGE: AusschnittTag[] = [
  tag("2027-01-11", { bloecke: { vormittag: block({ frei: false, ort: "Tutzing" }), nachmittag: block({ ort: "Tutzing" }) } }),
  tag("2027-01-12", { bloecke: { vormittag: block({ wunsch: true }), nachmittag: block() } }),
  tag("2027-01-13", { gesperrt: "Heilige Drei Könige", bloecke: { vormittag: block({ frei: false }), nachmittag: block({ frei: false }) } }),
  tag("2027-01-14"),
  tag("2027-01-15"),
  tag("2027-01-16", { bloecke: { vormittag: block(), nachmittag: block({ frei: false }) } }),
  tag("2027-01-18"),
  tag("2027-01-19"),
  tag("2027-01-20"),
  tag("2027-01-21"),
  tag("2027-01-22"),
];

const html = (teil: Partial<Parameters<typeof TerminWahl>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(TerminWahl, {
      tage: TAGE,
      auswahl: [
        { datum: "2027-01-14", block: "nachmittag" },
        { datum: "2027-01-12", block: "vormittag" },
      ],
      gesperrt: false,
      onWahl: () => {},
      ...teil,
    }),
  );

describe("TerminWahl", () => {
  it("zwei Wochen als Gruppen mit Tageskopf, eine Spalte je Tag, Samstag nur, wenn er geliefert wird", () => {
    const h = html();
    expect(h.match(/role="group"/g)).toHaveLength(2);
    expect(h).toContain('aria-label="Woche vom 11. Januar"');
    expect(h).toContain('aria-label="Woche vom 18. Januar"');
    expect(h).toContain("Sa 16.1.");
    expect(h).not.toContain("So 17.1.");
    expect(h).toContain("--tage:6");
    expect(h).toContain("--tage:5");
  });

  it("frei ist ein Knopf mit Namen; vorgeschlagen trägt seine Nummer und ist gedrückt", () => {
    const h = html();
    expect(h).toMatch(/<button[^>]*aria-pressed="false"[^>]*>.*?Fr 15\.01\., vormittags, frei/);
    expect(h).toMatch(/<button[^>]*aria-pressed="true"[^>]*>.*?Do 14\.01\., nachmittags, Vorschlag 1/);
    expect(h).toMatch(/<button[^>]*aria-pressed="true"[^>]*>.*?Di 12\.01\., vormittags, Vorschlag 2, passt zum Wunsch/);
    expect(h).toMatch(/<span class="tw-nr" aria-hidden="true">1<\/span>/);
  });

  it("belegt zeigt den Ort des anderen Einsatzes und ist kein Knopf; der Name nennt Tag, Block, „belegt“ und den Ort", () => {
    const h = html();
    expect(h).toMatch(
      /<span class="tw-zelle tw-belegt"[^>]*><span aria-hidden="true">Tutzing<\/span><span class="visually-hidden">Mo 11\.01\., vormittags, belegt, Tutzing<\/span><\/span>/,
    );
    expect(h).not.toMatch(/<button[^>]*>[^<]*Mi 13\.01\./);
  });

  it("ein gesperrter Tag nennt seinen Grund in beiden Zellen, auch für Screenreader", () => {
    const h = html();
    expect(h.match(/<span aria-hidden="true">Heilige Drei Könige<\/span>/g)).toHaveLength(2);
    expect(h).toContain("Mi 13.01., vormittags, gesperrt: Heilige Drei Könige");
    expect(h).toContain("Mi 13.01., nachmittags, gesperrt: Heilige Drei Könige");
  });

  it("belegt ohne Ort: ein sichtbarer Strich (eigene Klasse, auch im dunklen Modus zu sehen) und ein Name", () => {
    const h = html();
    expect(h).toMatch(/<span class="tw-strich" aria-hidden="true">–<\/span><span class="visually-hidden">Sa 16\.01\., nachmittags, belegt<\/span>/);
  });

  it("passt zum Wunsch: getönt und für Screenreader genannt", () => {
    const h = html({ auswahl: [] });
    expect(h).toMatch(
      /class="tw-zelle tw-frei tw-wunsch"[^>]*><span class="tw-wunsch-zeichen" aria-hidden="true">★<\/span>.*?Di 12\.01\., vormittags, frei, passt zum Wunsch/,
    );
    expect(h).toMatch(/<span class="tw-punkt tw-punkt-wunsch" aria-hidden="true">★<\/span>\s*passt zum Wunsch/);
  });

  it("frei, aber am selben Tag schon in der Nähe: Ort im Namen", () => {
    expect(html({ auswahl: [] })).toContain("Mo 11.01., nachmittags, frei, am selben Tag in Tutzing");
  });

  it("Termine erst nach der Annahme: freie Blöcke gesperrt, keine Nummern", () => {
    const h = html({ gesperrt: true });
    expect(h).not.toContain('aria-pressed="true"');
    expect(h).toMatch(/<button[^>]*disabled=""/);
  });

  it("Tage bis heute sind nicht wählbar: sichtbar gesperrt, aria-disabled, der Name sagt warum", () => {
    const h = html({ heute: "2027-01-12" });
    expect(h).toMatch(
      /<button type="button" class="tw-zelle tw-zu" aria-disabled="true"[^>]*><span class="visually-hidden">Mo 11\.01\., vormittags, vorbei<\/span><\/button>/,
    );
    expect(h).toMatch(/aria-disabled="true"[^>]*><span class="visually-hidden">Di 12\.01\., vormittags, heute, nicht mehr vorzuschlagen<\/span>/);
    expect(h).not.toContain("Tutzing</span>");
    expect(h).not.toMatch(/tw-wunsch[^>]*>.*?<span class="visually-hidden">Di 12\.01\./);
  });

  it("kein freier Block in den zwei Wochen: sagt es in einem Satz", () => {
    const voll = TAGE.map((t) => ({ ...t, bloecke: { vormittag: block({ frei: false }), nachmittag: block({ frei: false }) } }));
    expect(html({ tage: voll, auswahl: [] })).toContain("In diesen zwei Wochen ist kein Block frei.");
  });
});
