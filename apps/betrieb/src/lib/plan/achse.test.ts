import { describe, expect, it } from "vitest";
import { ACHSE_STANDARD, achseFuer, blockFenster, gezeichnet, LUECKE, py, rechtecke, stunden } from "./achse.ts";
import type { Segment } from "./typen.ts";

const P = { vormittagAb: 480, nachmittagAb: 780, blockMinuten: 240 };
const seg = (art: Segment["art"], start: number, ende: number, extra: Partial<Segment> = {}): Segment => ({
  art,
  start,
  ende,
  block: start < 780 ? "vormittag" : "nachmittag",
  ...extra,
});

describe("Zeitachse", () => {
  it("legt Minuten mit 1,2 px je Minute ab 7 Uhr ab", () => {
    expect(py(ACHSE_STANDARD, 420)).toBe(0);
    expect(py(ACHSE_STANDARD, 480)).toBe(72);
    expect(py(ACHSE_STANDARD, 1080)).toBe(792);
    expect(stunden(ACHSE_STANDARD)).toEqual([420, 480, 540, 600, 660, 720, 780, 840, 900, 960, 1020, 1080]);
  });

  it("geht 7–18 Uhr und wächst auf volle Stunden, wenn Blöcke oder Einträge darüber hinaus reichen", () => {
    expect(achseFuer(P, [])).toEqual({ von: 420, bis: 1080 });
    expect(achseFuer(P, [[seg("einsatz", 950, 1110)]])).toEqual({ von: 420, bis: 1140 });
    expect(achseFuer(P, [[seg("fahrt", 400, 420)]])).toEqual({ von: 360, bis: 1080 });
    expect(achseFuer({ vormittagAb: 390, nachmittagAb: 780, blockMinuten: 300 }, [])).toEqual({ von: 360, bis: 1080 });
  });

  it("zeichnet die Blockfenster nach den Einstellungen", () => {
    expect(blockFenster(ACHSE_STANDARD, P)).toEqual([
      { block: "vormittag", top: 72, hoehe: 288 },
      { block: "nachmittag", top: 432, hoehe: 288 },
    ]);
  });
});

