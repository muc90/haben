import { describe, expect, it } from "vitest";
import { FAKTENLAGEN, type SchrittKennung, auftrag, fakten, tag } from "./eingang-faktenlagen.ts";
import { type EingangStand, eingangStand, standOhneWiedervorlage } from "./eingang-stand.ts";

const jetzt = new Date("2026-12-10T09:00:00Z");

describe("eingangStand", () => {
  it("1: abgesagt und erledigt kommen ins Archiv, mit dem Datum des letzten Ereignisses", () => {
    const a = eingangStand(fakten({ status: "abgesagt", fotos: { alle: 1, inhaber: 0, zuletzt: tag("2026-12-05") } }), jetzt);
    expect(a).toMatchObject({ gruppe: "archiv", status: { wort: "Abgesagt", ton: "neutral" }, detail: "am 05.12.", schritt: null });
    const e = eingangStand(fakten({ status: "erledigt" }), jetzt);
    expect(e).toMatchObject({ gruppe: "archiv", status: { wort: "Erledigt", ton: "ok" }, detail: "am 01.12." });
  });

  it("1: Archiv gewinnt vor einem offenen Auftrag", () => {
    expect(eingangStand(fakten({ status: "erledigt", auftrag: auftrag() }), jetzt).gruppe).toBe("archiv");
  });

  it("2: eingeplanter, erledigter und stornierter Auftrag gehören nicht in den Eingang", () => {
    for (const status of ["eingeplant", "erledigt", "storniert"] as const) {
      expect(eingangStand(fakten({ auftrag: auftrag({ status }) }), jetzt).gruppe).toBe("aus");
    }
  });

  it("3: offener Auftrag ist angenommen, sofort", () => {
    const s = eingangStand(fakten({ auftrag: auftrag() }), jetzt);
    expect(s).toMatchObject({
      gruppe: "angenommen",
      status: { wort: "Angenommen", ton: "ok" },
      detail: "am 09.12. · 3 Std. · ab sofort",
      schritt: { art: "seite", text: "Einplanen", ziel: "plantafel" },
    });
    expect(s.beginn).toEqual(jetzt);
  });

  it("3: Dauer mit Minuten und frühester Beginn", () => {
    const s = eingangStand(fakten({ auftrag: auftrag({ dauerMinuten: 150, sofortBeginnen: false, fruehestens: "2027-01-11" }) }), jetzt);
    expect(s.detail).toBe("am 09.12. · 2 Std. 30 · ab 11.01.");
    expect(s.beginn).toEqual(new Date("2027-01-10T23:00:00Z"));
  });

  it("3: Beginn im Sommer ist Mitternacht Berlin (UTC+2)", () => {
    const s = eingangStand(fakten({ auftrag: auftrag({ sofortBeginnen: false, fruehestens: "2027-07-01" }) }), jetzt);
    expect(s.beginn).toEqual(new Date("2027-06-30T22:00:00Z"));
  });

  it("3: ohne Wunsch beginnt der Auftrag mit seiner Anlage und die Auskunft nennt keinen Beginn", () => {
    const s = eingangStand(fakten({ auftrag: auftrag({ sofortBeginnen: null }) }), jetzt);
    expect(s.beginn).toEqual(tag("2026-12-09"));
    expect(s.detail).toBe("am 09.12. · 3 Std.");
  });

  it("beginn gibt es nur bei angenommenen Aufträgen", () => {
    expect(eingangStand(fakten(), jetzt).beginn).toBeNull();
  });

  it("4: festgeschriebenes Angebot", () => {
    const angebot = { status: "festgeschrieben" as const, geaendertAm: tag("2026-12-03"), festgeschriebenAm: tag("2026-12-04"), bruttoCent: 49000 };
    expect(eingangStand(fakten({ angebot }), jetzt)).toMatchObject({
      gruppe: "zutun",
      status: { wort: "Festgeschrieben", ton: "ok" },
      detail: "am 04.12. · 490 €",
      schritt: { art: "seite", text: "Angebot öffnen", ziel: "angebot" },
    });
    expect(eingangStand(fakten({ angebot: { ...angebot, bruttoCent: 49050 } }), jetzt).detail).toBe("am 04.12. · 490,50 €");
    expect(eingangStand(fakten({ angebot: { ...angebot, bruttoCent: null } }), jetzt).detail).toBe("am 04.12.");
  });

  it("5: Angebotsentwurf", () => {
    const angebot = { status: "entwurf" as const, geaendertAm: tag("2026-12-06"), festgeschriebenAm: null, bruttoCent: null };
    expect(eingangStand(fakten({ angebot }), jetzt)).toMatchObject({
      gruppe: "zutun",
      status: { wort: "Angebot in Arbeit", ton: "neutral", entwurf: true },
      detail: "zuletzt 06.12.",
      schritt: { art: "seite", text: "Weiterrechnen", ziel: "angebot" },
    });
  });

  it("6: ungelesen und vermutlich doppelt", () => {
    const s = eingangStand(fakten({ gelesen: false, telefon: "0160 4471208", doppeltVon: { id: "a1", erstelltAm: tag("2026-11-28") } }), jetzt);
    expect(s).toMatchObject({
      gruppe: "zutun",
      kundeWartet: true,
      status: { wort: "Neu", ton: "info" },
      detail: "gehört wohl zu Anfrage vom 28.11.",
      schritt: { art: "zusammenfuehren", text: "Zusammenführen …", zielId: "a1" },
    });
  });

  it("7: ungelesen mit Telefon und Fotos", () => {
    const s = eingangStand(fakten({ gelesen: false, telefon: "0160 4471208", fotos: { alle: 3, inhaber: 0, zuletzt: tag("2026-12-02") } }), jetzt);
    expect(s).toMatchObject({ kundeWartet: true, detail: "3 Fotos", schritt: { art: "anrufen", text: "Anrufen", telefon: "0160 4471208" } });
  });

  it("7: ungelesen ohne Telefon und ohne Fotos: kein Schritt, leere Auskunft", () => {
    const s = eingangStand(fakten({ gelesen: false }), jetzt);
    expect(s.schritt).toBeNull();
    expect(s.detail).toBe("");
  });

  it("8: Besichtigung mit Termin wartet", () => {
    const s = eingangStand(fakten({ status: "besichtigung", besichtigung: { datum: "2026-12-14", block: "vormittag" } }), jetzt);
    expect(s).toMatchObject({ gruppe: "wartet", status: { wort: "Besichtigung", ton: "neutral" }, detail: "Mo 14.12., Vormittag", schritt: null });
    expect(eingangStand(fakten({ status: "besichtigung", besichtigung: { datum: "2026-12-16", block: "nachmittag" } }), jetzt).detail).toBe(
      "Mi 16.12., Nachmittag",
    );
  });

  it("9: Besichtigung ohne Termin", () => {
    expect(eingangStand(fakten({ status: "besichtigung" }), jetzt)).toMatchObject({
      gruppe: "zutun",
      status: { wort: "Besichtigung nötig", ton: "neutral" },
      detail: "noch nicht eingeplant",
      schritt: { art: "seite", text: "Einplanen", ziel: "besichtigung" },
    });
  });

  it("10: Fotos da, wenn der Link erledigt ist oder der Inhaber Fotos hat", () => {
    const erwartet = {
      gruppe: "zutun",
      status: { wort: "Fotos da", ton: "neutral" },
      detail: "4 Fotos",
      schritt: { art: "seite", text: "Kalkulieren", ziel: "angebot" },
    };
    expect(eingangStand(fakten({ link: { stand: "erledigt", gueltigBis: null }, fotos: { alle: 4, inhaber: 0, zuletzt: null } }), jetzt)).toMatchObject(
      erwartet,
    );
    expect(eingangStand(fakten({ fotos: { alle: 4, inhaber: 1, zuletzt: null } }), jetzt)).toMatchObject(erwartet);
  });

  it("11: offener Link wartet", () => {
    const s = eingangStand(fakten({ link: { stand: "offen", gueltigBis: tag("2026-12-20") }, fotos: { alle: 2, inhaber: 0, zuletzt: null } }), jetzt);
    expect(s).toMatchObject({ gruppe: "wartet", status: { wort: "Foto-Link offen", ton: "neutral" }, detail: "2 Fotos · gilt bis 20.12.", schritt: null });
  });

  it("11 und 12: ohne Fotos steht keine „0 Fotos“ in der Auskunft", () => {
    expect(eingangStand(fakten({ link: { stand: "offen", gueltigBis: tag("2026-12-20") } }), jetzt).detail).toBe("gilt bis 20.12.");
    expect(eingangStand(fakten({ link: { stand: "abgelaufen", gueltigBis: tag("2026-12-05") } }), jetzt).detail).toBe("seit 05.12.");
  });

  it("12: abgelaufener Link ist eine Warnung", () => {
    const s = eingangStand(fakten({ link: { stand: "abgelaufen", gueltigBis: tag("2026-12-05") }, fotos: { alle: 1, inhaber: 0, zuletzt: null } }), jetzt);
    expect(s).toMatchObject({
      gruppe: "zutun",
      status: { wort: "Link abgelaufen", ton: "warn", stufe: "notice" },
      detail: "seit 05.12. · 1 Foto",
      schritt: { art: "seite", text: "Link neu senden", ziel: "foto-link" },
    });
  });

  it("13: ohne Link und mit gesperrtem Link", () => {
    expect(eingangStand(fakten(), jetzt)).toMatchObject({
      gruppe: "zutun",
      status: { wort: "Ohne Fotos", ton: "neutral" },
      detail: "Foto-Link oder Besichtigung",
      schritt: { art: "seite", text: "Foto-Link senden", ziel: "foto-link" },
    });
    expect(eingangStand(fakten({ link: { stand: "gesperrt", gueltigBis: null } }), jetzt).detail).toBe("Link gesperrt");
  });

  it("zählt „1 Foto“ gegenüber „2 Fotos“", () => {
    const mit = (n: number) =>
      eingangStand(fakten({ link: { stand: "offen", gueltigBis: null }, fotos: { alle: n, inhaber: 0, zuletzt: null } }), jetzt).detail;
    expect(mit(1)).toBe("1 Foto");
    expect(mit(2)).toBe("2 Fotos");
  });

  it("zuletzt ist das späteste Ereignis", () => {
    const s = eingangStand(
      fakten({
        fotos: { alle: 1, inhaber: 0, zuletzt: tag("2026-12-07") },
        angebot: { status: "entwurf", geaendertAm: tag("2026-12-04"), festgeschriebenAm: null, bruttoCent: null },
      }),
      jetzt,
    );
    expect(s.zuletzt).toEqual(tag("2026-12-07"));
  });

  it("Auskunft ist nie „undefined“", () => {
    expect(eingangStand(fakten({ gelesen: false }), jetzt).detail).toBe("");
    expect(eingangStand(fakten({ link: { stand: "offen", gueltigBis: null } }), jetzt).detail).not.toContain("undefined");
  });

  describe("Wiedervorlage", () => {
    const linkOffen = { link: { stand: "offen" as const, gueltigBis: tag("2026-12-20") } };

    it("heute fällig: zu tun, Status „Wiedervorlage“, Schritt „Anfrage öffnen“", () => {
      expect(eingangStand(fakten({ ...linkOffen, wiedervorlage: "2026-12-10" }), jetzt)).toMatchObject({
        gruppe: "zutun",
        kundeWartet: false,
        status: { wort: "Wiedervorlage", ton: "warn" },
        detail: "heute fällig",
        schritt: { art: "seite", text: "Anfrage öffnen", ziel: "anfrage" },
      });
    });

    it("um 23:30 Uhr UTC des Vortags (00:30 Uhr in Berlin) schon fällig", () => {
      const s = eingangStand(fakten({ ...linkOffen, wiedervorlage: "2026-12-11" }), new Date("2026-12-10T23:30:00Z"));
      expect(s).toMatchObject({ gruppe: "zutun", status: { wort: "Wiedervorlage" }, detail: "heute fällig" });
      // eine Stunde vorher ist in Berlin noch der 10.
      expect(eingangStand(fakten({ ...linkOffen, wiedervorlage: "2026-12-11" }), new Date("2026-12-10T22:30:00Z")).status.wort).toBe("Foto-Link offen");
    });

    it("gestern: weiter fällig", () => {
      expect(eingangStand(fakten({ ...linkOffen, wiedervorlage: "2026-12-09" }), jetzt)).toMatchObject({
        gruppe: "zutun",
        status: { wort: "Wiedervorlage" },
        detail: "fällig seit 09.12.",
      });
    });

    it("morgen: Stand unverändert, die Auskunft nennt das Datum", () => {
      const ohne = eingangStand(fakten(linkOffen), jetzt);
      const mit = eingangStand(fakten({ ...linkOffen, wiedervorlage: "2026-12-11" }), jetzt);
      expect(mit).toMatchObject({ gruppe: ohne.gruppe, status: ohne.status, schritt: ohne.schritt });
      expect(mit.detail).toBe("gilt bis 20.12. · Wiedervorlage am 11.12.");
      expect(eingangStand(fakten({ wiedervorlage: "2026-12-11", gelesen: false }), jetzt).detail).toBe("Wiedervorlage am 11.12.");
    });

    it("abgesagt und erledigt bleiben im Archiv, auch mit fälliger Wiedervorlage", () => {
      for (const status of ["abgesagt", "erledigt"] as const) {
        const s = eingangStand(fakten({ status, wiedervorlage: "2026-12-09" }), jetzt);
        expect(s.gruppe).toBe("archiv");
        expect(s.detail).toBe("am 01.12.");
      }
    });
  });

  it("nennt für jede Faktenlage den erwarteten nächsten Schritt", () => {
    const kennung = (s: EingangStand["schritt"]): SchrittKennung => (s === null ? null : s.art === "seite" ? `seite:${s.ziel}` : s.art);
    for (const l of FAKTENLAGEN) {
      const s = eingangStand(l.fakten, jetzt).schritt;
      expect(kennung(s), l.name).toBe(l.schritt);
      if (l.text) expect(s?.text, l.name).toBe(l.text);
    }
  });

  it("13: ohne E-Mail-Adresse entsteht nur ein Link zum Kopieren: „Foto-Link erstellen“, „Link neu erstellen“", () => {
    expect(eingangStand(fakten({ email: null }), jetzt).schritt).toEqual({ art: "seite", text: "Foto-Link erstellen", ziel: "foto-link" });
    expect(eingangStand(fakten({ email: null, link: { stand: "gesperrt", gueltigBis: null } }), jetzt).schritt?.text).toBe("Foto-Link erstellen");
    const abgelaufen = fakten({ email: null, link: { stand: "abgelaufen", gueltigBis: tag("2026-12-05") } });
    expect(eingangStand(abgelaufen, jetzt).schritt?.text).toBe("Link neu erstellen");
  });

  describe("standOhneWiedervorlage", () => {
    const entwurf = { status: "entwurf" as const, geaendertAm: tag("2026-12-06"), festgeschriebenAm: null, bruttoCent: null };

    it("übergeht eine fällige Wiedervorlage: der Schritt der Arbeit bleibt", () => {
      const f = fakten({ angebot: entwurf, wiedervorlage: "2026-12-08" });
      expect(eingangStand(f, jetzt).schritt?.text).toBe("Anfrage öffnen");
      expect(standOhneWiedervorlage(f, jetzt)).toMatchObject({
        status: { wort: "Angebot in Arbeit" },
        detail: "zuletzt 06.12.",
        schritt: { art: "seite", text: "Weiterrechnen", ziel: "angebot" },
      });
    });

    it("nennt eine künftige Wiedervorlage nicht in der Auskunft", () => {
      expect(standOhneWiedervorlage(fakten({ angebot: entwurf, wiedervorlage: "2026-12-20" }), jetzt).detail).toBe("zuletzt 06.12.");
    });

    it("lässt das Archiv im Archiv", () => {
      const s = standOhneWiedervorlage(fakten({ status: "abgesagt", wiedervorlage: "2026-12-08" }), jetzt);
      expect(s).toMatchObject({ gruppe: "archiv", schritt: null });
    });

    it("führt in keiner Faktenlage auf die Anfrage selbst", () => {
      for (const l of FAKTENLAGEN) {
        const s = standOhneWiedervorlage(l.fakten, jetzt).schritt;
        expect(s?.art === "seite" && s.ziel === "anfrage", l.name).toBe(false);
      }
    });
  });
});
