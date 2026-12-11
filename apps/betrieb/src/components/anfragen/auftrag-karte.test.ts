import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { auftrag, FAKTENLAGEN, type Faktenlage } from "../../lib/eingang-faktenlagen.ts";
import { type EingangStand, eingangStand, standOhneWiedervorlage } from "../../lib/eingang-stand.ts";
import type { AuftragKarteDaten } from "../../server/versand/auftrag-karte.ts";
import { AuftragKarte } from "./AuftragKarte.tsx";
import { StornoInhalt } from "./StornoDialog.tsx";

// Ohne Server Functions: die Karte ruft sie erst bei einer Bedienung
vi.mock("../../server/functions/versand.ts", () => ({}));

const MO = { datum: "2027-01-11", block: "vormittag" as const };
const daten = (teil: Partial<AuftragKarteDaten> = {}): AuftragKarteDaten => ({
  id: "a1",
  angebotId: "g1",
  versandId: "v1",
  annahmeId: "n1",
  status: "eingeplant",
  storniertAm: null,
  stornoGrund: null,
  habenGemeldet: true,
  nummer: "AN-2027-0001",
  name: "Maria Huber",
  summeCent: 34900,
  kundenart: "privat",
  angenommenAm: new Date("2027-01-04T10:00:00Z"),
  weg: "online",
  nachweis: true,
  anlage: false,
  sofortBeginnen: true,
  fruehestens: null,
  widerrufBis: "2027-01-18",
  termin: MO,
  ausgefallenAm: null,
  gewaehlt: null,
  vorschlaege: [],
  meldungen: [],
  zeiten: { vormittagAb: 480, nachmittagAb: 780, blockMinuten: 240 },
  kundeMail: "maria@example.org",
  stornoMail: null,
  vorschlaegeAb: "2027-01-05",
  habenFehler: null,
  optionen: [],
  ...teil,
});
const nichts = () => {};
/** Der Stand, den Kopf und Eingang für eine eingeplante Annahme zeigen; die Tests setzen ihn passend zur Karte */
const EINGEPLANT: EingangStand = {
  kennung: "eingeplant",
  rang: 9,
  gruppe: "aus",
  kundeWartet: false,
  status: { wort: "Eingeplant", ton: "ok" },
  detail: "",
  schritt: null,
  zuletzt: new Date("2027-01-04T10:00:00Z"),
  beginn: null,
};
const stand = (wort: string, ton: EingangStand["status"]["ton"], kennung: EingangStand["kennung"]): EingangStand => ({
  ...EINGEPLANT,
  kennung,
  status: { wort, ton },
});
const karte = (k: AuftragKarteDaten, s: EingangStand = EINGEPLANT) =>
  renderToStaticMarkup(
    createElement(AuftragKarte, { k, stand: s, busy: false, onStornieren: nichts, onVorschlaege: nichts, onErledigt: nichts, onWiderrufBleibt: nichts }),
  ).replace(/\u00a0/g, " ");
const statusWort = (html: string) => html.match(/<span class="status-text">(.*?)<\/span>/)?.[1] ?? "";
const knoepfe = (html: string) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1]?.replace(/<[^>]+>/g, ""));
const meldung = (art: AuftragKarteDaten["meldungen"][number]["art"], teil: Partial<AuftragKarteDaten["meldungen"][number]> = {}) => ({
  id: `m-${art}`,
  art,
  erstelltAm: new Date("2027-01-05T18:04:00Z"),
  name: "Maria Huber",
  text: null,
  bearbeitetAm: null,
  ...teil,
});

