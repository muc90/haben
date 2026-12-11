import { describe, expect, it } from "vitest";
import { einplanen } from "../plan/eintraege.ts";
import { DI, FEIERTAG, MO, testAuftrag } from "../plan/plan-testumgebung.ts";
import { JETZT, testAngebot, versandTestumgebung, versandZeile, vorschlaegeVon } from "./versand-testumgebung.ts";
import { freieTermine, terminAusschnitt, vorschlaegeAbgleichen } from "./vorschlaege.ts";

const text = (t: { datum: string; block: string }) => `${t.datum} ${t.block}`;

describe.skipIf(!process.env.TEST_DATABASE_URL)("Freie Termine und Vorschläge", () => {
  const u = versandTestumgebung();

  /** Ein anderer Einsatz von `minuten` im Block */
  async function belegen(datum: string, block: "vormittag" | "nachmittag", minuten = 120) {
    const auftragId = await testAuftrag(u, "Berger", minuten);
    await einplanen(u.db, { auftragId, datum, block });
  }

  it("freieTermine: ein voller Block, der Feiertag und das Wochenende fehlen; Dauer plus Abbau zählt", async () => {
    const { angebotId } = await testAngebot(u, { minuten: 180 });
    await belegen(MO, "vormittag");
    const frei = (await freieTermine(u.db, angebotId, "2027-01-05", "2027-01-12", JETZT)).map(text);
    expect(frei).toEqual([
      "2027-01-05 vormittag",
      "2027-01-05 nachmittag",
      "2027-01-07 vormittag",
      "2027-01-07 nachmittag",
      "2027-01-08 vormittag",
      "2027-01-08 nachmittag",
      `${MO} nachmittag`,
      `${DI} vormittag`,
      `${DI} nachmittag`,
    ]);
    expect(frei.some((t) => t.startsWith(FEIERTAG))).toBe(false);
    // 220 Minuten (200 + 20 Abbau) passen in keinen Block von 240 Minuten mit 30 Minuten Puffer
    const { angebotId: lang } = await testAngebot(u, { minuten: 200 });
    expect(await freieTermine(u.db, lang, DI, DI, JETZT)).toEqual([]);
  });

  it("freieTermine: frühestens morgen (heute geht keine Mail mehr rechtzeitig), höchstens 60 Tage voraus", async () => {
    const { angebotId } = await testAngebot(u, { minuten: 60 });
    const frei = await freieTermine(u.db, angebotId, "2026-12-01", "2027-06-30", JETZT);
    expect(frei[0]?.datum).toBe("2027-01-05");
    expect(frei.at(-1)?.datum).toBe("2027-03-05");
  });

  it("freieTermine mit abHeute (Zusage am Telefon): heute zählt mit, aber nur die Blöcke, die noch nicht vorbei sind", async () => {
    const { angebotId } = await testAngebot(u, { minuten: 60 });
    // 14 Uhr in Deutschland: der Vormittag ist vorbei
    const mittag = new Date("2027-01-04T13:00:00Z");
    const frei = await freieTermine(u.db, angebotId, "2027-01-04", "2027-01-05", mittag, { abHeute: true });
    expect(frei.map(text)).toEqual(["2027-01-04 nachmittag", "2027-01-05 vormittag", "2027-01-05 nachmittag"]);
    expect((await freieTermine(u.db, angebotId, "2027-01-04", "2027-01-04", mittag)).map(text)).toEqual([]);
  });

  it("freieTermine: ein schon gebuchter Block eines anderen Versands fehlt", async () => {
    const { angebotId } = await testAngebot(u);
    const { angebotId: anderes } = await testAngebot(u);
    const versandId = await versandZeile(u, anderes, [{ datum: DI, block: "vormittag" }]);
    await u.sql`insert into kunde.buchung (datum, block, versand_id) values (${DI}, 'vormittag', ${versandId})`;
    expect((await freieTermine(u.db, angebotId, DI, DI, JETZT)).map(text)).toEqual([`${DI} nachmittag`]);
  });

  it("terminAusschnitt: zwei Wochen Mo bis Fr, Samstag nur bei „offen“, Ort des anderen Einsatzes, Wunsch und Widerrufsfrist", async () => {
    const { angebotId } = await testAngebot(u, { wunsch: "KW 3" });
    await belegen(MO, "vormittag");
    await u.sql`insert into innen.tagstatus (datum, vormittag) values ('2027-01-16', 'offen')`;
    const { tage } = await terminAusschnitt(u.db, angebotId, MO, JETZT);
    expect(tage.map((t) => t.datum)).toEqual([
      "2027-01-11",
      "2027-01-12",
      "2027-01-13",
      "2027-01-14",
      "2027-01-15",
      "2027-01-16",
      "2027-01-18",
      "2027-01-19",
      "2027-01-20",
      "2027-01-21",
      "2027-01-22",
    ]);
    const mo = tage[0];
    expect(mo?.bloecke.vormittag).toEqual({ frei: false, ort: "Hausham", wunsch: false, inFrist: true });
    expect(mo?.bloecke.nachmittag).toMatchObject({ frei: true, ort: "Hausham", wunsch: false });
    expect(tage.find((t) => t.datum === "2027-01-16")?.bloecke).toMatchObject({ vormittag: { frei: true }, nachmittag: { frei: false } });
    // KW 3 = 18. bis 24. Januar; frühester Termin ohne „Sofort beginnen“ ab 4.1.: 19.1.
    expect(tage.find((t) => t.datum === "2027-01-18")?.bloecke.vormittag).toEqual({ frei: true, ort: null, wunsch: true, inFrist: true });
    expect(tage.find((t) => t.datum === "2027-01-19")?.bloecke.vormittag).toEqual({ frei: true, ort: null, wunsch: true, inFrist: false });
  });

  it("terminAusschnitt: Tage bis heute sind nicht frei", async () => {
    const { angebotId } = await testAngebot(u);
    const mittwoch = new Date("2027-01-13T07:00:00Z");
    const { tage } = await terminAusschnitt(u.db, angebotId, MO, mittwoch);
    expect(tage.slice(0, 4).map((t) => [t.datum, t.bloecke.vormittag.frei, t.bloecke.nachmittag.frei])).toEqual([
      ["2027-01-11", false, false],
      ["2027-01-12", false, false],
      ["2027-01-13", false, false],
      ["2027-01-14", true, true],
    ]);
  });

  it("terminAusschnitt: ein Feiertag ist gesperrt mit Namen, kein Block frei", async () => {
    const { angebotId } = await testAngebot(u);
    const { tage } = await terminAusschnitt(u.db, angebotId, "2027-01-04", JETZT);
    const feiertag = tage.find((t) => t.datum === FEIERTAG);
    expect(feiertag?.gesperrt).toBe("Heilige Drei Könige");
    expect(feiertag?.bloecke.vormittag.frei).toBe(false);
    expect(tage.find((t) => t.datum === "2027-01-09")).toBeUndefined();
  });

  it("vorschlaegeAbgleichen: nach einem Planeintrag im Block ist der Vorschlag weg, andere bleiben", async () => {
    const { angebotId } = await testAngebot(u);
    const versandId = await versandZeile(u, angebotId, [
      { datum: MO, block: "vormittag" },
      { datum: DI, block: "vormittag" },
    ]);
    expect(await vorschlaegeAbgleichen(u.db, JETZT)).toBe(0);
    await belegen(MO, "vormittag");
    expect(await vorschlaegeAbgleichen(u.db, JETZT)).toBe(1);
    expect(await vorschlaegeVon(u, versandId)).toEqual([`${DI} vormittag`]);
  });

  it("vorschlaegeAbgleichen: beendete und angenommene Versände bleiben unberührt", async () => {
    const { angebotId: a } = await testAngebot(u);
    const { angebotId: b } = await testAngebot(u);
    const ersetzt = await versandZeile(u, a, [{ datum: MO, block: "vormittag" }], { beendet: "ersetzt" });
    const angenommen = await versandZeile(u, b, [{ datum: MO, block: "vormittag" }]);
    await u.sql`insert into kunde.annahme (versand_id, weg, name) values (${angenommen}, 'online', 'Maria Huber')`;
    await belegen(MO, "vormittag");
    expect(await vorschlaegeAbgleichen(u.db, JETZT)).toBe(0);
    expect(await vorschlaegeVon(u, ersetzt)).toEqual([`${MO} vormittag`]);
    expect(await vorschlaegeVon(u, angenommen)).toEqual([`${MO} vormittag`]);
  });
});
