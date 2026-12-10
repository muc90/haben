import { describe, expect, it } from "vitest";
import { dauerSetzen } from "./einsatz.ts";
import { einplanen, eintragLoeschen, zurueck } from "./eintraege.ts";
import { teilen } from "./einsatz.ts";
import { verschieben } from "./eintraege.ts";
import { auftragStatus, block, DI, FEIERTAG, MI, MO, planTestumgebung, SO, testAuftrag } from "./plan-testumgebung.ts";
import {
  abwesenheitEintragen,
  abwesenheitLoeschen,
  besichtigungEintragen,
  blockiertEintragen,
  blockiertEintragenTage,
  blockiertZeit,
  blockStatus,
  durchTerminErsetzen,
  mittagspause,
  tagFaelltAus,
} from "./tag.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Tage der Plantafel", () => {
  const u = planTestumgebung();
  const mittag = async (datum: string) => u.sql`select id, start_minuten, dauer_minuten from innen.planeintrag where datum = ${datum} and art = 'mittagspause'`;
  const geloescht = async (datum: string) => (await u.sql`select mittag_geloescht from innen.tagstatus where datum = ${datum}`)[0]?.mittag_geloescht;

  it("Mittagspause ab Werk ist virtuell; die erste Änderung speichert sie als Eintrag", async () => {
    expect(await mittag(MO)).toEqual([]);
    await mittagspause(u.db, { datum: MO, aktion: { startMinuten: 750 } });
    expect((await mittag(MO)).map((z) => [z.start_minuten, z.dauer_minuten])).toEqual([[750, 60]]);
    await mittagspause(u.db, { datum: MO, aktion: { dauerMinuten: 30 } });
    expect((await mittag(MO)).map((z) => [z.start_minuten, z.dauer_minuten])).toEqual([[750, 30]]);
  });

  it("Mittagspause löschen merkt es am Tag, einfügen hebt es auf", async () => {
    await mittagspause(u.db, { datum: MO, aktion: { startMinuten: 700 } });
    await mittagspause(u.db, { datum: MO, aktion: "loeschen" });
    expect(await mittag(MO)).toEqual([]);
    expect(await geloescht(MO)).toBe(true);
    await mittagspause(u.db, { datum: MO, aktion: "einfuegen" });
    expect(await geloescht(MO)).toBe(false);
    expect(await mittag(MO)).toEqual([]); // wieder die ab Werk
    // Ist sie in den Einstellungen aus, wird sie für den Tag gespeichert
    await u.sql`update innen.planung set mittag_an = false`;
    await mittagspause(u.db, { datum: DI, aktion: "einfuegen" });
    expect((await mittag(DI)).map((z) => [z.start_minuten, z.dauer_minuten])).toEqual([[720, 60]]);
    // Löschen über eintragLoeschen setzt die Markierung ebenso
    await eintragLoeschen(u.db, (await mittag(DI))[0]?.id as string);
    expect(await geloescht(DI)).toBe(true);
  });

  it("durchTerminErsetzen: Pause weg, Einsatz am Ende des Vormittags", async () => {
    const vorher = (await einplanen(u.db, { auftragId: await testAuftrag(u, "A", 60), datum: MO, block: "vormittag" })).eintragId;
    const a = await testAuftrag(u, "B", 60);
    const { eintragId } = await durchTerminErsetzen(u.db, { datum: MO, mittagEintragId: "mittag", auftragId: a });
    expect((await block(u, MO, "vormittag")).map((z) => z.id)).toEqual([vorher, eintragId]);
    expect(await geloescht(MO)).toBe(true);
    expect((await auftragStatus(u, a))?.status).toBe("eingeplant");
    await expect(durchTerminErsetzen(u.db, { datum: MO, auftragId: await testAuftrag(u, "C", 60) })).rejects.toThrow("keine Mittagspause");
  });

  it("Besichtigung: Dauer aus den Einstellungen, einmal je Anfrage, Dauer zurücksetzbar", async () => {
    const anfrageId = crypto.randomUUID();
    await u.sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen, status) values (${anfrageId}, 'manuell', 'Rieder', 'Miesbach', ${["fenster"]}, 'besichtigung')`;
    const { eintragId } = await besichtigungEintragen(u.db, { anfrageId, datum: MO, block: "nachmittag" });
    expect(await block(u, MO, "nachmittag")).toMatchObject([{ id: eintragId, reihenfolge: 1, dauer_minuten: 30 }]);
    await expect(besichtigungEintragen(u.db, { anfrageId, datum: DI, block: "vormittag" })).rejects.toThrow("schon eine Besichtigung");
    const offen = crypto.randomUUID();
    await u.sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${offen}, 'manuell', 'Ohne', 'Hausham', ${["fenster"]})`;
    await expect(besichtigungEintragen(u.db, { anfrageId: offen, datum: DI, block: "vormittag" })).rejects.toThrow("„Besichtigung nötig“");
    await dauerSetzen(u.db, eintragId, 45);
    await dauerSetzen(u.db, eintragId, null);
    expect((await block(u, MO, "nachmittag"))[0]?.dauer_minuten).toBe(30);
    await zurueck(u.db, eintragId);
    expect(await block(u, MO, "nachmittag")).toEqual([]);
  });

  it("Blockiert mit Startzeit oder über den ganzen Tag; löschbar", async () => {
    const { eintragId } = await blockiertEintragen(u.db, { datum: MO, startMinuten: 600, dauerMinuten: 45, titel: "Arzt" });
    await blockiertEintragen(u.db, { datum: DI, startMinuten: null, dauerMinuten: 600, titel: "Familie" });
    expect((await u.sql`select ganzer_tag from innen.planeintrag where datum = ${DI}`)[0]?.ganzer_tag).toBe(true);
    await eintragLoeschen(u.db, eintragId);
    expect(await u.sql`select 1 from innen.planeintrag where id = ${eintragId}`).toEqual([]);
  });

  it("Blockiert mit Startzeit lässt sich auf der Zeitachse verschieben, über den ganzen Tag nicht", async () => {
    const { eintragId } = await blockiertEintragen(u.db, { datum: MO, startMinuten: 600, dauerMinuten: 45, titel: "Arzt" });
    await blockiertZeit(u.db, { eintragId, startMinuten: 660 });
    expect((await u.sql`select start_minuten, dauer_minuten from innen.planeintrag where id = ${eintragId}`)[0]).toEqual({
      start_minuten: 660,
      dauer_minuten: 45,
    });
    await expect(blockiertZeit(u.db, { eintragId, startMinuten: 1420 })).rejects.toThrow("Der Eintrag muss bis Mitternacht enden");
    const { eintragId: ganz } = await blockiertEintragen(u.db, { datum: DI, startMinuten: null, dauerMinuten: 600, titel: "Familie" });
    await expect(blockiertZeit(u.db, { eintragId: ganz, startMinuten: 600 })).rejects.toThrow("Ein ganzer Tag lässt sich nicht verschieben");
    const a = await testAuftrag(u, "A", 60);
    const { eintragId: einsatz } = await einplanen(u.db, { auftragId: a, datum: MI, block: "vormittag" });
    await expect(blockiertZeit(u.db, { eintragId: einsatz, startMinuten: 600 })).rejects.toThrow("Nur Blockiertes hat eine feste Startzeit");
  });

  it("Blockiert verschieben geht an einem gesperrten Tag nicht", async () => {
    const { eintragId } = await blockiertEintragen(u.db, { datum: MO, startMinuten: 600, dauerMinuten: 45, titel: "Arzt" });
    await abwesenheitEintragen(u.db, { von: MO, bis: MO, art: "urlaub" });
    await expect(blockiertZeit(u.db, { eintragId, startMinuten: 660 })).rejects.toThrow("bist du abwesend");
    expect((await u.sql`select start_minuten from innen.planeintrag where id = ${eintragId}`)[0]?.start_minuten).toBe(600);
  });

  it("Blockiert an mehreren Tagen in einem Zug; ist ein Tag gesperrt, entsteht keiner", async () => {
    const { eintragIds } = await blockiertEintragenTage(u.db, { tage: [DI, MO], startMinuten: 540, dauerMinuten: 60, titel: "Kurs" });
    expect(eintragIds).toHaveLength(2);
    expect((await u.sql`select datum::text as datum from innen.planeintrag where titel = 'Kurs' order by datum`).map((z) => z.datum)).toEqual([MO, DI]);
    await expect(blockiertEintragenTage(u.db, { tage: [MI, FEIERTAG], startMinuten: 540, dauerMinuten: 60, titel: "Messe" })).rejects.toThrow("Feiertag");
    expect(await u.sql`select 1 from innen.planeintrag where titel = 'Messe'`).toEqual([]);
  });

  it("tagFaelltAus: Einsätze zurück mit Hinweis, Besichtigung und Blockiert bleiben; Zurücknehmen holt nichts zurück", async () => {
    const a = await testAuftrag(u, "A", 60);
    const b = await testAuftrag(u, "B", 60);
    await einplanen(u.db, { auftragId: a, datum: MO, block: "vormittag" });
    await einplanen(u.db, { auftragId: b, datum: MO, block: "nachmittag" });
    await blockiertEintragen(u.db, { datum: MO, startMinuten: 600, dauerMinuten: 30, titel: "Arzt" });
    const anfrageId = crypto.randomUUID();
    await u.sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen, status) values (${anfrageId}, 'manuell', 'Rieder', 'Miesbach', ${["fenster"]}, 'besichtigung')`;
    const { eintragId: besichtigung } = await besichtigungEintragen(u.db, { anfrageId, datum: MO, block: "vormittag" });
    expect(await tagFaelltAus(u.db, MO, true)).toEqual({ zurueck: 2 });
    expect(await auftragStatus(u, a)).toEqual({ status: "offen", ausgefallen_am: MO });
    expect((await u.sql`select art from innen.planeintrag where datum = ${MO} order by art`).map((z) => z.art)).toEqual(["besichtigung", "blockiert"]);
    // Die Besichtigung rückt im Vormittag an die erste Stelle
    expect(await block(u, MO, "vormittag")).toMatchObject([{ id: besichtigung, reihenfolge: 1 }]);
    expect(await tagFaelltAus(u.db, MO, false)).toEqual({ zurueck: 0 });
    // Neu einplanen löscht den Hinweis
    await einplanen(u.db, { auftragId: a, datum: DI, block: "vormittag" });
    expect(await auftragStatus(u, a)).toEqual({ status: "eingeplant", ausgefallen_am: null });
  });

  it("tagFaelltAus mit geteiltem Auftrag: nur der Teil am Tag geht zurück, der Auftrag bleibt eingeplant", async () => {
    const a = await testAuftrag(u, "Groß", 300);
    const e = (await einplanen(u.db, { auftragId: a, datum: MO, block: "vormittag" })).eintragId;
    const { zweiterId } = await teilen(u.db, e, 180);
    await verschieben(u.db, { eintragId: zweiterId, datum: DI, block: "vormittag" });
    expect(await tagFaelltAus(u.db, MO, true)).toEqual({ zurueck: 1 });
    expect(await auftragStatus(u, a)).toEqual({ status: "eingeplant", ausgefallen_am: MO });
    expect((await block(u, DI, "vormittag")).map((z) => z.teil)).toEqual(["2/2"]);
    // Der fehlende Teil kommt mit seiner Dauer zurück; danach ist nichts mehr offen und der Hinweis weg
    const neu = (await einplanen(u.db, { auftragId: a, datum: MI, block: "vormittag" })).eintragId;
    expect((await block(u, MI, "vormittag")).map((z) => [z.id, z.teil, z.dauer_minuten])).toEqual([[neu, "1/2", 180]]);
    expect(await auftragStatus(u, a)).toEqual({ status: "eingeplant", ausgefallen_am: null });
  });

  it("Abwesenheit über ganze Tage; löschen gibt die Tage wieder frei", async () => {
    const { id } = await abwesenheitEintragen(u.db, { von: MO, bis: DI, art: "krank" });
    const a = await testAuftrag(u, "A", 60);
    await expect(einplanen(u.db, { auftragId: a, datum: DI, block: "vormittag" })).rejects.toThrow("abwesend");
    await abwesenheitLoeschen(u.db, id);
    await einplanen(u.db, { auftragId: a, datum: DI, block: "vormittag" });
  });

  it("blockStatus: voll, offen, auto je Block", async () => {
    await blockStatus(u.db, MO, "nachmittag", "voll");
    await blockStatus(u.db, SO, "vormittag", "offen");
    expect((await u.sql`select vormittag, nachmittag from innen.tagstatus where datum = ${MO}`)[0]).toEqual({ vormittag: "auto", nachmittag: "voll" });
    await blockStatus(u.db, MO, "nachmittag", "auto");
    expect((await u.sql`select nachmittag from innen.tagstatus where datum = ${MO}`)[0]?.nachmittag).toBe("auto");
  });
});