describe("Segmente als Rechtecke", () => {
  const tag = [
    seg("fahrt", 465, 480, { fahrt: { meter: 9000, sekunden: 900, geschaetzt: false, vonId: "start", nachId: "a" } }),
    seg("einsatz", 480, 575, { eintragId: "a" }),
    seg("fahrt", 575, 590, { fahrt: { meter: 9000, sekunden: 900, geschaetzt: true, vonId: "a", nachId: "b" } }),
    seg("besichtigung", 590, 620, { eintragId: "b" }),
    seg("frei", 620, 690),
    seg("mittagspause", 720, 780, { eintragId: "mittag" }),
  ];
  const r = rechtecke(ACHSE_STANDARD, tag);

  it("liegt nach Uhrzeit, Höhe nach Dauer minus 3 px Lücke", () => {
    expect(r.map((x) => [x.segment.art, x.top, x.hoehe])).toEqual([
      ["fahrt", 54, 15],
      ["einsatz", 72, 111],
      ["fahrt", 186, 15],
      ["besichtigung", 204, 33],
      ["frei", 240, 81],
      ["mittagspause", 360, 69],
    ]);
    // Zwischen zwei bündigen Rechtecken bleibt genau die Lücke
    for (let i = 1; i < 5; i++) expect((r[i]?.top ?? 0) - ((r[i - 1]?.top ?? 0) + (r[i - 1]?.hoehe ?? 0))).toBe(LUECKE);
  });

  it("wählt den Inhalt nach Höhe: kurz, mittel, lang; Textzeilen für Fahrt und frei", () => {
    expect(r[1]?.groesse).toBe("lang");
    expect(r[3]?.groesse).toBe("kurz");
    expect(r[5]?.groesse).toBe("lang");
    expect(rechtecke(ACHSE_STANDARD, [seg("einsatz", 480, 525)])[0]?.groesse).toBe("mittel");
    expect(r[0]?.zeilen).toBe(1);
    expect(r[4]?.zeilen).toBe(3);
    expect(rechtecke(ACHSE_STANDARD, [seg("fahrt", 480, 510)])[0]?.zeilen).toBe(2);
    expect(rechtecke(ACHSE_STANDARD, [seg("frei", 480, 500)])[0]?.zeilen).toBe(1);
    expect(rechtecke(ACHSE_STANDARD, [seg("frei", 480, 520)])[0]?.zeilen).toBe(2);
  });

  it("verlängert eine kurze Fahrt nach oben auf 16 px, wenn darüber Platz ist, sonst nicht", () => {
    const frei = rechtecke(ACHSE_STANDARD, [seg("fahrt", 470, 480), seg("einsatz", 480, 600)]);
    expect([frei[0]?.top, frei[0]?.hoehe]).toEqual([56, 13]);
    const eng = rechtecke(ACHSE_STANDARD, [seg("einsatz", 480, 575), seg("fahrt", 575, 580), seg("einsatz", 580, 600)]);
    expect([eng[1]?.top, eng[1]?.hoehe, eng[1]?.zeilen]).toEqual([186, 3, 0]);
  });

  it("hält Termine mindestens 20 px hoch, aber nie über den nächsten hinaus", () => {
    expect(rechtecke(ACHSE_STANDARD, [seg("blockiert", 600, 610)])[0]?.hoehe).toBe(20 - LUECKE);
    const zwei = rechtecke(ACHSE_STANDARD, [seg("blockiert", 600, 610), seg("einsatz", 615, 700)]);
    expect(zwei[0]?.hoehe).toBe(18 - LUECKE);
  });

  it("ein Einsatz über den ganzen Tag ergibt zwei Rechtecke um die Mittagspause; nur das erste trägt den Namen", () => {
    const ganz = rechtecke(ACHSE_STANDARD, [
      seg("einsatz", 480, 720, { eintragId: "x" }),
      seg("mittagspause", 720, 780),
      seg("einsatz", 780, 900, { eintragId: "x" }),
    ]);
    expect(ganz.map((x) => x.erstes)).toEqual([true, true, false]);
  });

  it("sehr kleine Höhen bleiben sichtbar", () => {
    expect(gezeichnet(4)).toBe(3);
    expect(gezeichnet(1)).toBe(2);
    expect(gezeichnet(10)).toBe(7);
  });
});

describe("Puffer auf der Zeitachse", () => {
  it("liegt nach Uhrzeit unter den anderen Rechtecken und verschiebt nichts (eine kurze Fahrt darf darüber liegen)", () => {
    const fahrt = seg("fahrt", 701, 720, { fahrt: { meter: 9000, sekunden: 1140, geschaetzt: false, vonId: "a", nachId: "b" } });
    const ohne = rechtecke(ACHSE_STANDARD, [seg("einsatz", 480, 690, { eintragId: "a" }), fahrt]);
    const mit = rechtecke(ACHSE_STANDARD, [seg("einsatz", 480, 690, { eintragId: "a" }), seg("puffer", 690, 720), fahrt]);
    expect(mit.filter((x) => x.segment.art !== "puffer")).toEqual(ohne);
    const p = mit.find((x) => x.segment.art === "puffer");
    expect(p && [p.top, p.hoehe, p.zeilen]).toEqual([324, 33, 2]);
    // Text nach Höhe: 30 Min. „Puffer · 30 Min.“, 15 Min. nur „Puffer“, 8 Min. nichts
    expect(rechtecke(ACHSE_STANDARD, [seg("puffer", 705, 720)])[0]?.zeilen).toBe(1);
    expect(rechtecke(ACHSE_STANDARD, [seg("puffer", 712, 720)])[0]?.zeilen).toBe(0);
  });
});
