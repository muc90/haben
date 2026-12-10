import { describe, expect, it } from "vitest";
import { plusTage } from "./datum.ts";
import { tagesablauf } from "./tagesablauf.ts";
import { eintrag, fahrtWieImEntwurf, MONTAG, ORTE, PLANUNG } from "./testdaten.ts";
import { TAGSTATUS_LEER } from "./typen.ts";
import { auslastung, blockInZelle, freiKurz, haelfteMarken, imBlock, monatGetoent, monatInZeile, wochenZeilen } from "./zeitleiste.ts";

const tag = (datum: string, ein = MONTAG.slice()) => tagesablauf(datum, ein, PLANUNG, ORTE.Hausham, TAGSTATUS_LEER, fahrtWieImEntwurf, null);

describe("Zeitleiste: Auslastung je Block", () => {
  it("rechnet belegte Zeit gegen Blocklänge ohne Puffer (Restzeit aus dem Planungskern)", () => {
    const mo = tag("2026-12-14");
    // Vormittag: Hofer 8:00–9:35, Fahrt 15 Min., Rieder 9:50–10:20; frei 10:20–12:00 = 100 − 30 Puffer = 70 von 210
    expect(mo.frei.vormittag).toBe(70);
    expect(auslastung(mo, MONTAG, PLANUNG, "vormittag")).toEqual({ prozent: 67, ueber: false, leer: false });
    // Nachmittag: Bichler 13:00–15:50; frei 70 − 30 = 40 von 210
    expect(mo.frei.nachmittag).toBe(40);
    expect(auslastung(mo, MONTAG, PLANUNG, "nachmittag")).toEqual({ prozent: 81, ueber: false, leer: false });
  });

  it("zeigt einen Block ohne Einträge als leer, auch wenn die Mittagspause darin liegt", () => {
    const di = tag("2026-12-15", []);
    expect(auslastung(di, [], PLANUNG, "vormittag")).toEqual({ prozent: 0, ueber: false, leer: true });
    const spaet = { ...PLANUNG, mittag: { an: true, ab: 840, minuten: 60 } };
    const mi = tagesablauf("2026-12-16", [], spaet, ORTE.Hausham, TAGSTATUS_LEER, fahrtWieImEntwurf, null);
    expect(auslastung(mi, [], spaet, "nachmittag")).toEqual({ prozent: 0, ueber: false, leer: true });
  });

  it("hält den Balken bei 100 % und meldet Überbuchung", () => {
    const lang = [eintrag({ id: "x", art: "einsatz", block: "vormittag", dauerMinuten: 260, ort: ORTE.Hausham })];
    const t = tag("2026-12-15", lang);
    expect(t.frei.vormittag).toBeLessThan(0);
    expect(auslastung(t, lang, PLANUNG, "vormittag")).toEqual({ prozent: 100, ueber: true, leer: false });
  });

  it("zählt an einem gesperrten Tag nichts", () => {
    const so = tagesablauf("2026-12-25", MONTAG.slice(), PLANUNG, ORTE.Hausham, TAGSTATUS_LEER, fahrtWieImEntwurf, null);
    expect(so.gesperrt).toBe("feiertag");
    expect(auslastung(so, MONTAG, PLANUNG, "vormittag")).toEqual({ prozent: 0, ueber: false, leer: true });
  });
});

describe("Zeitleiste: Einträge im Block", () => {
  it("ordnet Einsatz nach Block, Blockiert nach Uhrzeit, ganzen Tag beiden Blöcken zu", () => {
    const [hofer, , bichler] = MONTAG;
    expect(imBlock(hofer, PLANUNG, "vormittag")).toBe(true);
    expect(imBlock(hofer, PLANUNG, "nachmittag")).toBe(false);
    expect(imBlock(bichler, PLANUNG, "nachmittag")).toBe(true);
    const ganz = eintrag({ id: "g", art: "einsatz", block: "vormittag", ganzerTag: true });
    expect([imBlock(ganz, PLANUNG, "vormittag"), imBlock(ganz, PLANUNG, "nachmittag")]).toEqual([true, true]);
    const zehn = eintrag({ id: "b", art: "blockiert", startMinuten: 600, dauerMinuten: 60 });
    expect([imBlock(zehn, PLANUNG, "vormittag"), imBlock(zehn, PLANUNG, "nachmittag")]).toEqual([true, false]);
    // 12:30–13:00 liegt zwischen den Blöcken
    const dazwischen = eintrag({ id: "c", art: "blockiert", startMinuten: 750, dauerMinuten: 30 });
    expect([imBlock(dazwischen, PLANUNG, "vormittag"), imBlock(dazwischen, PLANUNG, "nachmittag")]).toEqual([false, false]);
    const tagLang = eintrag({ id: "d", art: "blockiert", startMinuten: null, dauerMinuten: 0 });
    expect([imBlock(tagLang, PLANUNG, "vormittag"), imBlock(tagLang, PLANUNG, "nachmittag")]).toEqual([true, true]);
    expect(imBlock(eintrag({ id: "m", art: "mittagspause", startMinuten: 600, dauerMinuten: 60 }), PLANUNG, "vormittag")).toBe(false);
  });
});