describe("AuftragKarte zeigt denselben Stand wie Kopf und Eingang", () => {
  const jetzt = new Date("2026-12-10T09:00:00Z");
  /** Die Karte zu den Fakten einer Lage: Stand des Auftrags, Termin, Ausfall, offene Vorschläge, Meldungen */
  const zurLage = (l: Faktenlage): AuftragKarteDaten => {
    const o = l.fakten.auftrag as NonNullable<Faktenlage["fakten"]["auftrag"]>;
    return daten({
      status: o.status,
      termin: o.termin,
      ausgefallenAm: o.ausgefallenAm,
      storniertAm: o.storno?.am ?? null,
      stornoGrund: o.storno?.grund ?? null,
      vorschlaege: Array.from({ length: l.fakten.versand?.termineOffen ?? 0 }, (_, i) => ({ datum: `2026-12-${14 + i}`, block: "vormittag" as const })),
      meldungen: l.fakten.meldungen.map((m) => meldung(m.art, { erstelltAm: m.am })),
    });
  };

  it("für jede Faktenlage mit Auftrag nennt die Karte das Wort des Eingangs", () => {
    const mitAuftrag = FAKTENLAGEN.filter((l) => l.fakten.auftrag !== null);
    expect(mitAuftrag.length).toBeGreaterThan(10);
    for (const l of mitAuftrag) {
      const html = karte(zurLage(l), standOhneWiedervorlage(l.fakten, jetzt));
      expect(statusWort(html), l.name).toBe(eingangStand(l.fakten, jetzt).status.wort);
    }
  });

  it("die drei Fälle der Prüfung: Ausfall mit neuen Vorschlägen, alle Vorschläge vorbei, gewählter Termin belegt", async () => {
    const { auftragAusAnnahme, fakten } = await import("../../lib/eingang-faktenlagen.ts");
    const lagen = [
      fakten(auftragAusAnnahme({ auftrag: { ausgefallenAm: "2026-12-09" }, versand: { termineOffen: 2 } })),
      fakten(auftragAusAnnahme({ versand: { termineOffen: 0 } })),
      fakten(auftragAusAnnahme({ annahme: { belegt: { datum: "2026-12-16", block: "vormittag" } } })),
    ];
    const karten = [
      daten({ status: "offen", termin: null, ausgefallenAm: "2026-12-09", vorschlaege: [MO, { datum: "2027-01-12", block: "nachmittag" }] }),
      daten({ status: "offen", termin: null, vorschlaege: [{ datum: "2026-12-01", block: "vormittag" }] }),
      daten({ status: "offen", termin: null }),
    ];
    const woerter = lagen.map((f, i) => statusWort(karte(karten[i] as AuftragKarteDaten, standOhneWiedervorlage(f, jetzt))));
    expect(woerter).toEqual(["Vorschläge verschickt", "Angenommen", "Termin belegt"]);
    expect(woerter).toEqual(lagen.map((f) => eingangStand(f, jetzt).status.wort));
  });

  it("erledigter Auftrag: der Eingang zeigt kein Wort, die Karte „Erledigt“", () => {
    expect(statusWort(karte(daten({ status: "erledigt" }), stand("", "neutral", "auftrag_erledigt")))).toBe("Erledigt");
  });
});

