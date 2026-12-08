import { describe, expect, it, vi } from "vitest";
import { abbrechen, bestaetigen, fragen, keineRueckfrage } from "./rueckfrage.ts";

describe("Rückfrage vor dem Löschen", () => {
  it("fragen löscht nichts, erst Bestätigen führt die Aktion einmal aus", () => {
    const loeschen = vi.fn();
    const offen = fragen({ id: "z1" });
    expect(offen.objekt).toEqual({ id: "z1" });
    expect(loeschen).not.toHaveBeenCalled();
    expect(bestaetigen(offen, loeschen)).toEqual(keineRueckfrage());
    expect(loeschen).toHaveBeenCalledTimes(1);
    expect(loeschen).toHaveBeenCalledWith({ id: "z1" });
  });

  it("Abbrechen führt nichts aus", () => {
    const loeschen = vi.fn();
    expect(abbrechen(fragen("z1"))).toEqual(keineRueckfrage());
    expect(loeschen).not.toHaveBeenCalled();
  });

  it("ohne offene Rückfrage löscht Bestätigen nichts", () => {
    const loeschen = vi.fn();
    bestaetigen(keineRueckfrage<string>(), loeschen);
    expect(loeschen).not.toHaveBeenCalled();
  });
});
