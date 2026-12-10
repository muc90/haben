import { describe, expect, it } from "vitest";
import { uhrzeitLesen, uhrzeitText } from "./uhrzeit.ts";

describe("Uhrzeit im 24-Stunden-Format", () => {
  it("liest die üblichen Schreibweisen", () => {
    expect(uhrzeitLesen("08:00")).toBe(480);
    expect(uhrzeitLesen("8:00")).toBe(480);
    expect(uhrzeitLesen("8")).toBe(480);
    expect(uhrzeitLesen("13.30")).toBe(810);
    expect(uhrzeitLesen("1330")).toBe(810);
    expect(uhrzeitLesen("13,30")).toBe(810);
    expect(uhrzeitLesen("930")).toBe(570);
    expect(uhrzeitLesen(" 9 30 ")).toBe(570);
    expect(uhrzeitLesen("0:05")).toBe(5);
    expect(uhrzeitLesen("23:59")).toBe(1439);
    expect(uhrzeitLesen("13 Uhr")).toBe(780);
  });

  it("lehnt Unsinn ab, auch 12-Stunden-Angaben", () => {
    for (const t of ["", "24:00", "12:60", "abc", "1:5", "01:05 PM", "8 am", "123456", "-1"]) expect(uhrzeitLesen(t)).toBeNull();
  });

  it("rundet auf Wunsch auf 5 Minuten", () => {
    expect(uhrzeitLesen("8:07", 5)).toBe(485);
    expect(uhrzeitLesen("8:08", 5)).toBe(490);
    expect(uhrzeitLesen("23:58", 5)).toBe(1435);
  });

  it("schreibt immer zweistellig mit Doppelpunkt", () => {
    expect(uhrzeitText(480)).toBe("08:00");
    expect(uhrzeitText(1435)).toBe("23:55");
    expect(uhrzeitText(5)).toBe("00:05");
  });
});
