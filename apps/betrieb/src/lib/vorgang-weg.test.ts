import { describe, expect, it } from "vitest";
import { FAKTENLAGEN, auftrag as auftragLage, auftragAusAnnahme, entwurf, festgeschrieben, tag, verschickt } from "./eingang-faktenlagen.ts";
import { type EingangFakten, standOhneWiedervorlage } from "./eingang-stand.ts";
import { vorgangFakten } from "./vorgang-testdaten.ts";
import { type WegSchritt, vorgangWeg } from "./vorgang-weg.ts";

const jetzt = new Date("2026-12-10T09:00:00Z");
/** Die Seite rechnet mit der Zeit vom Server */
const heute = jetzt;
const SCHLUESSEL = ["anfrage", "fotos", "angebot", "annahme", "termin", "einsatz", "rechnung", "bezahlt"];

const auftrag = (status: "offen" | "eingeplant" | "erledigt" | "storniert" = "offen") => auftragLage({ status, erstelltAm: tag("2026-12-11") });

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
        angebot: { status: "festgeschrieben", nummer: "AN-1", summeCent: 32100, warnung: null, versand: null },
      }),
      heute,
    );
    expect(stand(w).slice(0, 5)).toEqual(["fertig", "fertig", "fertig", "jetzt", "offen"]);
    expect(schritt(w, "angebot")?.detail).toBe("321,00 €, 04.12.");
    expect(schritt(w, "annahme")?.detail).toBe("");
  });

  it("angenommen mit gewählten Optionen: der Schritt Angebot nennt die angenommene Summe", () => {
    const w = vorgangWeg(
      vorgangFakten({
        eingang: { ...vorgangFakten().eingang, angebot: festgeschrieben, fotos: { alle: 2, inhaber: 1, zuletzt: tag("2026-12-03") } },
        angebote: [{ id: "g1", status: "festgeschrieben", nummer: "AN-1", summeCent: 32100, erstelltAm: tag("2026-12-05") }],
        angebot: { status: "festgeschrieben", nummer: "AN-1", summeCent: 32100, angenommenCent: 34900, warnung: null, versand: null },
      }),
      heute,
    );
    expect(schritt(w, "angebot")?.detail).toBe("349,00 €, 04.12.");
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

  // Gleichlauf: für jede Faktenlage des Eingangs (eingang-faktenlagen.ts) steht der Schritt „jetzt“ fest
  describe("Gleichlauf mit dem Eingang", () => {
    for (const l of FAKTENLAGEN) {
      it(`${l.name}: ${l.weg ?? "kein Schritt"}`, () => {
        expect(jetztSchritt(vorgangWeg(lage(l.fakten), heute))).toEqual(l.weg ? [l.weg] : []);
      });
    }

    it("führt der Eingang auf eine Seite, ist es der Schritt, den die Tabelle dafür vorsieht", () => {
      const ZIEL: Record<string, string> = {
        "foto-link": "fotos",
        angebot: "angebot",
        besichtigung: "fotos",
        plantafel: "termin",
        termine: "termin",
        versand: "annahme",
      };
      for (const l of FAKTENLAGEN) {
        // Der Weg übergeht die Wiedervorlage (eingang-faktenlagen.ts)
        const s = standOhneWiedervorlage(l.fakten, jetzt).schritt;
        if (s?.art !== "seite" || l.fakten.angebot?.status === "festgeschrieben") continue;
        expect(l.weg, l.name).toBe(ZIEL[s.ziel]);
      }
    });
  });

  describe("ab dem Versand", () => {
    const termin = { datum: "2026-12-16", block: "vormittag" as const };

    it("verschickt: Annahme jetzt, „verschickt am …“; gescheitert sagt es", () => {
      const w = vorgangWeg(lage({ angebot: festgeschrieben, versand: verschickt() }), heute);
      expect(jetztSchritt(w)).toEqual(["annahme"]);
      expect(schritt(w, "annahme")?.detail).toBe("verschickt am 03.12.");
      expect(schritt(vorgangWeg(lage({ angebot: festgeschrieben, versand: verschickt({ gescheitert: true }) }), heute), "annahme")?.detail).toBe(
        "Versand gescheitert",
      );
    });

    it("angenommen: Annahme fertig mit Tag und Weg, Termin jetzt", () => {
      const w = vorgangWeg(lage(auftragAusAnnahme()), heute);
      expect(jetztSchritt(w)).toEqual(["termin"]);
      expect(schritt(w, "annahme")).toMatchObject({ stand: "fertig", detail: "angenommen am 09.12., online" });
      expect(schritt(vorgangWeg(lage(auftragAusAnnahme({ annahme: { weg: "telefon" } })), heute), "annahme")?.detail).toBe("angenommen am 09.12., Telefon");
    });

    it("eingeplant: Termin fertig mit dem Termin der Plantafel, Einsatz jetzt", () => {
      const w = vorgangWeg(lage(auftragAusAnnahme({ auftrag: { status: "eingeplant", termin } })), heute);
      expect(jetztSchritt(w)).toEqual(["einsatz"]);
      expect(schritt(w, "termin")).toMatchObject({ stand: "fertig", detail: "Mi 16.12., vormittags" });
    });

    it("storniert: kein „jetzt“, auch wenn Haben ablehnt; der Termin nennt das Storno", () => {
      for (const haben of ["informiert", "lehnt_ab"] as const) {
        const w = vorgangWeg(lage(auftragAusAnnahme({ auftrag: { status: "storniert", storno: { am: tag("2026-12-10"), grund: "widerruf", haben } } })), heute);
        expect(jetztSchritt(w), haben).toEqual([]);
        expect(schritt(w, "annahme")?.stand).toBe("fertig");
        expect(schritt(w, "termin")?.detail).toBe("storniert am 10.12.");
      }
    });
  });

  it("eine fällige Wiedervorlage verschiebt den Schritt „jetzt“ nicht", () => {
    const w = vorgangWeg(
      lage({ link: { stand: "erledigt", gueltigBis: null }, fotos: { alle: 2, inhaber: 0, zuletzt: tag("2026-12-03") }, wiedervorlage: "2026-12-09" }),
      heute,
    );
    expect(jetztSchritt(w)).toEqual(["angebot"]);
    expect(schritt(w, "angebot")?.detail).toBe("kalkulieren");
  });

  it("Angebot ohne Fotos: „Fotos“ ist erledigt, aber „ohne Fotos“", () => {
    for (const angebot of [entwurf, festgeschrieben]) {
      const w = vorgangWeg(lage({ angebot }), heute);
      expect(schritt(w, "fotos"), angebot.status).toMatchObject({ stand: "fertig", detail: "ohne Fotos" });
    }
    // Mit Besichtigung nennt der Schritt sie, nicht das Fehlen der Fotos
    const besichtigt = vorgangWeg(lage({ status: "besichtigung", besichtigung: { datum: "2026-12-14", block: "vormittag" } }), heute);
    expect(schritt(besichtigt, "fotos")?.detail).toBe("Besichtigung am 14.12.");
  });

  it("Link abgelaufen oder gesperrt heißt nicht „Link verschickt“", () => {
    const fotos = (stand: "abgelaufen" | "gesperrt" | "offen") =>
      schritt(vorgangWeg(lage({ link: { stand, gueltigBis: tag("2026-12-05") } }), heute), "fotos")?.detail;
    expect(fotos("abgelaufen")).toBe("Link abgelaufen");
    expect(fotos("gesperrt")).toBe("Link gesperrt");
    expect(fotos("offen")).toBe("Link verschickt");
  });
});
