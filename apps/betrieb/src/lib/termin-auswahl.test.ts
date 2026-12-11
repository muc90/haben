import { describe, expect, it } from "vitest";
import type { Termin } from "./annahme.ts";
import { ersterMontag, fristHinweis, MAX_VORSCHLAEGE, terminText, vorschlagNummer, vorschlagUmschalten } from "./termin-auswahl.ts";

const t = (datum: string, block: Termin["block"] = "vormittag"): Termin => ({ datum, block });

describe("vorschlagUmschalten", () => {
  it("nimmt bis zu drei Vorschläge in der Reihenfolge des Klickens auf", () => {
    let auswahl: Termin[] = [];
    for (const x of [t("2027-01-13"), t("2027-01-11", "nachmittag"), t("2027-01-12")]) auswahl = vorschlagUmschalten(auswahl, x).auswahl;
    expect(auswahl).toEqual([t("2027-01-13"), t("2027-01-11", "nachmittag"), t("2027-01-12")]);
    expect(MAX_VORSCHLAEGE).toBe(3);
  });

  it("lehnt einen vierten ab und meldet es, statt still zu sperren", () => {
    const drei = [t("2027-01-11"), t("2027-01-12"), t("2027-01-13")];
    expect(vorschlagUmschalten(drei, t("2027-01-14"))).toEqual({ auswahl: drei, voll: true });
  });

  it("ein zweiter Klick nimmt heraus, die übrigen rücken auf", () => {
    const drei = [t("2027-01-11"), t("2027-01-12"), t("2027-01-13")];
    const { auswahl, voll } = vorschlagUmschalten(drei, t("2027-01-12"));
    expect(voll).toBe(false);
    expect(auswahl).toEqual([t("2027-01-11"), t("2027-01-13")]);
    expect(vorschlagNummer(auswahl, t("2027-01-13"))).toBe(2);
    expect(vorschlagNummer(auswahl, t("2027-01-12"))).toBeNull();
  });

  it("vormittags und nachmittags am selben Tag sind zwei Vorschläge", () => {
    const { auswahl } = vorschlagUmschalten([t("2027-01-11")], t("2027-01-11", "nachmittag"));
    expect(auswahl).toHaveLength(2);
  });
});

describe("fristHinweis", () => {
  const heute = "2026-12-10";
  // fruehesterTermin(10.12.) = 25.12.
  it("Privatkunde: nennt, wie viele Vorschläge vor dem ersten Tag nach der Frist liegen", () => {
    const auswahl = [t("2026-12-16"), t("2026-12-18", "nachmittag"), t("2027-01-12")];
    expect(fristHinweis(auswahl, "privat", heute)).toBe("2 von 3 Vorschlägen liegen vor dem 25.12. und gehen nur, wenn der Kunde „Sofort beginnen“ ankreuzt.");
  });

  it("Privatkunde, ein Vorschlag in der Frist: Einzahl", () => {
    expect(fristHinweis([t("2026-12-24")], "privat", heute)).toBe(
      "1 von 1 Vorschlag liegt vor dem 25.12. und geht nur, wenn der Kunde „Sofort beginnen“ ankreuzt.",
    );
  });

  it("Privatkunde, alle nach der Frist: sagt das", () => {
    expect(fristHinweis([t("2026-12-25"), t("2027-01-04")], "privat", heute)).toBe("Alle Vorschläge liegen nach der Widerrufsfrist.");
  });

  it("Firmenkunde oder keine Auswahl: kein Hinweis", () => {
    expect(fristHinweis([t("2026-12-16")], "firma", heute)).toBeNull();
    expect(fristHinweis([], "privat", heute)).toBeNull();
  });
});

describe("terminText", () => {
  it("kurz mit Wochentag und Block", () => {
    expect(terminText(t("2026-12-15"))).toBe("Di 15.12., vormittags");
    expect(terminText(t("2027-01-06", "nachmittag"))).toBe("Mi 06.01., nachmittags");
  });
});

describe("ersterMontag", () => {
  it("Montag bis Donnerstag: diese Woche; ab Freitag liegt die Woche (ohne heute) hinter uns: die nächste", () => {
    expect(ersterMontag("2026-12-07")).toBe("2026-12-07");
    expect(ersterMontag("2026-12-10")).toBe("2026-12-07");
    expect(ersterMontag("2026-12-11")).toBe("2026-12-14");
    expect(ersterMontag("2026-12-13")).toBe("2026-12-14");
  });
});
