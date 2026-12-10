// Regressionen aus dem Abschluss-Review: Überbuchung überall gleich (nur Überlauf über das Blockende ist „überbucht“)
// und Einträge hinter einem Einsatz über den ganzen Tag zählen zum Nachmittag.
import { describe, expect, it } from "vitest";
import { restText } from "./liste.ts";
import { tagesablauf } from "./tagesablauf.ts";
import { eintrag, fahrtWieImEntwurf, ORTE, PLANUNG } from "./testdaten.ts";
import { type Eintrag, TAGSTATUS_LEER } from "./typen.ts";
import { auslastung, freiKurz } from "./zeitleiste.ts";

const tag = (ein: Eintrag[]) => tagesablauf("2026-12-15", ein, PLANUNG, ORTE.Hausham, TAGSTATUS_LEER, fahrtWieImEntwurf, null);

describe("fehlt nur der Puffer, ist der Block überall „voll“", () => {
  const ein = [eintrag({ id: "x", art: "einsatz", block: "vormittag", reihenfolge: 1, dauerMinuten: 200, ort: ORTE.Hausham })];
  const t = tag(ein);

  it("Kern: frei −10, voll, kein Überlauf", () => {
    expect(t.frei.vormittag).toBe(-10);
    expect(t.status.vormittag).toBe("voll");
    expect(t.segmente.some((s) => s.ueberBlockende)).toBe(false);
  });

  it("Handy/2 Wochen: „voll“ statt „überbucht“", () => {
    expect(restText(t.frei.vormittag, true, t.status.vormittag === "ueberbucht")).toBe("voll");
  });

  it("Zeitleiste: kein Rot, „voll“", () => {
    expect(auslastung(t, ein, PLANUNG, "vormittag")).toEqual({ prozent: 100, ueber: false, leer: false });
    expect(freiKurz(t.frei.vormittag, true, t.status.vormittag === "ueberbucht")).toEqual({ text: "voll", ton: "voll" });
  });

  it("echte Überbuchung bleibt rot", () => {
    expect(restText(-22, true, true)).toBe("überbucht 20 Min.");
    expect(freiKurz(-22, true, true)).toEqual({ text: "über 0:20", ton: "ueber" });
  });
});

describe("Eintrag hinter einem Einsatz über den ganzen Tag (Review)", () => {
  const gross = eintrag({ id: "gross", art: "einsatz", block: "vormittag", reihenfolge: 1, dauerMinuten: 300, ganzerTag: true });
  const bes = (block: "vormittag" | "nachmittag", reihenfolge: number) => eintrag({ id: "bes", art: "besichtigung", block, reihenfolge, dauerMinuten: 30 });

  it("zählt zum Nachmittag: gleiches Ergebnis wie dieselbe Besichtigung im Nachmittag", () => {
    const imVormittag = tag([gross, bes("vormittag", 2)]);
    const imNachmittag = tag([gross, bes("nachmittag", 1)]);
    expect(imVormittag.status.vormittag).not.toBe("ueberbucht");
    expect(imVormittag.segmente.find((s) => s.eintragId === "bes")).toEqual({
      art: "besichtigung",
      eintragId: "bes",
      start: 860,
      ende: 890,
      block: "nachmittag",
    });
    expect(imVormittag).toEqual(imNachmittag);
  });

  it("mit Ort: Fahrt und Besichtigung ebenso", () => {
    const g = { ...gross, ort: ORTE.Hausham };
    const b = (block: "vormittag" | "nachmittag", r: number) => ({ ...bes(block, r), ort: ORTE.Miesbach });
    expect(tag([g, b("vormittag", 2)])).toEqual(tag([g, b("nachmittag", 1)]));
  });
});
