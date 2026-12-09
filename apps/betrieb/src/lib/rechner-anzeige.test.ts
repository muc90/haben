import { describe, expect, it } from "vitest";
import { euroText, zehntelLesen, zehntelText } from "./rechner-anzeige.ts";

describe("zehntelLesen und zehntelText", () => {
  it("liest Komma und Punkt mit höchstens einer Nachkommastelle", () => {
    expect(zehntelLesen("6,5")).toBe(65);
    expect(zehntelLesen(" 24 ")).toBe(240);
    expect(zehntelLesen("0.5")).toBe(5);
    expect(zehntelLesen("")).toBeNull();
    expect(zehntelLesen("6,55")).toBe("ungueltig");
    expect(zehntelLesen("-1")).toBe("ungueltig");
    expect(zehntelLesen("abc")).toBe("ungueltig");
    expect(zehntelLesen("10000")).toBe("ungueltig");
    expect(zehntelLesen("9999")).toBe(99_990);
  });
  it("schreibt Zehntel mit Komma, ganze Zahlen ohne", () => {
    expect(zehntelText(65)).toBe("6,5");
    expect(zehntelText(240)).toBe("24");
    expect(zehntelText(undefined)).toBe("");
  });
});

describe("euroText", () => {
  it("mit Tausenderpunkt und zwei Nachkommastellen", () => {
    expect(euroText(123_456)).toBe("1.234,56 €");
    expect(euroText(5)).toBe("0,05 €");
  });
});
