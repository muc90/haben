import { describe, expect, it } from "vitest";
import { schritteFuer } from "./foto-schritte.ts";
import {
  abschickenSperre,
  datumKurz,
  dankeName,
  fortschritt,
  fotosText,
  marke,
  mengeLesen,
  mengeText,
  schrittErledigt,
  type SchrittWerte,
} from "./fotoseite.ts";

const schritte = schritteFuer(["fenster", "solar"]);
const s = (schluessel: string) => {
  const gefunden = schritte.find((x) => x.schluessel === schluessel);
  if (!gefunden) throw new Error(schluessel);
  return gefunden;
};
const leer: SchrittWerte = { fotoZahl: 0, werte: {} };

describe("schrittErledigt", () => {
  it("gilt mit einem Foto als erledigt", () => {
    expect(schrittErledigt(s("hausseiten"), { fotoZahl: 1, werte: {} })).toBe(true);
    expect(schrittErledigt(s("solar"), { fotoZahl: 2, werte: {} })).toBe(true);
    expect(schrittErledigt(s("hausseiten"), leer)).toBe(false);
  });

  it("zählt bei Fenstern auch eine Angabe größer 0, aber nicht 0 oder leer", () => {
    expect(schrittErledigt(s("fenster"), { fotoZahl: 0, werte: { "fenster.normal": 9 } })).toBe(true);
    expect(schrittErledigt(s("fenster"), { fotoZahl: 0, werte: { "fenster.gelaender": 0.5 } })).toBe(true);
    expect(schrittErledigt(s("fenster"), { fotoZahl: 0, werte: { "fenster.normal": 0, "fenster.klein": null } })).toBe(false);
  });

  it("verlangt bei anderen Leistungen ein Foto, eine Menge allein genügt nicht", () => {
    expect(schrittErledigt(s("solar"), { fotoZahl: 0, werte: { "solar.module": 20 } })).toBe(false);
  });

  it("gilt bei den Hinweisen mit Text als erledigt, Leerzeichen zählen nicht", () => {
    expect(schrittErledigt(s("hinweise"), { fotoZahl: 0, werte: { hinweise: "Tor hinten" } })).toBe(true);
    expect(schrittErledigt(s("hinweise"), { fotoZahl: 0, werte: { hinweise: "   " } })).toBe(false);
    expect(schrittErledigt(s("hinweise"), leer)).toBe(false);
  });
});

describe("fortschritt", () => {
  it("zählt freiwillige Schritte nur, wenn sie erledigt sind", () => {
    const f = fortschritt(schritte, (x) => x.schluessel === "hausseiten" || x.schluessel === "fenster");
    expect(f).toMatchObject({ erledigt: 2, gesamt: 3 });
    const mitHinweis = fortschritt(schritte, (x) => x.schluessel === "hinweise");
    expect(mitHinweis).toMatchObject({ erledigt: 1, gesamt: 4 });
  });

  it("nummeriert alle Schritte und markiert den ersten offenen als aktiv", () => {
    const f = fortschritt(schritte, (x) => x.schluessel === "hausseiten" || x.schluessel === "fenster");
    expect(f.eintraege.map((e) => [e.nummer, e.schritt.kurz, e.fertig, e.aktiv])).toEqual([
      [1, "Jede Hausseite", true, false],
      [2, "Fenster", true, false],
      [3, "Solaranlage", false, true],
      [4, "Schwer erreichbar", false, false],
      [5, "Zugang und Hinweise", false, false],
    ]);
  });
});

