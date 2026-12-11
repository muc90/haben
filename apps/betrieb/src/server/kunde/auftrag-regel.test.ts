// Die eine Regel für neue Terminvorschläge an der Tagesgrenze: wählbar ist ein Vorschlag erst ab morgen (Europe/Berlin), nicht gebucht
// und nicht vor der Widerrufsfrist. Kundenseite, Eingang und Karte rufen dieselben Funktionen.
import { describe, expect, it } from "vitest";
import { neueTermineAb, neueWaehlbar } from "./auftrag.ts";

const HEUTE = "2027-01-20";
const firma = { art: "firma" as const, angenommenAm: "2027-01-02T09:00:00.000Z", sofort: false };
const privatSofort = { art: "privat" as const, angenommenAm: "2027-01-02T09:00:00.000Z", sofort: true };
const t = (datum: string) => ({ datum, block: "vormittag" as const });

describe("neueTermineAb", () => {
  it("ohne Frist: morgen, nicht heute", () => {
    expect(neueTermineAb(firma, HEUTE)).toBe("2027-01-21");
    expect(neueTermineAb(privatSofort, HEUTE)).toBe("2027-01-21");
  });

  it("Privatkunde ohne „sofort“: der erste Tag nach der Frist, solange der nach morgen liegt", () => {
    const privat = { art: "privat" as const, angenommenAm: "2027-01-18T09:00:00.000Z", sofort: false };
    expect(neueTermineAb(privat, HEUTE)).toBe("2027-02-02");
  });

  it("Frist schon vorbei: wieder morgen", () => {
    const privat = { art: "privat" as const, angenommenAm: "2026-12-01T09:00:00.000Z", sofort: false };
    expect(neueTermineAb(privat, HEUTE)).toBe("2027-01-21");
  });
});

describe("neueWaehlbar", () => {
  it("ein Vorschlag für heute ist nicht mehr wählbar, einer für morgen schon", () => {
    const vorschlaege = [t("2027-01-20"), t("2027-01-21")];
    expect(neueWaehlbar({ vorschlaege, gebucht: [] }, firma, HEUTE)).toEqual([t("2027-01-21")]);
  });

  it("gebucht fällt weg", () => {
    expect(neueWaehlbar({ vorschlaege: [t("2027-01-22")], gebucht: [t("2027-01-22")] }, firma, HEUTE)).toEqual([]);
  });
});
