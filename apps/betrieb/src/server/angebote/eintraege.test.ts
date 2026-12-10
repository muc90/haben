import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { angebotZeilen } from "../../lib/angebot-zeilen.ts";
import { type HabenArtikel, type HabenClient, setHabenClientForTests } from "../haben/client.ts";
import { HabenApiError } from "../haben/fehler.ts";
import { rechnerTestumgebung } from "./rechner-testumgebung.ts";

const artikel = (description: string): HabenArtikel => ({
  id: "00000000-0000-4000-8000-0000000000c1",
  number: "A-1",
  description,
  detail: "",
  unit: "Psch.",
  unitPrice: 0,
  taxRate: 1900,
  priceIncludesTax: true,
  arbeitskosten: true,
});

const ZUSATZ = {
  art: "zusatz" as const,
  bezeichnung: "Leiter",
  mengeZehntel: 10,
  einheit: "Psch.",
  preisCent: 500,
  steuersatz: 1900 as const,
  arbeitskosten: false,
};

describe.skipIf(!process.env.TEST_DATABASE_URL)("Einträge des Angebotsblatts", () => {
  const u = rechnerTestumgebung();
  const e = () => import("./eintraege.ts");
  const stand = async () => {
    const s = await (await import("./stand.ts")).angebotStandVon(u.db, u.angebotId);
    if (!s) throw new Error("kein Stand");
    return s;
  };
  /** Reihenfolge als Namen („Fensterreinigung“, „Leiter“) */
  const reihe = async () => {
    const s = await stand();
    return s.eintraege.map((x) =>
      x.art === "leistung" ? s.kalkulationen.find((k) => k.id === x.kalkulationId)?.leistungName : s.zeilen.find((z) => z.id === x.zeileId)?.bezeichnung,
    );
  };
  const stellen = async () =>
    (
      await u.sql`select reihenfolge from innen.kalkulation where angebot_id = ${u.angebotId}
        union all select reihenfolge from innen.angebot_zeile where angebot_id = ${u.angebotId} order by 1`
    ).map((z) => z.reihenfolge);
  const kalkVon = async (leistungId: string) =>
    (await u.sql`select id from innen.kalkulation where angebot_id = ${u.angebotId} and leistung_id = ${leistungId}`)[0]?.id as string;

  /** Fenster (2 × normal im EG), Solar (3 Module auf dem Dach), dann die Zusatzzeile „Leiter“; gibt die IDs zurück */
  async function aufbauen() {
    const { bausteinEinfuegen } = await import("./positionen.ts");
    const { zeileSpeichern } = await import("./kalkulation.ts");
    const dach = (await u.sql`select id from innen.angebot_bereich where angebot_id = ${u.angebotId} and leistung_id = ${u.solar}`)[0]?.id as string;
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    for (let i = 0; i < 3; i++) await bausteinEinfuegen(u.db, u.angebotId, dach, { leistung: "solar", art: "modul" });
    const zusatz = (await zeileSpeichern(u.db, u.angebotId, ZUSATZ)).id;
    return { dach, zusatz, fenster: await kalkVon(u.fenster), solar: await kalkVon(u.solar) };
  }

  it("Leistungen und Zeilen teilen eine lückenlose Zählung, auch für neue Kalkulationen und Zeilen", async () => {
    await aufbauen();
    expect(await reihe()).toEqual(["Fensterreinigung", "Solarreinigung", "Leiter"]);
    expect(await stellen()).toEqual([0, 1, 2]);
  });

  it("angefragte Leistung ohne Menge: steht leer im Blatt, × entfernt sie mit Bereich, Rückgängig stellt sie leer wieder her", async () => {
    const { leistungEntfernen, leistungWiederherstellen } = await e();
    expect(await reihe()).toEqual(["Fensterreinigung", "Solarreinigung"]);
    const solar = await kalkVon(u.solar);
    const s = await leistungEntfernen(u.db, solar);
    expect(s.bereiche.map((b) => b.name)).toEqual(["Dach"]);
    expect(s.positionen).toEqual([]);
    expect(await reihe()).toEqual(["Fensterreinigung"]);
    await leistungWiederherstellen(u.db, u.angebotId, s);
    expect(await reihe()).toEqual(["Fensterreinigung", "Solarreinigung"]);
    expect((await stand()).kalkulationen.find((k) => k.id === solar)).toMatchObject({ leer: true, endpreisCent: 0 });
    // „Neu rechnen“ lässt eine leere Leistung stehen
    await (await import("./neuberechnung.ts")).angebotNeuRechnen(u.db, u.angebotId);
    expect(await reihe()).toEqual(["Fensterreinigung", "Solarreinigung"]);
  });

  it("verschieben: Zusatzzeile vor Fenster, danach Reihenfolge Zusatz, Fenster, Solar", async () => {
    const ids = await aufbauen();
    await (await e()).eintragVerschieben(u.db, u.angebotId, { art: "zeile", id: ids.zusatz }, { art: "leistung", id: ids.fenster });
    expect(await reihe()).toEqual(["Leiter", "Fensterreinigung", "Solarreinigung"]);
    expect(await stellen()).toEqual([0, 1, 2]);
    // Vor sich selbst ändert nichts; ein fremdes Ziel wird abgelehnt
    await (await e()).eintragVerschieben(u.db, u.angebotId, { art: "zeile", id: ids.zusatz }, { art: "zeile", id: ids.zusatz });
    expect(await reihe()).toEqual(["Leiter", "Fensterreinigung", "Solarreinigung"]);
    await expect((await e()).eintragVerschieben(u.db, u.angebotId, { art: "zeile", id: ids.zusatz }, { art: "zeile", id: ids.fenster })).rejects.toThrow(
      "Das Ziel gibt es im Angebot nicht",
    );
  });

  it("verschieben nach `vor: null` landet hinten, die Anfahrt bleibt in `angebotZeilen` zuletzt", async () => {
    const ids = await aufbauen();
    const { angebotKmSetzen } = await import("./kalkulation.ts");
    await angebotKmSetzen(u.db, u.angebotId, 30);
    await (await e()).eintragVerschieben(u.db, u.angebotId, { art: "leistung", id: ids.fenster }, null);
    expect(await reihe()).toEqual(["Solarreinigung", "Leiter", "Fensterreinigung"]);
    const zeilen = angebotZeilen(await stand(), { [u.fenster]: artikel("Fensterreinigung"), [u.solar]: artikel("Solarreinigung") });
    expect(zeilen.map((z) => z.description)).toEqual(["Solarreinigung, 3 Stück", "Leiter", "Fensterreinigung, 2 Stück", "Anfahrt"]);
  });

  it("Text setzen und leeren: leer ergibt null", async () => {
    const ids = await aufbauen();
    const { positionsTextSetzen, angebotTexteSetzen } = await e();
    await positionsTextSetzen(u.db, ids.fenster, "  Innen und außen ");
    expect((await stand()).kalkulationen.find((k) => k.id === ids.fenster)?.text).toBe("Innen und außen");
    await positionsTextSetzen(u.db, ids.fenster, "   ");
    expect((await stand()).kalkulationen.find((k) => k.id === ids.fenster)?.text).toBeNull();
    await expect(positionsTextSetzen(u.db, ids.fenster, "x".repeat(2001))).rejects.toThrow("Der Text ist zu lang");
    // Einleitung und Schluss: null = Vorgabe, leer bleibt leer, nicht genannt bleibt
    await angebotTexteSetzen(u.db, u.angebotId, { einleitung: "Hallo Frau Huber,", schluss: "" });
    await angebotTexteSetzen(u.db, u.angebotId, { einleitung: null });
    const s = await stand();
    expect([s.einleitungGespeichert, s.schlussGespeichert, s.schluss]).toEqual([null, "", ""]);
    expect(s.einleitung).toContain("vielen Dank");
  });

  it("Leistung hinzufügen: Stein bekommt Bereich ‚Außenbereich‘ (`aussen`) mit `leistung_id` Stein und steht am Ende", async () => {
    await aufbauen();
    const { leistungHinzufuegen } = await e();
    const { kalkulationId, bereichId } = await leistungHinzufuegen(u.db, u.angebotId, u.stein);
    const [b] = await u.sql`select name, art, ebene, leistung_id from innen.angebot_bereich where id = ${bereichId}`;
    expect(b).toEqual({ name: "Außenbereich", art: "aussen", ebene: null, leistung_id: u.stein });
    const s = await stand();
    expect(s.eintraege.at(-1)).toEqual({ art: "leistung", kalkulationId });
    expect(s.kalkulationen.find((k) => k.id === kalkulationId)).toMatchObject({ leer: true, wirksamCent: 0 });
    expect(await stellen()).toEqual([0, 1, 2, 3]);
    await expect(leistungHinzufuegen(u.db, u.angebotId, u.stein)).rejects.toThrow("ist schon im Angebot");
    // Die erste Kachel landet im neuen Bereich und rechnet; die Stelle bleibt
    const { bausteinEinfuegen } = await import("./positionen.ts");
    await bausteinEinfuegen(u.db, u.angebotId, bereichId, { leistung: "stein", art: "flaeche" });
    expect((await stand()).eintraege.at(-1)).toEqual({ art: "leistung", kalkulationId });
  });

  it("Entfernen, dann Fenster ändern, dann Wiederherstellen: alles wieder da, gleiche IDs, gleiche Stelle, gleiche Summe wie vorher", async () => {
    const ids = await aufbauen();
    const { festpreisSetzen } = await import("./neuberechnung.ts");
    const { positionZuschlag, bausteinEinfuegen } = await import("./positionen.ts");
    const { leistungEntfernen, leistungWiederherstellen, positionsTextSetzen } = await e();
    await festpreisSetzen(u.db, u.angebotId, u.solar, 4321);
    await positionsTextSetzen(u.db, ids.solar, "Module mit Osmosewasser");
    await u.sql`update innen.angebot_position set mass = '3 × 1' where bereich_id = ${ids.dach}`;
    await u.sql`update innen.angebot_bereich set notiz = 'Süddach', zuschlaege = ${u.sql.json([{ gruppe: "erschwernis", name: "Steil" }])} where id = ${ids.dach}`;
    const fensterPos = (await u.sql`select id from innen.angebot_position where bereich_id = ${u.eg}`)[0]?.id as string;
    await positionZuschlag(u.db, fensterPos, { gruppe: "verschmutzung", name: "Starke Verschmutzung" }, true);
    const vorher = await stand();
    const solarVorher = vorher.kalkulationen.find((k) => k.id === ids.solar);
    const datenVorher = await u.sql`select * from innen.angebot_bereich where leistung_id = ${u.solar} order by id`;
    const positionenVorher = await u.sql`select * from innen.angebot_position where leistung_id = ${u.solar} order by id`;

    const schnappschuss = await leistungEntfernen(u.db, ids.solar);
    expect(await reihe()).toEqual(["Fensterreinigung", "Leiter"]);
    expect(await stellen()).toEqual([0, 1]);
    expect(await u.sql`select id from innen.angebot_bereich where leistung_id = ${u.solar}`).toHaveLength(0);
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });

    // Wie aus dem Browser zurück (JSON: Datum als Text)
    await leistungWiederherstellen(u.db, u.angebotId, JSON.parse(JSON.stringify(schnappschuss)));
    const nachher = await stand();
    expect(await reihe()).toEqual(["Fensterreinigung", "Solarreinigung", "Leiter"]);
    expect(await stellen()).toEqual([0, 1, 2]);
    expect(nachher.kalkulationen.find((k) => k.id === ids.solar)).toMatchObject({
      text: "Module mit Osmosewasser",
      ueberschriebenCent: 4321,
      ueberschriebenAm: solarVorher?.ueberschriebenAm,
      ueberschriebenVonCent: solarVorher?.ueberschriebenVonCent,
      endpreisCent: solarVorher?.endpreisCent,
      wirksamCent: 4321,
    });
    expect(await u.sql`select * from innen.angebot_bereich where leistung_id = ${u.solar} order by id`).toEqual(datenVorher);
    expect(await u.sql`select * from innen.angebot_position where leistung_id = ${u.solar} order by id`).toEqual(positionenVorher);
    // Fenster: 3 × 8 € + 15 % statt 2 × 8 € + 15 %
    expect(nachher.summeBruttoCent).toBe(vorher.summeBruttoCent + 920);

    await expect(leistungWiederherstellen(u.db, u.angebotId, schnappschuss)).rejects.toThrow("Die Leistung ist schon wieder im Angebot");
  });

  it("Wiederherstellen prüft den Schnappschuss gegen Angebot und IDs", async () => {
    const ids = await aufbauen();
    const { leistungEntfernen, leistungWiederherstellen } = await e();
    const s = await leistungEntfernen(u.db, ids.solar);
    const anderes = "55555555-5555-4555-8555-555555555555";
    await expect(leistungWiederherstellen(u.db, anderes, s)).rejects.toThrow("gehört nicht zu diesem Angebot");
    const fremderBereich = { ...s, bereiche: s.bereiche.map((b) => ({ ...b, leistungId: u.fenster })) };
    await expect(leistungWiederherstellen(u.db, u.angebotId, fremderBereich)).rejects.toThrow("gehört nicht zu diesem Angebot");
    const fremdePosition = { ...s, positionen: s.positionen.map((p) => ({ ...p, bereichId: u.eg })) };
    await expect(leistungWiederherstellen(u.db, u.angebotId, fremdePosition)).rejects.toThrow("gehört nicht zu diesem Angebot");
    // Eine Position mit der ID einer vorhandenen
    const fensterPos = (await u.sql`select id from innen.angebot_position where bereich_id = ${u.eg}`)[0]?.id as string;
    const vorhanden = { ...s, positionen: s.positionen.map((p, i) => (i === 0 ? { ...p, id: fensterPos } : p)) };
    await expect(leistungWiederherstellen(u.db, u.angebotId, vorhanden)).rejects.toThrow("schon wiederhergestellt");
    expect(await reihe()).toEqual(["Fensterreinigung", "Leiter"]);
  });

  it("Wiederherstellen abgelehnt: Bereich der Leistung schon da, Leistung unbekannt oder abgeschaltet", async () => {
    const ids = await aufbauen();
    const { leistungEntfernen, leistungWiederherstellen } = await e();
    const s = await leistungEntfernen(u.db, ids.solar);
    // Ein neuer Bereich der Leistung (ohne Kalkulation) ist schon Weiterarbeit an ihr
    const [sued] =
      await u.sql`insert into innen.angebot_bereich (angebot_id, leistung_id, art, name, reihenfolge) values (${u.angebotId}, ${u.solar}, 'dach', 'Süddach', 0) returning id`;
    await expect(leistungWiederherstellen(u.db, u.angebotId, s)).rejects.toThrow("Die Leistung ist schon wieder im Angebot");
    await u.sql`delete from innen.angebot_bereich where id = ${sued?.id}`;
    const unbekannt = crypto.randomUUID();
    const fremd = {
      kalkulation: { ...s.kalkulation, leistungId: unbekannt },
      bereiche: s.bereiche.map((b) => ({ ...b, leistungId: unbekannt })),
      positionen: s.positionen.map((p) => ({ ...p, leistungId: unbekannt })),
    };
    await expect(leistungWiederherstellen(u.db, u.angebotId, fremd)).rejects.toThrow("Die Leistung gibt es nicht oder sie ist abgeschaltet");
    await u.sql`update innen.leistung set aktiv = false where id = ${u.solar}`;
    await expect(leistungWiederherstellen(u.db, u.angebotId, s)).rejects.toThrow("Die Leistung gibt es nicht oder sie ist abgeschaltet");
    expect(await reihe()).toEqual(["Fensterreinigung", "Leiter"]);
  });

  it("Schnappschuss: ohne Festpreis von Hand auch kein alter Preis und kein Datum", async () => {
    const ids = await aufbauen();
    const { leistungEntfernen } = await e();
    const { schnappschussEingabe } = await import("./eingabe.ts");
    const s = JSON.parse(JSON.stringify(await leistungEntfernen(u.db, ids.solar)));
    expect(schnappschussEingabe.safeParse(s).success).toBe(true);
    const falsch = { ...s, kalkulation: { ...s.kalkulation, ueberschriebenCent: null, ueberschriebenVonCent: 500, ueberschriebenAm: null } };
    expect(() => schnappschussEingabe.parse(falsch)).toThrow("Ohne Festpreis von Hand gibt es keinen alten Preis und kein Datum");
    const mitDatum = {
      ...s,
      kalkulation: { ...s.kalkulation, ueberschriebenCent: null, ueberschriebenVonCent: null, ueberschriebenAm: new Date().toISOString() },
    };
    expect(() => schnappschussEingabe.parse(mitDatum)).toThrow("Ohne Festpreis von Hand gibt es keinen alten Preis und kein Datum");
  });

  it("Zeile löschen gibt die Zeile zurück, wie sie unter der Sperre war (nicht vor einer gleichzeitigen Änderung)", async () => {
    const ids = await aufbauen();
    const { zeileLoeschen, entwurfSperren } = await import("./kalkulation.ts");
    const { angebotZeile } = await import("../db/schema.ts");
    const { eq } = await import("drizzle-orm");
    let loeschen: ReturnType<typeof zeileLoeschen> | undefined;
    await u.db.transaction(async (tx) => {
      await entwurfSperren(tx, u.angebotId);
      await tx.update(angebotZeile).set({ bezeichnung: "Leiter lang" }).where(eq(angebotZeile.id, ids.zusatz));
      loeschen = zeileLoeschen(u.db, ids.zusatz);
      // Das Löschen liest die Zeile und wartet dann auf die Sperre
      await new Promise((r) => setTimeout(r, 300));
    });
    expect(await loeschen).toMatchObject({ id: ids.zusatz, bezeichnung: "Leiter lang" });
  });

  it("Wiederherstellen nach Festschreiben: Fehler ‚Das Angebot ist festgeschrieben …‘", async () => {
    const ids = await aufbauen();
    const { leistungEntfernen, leistungWiederherstellen, zeileWiederherstellen } = await e();
    const { zeileLoeschen } = await import("./kalkulation.ts");
    const s = await leistungEntfernen(u.db, ids.solar);
    const zeile = await zeileLoeschen(u.db, ids.zusatz);
    if (!zeile) throw new Error("Zeile fehlt");
    await u.sql`update innen.angebot set status = 'festgeschrieben' where id = ${u.angebotId}`;
    const meldung = "Das Angebot ist festgeschrieben und lässt sich nicht mehr ändern";
    await expect(leistungWiederherstellen(u.db, u.angebotId, s)).rejects.toThrow(meldung);
    await expect(zeileWiederherstellen(u.db, u.angebotId, zeile)).rejects.toThrow(meldung);
    expect(await u.sql`select id from innen.kalkulation where id = ${ids.solar}`).toHaveLength(0);
  });

  it("Zeile löschen und wiederherstellen: alte ID an alter Stelle, Reihenfolge lückenlos", async () => {
    const ids = await aufbauen();
    const { eintragVerschieben, zeileWiederherstellen } = await e();
    const { zeileLoeschen } = await import("./kalkulation.ts");
    await eintragVerschieben(u.db, u.angebotId, { art: "zeile", id: ids.zusatz }, { art: "leistung", id: ids.solar });
    const zeile = await zeileLoeschen(u.db, ids.zusatz);
    expect(zeile).toMatchObject({ id: ids.zusatz, reihenfolge: 1 });
    expect(await stellen()).toEqual([0, 1]);
    if (!zeile) throw new Error("Zeile fehlt");
    await zeileWiederherstellen(u.db, u.angebotId, zeile);
    expect(await reihe()).toEqual(["Fensterreinigung", "Leiter", "Solarreinigung"]);
    expect(await stellen()).toEqual([0, 1, 2]);
    await expect(zeileWiederherstellen(u.db, u.angebotId, zeile)).rejects.toThrow("schon wiederhergestellt");
  });

  describe("Unterleistungen stehen unter ihrer Hauptleistung", () => {
    /** Unterleistung von Stein; legt sie beim ersten Mal an (die Datenbank gilt für die ganze Datei) */
    // leistungAnlegen legt einen Haben-Artikel an: nie im echten Haben, hier scheitert es (die Leistung entsteht trotzdem)
    beforeEach(() => {
      const weg = async () => Promise.reject(new HabenApiError(0, "nicht_erreichbar", "Haben ist in diesem Test nicht da"));
      setHabenClientForTests({ artikel: { liste: weg, lesen: weg, anlegen: weg } } as unknown as HabenClient);
    });
    afterEach(() => setHabenClientForTests(null));

    const unterleistung = async (name: string) => {
      const [da] = await u.sql`select id from innen.leistung where name = ${name}`;
      if (da) return da.id as string;
      const { leistungAnlegen } = await import("../einstellungen/leistungen.ts");
      return (await leistungAnlegen(u.db, { name, startArt: "aussen", hauptLeistungId: u.stein })).id;
    };

    it("beim Hinzufügen rückt die Unterleistung unter die Hauptleistung, eine neue Hauptleistung holt ihre Unterleistungen zu sich", async () => {
      await aufbauen();
      const { leistungHinzufuegen } = await e();
      const fugen = await unterleistung("Fugen füllen");
      const impr = await unterleistung("Imprägnierung");
      await leistungHinzufuegen(u.db, u.angebotId, fugen);
      // Ohne Stein steht Fugen für sich am Ende
      expect(await reihe()).toEqual(["Fensterreinigung", "Solarreinigung", "Leiter", "Fugen füllen"]);
      await leistungHinzufuegen(u.db, u.angebotId, u.stein);
      expect(await reihe()).toEqual(["Fensterreinigung", "Solarreinigung", "Leiter", "Steinreinigung", "Fugen füllen"]);
      const { eintragVerschieben } = await e();
      await eintragVerschieben(u.db, u.angebotId, { art: "leistung", id: await kalkVon(u.stein) }, { art: "leistung", id: await kalkVon(u.fenster) });
      await leistungHinzufuegen(u.db, u.angebotId, impr);
      expect(await reihe()).toEqual(["Steinreinigung", "Fugen füllen", "Imprägnierung", "Fensterreinigung", "Solarreinigung", "Leiter"]);
      expect(await stellen()).toEqual([0, 1, 2, 3, 4, 5]);
    });

    it("die Hauptleistung nimmt ihre Unterleistungen mit; eine Unterleistung kommt aus ihrer Gruppe nicht heraus, in ihr lässt sie sich umstellen", async () => {
      const ids = await aufbauen();
      const { leistungHinzufuegen, eintragVerschieben } = await e();
      const fugen = (await leistungHinzufuegen(u.db, u.angebotId, await unterleistung("Fugen füllen"))).kalkulationId;
      const impr = (await leistungHinzufuegen(u.db, u.angebotId, await unterleistung("Imprägnierung"))).kalkulationId;
      const stein = (await leistungHinzufuegen(u.db, u.angebotId, u.stein)).kalkulationId;
      const leistung = (id: string) => ({ art: "leistung" as const, id });
      expect(await reihe()).toEqual(["Fensterreinigung", "Solarreinigung", "Leiter", "Steinreinigung", "Fugen füllen", "Imprägnierung"]);
      await eintragVerschieben(u.db, u.angebotId, leistung(stein), leistung(ids.solar));
      expect(await reihe()).toEqual(["Fensterreinigung", "Steinreinigung", "Fugen füllen", "Imprägnierung", "Solarreinigung", "Leiter"]);
      // Aus der Gruppe heraus (ans Ende, nach vorn): bleibt, wo sie ist
      await eintragVerschieben(u.db, u.angebotId, leistung(fugen), null);
      await eintragVerschieben(u.db, u.angebotId, leistung(impr), leistung(ids.fenster));
      expect(await reihe()).toEqual(["Fensterreinigung", "Steinreinigung", "Fugen füllen", "Imprägnierung", "Solarreinigung", "Leiter"]);
      await eintragVerschieben(u.db, u.angebotId, leistung(impr), leistung(fugen));
      expect(await reihe()).toEqual(["Fensterreinigung", "Steinreinigung", "Imprägnierung", "Fugen füllen", "Solarreinigung", "Leiter"]);
      // Eine freie Zeile zwischen die Unterleistungen landet hinter der Gruppe
      await eintragVerschieben(u.db, u.angebotId, { art: "zeile", id: ids.zusatz }, leistung(fugen));
      expect(await reihe()).toEqual(["Fensterreinigung", "Steinreinigung", "Imprägnierung", "Fugen füllen", "Leiter", "Solarreinigung"]);
      expect(await stellen()).toEqual([0, 1, 2, 3, 4, 5]);
    });
  });
});