describe("AuftragKarte", () => {
  it("Widerruf offen: Status „Widerruf“ wie im Eingang, stornieren und leise „Erledigt, Auftrag bleibt“, kein grüner Knopf", () => {
    const html = karte(
      daten({ meldungen: [meldung("termin_passt_nicht", { text: "Lieber nachmittags" }), meldung("widerruf")] }),
      stand("Widerruf", "warn", "widerruf"),
    );
    expect(statusWort(html)).toBe("Widerruf");
    expect(html).toContain("Widerruf eingegangen am 5. Januar 2027 um 19:04 Uhr");
    expect(knoepfe(html)).toEqual(["Widerruf bestätigen und stornieren …", "Erledigt, Auftrag bleibt …"]);
    expect(html).not.toContain("btn-primary");
    expect(html).toContain("Überholt durch den Widerruf");
  });

  it("Termin passt nicht: Text des Kunden, „Erledigt“, neue Vorschläge und Stornieren", () => {
    const html = karte(daten({ meldungen: [meldung("termin_passt_nicht", { text: "Lieber <b>nachmittags</b>" })] }));
    expect(html).toContain("Termin passt nicht");
    expect(html).toContain("Lieber &lt;b&gt;nachmittags&lt;/b&gt;");
    expect(knoepfe(html)).toEqual(["Erledigt", "Auftrag stornieren …", "Neue Terminvorschläge schicken …"]);
    expect(html).not.toContain("btn-primary");
  });

  it("eingeplant ohne Meldung: Termin mit Block, Nachweis, nur Stornieren", () => {
    const html = karte(daten());
    expect(html).toContain("Mo 11.01., 8–12 Uhr");
    expect(html).toContain('href="/dateien/annahme/n1/nachweis"');
    expect(knoepfe(html)).toEqual(["Auftrag stornieren …"]);
  });

  it("storniert: Grund und Zeit, keine Aktion; Haben noch nicht informiert und ohne Adresse die Bitte, selbst Bescheid zu sagen", () => {
    const html = karte(
      daten({
        status: "storniert",
        storniertAm: new Date("2027-01-05T10:00:00Z"),
        stornoGrund: "widerruf",
        habenGemeldet: false,
        termin: null,
        kundeMail: null,
      }),
    );
    expect(html).toContain("Storniert");
    expect(html).toContain("Widerruf des Kunden");
    expect(html).toContain("Haben noch nicht informiert");
    expect(html).toContain("Der Kunde hat keine E-Mail-Adresse. Sag ihm selbst, dass der Auftrag storniert ist.");
    expect(knoepfe(html)).toEqual([]);
  });

  it("storniert, die Mail an den Kunden kam nicht an: der Grund steht da", () => {
    const html = karte(
      daten({
        status: "storniert",
        storniertAm: new Date("2027-01-05T10:00:00Z"),
        stornoGrund: "absage_kunde",
        termin: null,
        stornoMail: { ok: false, fehler: "Empfänger abgelehnt", an: "maria@example.org", am: new Date("2027-01-05T10:00:00Z") },
      }),
    );
    expect(html).toContain("Die Mail an maria@example.org kam nicht an: Empfänger abgelehnt");
  });

  it("neue Vorschläge offen: sie stehen da, ebenso ein gewählter Termin", () => {
    const html = karte(
      daten({ status: "offen", termin: null, vorschlaege: [MO, { datum: "2027-01-12", block: "nachmittag" }] }),
      stand("Vorschläge verschickt", "info", "vorschlaege_verschickt"),
    );
    expect(html).toContain("Vorschläge verschickt");
    expect(html).toContain("Mo 11.01., 8–12 Uhr");
    expect(html).toContain("Di 12.01., 13–17 Uhr");
  });
});

describe("AuftragKarte: gewählte Optionen", () => {
  it("je gewählter Option „Dazu gewählt: … (+ Betrag)“, die Summe „inkl. gewählter Optionen“", () => {
    const html = karte(daten({ summeCent: 10240, optionen: [{ nr: 3, text: "Dachrinne leeren", bruttoCent: 3750 }] }));
    expect(html).toContain("Dazu gewählt: Dachrinne leeren (+ 37,50 €)");
    expect(html).toContain("102,40 € inkl. gewählter Optionen");
  });

  it("ohne gewählte Option: nur die Summe", () => {
    const html = karte(daten());
    expect(html).not.toContain("Dazu gewählt");
    expect(html).not.toContain("inkl. gewählter Optionen");
  });
});

describe("Vorschläge, Widerruf und der Dialog „Neue Terminvorschläge“", () => {
  it("Widerruf offen: die Vorschläge stehen mit dem Hinweis, dass der Kunde sie nicht sieht", () => {
    const html = karte(daten({ status: "offen", termin: null, vorschlaege: [MO], meldungen: [meldung("widerruf")] }), stand("Widerruf", "warn", "widerruf"));
    expect(html).toContain("(für den Kunden ausgeblendet, Widerruf offen)");
    expect(karte(daten({ status: "offen", termin: null, vorschlaege: [MO] }))).not.toContain("ausgeblendet");
  });

  it("der Dialog zitiert oben, was der Kunde geschrieben hat", async () => {
    const { VorschlaegeInhalt } = await import("./VorschlaegeDialog.tsx");
    const k = daten({ meldungen: [meldung("termin_passt_nicht", { text: "Lieber nachmittags, vormittags arbeite ich" })] });
    const html = renderToStaticMarkup(createElement(VorschlaegeInhalt, { k, heute: "2027-01-04", schicken: async () => {}, onClose: nichts }));
    expect(html).toContain("Lieber nachmittags, vormittags arbeite ich");
    expect(html.indexOf("Lieber nachmittags")).toBeLessThan(html.indexOf("Wähle bis zu drei"));
    const ohne = renderToStaticMarkup(createElement(VorschlaegeInhalt, { k: daten(), heute: "2027-01-04", schicken: async () => {}, onClose: nichts }));
    expect(ohne).not.toContain("vorgang-zitat");
  });
});

