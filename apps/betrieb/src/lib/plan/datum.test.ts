import { describe, expect, it } from "vitest";
import { caZeit, heute, minutenJetzt, plusTage, rund5, uhrzeit, wochentag } from "./datum.ts";

describe("heute in Europe/Berlin", () => {
  it("nach 23 Uhr UTC ist in Deutschland schon der nächste Tag", () => {
    expect(heute(new Date("2026-12-14T22:59:00Z"))).toBe("2026-12-14");
    expect(heute(new Date("2026-12-14T23:30:00Z"))).toBe("2026-12-15");
    expect(heute(new Date("2026-07-01T21:59:00Z"))).toBe("2026-07-01");
    expect(heute(new Date("2026-07-01T22:30:00Z"))).toBe("2026-07-02");
  });

  it("rund um die Zeitumstellung (29.03. und 25.10.2026)", () => {
    expect(heute(new Date("2026-03-28T23:30:00Z"))).toBe("2026-03-29"); // 0:30 MEZ
    expect(heute(new Date("2026-03-29T21:59:00Z"))).toBe("2026-03-29"); // 23:59 MESZ
    expect(heute(new Date("2026-03-29T22:30:00Z"))).toBe("2026-03-30"); // 0:30 MESZ
    expect(heute(new Date("2026-10-24T22:30:00Z"))).toBe("2026-10-25"); // 0:30 MESZ
    expect(heute(new Date("2026-10-25T22:30:00Z"))).toBe("2026-10-25"); // 23:30 MEZ
    expect(heute(new Date("2026-10-25T23:00:00Z"))).toBe("2026-10-26");
  });

  it("Uhrzeit als Minuten ab Mitternacht, auch in der Stunde der Umstellung", () => {
    expect(minutenJetzt(new Date("2026-12-14T07:05:00Z"))).toBe(8 * 60 + 5);
    expect(minutenJetzt(new Date("2026-03-29T00:30:00Z"))).toBe(90); // 1:30 MEZ
    expect(minutenJetzt(new Date("2026-03-29T01:30:00Z"))).toBe(210); // 3:30 MESZ
    expect(minutenJetzt(new Date("2026-10-25T00:30:00Z"))).toBe(150); // 2:30 MESZ
    expect(minutenJetzt(new Date("2026-10-25T01:30:00Z"))).toBe(150); // 2:30 MEZ
    expect(minutenJetzt(new Date("2026-12-14T23:00:00Z"))).toBe(0);
  });
});

/** Die sieben Tage (Mo–So) der Woche von `datum`, aus wochentag und plusTage */
const wocheVon = (datum: string) => Array.from({ length: 7 }, (_, i) => plusTage(datum, i - wochentag(datum)));

describe("Kalendertage", () => {
  it("Woche beginnt am Montag", () => {
    const kw51 = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"];
    expect(wocheVon("2026-12-14")).toEqual(kw51);
    expect(wocheVon("2026-12-17")).toEqual(kw51);
    expect(wocheVon("2026-12-20")).toEqual(kw51);
    expect(wocheVon("2027-01-01")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
  });

  it("Wochen über die Zeitumstellung haben sieben Tage ohne Lücke oder Doppel", () => {
    expect(wocheVon("2026-03-29")).toEqual(["2026-03-23", "2026-03-24", "2026-03-25", "2026-03-26", "2026-03-27", "2026-03-28", "2026-03-29"]);
    expect(wocheVon("2026-03-30")[0]).toBe("2026-03-30");
    expect(wocheVon("2026-10-25")).toEqual(["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23", "2026-10-24", "2026-10-25"]);
    expect(plusTage("2026-03-28", 1)).toBe("2026-03-29");
    expect(plusTage("2026-03-29", 1)).toBe("2026-03-30");
    expect(plusTage("2026-10-25", 1)).toBe("2026-10-26");
    expect(plusTage("2026-10-26", -2)).toBe("2026-10-24");
    expect(plusTage("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("Wochentag 0 = Montag … 6 = Sonntag", () => {
    expect(wochentag("2026-12-14")).toBe(0);
    expect(wochentag("2026-12-19")).toBe(5);
    expect(wochentag("2026-12-20")).toBe(6);
    expect(wochentag("2026-03-29")).toBe(6);
  });
});

describe("Anzeige", () => {
  it("rundet auf 5 Minuten und schreibt „ca. 8:00–9:35“", () => {
    expect(rund5(577)).toBe(575);
    expect(rund5(578)).toBe(580);
    expect(uhrzeit(480)).toBe("8:00");
    expect(uhrzeit(799)).toBe("13:19");
    expect(caZeit(481, 577)).toBe("ca. 8:00–9:35");
  });
});
