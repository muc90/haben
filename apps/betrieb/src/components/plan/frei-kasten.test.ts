import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ACHSE_STANDARD, rechtecke } from "../../lib/plan/achse.ts";
import { FreiKasten } from "./FreiKasten.tsx";

const kasten = (minuten: number, o: { kurz?: boolean } = {}) => {
  const [r] = rechtecke(ACHSE_STANDARD, [{ art: "frei", start: 600, ende: 600 + minuten, block: "vormittag" }]);
  if (!r) throw new Error("kein Rechteck");
  return renderToStaticMarkup(createElement(FreiKasten, { r, passt: true, nah: true, blockName: "Mo vormittags", kurz: o.kurz }));
};
/** Was gezeichnet wird: ohne Tooltip und ohne Text für Hilfstechnik */
const sichtbar = (html: string) => html.replace(/<span class="visually-hidden">[^<]*<\/span>/, "").replace(/ title="[^"]*"/, "");

describe("Freies Kästchen: nie überlaufen", () => {
  it("einzeilig (20 Min.): Dauer und Zeichen, die Wörter „passt“/„in der Nähe“ nur im Tooltip und für Hilfstechnik", () => {
    const h = kasten(20, { kurz: true });
    expect(sichtbar(h)).not.toContain("passt<");
    expect(sichtbar(h)).not.toContain("in der Nähe");
    expect(sichtbar(h)).toContain('<span class="frei-dauer">0:20</span>');
    expect(h).toContain('title="Mo vormittags: frei 20 Min., passt, in der Nähe');
    expect(h).toContain('<span class="visually-hidden">Mo vormittags: frei 20 Min., passt, in der Nähe</span>');
  });

  it("Zeile mit „frei“ (30 Min.): das Wort lässt sich schmal ausblenden; hoch (60 Min.): gestapelt mit Wörtern", () => {
    expect(kasten(30, { kurz: true })).toContain(
      '<span aria-hidden="true" class="frei-zeile"><span class="frei-dauer"><span class="frei-wort">frei </span>0:30</span>',
    );
    const hoch = kasten(60);
    expect(hoch).toContain('class="frei-stapel"');
    expect(hoch).toContain('<span class="frei-wort"> passt</span>');
    expect(hoch).toContain('<span class="frei-wort"> in der Nähe</span>');
  });
});
