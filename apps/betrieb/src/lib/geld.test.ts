import { describe, expect, it } from "vitest";
import { basispunkteZuProzent, centKurz, centZuEuro, euroZuCent, prozentZuBasispunkte } from "./geld.ts";

describe("Euro und Cent", () => {
  it("wandelt Eingaben ohne Rundungsfehler um", () => {
    expect(euroZuCent("4,50")).toBe(450);
    expect(euroZuCent("4.5")).toBe(450);
    expect(euroZuCent("80")).toBe(8000);
    expect(euroZuCent("0,07")).toBe(7);
    expect(euroZuCent("1.234,56")).toBe(123456);
    expect(euroZuCent("")).toBeNull();
    expect(euroZuCent("abc")).toBeNull();
    expect(euroZuCent("-1")).toBeNull();
    expect(euroZuCent("1,234")).toBeNull();
  });
  it("zeigt Cent als Euro", () => {
    expect(centZuEuro(450)).toBe("4,50");
    expect(centZuEuro(8000)).toBe("80,00");
    expect(centZuEuro(7)).toBe("0,07");
  });
  it("wandelt Prozent und Basispunkte", () => {
    expect(prozentZuBasispunkte("20")).toBe(2000);
    expect(prozentZuBasispunkte("12,5")).toBe(1250);
    expect(prozentZuBasispunkte("x")).toBeNull();
    expect(basispunkteZuProzent(2000)).toBe("20");
    expect(basispunkteZuProzent(1250)).toBe("12,5");
  });
});

describe("centKurz", () => {
  it("lässt bei runden Beträgen den Nachkomma weg", () => {
    expect(centKurz(49000)).toBe("490 €");
    expect(centKurz(49050)).toBe("490,50 €");
    expect(centKurz(186000)).toBe("1.860 €");
    expect(centKurz(123456)).toBe("1.234,56 €");
  });
});
