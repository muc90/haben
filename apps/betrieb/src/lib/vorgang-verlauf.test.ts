import { describe, expect, it } from "vitest";
import { tag, vorgangFakten } from "./vorgang-testdaten.ts";
import { auftrag } from "./eingang-faktenlagen.ts";
import { vorgangVerlauf } from "./vorgang-verlauf.ts";

describe("vorgangVerlauf", () => {
  it("enthält Anfrage, Foto-Link, Fotos, Angebot, Festschreiben, Besichtigung und Notiz; vomKunden nur bei Anfrage und Fotos", () => {
    const f = vorgangFakten({
      link: {
        stand: "erledigt",
        erstelltAm: tag("2026-12-02"),
        gueltigBis: tag("2026-12-20"),
        zuletztBenutztAm: null,
        erledigtAm: tag("2026-12-03"),
        gesperrtAm: null,
      },
      eingang: {
        ...vorgangFakten().eingang,
        fotos: { alle: 4, inhaber: 0, zuletzt: tag("2026-12-03") },
        angebot: { status: "festgeschrieben", geaendertAm: tag("2026-12-06"), festgeschriebenAm: tag("2026-12-07"), bruttoCent: 32100 },
      },
      angebote: [{ id: "g1", status: "festgeschrieben", nummer: "AN-1", summeCent: 32100, erstelltAm: tag("2026-12-05") }],
      besichtigung: { datum: "2026-12-14", text: "Mo 14.12., Vormittag", eingeplantAm: tag("2026-12-04") },
      notizen: [{ id: "n1", art: "telefon", text: "Rückruf vereinbart", erstelltAm: tag("2026-12-08") }],
    });
    expect(vorgangVerlauf(f)).toEqual([
      { am: tag("2026-12-08"), text: "Telefon: Rückruf vereinbart", vomKunden: false },
      { am: tag("2026-12-07"), text: "Angebot AN-1 festgeschrieben, 321,00 €", vomKunden: false },
      { am: tag("2026-12-05"), text: "Angebot angelegt", vomKunden: false },
      { am: tag("2026-12-04"), text: "Besichtigung eingeplant: Mo 14.12., Vormittag", vomKunden: false },
      { am: tag("2026-12-03"), text: "Kunde hat 4 Fotos abgeschickt", vomKunden: true },
      { am: tag("2026-12-02"), text: "Foto-Link erstellt", vomKunden: false },
      { am: tag("2026-12-01"), text: "Anfrage eingegangen", vomKunden: true },
    ]);
  });

  it("Mails mit dem Foto-Link erscheinen, auch gescheiterte", () => {
    const m = (id: string, ok: boolean, am: string) => ({
      id,
      art: "foto_link",
      an: "maria@example.org",
      ok,
      fehler: ok ? null : "kaputt",
      erstelltAm: tag(am),
    });
    const v = vorgangVerlauf(vorgangFakten({ mails: [m("b", false, "2026-12-03"), m("a", true, "2026-12-02")] }));
    expect(v.map((e) => e.text)).toEqual([
      "Foto-Link an maria@example.org nicht gesendet",
      "Foto-Link per E-Mail an maria@example.org geschickt",
      "Anfrage eingegangen",
    ]);
  });

  it("der Auftrag erscheint", () => {
    const v = vorgangVerlauf(
      vorgangFakten({
        eingang: {
          ...vorgangFakten().eingang,
          auftrag: auftrag({ dauerMinuten: 60 }),
        },
      }),
    );
    expect(v[0]).toEqual({ am: tag("2026-12-09"), text: "Auftrag angenommen", vomKunden: false });
  });

  it("Versand, Annahme mit Weg und Storno jedes Angebots, auch eines früheren", () => {
    const mail = (id: string, ok: boolean, am: string) => ({
      id,
      art: "angebot",
      an: "maria@example.org",
      ok,
      fehler: ok ? null : "kaputt",
      erstelltAm: tag(am),
    });
    const v = vorgangVerlauf(
      vorgangFakten({
        angebote: [
          { id: "g2", status: "festgeschrieben", nummer: "AN-2", summeCent: 30000, erstelltAm: tag("2026-12-11") },
          { id: "g1", status: "ersetzt", nummer: "AN-1", summeCent: 32100, erstelltAm: tag("2026-12-02") },
        ],
        mails: [mail("m3", true, "2026-12-12"), mail("m2", true, "2026-12-03"), mail("m1", false, "2026-12-03")],
        versaende: [
          { angebotId: "g2", versandId: "v2", nummer: "AN-2", verschicktAm: tag("2026-12-12"), anlage: true, ersetzt: false, annahme: null, storno: null },
          {
            angebotId: "g1",
            versandId: "v1",
            nummer: "AN-1",
            verschicktAm: tag("2026-12-03"),
            anlage: true,
            ersetzt: true,
            annahme: { id: "n1", am: tag("2026-12-04"), weg: "online", nachweis: true },
            storno: { am: tag("2026-12-08"), grund: "widerruf" },
          },
        ],
        angebot: { status: "festgeschrieben", nummer: "AN-2", summeCent: 30000, warnung: null, versand: { id: "v2", am: tag("2026-12-12"), anlage: true } },
      }),
    );
    const texte = v.map((e) => e.text);
    expect(texte).toContain("Angebot AN-2 per E-Mail an maria@example.org geschickt");
    expect(texte).toContain("Angebot AN-1 per E-Mail an maria@example.org geschickt");
    expect(texte).toContain("Angebot AN-1 an maria@example.org nicht gesendet");
    expect(v.find((e) => e.text === "Angebot AN-1 angenommen (online)")).toEqual({
      am: tag("2026-12-04"),
      text: "Angebot AN-1 angenommen (online)",
      vomKunden: true,
    });
    expect(texte).toContain("Auftrag zu AN-1 storniert: Widerruf des Kunden");
  });

  it("60 Notizen ergeben 60 Einträge, neueste zuerst", () => {
    const notizen = Array.from({ length: 60 }, (_, i) => ({
      id: `n${i}`,
      art: "sonstiges",
      text: `Notiz ${i}`,
      erstelltAm: new Date(tag("2026-12-02").getTime() + i * 60_000),
    }));
    const v = vorgangVerlauf(vorgangFakten({ notizen })).filter((e) => e.text.startsWith("Notiz: "));
    expect(v).toHaveLength(60);
    expect(v[0]?.text).toBe("Notiz: Notiz 59");
    expect(v[59]?.text).toBe("Notiz: Notiz 0");
    const zeiten = v.map((e) => e.am.getTime());
    expect(zeiten).toEqual([...zeiten].sort((a, b) => b - a));
  });

  it("ohne Fotos des Kunden steht kein „Kunde hat 0 Fotos abgeschickt“ im Verlauf", () => {
    const f = vorgangFakten({
      link: {
        stand: "erledigt",
        erstelltAm: tag("2026-12-02"),
        gueltigBis: tag("2026-12-20"),
        zuletztBenutztAm: null,
        erledigtAm: tag("2026-12-03"),
        gesperrtAm: null,
      },
      eingang: { ...vorgangFakten().eingang, fotos: { alle: 2, inhaber: 2, zuletzt: tag("2026-12-03") } },
    });
    expect(vorgangVerlauf(f).map((e) => e.text)).toEqual(["Foto-Link erstellt", "Anfrage eingegangen"]);
  });
});
