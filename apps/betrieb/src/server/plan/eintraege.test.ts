import { describe, expect, it, vi } from "vitest";
import { dauerSetzen, ganzerTag, teilen } from "./einsatz.ts";
import { einplanen, eintragLoeschen, reihenfolge, verschieben, zurueck } from "./eintraege.ts";
import { auftragStatus, block, DI, FEIERTAG, MI, MO, planTestumgebung, SO, testAuftrag } from "./plan-testumgebung.ts";
import { abwesenheitEintragen, blockiertEintragen, tagFaelltAus } from "./tag.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Einsätze auf der Plantafel", () => {
  const u = planTestumgebung();

  it("einplanen: Einsatz mit Dauer aus der Kalkulation, Auftrag eingeplant, Reihenfolge nach Wunschstelle", async () => {
    const a = await testAuftrag(u, "Huber", 120);
    const b = await testAuftrag(u, "Maier", 60);
    const c = await testAuftrag(u, "Rieder", 45);
    const { eintragId: ea } = await einplanen(u.db, { auftragId: a, datum: MO, block: "vormittag" });
    const { eintragId: eb } = await einplanen(u.db, { auftragId: b, datum: MO, block: "vormittag", nachEintragId: null });
    const { eintragId: ec } = await einplanen(u.db, { auftragId: c, datum: MO, block: "vormittag", nachEintragId: eb });
    expect((await block(u, MO, "vormittag")).map((z) => [z.id, z.reihenfolge])).toEqual([
      [eb, 1],
      [ec, 2],
      [ea, 3],
    ]);
    expect((await block(u, MO, "vormittag")).find((z) => z.id === ea)?.dauer_minuten).toBe(120);
    expect((await auftragStatus(u, a))?.status).toBe("eingeplant");
    await expect(einplanen(u.db, { auftragId: a, datum: DI, block: "vormittag" })).rejects.toThrow("Der Auftrag ist schon eingeplant");
  });

  it("gesperrte Tage lehnen ab: Feiertag, Sonntag, Abwesenheit, Tag fällt aus", async () => {
    const a = await testAuftrag(u, "Huber", 60);
    await expect(einplanen(u.db, { auftragId: a, datum: FEIERTAG, block: "vormittag" })).rejects.toThrow("Feiertag (Heilige Drei Könige)");
    await expect(einplanen(u.db, { auftragId: a, datum: SO, block: "vormittag" })).rejects.toThrow("Sonntag");
    await abwesenheitEintragen(u.db, { von: DI, bis: DI, art: "urlaub" });
    await expect(einplanen(u.db, { auftragId: a, datum: DI, block: "vormittag" })).rejects.toThrow("abwesend");
    await tagFaelltAus(u.db, MI, true);
    await expect(einplanen(u.db, { auftragId: a, datum: MI, block: "vormittag" })).rejects.toThrow("fällt aus");
    await expect(blockiertEintragen(u.db, { datum: SO, startMinuten: 600, dauerMinuten: 30, titel: "Arzt" })).rejects.toThrow("Sonntag");
    const { eintragId } = await einplanen(u.db, { auftragId: a, datum: MO, block: "vormittag" });
    await expect(verschieben(u.db, { eintragId, datum: FEIERTAG, block: "vormittag" })).rejects.toThrow("Feiertag");
    expect((await auftragStatus(u, a))?.status).toBe("eingeplant");
  });

  it("Überbuchen von Hand ist erlaubt", async () => {
    for (const n of ["A", "B", "C"]) await einplanen(u.db, { auftragId: await testAuftrag(u, n, 200), datum: MO, block: "vormittag" });
    expect((await block(u, MO, "vormittag")).map((z) => z.reihenfolge)).toEqual([1, 2, 3]);
  });

  it("verschieben: anderer Tag und Block, beide Blöcke dicht nummeriert", async () => {
    const ids = [];
    for (const n of ["A", "B", "C"]) ids.push((await einplanen(u.db, { auftragId: await testAuftrag(u, n, 60), datum: MO, block: "vormittag" })).eintragId);
    const d = (await einplanen(u.db, { auftragId: await testAuftrag(u, "D", 60), datum: DI, block: "nachmittag" })).eintragId;
    await verschieben(u.db, { eintragId: ids[1] as string, datum: DI, block: "nachmittag", nachEintragId: null });
    expect((await block(u, MO, "vormittag")).map((z) => [z.id, z.reihenfolge])).toEqual([
      [ids[0], 1],
      [ids[2], 2],
    ]);
    expect((await block(u, DI, "nachmittag")).map((z) => [z.id, z.reihenfolge])).toEqual([
      [ids[1], 1],
      [d, 2],
    ]);
    // innerhalb des Blocks ans Ende
    await verschieben(u.db, { eintragId: ids[1] as string, datum: DI, block: "nachmittag" });
    expect((await block(u, DI, "nachmittag")).map((z) => z.id)).toEqual([d, ids[1]]);
  });

  it("zweimal gleichzeitig verschieben in denselben Block: Reihenfolge 1,2 ohne Lücke und ohne Doppel", async () => {
    const a = (await einplanen(u.db, { auftragId: await testAuftrag(u, "A", 60), datum: MO, block: "vormittag" })).eintragId;
    const b = (await einplanen(u.db, { auftragId: await testAuftrag(u, "B", 60), datum: DI, block: "vormittag" })).eintragId;
    await u.sql`insert into innen.tagstatus (datum) values (${MI}) on conflict do nothing`;
    const beobachter = u.testDb.sql("eigentuemer");
    const wartend = async () => Number((await beobachter`select count(*) as n from pg_locks where not granted`)[0]?.n ?? 0);
    let beide: Promise<unknown> | undefined;
    // Den Zieltag festhalten, bis beide Transaktionen auf seine Sperre warten; dann laufen sie wirklich gegeneinander
    await u.sql.begin(async (tx) => {
      await tx`select * from innen.tagstatus where datum = ${MI} for update`;
      beide = Promise.all([
        verschieben(u.db, { eintragId: a, datum: MI, block: "vormittag" }),
        verschieben(u.db, { eintragId: b, datum: MI, block: "vormittag" }),
      ]);
      await vi.waitFor(async () => expect(await wartend()).toBeGreaterThanOrEqual(2), { timeout: 10_000, interval: 50 });
    });
    await beide;
    const zeilen = await block(u, MI, "vormittag");
    expect(zeilen.map((z) => z.reihenfolge)).toEqual([1, 2]);
    expect(new Set(zeilen.map((z) => z.id))).toEqual(new Set([a, b]));
  });

  it("zweimal gleichzeitig zurück auf beide Teile an verschiedenen Tagen: Auftrag danach offen", async () => {
    const a = await testAuftrag(u, "Groß", 300);
    const e = (await einplanen(u.db, { auftragId: a, datum: MO, block: "vormittag" })).eintragId;
    const { zweiterId } = await teilen(u.db, e, 180);
    await verschieben(u.db, { eintragId: zweiterId, datum: DI, block: "vormittag" });
    const beobachter = u.testDb.sql("eigentuemer");
    const wartend = async () => Number((await beobachter`select count(*) as n from pg_locks where not granted`)[0]?.n ?? 0);
    let beide: Promise<unknown> | undefined;
    // Den Auftrag festhalten, bis beide Transaktionen ihren Teil gelöscht haben und auf ihn warten
    await u.sql.begin(async (tx) => {
      await tx`select * from innen.auftrag where id = ${a} for update`;
      beide = Promise.all([zurueck(u.db, e), zurueck(u.db, zweiterId)]);
      await vi.waitFor(async () => expect(await wartend()).toBeGreaterThanOrEqual(2), { timeout: 10_000, interval: 50 });
    });
    await beide;
    expect(await u.sql`select 1 from innen.planeintrag where auftrag_id = ${a}`).toEqual([]);
    expect((await auftragStatus(u, a))?.status).toBe("offen");
  });

  it("reihenfolge: hoch und runter, am Rand unverändert", async () => {
    const ids: string[] = [];
    for (const n of ["A", "B", "C"]) ids.push((await einplanen(u.db, { auftragId: await testAuftrag(u, n, 60), datum: MO, block: "vormittag" })).eintragId);
    const [x, y, z] = ids as [string, string, string];
    await reihenfolge(u.db, z, "hoch");
    expect((await block(u, MO, "vormittag")).map((r) => r.id)).toEqual([x, z, y]);
    await reihenfolge(u.db, x, "hoch");
    await reihenfolge(u.db, x, "runter");
    expect((await block(u, MO, "vormittag")).map((r) => [r.id, r.reihenfolge])).toEqual([
      [z, 1],
      [x, 2],
      [y, 3],
    ]);
  });

  it("zurück: Einsatz weg, Block dicht, Auftrag wieder offen", async () => {
    const a = await testAuftrag(u, "A", 60);
    const e = (await einplanen(u.db, { auftragId: a, datum: MO, block: "vormittag" })).eintragId;
    const f = (await einplanen(u.db, { auftragId: await testAuftrag(u, "B", 60), datum: MO, block: "vormittag" })).eintragId;
    await zurueck(u.db, e);
    expect((await block(u, MO, "vormittag")).map((r) => [r.id, r.reihenfolge])).toEqual([[f, 1]]);
    expect((await auftragStatus(u, a))?.status).toBe("offen");
    await expect(eintragLoeschen(u.db, f)).rejects.toThrow("Zurück zu Noch einzuplanen");
  });

  it("teilen: 1/2 und 2/2 direkt hintereinander, danach unabhängig; ein fehlender Teil ist wieder einzuplanen", async () => {
    const a = await testAuftrag(u, "Groß", 300);
    const e = (await einplanen(u.db, { auftragId: a, datum: MO, block: "vormittag" })).eintragId;
    const f = (await einplanen(u.db, { auftragId: await testAuftrag(u, "Klein", 60), datum: MO, block: "vormittag" })).eintragId;
    await expect(teilen(u.db, e, 300)).rejects.toThrow("kürzer");
    const { zweiterId } = await teilen(u.db, e, 180);
    expect((await block(u, MO, "vormittag")).map((r) => [r.id, r.teil, r.dauer_minuten, r.reihenfolge])).toEqual([
      [e, "1/2", 180, 1],
      [zweiterId, "2/2", 120, 2],
      [f, null, 60, 3],
    ]);
    await expect(teilen(u.db, e, 60)).rejects.toThrow("nicht weiter teilen");
    await verschieben(u.db, { eintragId: zweiterId, datum: DI, block: "nachmittag" });
    expect((await block(u, DI, "nachmittag")).map((r) => r.teil)).toEqual(["2/2"]);
    await zurueck(u.db, zweiterId);
    expect((await auftragStatus(u, a))?.status).toBe("eingeplant");
    const neu = (await einplanen(u.db, { auftragId: a, datum: MI, block: "vormittag" })).eintragId;
    expect((await block(u, MI, "vormittag")).map((r) => [r.id, r.teil, r.dauer_minuten])).toEqual([[neu, "2/2", 120]]);
  });

  it("ganzerTag: Einsatz vom Nachmittag läuft ab Vormittag über den ganzen Tag", async () => {
    const e = (await einplanen(u.db, { auftragId: await testAuftrag(u, "A", 400), datum: MO, block: "nachmittag" })).eintragId;
    await ganzerTag(u.db, e, true);
    const [z] = await u.sql`select block, ganzer_tag, reihenfolge from innen.planeintrag where id = ${e}`;
    expect(z).toEqual({ block: "vormittag", ganzer_tag: true, reihenfolge: 1 });
    await ganzerTag(u.db, e, false);
    expect((await u.sql`select ganzer_tag from innen.planeintrag where id = ${e}`)[0]?.ganzer_tag).toBe(false);
  });

  it("dauerSetzen: von Hand vermerkt, null zurück zur Kalkulation", async () => {
    const e = (await einplanen(u.db, { auftragId: await testAuftrag(u, "A", 90), datum: MO, block: "vormittag" })).eintragId;
    await dauerSetzen(u.db, e, 150);
    expect((await u.sql`select dauer_minuten, dauer_von_hand from innen.planeintrag where id = ${e}`)[0]).toEqual({ dauer_minuten: 150, dauer_von_hand: true });
    await dauerSetzen(u.db, e, null);
    expect((await u.sql`select dauer_minuten, dauer_von_hand from innen.planeintrag where id = ${e}`)[0]).toEqual({ dauer_minuten: 90, dauer_von_hand: false });
  });
});
