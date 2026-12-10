import { describe, expect, it } from "vitest";
import { nochEinzuplanen } from "./auftraege.ts";
import { teilen } from "./einsatz.ts";
import { einplanen, verschieben } from "./eintraege.ts";
import { auftragStatus, DI, MO, planTestumgebung, testAuftrag } from "./plan-testumgebung.ts";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Lange Aufträge: ganzer Tag und erster Teil beim Einplanen", () => {
  const u = planTestumgebung();
  const zeile = async (id: string) =>
    (
      await u.sql<{ block: string; ganzer_tag: boolean; teil: string | null; dauer_minuten: number; reihenfolge: number }[]>`
        select block, ganzer_tag, teil, dauer_minuten, reihenfolge from innen.planeintrag where id = ${id}`
    )[0];

  it("einplanen mit ganzerTag: in einem Zug über den ganzen Tag, ans Ende des Vormittags (auch vom Nachmittag aus)", async () => {
    const kurz = (await einplanen(u.db, { auftragId: await testAuftrag(u, "Kurz", 60), datum: MO, block: "vormittag" })).eintragId;
    const lang = await testAuftrag(u, "Lang", 240);
    const { eintragId } = await einplanen(u.db, { auftragId: lang, datum: MO, block: "nachmittag", nachEintragId: null, ganzerTag: true });
    expect(await zeile(eintragId)).toMatchObject({ block: "vormittag", ganzer_tag: true, teil: null, dauer_minuten: 240, reihenfolge: 2 });
    expect((await zeile(kurz))?.reihenfolge).toBe(1);
    expect((await auftragStatus(u, lang))?.status).toBe("eingeplant");
  });

  it("länger als ein Tag: der erste Teil über den ganzen Tag, der Rest bleibt als 2/2 einzuplanen", async () => {
    const a = await testAuftrag(u, "Riesig", 600);
    const { eintragId } = await einplanen(u.db, { auftragId: a, datum: MO, block: "vormittag", ganzerTag: true, ersterTeilMinuten: 430 });
    expect(await zeile(eintragId)).toMatchObject({ ganzer_tag: true, teil: "1/2", dauer_minuten: 430 });
    const offen = (await nochEinzuplanen(u.db)).find((x) => x.auftragId === a);
    expect(offen).toMatchObject({ teil: "2/2", restMinuten: 170 });
    const zweiter = (await einplanen(u.db, { auftragId: a, datum: DI, block: "vormittag" })).eintragId;
    expect(await zeile(zweiter)).toMatchObject({ teil: "2/2", dauer_minuten: 170, ganzer_tag: false });
    expect((await nochEinzuplanen(u.db)).some((x) => x.auftragId === a)).toBe(false);
  });

  it("der erste Teil muss kürzer sein als der Auftrag und geht nur bei einem ungeteilten Auftrag", async () => {
    const a = await testAuftrag(u, "Riesig", 600);
    await expect(einplanen(u.db, { auftragId: a, datum: MO, block: "vormittag", ganzerTag: true, ersterTeilMinuten: 600 })).rejects.toThrow(
      "Der erste Teil muss kürzer sein als der Auftrag (600 Min.)",
    );
    await einplanen(u.db, { auftragId: a, datum: MO, block: "vormittag", ganzerTag: true, ersterTeilMinuten: 400 });
    await expect(einplanen(u.db, { auftragId: a, datum: DI, block: "vormittag", ersterTeilMinuten: 100 })).rejects.toThrow(
      "Nur ein ungeteilter Auftrag lässt sich beim Einplanen teilen",
    );
  });

  it("verschieben mit ganzerTag: vom Nachmittag eines Tages über den ganzen anderen Tag", async () => {
    const { eintragId } = await einplanen(u.db, { auftragId: await testAuftrag(u, "Lang", 300), datum: MO, block: "nachmittag" });
    await verschieben(u.db, { eintragId, datum: DI, block: "nachmittag", ganzerTag: true });
    expect(await zeile(eintragId)).toMatchObject({ block: "vormittag", ganzer_tag: true });
  });

  it("teilen eines Einsatzes über den ganzen Tag: passt Teil 1 in einen Block, läuft er nicht mehr über den ganzen Tag", async () => {
    const { eintragId } = await einplanen(u.db, { auftragId: await testAuftrag(u, "Lang", 300), datum: MO, block: "vormittag", ganzerTag: true });
    await teilen(u.db, eintragId, 150); // 150 + 20 Abbau passen in einen Block (210)
    expect(await zeile(eintragId)).toMatchObject({ teil: "1/2", ganzer_tag: false, dauer_minuten: 150 });
    const nochLang = (await einplanen(u.db, { auftragId: await testAuftrag(u, "Riesig", 420), datum: DI, block: "vormittag", ganzerTag: true })).eintragId;
    await teilen(u.db, nochLang, 300);
    expect(await zeile(nochLang)).toMatchObject({ teil: "1/2", ganzer_tag: true });
  });
});
