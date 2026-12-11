// Stände ab dem Versand (Phase 6): Rangfolge Storno, Widerruf, Terminwunsch, Bestätigung, Wiedervorlage, Angebot beim Kunden, Auftrag.
// Heute ist der 10.12.2026; die Tabelle aller Lagen prüft eingang-stand.test.ts.
import { describe, expect, it } from "vitest";
import { FAKTENLAGEN, angenommen, auftragAusAnnahme, fakten, festgeschrieben, tag, verschickt } from "./eingang-faktenlagen.ts";
import { type EingangFakten, eingangStand } from "./eingang-stand.ts";

const jetzt = new Date("2026-12-10T09:00:00Z");

describe("eingangStand ab dem Versand", () => {
  const termin = { datum: "2026-12-16", block: "vormittag" as const };
  const mitMeldung = (art: "widerruf" | "termin_passt_nicht" | "neue_termine", teil: Partial<EingangFakten> = auftragAusAnnahme()) =>
    fakten({ ...teil, meldungen: [{ art, am: tag("2026-12-10") }] });
  const angebotVerschickt = (v: Parameters<typeof verschickt>[0] = {}) => fakten({ angebot: festgeschrieben, versand: verschickt(v) });

  it("Widerruf: zu tun, der Kunde wartet, „Widerruf“ dringend, Schritt „Auftrag öffnen“ in den Reiter Termine", () => {
    expect(eingangStand(mitMeldung("widerruf"), jetzt)).toMatchObject({
      gruppe: "zutun",
      kundeWartet: true,
      status: { wort: "Widerruf", ton: "warn", stufe: "urgent" },
      detail: "am 10.12.",
      schritt: { art: "seite", text: "Auftrag öffnen", ziel: "termine" },
    });
  });

  it("Termin passt nicht, neue Termine gewünscht, Termin ausgefallen, Termin belegt: „Vorschläge schicken“", () => {
    const erwartet = (wort: string, detail: string) => ({
      gruppe: "zutun",
      kundeWartet: true,
      status: { wort, ton: "warn" },
      detail,
      schritt: { art: "seite", text: "Vorschläge schicken", ziel: "termine" },
    });
    const geplant = auftragAusAnnahme({ auftrag: { status: "eingeplant", termin } });
    expect(eingangStand(mitMeldung("termin_passt_nicht", geplant), jetzt)).toMatchObject(erwartet("Termin passt nicht", "am 10.12."));
    expect(eingangStand(mitMeldung("neue_termine"), jetzt)).toMatchObject(erwartet("Neue Termine", "gewünscht am 10.12."));
    expect(eingangStand(fakten(auftragAusAnnahme({ auftrag: { ausgefallenAm: "2026-12-09" } })), jetzt)).toMatchObject(
      erwartet("Termin ausgefallen", "09.12. fiel aus"),
    );
    expect(eingangStand(fakten(auftragAusAnnahme({ annahme: { belegt: termin } })), jetzt)).toMatchObject(
      erwartet("Termin belegt", "Mi 16.12., vormittags war belegt"),
    );
  });

  it("Rangfolge: Widerruf schlägt „Termin passt nicht“; beide schlagen eine fällige Wiedervorlage", () => {
    const beide = fakten({
      ...auftragAusAnnahme(),
      meldungen: [
        { art: "termin_passt_nicht", am: tag("2026-12-08") },
        { art: "widerruf", am: tag("2026-12-10") },
      ],
    });
    expect(eingangStand(beide, jetzt).status.wort).toBe("Widerruf");
    expect(eingangStand({ ...mitMeldung("widerruf"), wiedervorlage: "2026-12-09" }, jetzt).status.wort).toBe("Widerruf");
    expect(eingangStand({ ...mitMeldung("termin_passt_nicht"), wiedervorlage: "2026-12-09" }, jetzt).status.wort).toBe("Termin passt nicht");
  });

  it("nach neuen Vorschlägen wartet ein ausgefallener oder belegter Termin auf die Wahl des Kunden", () => {
    const s = eingangStand(fakten(auftragAusAnnahme({ auftrag: { ausgefallenAm: "2026-12-09" }, versand: { termineOffen: 2 } })), jetzt);
    expect(s).toMatchObject({
      gruppe: "wartet",
      kundeWartet: false,
      status: { wort: "Vorschläge verschickt", ton: "info" },
      detail: "2 Termine zur Wahl",
      schritt: null,
    });
  });

  it("Bestätigung offen: ohne Adresse oder aufgegeben „Bestätigung zustellen“, hängt der Auftrag „Annahme prüfen“, beide auf „Angebot in Haben“", () => {
    const s = (annahme: Parameters<typeof angenommen>[0]) => eingangStand(fakten(auftragAusAnnahme({ annahme })), jetzt);
    const erwartet = (detail: string, text = "Bestätigung zustellen") => ({
      gruppe: "zutun",
      status: { wort: "Bestätigung offen", ton: "warn" },
      detail,
      schritt: { art: "seite", text, ziel: "versand" },
    });
    expect(s({ bestaetigung: "ohne_adresse" })).toMatchObject(erwartet("keine E-Mail-Adresse"));
    expect(s({ bestaetigung: "aufgegeben" })).toMatchObject(erwartet("Mail kam nicht an"));
    const haengt = fakten({ angebot: festgeschrieben, versand: verschickt({ annahme: angenommen({ verarbeitet: false }) }) });
    expect(eingangStand(haengt, jetzt)).toMatchObject(erwartet("Auftrag nicht angelegt", "Annahme prüfen"));
  });

  it("eben angenommen: wartet auf den Lauf, „Angenommen“ ohne Schritt; nach zwei Minuten hängt er", () => {
    const eben = (sekunden: number) =>
      fakten({
        angebot: festgeschrieben,
        versand: verschickt({ annahme: angenommen({ verarbeitet: false, am: new Date(jetzt.getTime() - sekunden * 1000) }) }),
      });
    expect(eingangStand(eben(30), jetzt)).toMatchObject({
      gruppe: "wartet",
      status: { wort: "Angenommen", ton: "ok" },
      detail: "am 10.12. · online",
      schritt: null,
    });
    expect(eingangStand(eben(119), jetzt).status.wort).toBe("Angenommen");
    expect(eingangStand(eben(121), jetzt).status.wort).toBe("Bestätigung offen");
  });

  it("Abgelaufen erst am Tag nach „gültig bis“: zu tun, „Nachfassen“", () => {
    expect(eingangStand(angebotVerschickt({ gueltigBis: "2026-12-10" }), jetzt).status.wort).toBe("Läuft ab");
    expect(eingangStand(angebotVerschickt({ gueltigBis: "2026-12-09" }), jetzt)).toMatchObject({
      gruppe: "zutun",
      kundeWartet: false,
      status: { wort: "Abgelaufen", ton: "warn" },
      detail: "gültig bis 09.12. · 321 €",
      schritt: { art: "seite", text: "Nachfassen", ziel: "versand" },
    });
    // Abgelaufen in Berlin um Mitternacht, nicht um Mitternacht UTC
    expect(eingangStand(angebotVerschickt({ gueltigBis: "2026-12-10" }), new Date("2026-12-10T23:30:00Z")).status.wort).toBe("Abgelaufen");
  });

  it("läuft in höchstens drei Tagen ab: wartet, „Läuft ab“ mit dem letzten Tag", () => {
    expect(eingangStand(angebotVerschickt({ gueltigBis: "2026-12-13" }), jetzt)).toMatchObject({
      gruppe: "wartet",
      status: { wort: "Läuft ab", ton: "warn", stufe: "notice" },
      detail: "am 13.12.",
      schritt: null,
    });
    expect(eingangStand(angebotVerschickt({ gueltigBis: "2026-12-14" }), jetzt).status.wort).toBe("Angebot verschickt");
  });

  it("verschickt: wartet, „Angebot verschickt“ mit Tag und Frist", () => {
    expect(eingangStand(angebotVerschickt(), jetzt)).toMatchObject({
      gruppe: "wartet",
      kundeWartet: false,
      status: { wort: "Angebot verschickt", ton: "info" },
      detail: "am 03.12. · gültig bis 17.12.",
      schritt: null,
    });
  });

  it("Mail mit dem Angebot kam nicht an: zu tun, „Versand gescheitert“, „Erneut senden“", () => {
    expect(eingangStand(angebotVerschickt({ gescheitert: true }), jetzt)).toMatchObject({
      gruppe: "zutun",
      status: { wort: "Versand gescheitert", ton: "danger" },
      detail: "am 03.12.",
      schritt: { art: "seite", text: "Erneut senden", ziel: "versand" },
    });
  });

  it("angenommen ohne Termin: wie bisher „Angenommen“ zum Einplanen; eingeplant: „Eingeplant“ mit dem Termin der Plantafel", () => {
    expect(eingangStand(fakten(auftragAusAnnahme()), jetzt)).toMatchObject({
      gruppe: "angenommen",
      status: { wort: "Angenommen" },
      schritt: { art: "seite", text: "Einplanen", ziel: "plantafel" },
    });
    expect(eingangStand(fakten(auftragAusAnnahme({ auftrag: { status: "eingeplant", termin } })), jetzt)).toMatchObject({
      gruppe: "aus",
      status: { wort: "Eingeplant", ton: "ok" },
      detail: "Mi 16.12., vormittags",
      schritt: null,
    });
  });

  it("storniert: ins Archiv, „Storniert“ mit Grund und Tag; Haben nicht informiert steht dabei; lehnt Haben ab, ist es zu tun", () => {
    const storniert = (haben: "informiert" | "offen" | "lehnt_ab") =>
      eingangStand(fakten(auftragAusAnnahme({ auftrag: { status: "storniert", storno: { am: tag("2026-12-08"), grund: "widerruf", haben } } })), jetzt);
    expect(storniert("informiert")).toMatchObject({
      gruppe: "archiv",
      status: { wort: "Storniert", ton: "danger" },
      detail: "Widerruf des Kunden · am 08.12.",
      schritt: null,
    });
    expect(storniert("offen")).toMatchObject({ gruppe: "archiv", detail: "Widerruf des Kunden · am 08.12. · Haben noch nicht informiert" });
    expect(storniert("lehnt_ab")).toMatchObject({
      gruppe: "zutun",
      detail: "Widerruf des Kunden · am 08.12. · Haben lehnt ab",
      schritt: { art: "seite", text: "Auftrag öffnen", ziel: "termine" },
    });
    // Abgesagt geht vor
    expect(eingangStand({ ...fakten(auftragAusAnnahme({ auftrag: { status: "storniert" } })), status: "abgesagt" }, jetzt).status.wort).toBe("Abgesagt");
  });

  it("zuletzt zählt auch Versand, Annahme und Meldung", () => {
    expect(eingangStand(angebotVerschickt({ verschicktAm: tag("2026-12-08") }), jetzt).zuletzt).toEqual(tag("2026-12-08"));
    expect(eingangStand(mitMeldung("widerruf"), jetzt).zuletzt).toEqual(tag("2026-12-10"));
  });

  it("jede Faktenlage hat Wort und Auskunft, wenn sie einen Status hat", () => {
    for (const l of FAKTENLAGEN) {
      const s = eingangStand(l.fakten, jetzt);
      if (s.gruppe === "aus" && !s.status.wort) continue;
      expect(s.status.wort, l.name).not.toBe("");
      if (s.gruppe !== "zutun" || l.fakten.gelesen) expect(s.detail, l.name).not.toBe("");
    }
  });

  it("ein angenommenes Angebot ist nie „Abgelaufen“, mit oder ohne Auftrag", () => {
    const alt = { gueltigBis: "2026-12-01" };
    expect(eingangStand(fakten(auftragAusAnnahme({ versand: alt })), jetzt).status.wort).toBe("Angenommen");
    const ohneAuftrag = fakten({ angebot: festgeschrieben, versand: verschickt({ ...alt, annahme: angenommen({ verarbeitet: false, am: jetzt }) }) });
    expect(eingangStand(ohneAuftrag, jetzt).status.wort).toBe("Angenommen");
  });

  it("„Bestätigung offen“ geht einer fälligen Wiedervorlage vor", () => {
    const f = fakten({ ...auftragAusAnnahme({ annahme: { bestaetigung: "ohne_adresse" } }), wiedervorlage: "2026-12-09" });
    expect(eingangStand(f, jetzt).kennung).toBe("bestaetigung_offen");
  });

  it("„Termin passt nicht“, während neue Vorschläge schon draußen sind: die Meldung gilt (das Senden der Vorschläge erledigt sie)", () => {
    const f = fakten({ ...auftragAusAnnahme({ versand: { termineOffen: 2 } }), meldungen: [{ art: "termin_passt_nicht", am: tag("2026-12-10") }] });
    expect(eingangStand(f, jetzt)).toMatchObject({ kennung: "termin_passt_nicht", gruppe: "zutun", kundeWartet: true });
  });

  it("jeder Stand hat eine Kennung; Wort und Kennung gehören eindeutig zusammen", () => {
    const paare = new Map<string, string>();
    for (const l of FAKTENLAGEN) {
      const s = eingangStand(l.fakten, jetzt);
      expect(s.kennung, l.name).toBeTruthy();
      const wort = paare.get(s.kennung);
      if (wort !== undefined) expect(s.status.wort, l.name).toBe(wort);
      paare.set(s.kennung, s.status.wort);
    }
  });

  it("Rang: Widerruf vor Terminproblemen vor allem anderen", () => {
    const rang = (f: EingangFakten) => eingangStand(f, jetzt).rang;
    expect(rang(mitMeldung("widerruf"))).toBeLessThan(rang(mitMeldung("termin_passt_nicht")));
    expect(rang(fakten(auftragAusAnnahme({ auftrag: { ausgefallenAm: "2026-12-09" } })))).toBe(rang(mitMeldung("neue_termine")));
    expect(rang(mitMeldung("neue_termine"))).toBeLessThan(rang(fakten({ angebot: festgeschrieben, versand: verschickt({ gescheitert: true }) })));
  });

  it("auf der Seite heißt der Schritt beim Widerruf „Widerruf bearbeiten“, im Eingang „Auftrag öffnen“", () => {
    expect(eingangStand(mitMeldung("widerruf"), jetzt).schritt).toEqual({
      art: "seite",
      text: "Auftrag öffnen",
      textSeite: "Widerruf bearbeiten",
      ziel: "termine",
    });
  });
});
