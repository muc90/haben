import { describe, expect, it } from "vitest";
import { type EingangFakten, eingangStand } from "./eingang-stand.ts";
import { tag, vorgangFakten } from "./vorgang-testdaten.ts";
import { type WegSchritt, vorgangWeg } from "./vorgang-weg.ts";

const heute = "2026-12-10";
const jetzt = new Date("2026-12-10T09:00:00Z");
const SCHLUESSEL = ["anfrage", "fotos", "angebot", "annahme", "termin", "einsatz", "rechnung", "bezahlt"];

const entwurf = { status: "entwurf" as const, geaendertAm: tag("2026-12-06"), festgeschriebenAm: null, bruttoCent: null };
const festgeschrieben = { status: "festgeschrieben" as const, geaendertAm: tag("2026-12-09"), festgeschriebenAm: tag("2026-12-10"), bruttoCent: 32100 };
const auftrag = (status: "offen" | "eingeplant" | "erledigt" | "storniert" = "offen") => ({
  status,
  dauerMinuten: 180,
  sofortBeginnen: true,
  fruehestens: null,
  erstelltAm: tag("2026-12-11"),
});

/** Seite und Fakten des Eingangs zusammen, damit sie nicht auseinanderlaufen */
const lage = (e: Partial<EingangFakten>) => {
  const basis = vorgangFakten();
  return vorgangFakten({ status: e.status ?? "offen", eingang: { ...basis.eingang, ...e } });
};
const stand = (w: WegSchritt[]) => w.map((s) => s.stand);
const jetztSchritt = (w: WegSchritt[]) => w.filter((s) => s.stand === "jetzt").map((s) => s.schluessel);
const schritt = (w: WegSchritt[], k: string) => w.find((s) => s.schluessel === k);