describe("marke", () => {
  it("zeigt bei erledigten Schritten ohne Angaben die Zahl der Fotos, sonst „erledigt“", () => {
    expect(marke(s("hausseiten"), 4, true)).toEqual({ text: "4 Fotos", ok: true });
    expect(marke(s("hausseiten"), 1, true)).toEqual({ text: "1 Foto", ok: true });
    expect(marke(s("fenster"), 2, true)).toEqual({ text: "erledigt", ok: true });
    expect(marke(s("hinweise"), 0, true)).toEqual({ text: "erledigt", ok: true });
  });

  it("zeigt offen oder freiwillig", () => {
    expect(marke(s("solar"), 0, false)).toEqual({ text: "offen", ok: false });
    expect(marke(s("hausseiten"), 0, false)).toEqual({ text: "offen", ok: false });
    expect(marke(s("schwer_erreichbar"), 0, false)).toEqual({ text: "freiwillig", ok: false });
    expect(marke(s("hinweise"), 0, false)).toEqual({ text: "freiwillig", ok: false });
  });
});

describe("mengeLesen und mengeText", () => {
  it("liest Komma und Punkt, leer ist null", () => {
    expect(mengeLesen("6,5")).toBe(6.5);
    expect(mengeLesen(" 12.5 ")).toBe(12.5);
    expect(mengeLesen("7")).toBe(7);
    expect(mengeLesen("")).toBeNull();
    expect(mengeLesen("  ")).toBeNull();
  });

  it("lehnt Unsinn, negative und zu große Werte ab", () => {
    expect(mengeLesen("abc")).toBe("ungueltig");
    expect(mengeLesen("-3")).toBe("ungueltig");
    expect(mengeLesen("1,2,3")).toBe("ungueltig");
    expect(mengeLesen("10000")).toBe("ungueltig");
  });

  it("schreibt Mengen mit Komma, ohne unnötige Null", () => {
    expect(mengeText(6.5)).toBe("6,5");
    expect(mengeText(6)).toBe("6");
    expect(mengeText(null)).toBe("");
  });
});

describe("Texte", () => {
  it("nimmt den Namen aus der Anrede", () => {
    expect(dankeName("Guten Tag Maria Huber")).toBe("Maria Huber");
    expect(dankeName("Hallo")).toBeNull();
  });

  it("schreibt das Datum mit Tag und Monat in deutscher Zeit", () => {
    expect(datumKurz("2027-01-07T10:00:00.000Z")).toBe("7. Januar");
    // 23:30 UTC ist in Deutschland schon der nächste Tag
    expect(datumKurz("2026-12-07T23:30:00.000Z")).toBe("8. Dezember");
  });

  it("zählt Fotos in Einzahl und Mehrzahl", () => {
    expect(fotosText(1)).toBe("1 Foto");
    expect(fotosText(7)).toBe("7 Fotos");
  });
});

describe("abschickenSperre", () => {
  it("lässt abschicken, wenn nichts offen ist", () => {
    expect(abschickenSperre({ laufend: 0, fehlgeschlagen: 0, feldFehler: false })).toBeNull();
  });

  it("wartet auf laufende Uploads", () => {
    expect(abschickenSperre({ laufend: 2, fehlgeschlagen: 0, feldFehler: false })).toBe("Bitte warten Sie, bis alle Fotos hochgeladen sind.");
  });

  it("verlangt, fehlgeschlagene Fotos erneut zu versuchen oder zu verwerfen, in Einzahl und Mehrzahl", () => {
    expect(abschickenSperre({ laufend: 0, fehlgeschlagen: 1, feldFehler: false })).toBe(
      "1 Foto wurde nicht hochgeladen. Bitte versuchen Sie es erneut oder verwerfen Sie es.",
    );
    expect(abschickenSperre({ laufend: 0, fehlgeschlagen: 3, feldFehler: true })).toBe(
      "3 Fotos wurden nicht hochgeladen. Bitte versuchen Sie es erneut oder verwerfen Sie sie.",
    );
  });

  it("meldet falsche Zahlen in den Angaben", () => {
    expect(abschickenSperre({ laufend: 0, fehlgeschlagen: 0, feldFehler: true })).toBe("Bitte prüfen Sie die markierten Angaben.");
  });
});
