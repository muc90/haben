import { describe, expect, it } from "vitest";
import { vorwahlAusParam, vorwahlEreignis, vorwahlSchluessel } from "./vorwahl.ts";

const ID = "3f2a9c1e-5b7d-4e68-9a0b-1c2d3e4f5a6b";
const kandidaten = [{ anfrageId: ID }, { anfrageId: "11111111-1111-4111-8111-111111111111" }];

describe("Vorauswahl ?besichtigung=", () => {
  it("nimmt nur eine UUID als Text an", () => {
    expect(vorwahlAusParam(ID)).toBe(ID);
    expect(vorwahlAusParam(ID.toUpperCase())).toBe(ID);
    for (const p of [undefined, null, "", "abc", 42, [ID], `${ID}x`, "../etc"]) expect(vorwahlAusParam(p)).toBeUndefined();
  });

  it("wählt den Kandidaten dieser Anfrage", () => {
    expect(vorwahlSchluessel(kandidaten, ID)).toBe(`kandidat:${ID}`);
  });

  it("übergeht eine unbekannte oder schon eingeplante Anfrage und fehlende Angabe", () => {
    expect(vorwahlSchluessel(kandidaten, "22222222-2222-4222-8222-222222222222")).toBeNull();
    expect(vorwahlSchluessel([], ID)).toBeNull();
    expect(vorwahlSchluessel(kandidaten, undefined)).toBeNull();
  });

  it("am Computer wählt ein Klick vor, am Handy öffnen sich gleich die Details (dort „Einplanen in …“)", () => {
    expect(vorwahlEreignis(kandidaten, ID, false)).toEqual({ typ: "klick", id: `kandidat:${ID}`, anzahl: 1 });
    expect(vorwahlEreignis(kandidaten, ID, true)).toEqual({ typ: "details", id: `kandidat:${ID}` });
    expect(vorwahlEreignis([], ID, true)).toBeNull();
  });

  it("der Schlüssel passt zu dem, den die Tafel für den Kandidaten bildet", async () => {
    const { finde } = await import("../../components/plan/plan-daten.ts");
    const { stand } = await import("../../components/plan/plan-teststand.ts");
    const k = { anfrageId: ID, kunde: "Neu", ortText: "Miesbach", wunschzeitraum: null, ort: null };
    const s = { ...stand(), besichtigungKandidaten: [k] };
    expect(finde(s, vorwahlSchluessel(s.besichtigungKandidaten, ID))?.art).toBe("kandidat");
  });
});