describe("Zeitleiste: Wochen als Zeilen", () => {
  it("teilt die Tage in Wochen ab Montag mit Kalenderwoche", () => {
    const tage = Array.from({ length: 14 }, (_, i) => ({ datum: plusTage("2026-12-28", i) }));
    const zeilen = wochenZeilen(tage);
    expect(zeilen.map((z) => [z.montag, z.kw, z.tage.length])).toEqual([
      ["2026-12-28", 53, 7],
      ["2027-01-04", 1, 7],
    ]);
  });
});

describe("Zeitleiste: freie Zeit kurz", () => {
  it("rundet auf 5 Min. ab, „voll“ unter 15 Min., „über …“ bei Überbuchung", () => {
    expect(freiKurz(210, false, false)).toEqual({ text: "3:30 frei", ton: "frei" });
    expect(freiKurz(67, true, false)).toEqual({ text: "1:05 frei", ton: "frei" });
    expect(freiKurz(44, true, false)).toEqual({ text: "0:40 frei", ton: "frei" });
    expect(freiKurz(14, true, false)).toEqual({ text: "voll", ton: "voll" });
    expect(freiKurz(-22, true, true)).toEqual({ text: "über 0:20", ton: "ueber" });
    expect(freiKurz(-2, true, true)).toEqual({ text: "über 0:05", ton: "ueber" });
  });
});

describe("Zeitleiste: Ablegen auf eine Tageshälfte", () => {
  // Zelle 104 px, oben 22 px Kopf (4 Rand + 18 Zeile), darunter zwei gleich hohe Hälften
  it("findet die Hälfte unter dem Zeiger; der Kopf zählt zum Vormittag", () => {
    expect(blockInZelle(0, 104, 22)).toBe("vormittag");
    expect(blockInZelle(21, 104, 22)).toBe("vormittag");
    expect(blockInZelle(62, 104, 22)).toBe("vormittag");
    expect(blockInZelle(63, 104, 22)).toBe("nachmittag");
    expect(blockInZelle(103, 104, 22)).toBe("nachmittag");
    expect(blockInZelle(200, 104, 22)).toBe("nachmittag");
  });

  const mo = tag("2026-12-14");
  const leer = { vorbei: false, gesperrt: false, hier: null };
  it("„passt“, wenn ein Kästchen des Blocks passt; „in der Nähe“ nach den Hinweisen; „hier“ unter dem Zeiger", () => {
    const vmKasten = mo.segmente.find((s) => s.art === "frei" && s.block === "vormittag")?.start ?? -1;
    const h = { passt: [vmKasten], nah: ["nachmittag" as const] };
    expect(haelfteMarken(mo, "vormittag", h, leer)).toEqual({ passt: true, nah: false, hier: false, ganzerTag: false });
    expect(haelfteMarken(mo, "nachmittag", h, leer)).toEqual({ passt: false, nah: true, hier: false, ganzerTag: false });
    expect(haelfteMarken(mo, "nachmittag", h, { ...leer, hier: "nachmittag" })).toEqual({ passt: false, nah: true, hier: true, ganzerTag: false });
    expect(haelfteMarken(mo, "vormittag", undefined, leer)).toEqual({ passt: false, nah: false, hier: false, ganzerTag: false });
  });

  it("vorbei oder gesperrt: keine Hervorhebung, auch nicht unter dem Zeiger", () => {
    const h = { passt: mo.segmente.filter((s) => s.art === "frei").map((s) => s.start), nah: ["vormittag" as const, "nachmittag" as const] };
    const aus = { passt: false, nah: false, hier: false, ganzerTag: false };
    expect(haelfteMarken(mo, "vormittag", h, { vorbei: true, gesperrt: false, hier: "vormittag" })).toEqual(aus);
    expect(haelfteMarken(mo, "nachmittag", h, { vorbei: false, gesperrt: true, hier: "nachmittag" })).toEqual(aus);
  });
});

describe("Zeitleiste: ganzer Tag", () => {
  it("passt ein langer Auftrag über den ganzen Tag, tragen beide Hälften „passt“ als eine Einheit, auch ohne freies Kästchen", () => {
    const mo = tag("2026-12-14");
    const h = { passt: [], nah: [], ganzerTag: true };
    const leer = { vorbei: false, gesperrt: false, hier: null };
    const ganz = { passt: true, nah: false, hier: false, ganzerTag: true };
    expect(haelfteMarken(mo, "vormittag", h, leer)).toEqual(ganz);
    expect(haelfteMarken(mo, "nachmittag", h, leer)).toEqual(ganz);
    expect(haelfteMarken(mo, "nachmittag", h, { ...leer, gesperrt: true })).toEqual({ passt: false, nah: false, hier: false, ganzerTag: false });
  });
});

describe("Zeitleiste: Monate", () => {
  it("tönt jeden zweiten Monat (gerade Monate), damit die Grenze wie im Kalender sichtbar ist", () => {
    expect(monatGetoent("2026-12-31")).toBe(true);
    expect(monatGetoent("2027-01-01")).toBe(false);
    expect(monatGetoent("2027-02-01")).toBe(true);
  });

  it("nennt den Monat in der KW-Spalte, wo er beginnt, und in der ersten Zeile", () => {
    const zeilen = wochenZeilen(Array.from({ length: 28 }, (_, i) => ({ datum: plusTage("2026-12-14", i) })));
    expect(zeilen.map((z, i) => monatInZeile(z.tage, i === 0))).toEqual([12, null, 1, null]);
  });
});