describe("vorgangWeg", () => {
  it("neue Anfrage ohne Fotos: Anfrage fertig, Fotos jetzt, Rest offen", () => {
    const w = vorgangWeg(lage({ link: { stand: "offen", gueltigBis: tag("2026-12-20") } }), heute);
    expect(stand(w)).toEqual(["fertig", "jetzt", "offen", "offen", "offen", "offen", "offen", "offen"]);
    expect(schritt(w, "anfrage")?.detail).toBe("01.12.");
    expect(schritt(w, "fotos")?.detail).toBe("Link verschickt");
    expect(w.map((s) => s.titel)).toEqual(["Anfrage", "Fotos", "Angebot", "Annahme", "Termin", "Einsatz", "Rechnung", "Bezahlt"]);
  });

  it("immer acht Einträge in fester Reihenfolge", () => {
    for (const f of [lage({}), lage({ angebot: entwurf }), lage({ status: "abgesagt" }), lage({ auftrag: auftrag() })]) {
      expect(vorgangWeg(f, heute).map((s) => s.schluessel)).toEqual(SCHLUESSEL);
    }
  });

  it("Fotos da, kein Angebot: Angebot jetzt, „kalkulieren“", () => {
    const w = vorgangWeg(lage({ link: { stand: "erledigt", gueltigBis: null }, fotos: { alle: 12, inhaber: 0, zuletzt: tag("2026-12-03") } }), heute);
    expect(stand(w).slice(0, 4)).toEqual(["fertig", "fertig", "jetzt", "offen"]);
    expect(schritt(w, "fotos")?.detail).toBe("12 Fotos, 03.12.");
    expect(schritt(w, "angebot")?.detail).toBe("kalkulieren");
  });

  it("Entwurf: Angebot jetzt, „in Arbeit“", () => {
    const w = vorgangWeg(
      lage({ link: { stand: "erledigt", gueltigBis: null }, fotos: { alle: 1, inhaber: 0, zuletzt: tag("2026-12-03") }, angebot: entwurf }),
      heute,
    );
    expect(jetztSchritt(w)).toEqual(["angebot"]);
    expect(schritt(w, "angebot")?.detail).toBe("in Arbeit");
    expect(schritt(w, "fotos")?.detail).toBe("1 Foto, 03.12.");
  });

  it("festgeschrieben: Angebot fertig mit Summe und Datum, Annahme jetzt", () => {
    const w = vorgangWeg(
      vorgangFakten({
        eingang: { ...vorgangFakten().eingang, angebot: festgeschrieben, fotos: { alle: 2, inhaber: 1, zuletzt: tag("2026-12-03") } },
        angebote: [{ id: "g1", status: "festgeschrieben", nummer: "AN-1", summeCent: 32100, erstelltAm: tag("2026-12-05") }],
        angebot: { status: "festgeschrieben", nummer: "AN-1", summeCent: 32100, warnung: null },
      }),
      heute,
    );
    expect(stand(w).slice(0, 5)).toEqual(["fertig", "fertig", "fertig", "jetzt", "offen"]);
    expect(schritt(w, "angebot")?.detail).toBe("321,00 €, 10.12.");
    expect(schritt(w, "annahme")?.detail).toBe("");
  });

  it("Besichtigung statt Fotos: Fotos fertig mit dem Termin", () => {
    const w = vorgangWeg(lage({ status: "besichtigung", besichtigung: { datum: "2026-12-14", block: "vormittag" } }), heute);
    expect(schritt(w, "fotos")).toMatchObject({ stand: "fertig", detail: "Besichtigung am 14.12." });
    expect(jetztSchritt(w)).toEqual(["angebot"]);
  });

  it("Besichtigung nötig, aber noch nicht eingeplant: Fotos bleiben jetzt", () => {
    expect(jetztSchritt(vorgangWeg(lage({ status: "besichtigung" }), heute))).toEqual(["fotos"]);
  });

  it("abgesagt: kein „jetzt“, was war, bleibt fertig", () => {
    const w = vorgangWeg(
      lage({ status: "abgesagt", angebot: entwurf, link: { stand: "erledigt", gueltigBis: null }, fotos: { alle: 3, inhaber: 0, zuletzt: tag("2026-12-03") } }),
      heute,
    );
    expect(jetztSchritt(w)).toEqual([]);
    expect(stand(w).slice(0, 3)).toEqual(["fertig", "fertig", "offen"]);
  });

  it("Auftrag: Annahme fertig, Termin jetzt; eingeplant: Einsatz jetzt", () => {
    const offen = vorgangWeg(lage({ auftrag: auftrag(), angebot: festgeschrieben }), heute);
    expect(stand(offen).slice(2, 6)).toEqual(["fertig", "fertig", "jetzt", "offen"]);
    expect(jetztSchritt(vorgangWeg(lage({ auftrag: auftrag("eingeplant"), angebot: festgeschrieben }), heute))).toEqual(["einsatz"]);
    expect(jetztSchritt(vorgangWeg(lage({ auftrag: auftrag("erledigt"), angebot: festgeschrieben }), heute))).toEqual(["rechnung"]);
    expect(jetztSchritt(vorgangWeg(lage({ auftrag: auftrag("storniert"), angebot: festgeschrieben }), heute))).toEqual([]);
  });

  it("erledigte Anfrage: kein „jetzt“", () => {
    expect(jetztSchritt(vorgangWeg(lage({ status: "erledigt", auftrag: auftrag("erledigt"), angebot: festgeschrieben }), heute))).toEqual([]);
  });

  // Gleichlauf: der Schritt „jetzt“ ist der, zu dem der Eingang führt (Faktenlagen wie in eingang-stand.test.ts)
  describe("Gleichlauf mit dem Eingang", () => {
    const ZIEL: Record<string, string> = { "foto-link": "fotos", angebot: "angebot", besichtigung: "fotos", plantafel: "termin" };
    const FESTGESCHRIEBEN_ZIEL = "annahme";
    const lagen: [string, Partial<EingangFakten>][] = [
      ["offener Auftrag", { auftrag: auftrag() }],
      ["Entwurf", { angebot: entwurf }],
      ["Besichtigung nötig", { status: "besichtigung" }],
      ["Fotos da (Link erledigt)", { link: { stand: "erledigt", gueltigBis: null }, fotos: { alle: 4, inhaber: 0, zuletzt: null } }],
      ["Fotos da (Inhaber)", { fotos: { alle: 4, inhaber: 1, zuletzt: null } }],
      ["Link abgelaufen", { link: { stand: "abgelaufen", gueltigBis: tag("2026-12-05") } }],
      ["ohne Link", {}],
      ["Link gesperrt", { link: { stand: "gesperrt", gueltigBis: null } }],
      ["festgeschrieben", { angebot: festgeschrieben }],
    ];
    for (const [name, e] of lagen) {
      it(name, () => {
        const f = lage(e);
        const s = eingangStand(f.eingang, jetzt).schritt;
        expect(s?.art).toBe("seite");
        const ziel = s?.art === "seite" ? s.ziel : "";
        const erwartet = e.angebot?.status === "festgeschrieben" && !e.auftrag ? FESTGESCHRIEBEN_ZIEL : ZIEL[ziel];
        expect(jetztSchritt(vorgangWeg(f, heute))).toEqual([erwartet]);
      });
    }

    it("ohne Schritt im Eingang (offener Link, Termin steht, ungelesen) bleibt genau ein „jetzt“", () => {
      for (const e of [
        { link: { stand: "offen" as const, gueltigBis: tag("2026-12-20") } },
        { status: "besichtigung" as const, besichtigung: { datum: "2026-12-14", block: "vormittag" as const } },
        { gelesen: false },
      ]) {
        expect(jetztSchritt(vorgangWeg(lage(e), heute))).toHaveLength(1);
      }
    });
  });
});
