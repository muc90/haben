import { describe, expect, it } from "vitest";
import { wunschText, wunschZeitraum } from "./wunsch.ts";

// Heute: Do 10.12.2026 (Ostern 2027 ist am 28.3., Karfreitag 26.3., Ostermontag 29.3.)
const HEUTE = "2026-12-10";

describe("Wunschzeitraum aus dem Text der Anfrage", () => {
  const faelle: [string, string, string, string][] = [
    ["möglichst bald", "2026-12-10", "2026-12-24", "möglichst bald"],
    ["Sofort", "2026-12-10", "2026-12-24", "möglichst bald"],
    ["ASAP bitte", "2026-12-10", "2026-12-24", "möglichst bald"],
    ["so schnell wie möglich", "2026-12-10", "2026-12-24", "möglichst bald"],
    ["Frühjahr", "2027-03-01", "2027-05-31", "Frühjahr"],
    ["am liebsten im Frühling", "2027-03-01", "2027-05-31", "Frühjahr"],
    ["Fruehjahr", "2027-03-01", "2027-05-31", "Frühjahr"],
    ["Sommer", "2027-06-01", "2027-08-31", "Sommer"],
    ["im Herbst", "2027-09-01", "2027-11-30", "Herbst"],
    // Mitten im Winter: ab heute bis Ende Februar
    ["Winter", "2026-12-10", "2027-02-28", "Winter"],
    // Acht Wochen vor Karfreitag bis Karfreitag
    ["vor Ostern", "2027-01-29", "2027-03-26", "vor Ostern"],
    ["nicht vor Ostern", "2027-03-30", "2027-05-10", "nach Ostern"],
    ["nach Ostern", "2027-03-30", "2027-05-10", "nach Ostern"],
    ["ab März", "2027-03-01", "2027-05-31", "ab März"],
    ["ab maerz", "2027-03-01", "2027-05-31", "ab März"],
    ["bis Ende Januar", "2026-12-10", "2027-01-31", "bis Ende Januar"],
    ["bis Februar", "2026-12-10", "2027-02-28", "bis Ende Februar"],
    ["im April", "2027-04-01", "2027-04-30", "April"],
    ["MAI", "2027-05-01", "2027-05-31", "Mai"],
    // Der laufende Monat: ab heute
    ["Dezember", "2026-12-10", "2026-12-31", "Dezember"],
    ["Anfang März", "2027-03-01", "2027-03-10", "Anfang März"],
    ["Mitte März", "2027-03-11", "2027-03-20", "Mitte März"],
    ["Ende Februar", "2027-02-21", "2027-02-28", "Ende Februar"],
    ["KW 12", "2027-03-22", "2027-03-28", "KW 12"],
    ["kw12", "2027-03-22", "2027-03-28", "KW 12"],
    // Die laufende Woche: ab heute; eine vergangene Woche: im nächsten Jahr
    ["KW 50", "2026-12-10", "2026-12-13", "KW 50"],
    ["KW 49", "2027-12-06", "2027-12-12", "KW 49"],
    ["ab 15.3.", "2027-03-15", "2027-04-25", "ab 15.3."],
    ["ab 15.3", "2027-03-15", "2027-04-25", "ab 15.3."],
    // Kein 29. Februar 2027: der letzte Tag des Monats
    ["ab 29.2.", "2027-02-28", "2027-04-10", "ab 28.2."],
    ["ab Mitte März", "2027-03-11", "2027-05-31", "ab Mitte März"],
    ["ab Ende Februar", "2027-02-21", "2027-04-30", "ab Ende Februar"],
    ["ab März, gern bald", "2027-03-01", "2027-05-31", "ab März"],
    ["nicht vor April", "2027-04-01", "2027-06-30", "ab April"],
    ["vor Juni", "2026-12-10", "2027-05-31", "vor Juni"],
    ["nach Juni", "2027-07-01", "2027-09-30", "nach Juni"],
    ["im Jun", "2027-06-01", "2027-06-30", "Juni"],
    ["Sept.", "2027-09-01", "2027-09-30", "September"],
    ["ab Jan.", "2027-01-01", "2027-03-31", "ab Januar"],
    ["ab dem 15.03.2027", "2027-03-15", "2027-04-25", "ab 15.3."],
    ["nächste Woche", "2026-12-14", "2026-12-20", "nächste Woche"],
    ["naechste woche", "2026-12-14", "2026-12-20", "nächste Woche"],
    ["diesen Monat", "2026-12-10", "2026-12-31", "diesen Monat"],
    ["nächsten Monat", "2027-01-01", "2027-01-31", "nächsten Monat"],
  ];
  it.each(faelle)("„%s“ → %s bis %s (%s)", (text, von, bis, label) => {
    expect(wunschZeitraum(text, HEUTE)).toEqual({ von, bis, label });
  });

  it("unbekannt oder leer: null (kein „Mai“ in „Maier“, Kürzel wie „Jan“ nur mit Punkt oder nach im/ab/bis …)", () => {
    for (const t of ["", "egal", "irgendwann", "Frau Maier fragt", "nach Absprache", "Jan Huber", "Nov Gmbh", "Mar Vista", "jul sep"])
      expect(wunschZeitraum(t, HEUTE), t).toBeNull();
  });

  it("Verneinung: null statt des Gegenteils („nicht im Mai“ ist kein Mai); nur „nicht vor …“ heißt „ab …“", () => {
    for (const t of [
      "nicht im Mai",
      "kein Mai",
      "keinesfalls im Mai",
      "bitte nicht im Sommer",
      "außer im Mai",
      "nicht ab März",
      "nicht nach Ostern",
      "Mai nicht",
      "nicht bald",
    ])
      expect(wunschZeitraum(t, HEUTE), t).toBeNull();
    expect(wunschZeitraum("nicht vor Mai", HEUTE)).toMatchObject({ label: "ab Mai" });
  });

  it("ein ausdrückliches Jahr, das vorbei ist: null", () => {
    expect(wunschZeitraum("ab 15.3.2025", HEUTE)).toBeNull();
  });

  it("immer das nächste Vorkommen: im März schon der nächste Winter, nach Ostern das nächste Ostern", () => {
    expect(wunschZeitraum("Winter", "2027-03-05")).toEqual({ von: "2027-12-01", bis: "2028-02-29", label: "Winter" });
    // Gleich nach Ostern: das nächste Ostern, wieder acht Wochen davor (Karfreitag 2028: 14.4.)
    expect(wunschZeitraum("vor Ostern", "2027-04-01")).toMatchObject({ von: "2028-02-18", bis: "2028-04-14" });
    expect(wunschZeitraum("Frühjahr", "2027-04-10")).toMatchObject({ von: "2027-04-10", bis: "2027-05-31" });
    expect(wunschZeitraum("Frühjahr", "2027-06-01")).toMatchObject({ von: "2028-03-01", bis: "2028-05-31" });
    expect(wunschZeitraum("ab 1.12.", HEUTE)).toMatchObject({ von: "2026-12-10", bis: "2027-01-11" });
  });

  it("Text für die Karte: „Frühjahr (1.3.–31.5.)“", () => {
    expect(wunschText({ von: "2027-03-01", bis: "2027-05-31" })).toBe("1.3.–31.5.");
    expect(wunschText({ von: "2026-12-10", bis: "2026-12-10" })).toBe("10.12.");
  });
});