describe("AuftragKarte nach dem Widerruf und bei Haben", () => {
  it("Widerruf erledigt, Auftrag bleibt: normaler Stand, eine Zeile dazu, die Knöpfe wieder da", () => {
    const html = karte(daten({ meldungen: [meldung("widerruf", { bearbeitetAm: new Date("2027-01-06T09:00:00Z") })] }));
    expect(html).toContain("Eingeplant");
    expect(html).not.toContain("Widerrufen, noch nicht storniert");
    expect(html).toContain("Widerruf vom 05.01.2027 erledigt, Auftrag besteht weiter");
    expect(knoepfe(html)).toEqual(["Auftrag stornieren …"]);
  });

  it("Haben lehnt ab oder ist nicht erreichbar: zwei verschiedene Sätze", () => {
    const storniert = {
      status: "storniert" as const,
      storniertAm: new Date("2027-01-05T10:00:00Z"),
      stornoGrund: "absage_kunde" as const,
      termin: null,
      habenGemeldet: false,
    };
    const ab = karte(daten({ ...storniert, habenFehler: { art: "abgelehnt", text: "Zum Angebot ist schon eine Rechnung festgeschrieben" } }));
    expect(ab).toContain("Haben lehnt die Änderung ab: Zum Angebot ist schon eine Rechnung festgeschrieben. Stelle es in Haben von Hand richtig.");
    const weg = karte(daten({ ...storniert, habenFehler: { art: "nicht_erreichbar", text: "Zeitüberschreitung" } }));
    expect(weg).toContain("Haben noch nicht informiert");
    expect(weg).not.toContain("lehnt");
  });

  it("storniert, aber keine Mail zum Storno im Protokoll: der Inhaber sagt es selbst", () => {
    const html = karte(
      daten({ status: "storniert", storniertAm: new Date("2027-01-05T10:00:00Z"), stornoGrund: "absage_kunde", termin: null, stornoMail: null }),
    );
    expect(html).toContain("Zum Storno ging keine Mail an den Kunden. Sag ihm selbst, dass der Auftrag storniert ist.");
  });

  it("Reiter Termine, angenommen, der Auftrag noch nicht angelegt: das steht da, und die Meldungen des Kunden mit „Erledigt“", async () => {
    const { OhneAuftrag } = await import("../vorgang/TermineReiter.tsx");
    const { vorgangFakten } = await import("../../lib/vorgang-testdaten.ts");
    const { angenommen, festgeschrieben, verschickt } = await import("../../lib/eingang-faktenlagen.ts");
    const f = vorgangFakten({ meldungenOhneAuftrag: [meldung("widerruf"), meldung("termin_passt_nicht", { text: "lieber später" })] });
    const a = {
      ...f,
      eingang: { ...f.eingang, angebot: festgeschrieben, versand: verschickt({ annahme: angenommen({ verarbeitet: false }) }) },
      mailEingerichtet: true,
    };
    const html = renderToStaticMarkup(createElement(OhneAuftrag, { a, busy: false, onErledigt: nichts }));
    expect(html).toContain("Der Auftrag ist noch nicht angelegt.");
    expect(html).not.toContain("Er entsteht, sobald");
    expect(html).toContain("Widerruf");
    expect(html).toContain("lieber später");
    expect(knoepfe(html)).toEqual(["Erledigt", "Erledigt"]);
  });

  it("Reiter Termine bei einem Auftrag ohne Annahme (von Hand): eigener Satz", async () => {
    const { OhneAuftrag } = await import("../vorgang/TermineReiter.tsx");
    const { vorgangFakten } = await import("../../lib/vorgang-testdaten.ts");
    const f = vorgangFakten();
    const a = {
      ...f,
      eingang: { ...f.eingang, auftrag: auftrag({ dauerMinuten: 60, sofortBeginnen: null }) },
      mailEingerichtet: true,
    };
    const html = renderToStaticMarkup(createElement(OhneAuftrag, { a, busy: false, onErledigt: nichts }));
    expect(html).toContain("Dieser Auftrag kam nicht über ein verschicktes Angebot. Seinen Termin legst du auf der Plantafel fest.");
  });
});

describe("StornoDialog", () => {
  it("Rückfrage mit Kunde, Nummer, Betrag und Termin; bei offenem Widerruf vorgewählt; Abbrechen vor der roten Aktion", () => {
    const k = daten({ meldungen: [meldung("widerruf")] });
    const html = renderToStaticMarkup(createElement(StornoInhalt, { k, onStornieren: nichts, onClose: nichts }));
    expect(html).toContain("Auftrag von Maria Huber stornieren?");
    expect(html).toContain("AN-2027-0001 · 349,00 € · Mo 11.01., 8–12 Uhr");
    expect(html).toMatch(/value="widerruf"[^>]*checked/);
    expect(html).toContain("dass der Widerruf bearbeitet ist");
    expect(knoepfe(html)).toEqual(["Abbrechen", "Auftrag stornieren"]);
    expect(html).toContain("btn btn-destructive");
  });
});

describe("Reiter Dokumente und Meldungen nach einer Aktion", () => {
  it("je Angebot Angebot und Anlage wie verschickt und der Nachweis der Annahme, auch für ein früheres, storniertes Angebot", async () => {
    const { dokumenteVon } = await import("../vorgang/DokumenteReiter.tsx");
    const { vorgangFakten } = await import("../../lib/vorgang-testdaten.ts");
    const am = (t: string) => new Date(`${t}T10:00:00Z`);
    const versaende = [
      { angebotId: "g2", versandId: "v2", nummer: "AN-2027-0002", verschicktAm: am("2027-01-12"), anlage: true, ersetzt: false, annahme: null, storno: null },
      {
        angebotId: "g1",
        versandId: "v1",
        nummer: "AN-2027-0001",
        verschicktAm: am("2027-01-02"),
        anlage: true,
        ersetzt: true,
        annahme: { id: "n1", am: am("2027-01-04"), weg: "online" as const, nachweis: true },
        storno: { am: am("2027-01-10"), grund: "widerruf" as const },
      },
    ];
    const gruppen = dokumenteVon({ versaende });
    expect(gruppen.map((g) => [g.nummer, g.stand])).toEqual([
      ["AN-2027-0002", "verschickt am 12.01.2027"],
      ["AN-2027-0001", "storniert am 10.01.2027, ersetzt"],
    ]);
    expect(gruppen.flatMap((g) => g.dokumente.map((d) => d.href))).toEqual([
      "/dateien/versand/v2/pdf",
      "/dateien/versand/v2/anlage",
      "/dateien/versand/v1/pdf",
      "/dateien/versand/v1/anlage",
      "/dateien/annahme/n1/nachweis",
    ]);
    expect(dokumenteVon(vorgangFakten())).toEqual([]);
  });

  it("Storno und neue Vorschläge: was beim Inhaber liegt", async () => {
    const { stornoMeldung, vorschlaegeMeldung } = await import("../vorgang/TermineReiter.tsx");
    expect(stornoMeldung({ habenGemeldet: true, mail: { ok: true } })).toEqual({ ton: "ok", text: "Auftrag storniert. Der Kunde hat eine E-Mail bekommen." });
    expect(stornoMeldung({ habenGemeldet: false, mail: null })?.text).toBe(
      "Auftrag storniert. Der Kunde hat keine E-Mail-Adresse: Sag ihm selbst Bescheid. Haben ist noch nicht informiert; Betrieb versucht es weiter.",
    );
    expect(stornoMeldung({ habenGemeldet: true, mail: { ok: false, grund: "abgelehnt" } })?.ton).toBe("danger");
    expect(vorschlaegeMeldung({ ok: true })).toEqual({ ton: "ok", text: "Neue Terminvorschläge verschickt." });
    expect(vorschlaegeMeldung(null)?.text).toContain("keine E-Mail-Adresse");
  });
});
