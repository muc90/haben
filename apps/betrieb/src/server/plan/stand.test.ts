import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import { describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import { pruefe } from "../einstellungen/schema.ts";
import { abwesenheitEingabe, blockiertTageEingabe, blockiertZeitEingabe, einplanenEingabe, mittagEingabe } from "./eingabe.ts";
import { erfolglosLeeren } from "./orte.ts";
import { einplanen } from "./eintraege.ts";
import { DI, FEIERTAG, MI, MO, planTestumgebung, SO, testAuftrag } from "./plan-testumgebung.ts";
import { planStand } from "./stand.ts";
import { abwesenheitEintragen, besichtigungEintragen, blockiertEintragen, tagFaelltAus } from "./tag.ts";

describe("Server Functions der Plantafel", () => {
  it("jede Server Function läuft hinter inhaberMiddleware und fehlerMiddleware (Kunde ohne Zugriff), ändernde gleichen danach die Terminvorschläge ab", () => {
    const quelle = readFileSync(new URL("../functions/plan.ts", import.meta.url), "utf8");
    expect(quelle).toContain("const MIDDLEWARE = [inhaberMiddleware, fehlerMiddleware]");
    expect(quelle).toContain("const AENDERND = [inhaberMiddleware, fehlerMiddleware, vorschlaegeMiddleware]");
    expect(quelle).toContain("await vorschlaegeAbgleichen(db)");
    const funktionen = quelle.split("createServerFn(").slice(1);
    expect(funktionen).toHaveLength(18);
    for (const f of funktionen) expect(f.slice(0, 80)).toMatch(/^\{ method: "(GET" \}\)\s*\.middleware\(MIDDLEWARE|POST" \}\)\s*\.middleware\(AENDERND)\)/);
  });
});

describe("Eingaben der Plantafel", () => {
  const auftragId = "11111111-1111-4111-8111-111111111111";
  it("prüft mit deutschen Meldungen", () => {
    expect(() => pruefe(einplanenEingabe, { auftragId, datum: "2027-02-30", block: "vormittag" })).toThrow("Das Datum ist ungültig");
    expect(() => pruefe(einplanenEingabe, { auftragId, datum: MO, block: "abends" })).toThrow("Wähle Vormittag oder Nachmittag");
    expect(() => pruefe(einplanenEingabe, { auftragId: "x", datum: MO, block: "vormittag" })).toThrow("Die ID des Auftrags ist ungültig");
    expect(() => pruefe(blockiertTageEingabe, { tage: [MO], startMinuten: null, dauerMinuten: 30, titel: "  " })).toThrow("Der Titel darf nicht leer sein");
    expect(() => pruefe(abwesenheitEingabe, { von: DI, bis: MO, art: "urlaub" })).toThrow("Das Ende liegt vor dem Anfang");
    expect(() => pruefe(blockiertTageEingabe, { tage: [MO], startMinuten: 1400, dauerMinuten: 60, titel: "Spät" })).toThrow("bis Mitternacht");
    const id = "11111111-1111-4111-8111-111111111111";
    expect(() => pruefe(blockiertZeitEingabe, { eintragId: id, startMinuten: 602 })).toThrow("Die Startzeit geht in Schritten von 5 Minuten");
    expect(() => pruefe(blockiertTageEingabe, { tage: [], startMinuten: 600, dauerMinuten: 30, titel: "X" })).toThrow("Wähle mindestens einen Tag");
    expect(() => pruefe(mittagEingabe, { datum: MO, aktion: { dauerMinuten: 12.5 } })).toThrow("Die Mittagspause dauert zwischen 1 und 240 Minuten");
    expect(() => pruefe(mittagEingabe, { datum: MO, aktion: { dauerMinuten: "x" } })).toThrow("Die Mittagspause dauert zwischen 1 und 240 Minuten");
    expect(pruefe(einplanenEingabe, { auftragId, datum: MO, block: "nachmittag" })).toEqual({ auftragId, datum: MO, block: "nachmittag" });
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)("planStand", () => {
  const u = planTestumgebung();
  const ohneOrs = {};

  it("liefert Tage, Einträge mit Anzeige-Daten, Noch einzuplanen, Kandidaten, Feiertage und Abwesenheiten", async () => {
    const a = await testAuftrag(u, "Huber", 120, 15, "Frühjahr");
    await testAuftrag(u, "Maier", 60, 10, "ab März");
    await einplanen(u.db, { auftragId: a, datum: MO, block: "vormittag" });
    await blockiertEintragen(u.db, { datum: DI, startMinuten: 600, dauerMinuten: 30, titel: "Arzt" });
    await abwesenheitEintragen(u.db, { von: MI, bis: MI, art: "urlaub" });
    const kandidat = crypto.randomUUID();
    await u.sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen, status) values (${kandidat}, 'manuell', 'Rieder', 'Miesbach', ${["fenster"]}, 'besichtigung')`;

    const s = await planStand(u.db, "2027-01-04", SO, ohneOrs);
    expect(s.tage).toHaveLength(14);
    expect([s.tage[0]?.datum, s.tage[13]?.datum]).toEqual(["2027-01-04", SO]);
    expect(s.feiertage).toEqual([{ datum: FEIERTAG, name: "Heilige Drei Könige" }]);
    expect(s.abwesenheiten).toHaveLength(1);
    const mo = s.tage.find((t) => t.datum === MO);
    expect(mo?.segmente.map((x) => x.art)).toEqual(expect.arrayContaining(["einsatz", "mittagspause", "frei"]));
    expect(mo?.segmente.find((x) => x.art === "mittagspause")?.eintragId).toBe("mittag");
    expect(s.tage.find((t) => t.datum === MI)?.gesperrt).toBe("abwesenheit");
    // Sonntag ist planbar wie der Samstag: nicht gesperrt, Mittagspause ab Werk
    expect(s.tage.find((t) => t.datum === SO)?.gesperrt).toBeNull();
    expect(s.tage.find((t) => t.datum === SO)?.segmente.some((x) => x.art === "mittagspause")).toBe(true);
    expect(s.tage.find((t) => t.datum === FEIERTAG)?.gesperrt).toBe("feiertag");
    expect(s.tage.find((t) => t.datum === DI)?.segmente.some((x) => x.art === "blockiert")).toBe(true);

    const einsatz = s.eintraege.find((e) => e.art === "einsatz");
    expect(einsatz).toMatchObject({
      kunde: "Huber",
      ortText: "Bahnhofstr. 1, 83734 Hausham",
      leistungen: ["Fensterreinigung"],
      dauerMinuten: 120,
      aufteilung: { aufbau: 15, putzen: 105, abbau: 20 },
      ort: null,
    });
    expect(s.nochEinzuplanen).toMatchObject([{ kunde: "Maier", restMinuten: 60, teil: null, wunschzeitraum: "ab März", ausgefallenAm: null }]);
    expect(s.besichtigungKandidaten).toMatchObject([{ anfrageId: kandidat, kunde: "Rieder", ortText: "Miesbach" }]);
    expect(s.planung.abbauMinuten).toBe(20);
    expect(s.startort).toBeNull();

    // Nach dem Eintragen ist die Anfrage kein Kandidat mehr
    await besichtigungEintragen(u.db, { anfrageId: kandidat, datum: DI, block: "nachmittag" });
    const t = await planStand(u.db, MO, DI, ohneOrs);
    expect(t.besichtigungKandidaten).toEqual([]);
    expect(t.eintraege.find((e) => e.art === "besichtigung")).toMatchObject({ kunde: "Rieder", ortText: "Miesbach", aufteilung: null });
  });

  it("zeigt ausgefallene Einsätze mit Hinweis in Noch einzuplanen; der Tag ist gesperrt", async () => {
    const a = await testAuftrag(u, "Huber", 60);
    await einplanen(u.db, { auftragId: a, datum: MO, block: "vormittag" });
    await tagFaelltAus(u.db, MO, true);
    const s = await planStand(u.db, MO, MO, ohneOrs);
    expect(s.nochEinzuplanen).toMatchObject([{ auftragId: a, ausgefallenAm: MO }]);
    expect(s.tage[0]).toMatchObject({ gesperrt: "ausfall", tagStatus: { faelltAus: true } });
  });

  it("scheitert nicht, wenn openrouteservice ausfällt, und fragt je Adresse und Paar höchstens einmal", async () => {
    erfolglosLeeren();
    for (const n of ["A", "B"]) await einplanen(u.db, { auftragId: await testAuftrag(u, n, 60), datum: MO, block: "vormittag" });
    let aufrufe = 0;
    const kaputt = (async () => {
      aufrufe++;
      throw new Error("Netz weg");
    }) as typeof fetch;
    const s = await planStand(u.db, MO, DI, { apiKey: "x", fetch: kaputt });
    expect(s.tage).toHaveLength(2);
    // Startort und eine Adresse (beide Aufträge am selben Ort); ohne Koordinaten keine Fahrten
    expect(aufrufe).toBeLessThanOrEqual(2);
  });

  it("lehnt zu lange Zeiträume ab", async () => {
    await expect(planStand(u.db, "2027-01-01", "2027-06-01", ohneOrs)).rejects.toThrow("höchstens 62 Tage");
  });

  it("die Rolle des Kundenteils darf den Plan nicht lesen", async () => {
    const kunde = drizzle(u.testDb.sql("kunde"), { schema }) as unknown as Db;
    // 42501: permission denied
    await expect(planStand(kunde, MO, MO, ohneOrs)).rejects.toHaveProperty("cause.code", "42501");
    await expect(einplanen(kunde, { auftragId: crypto.randomUUID(), datum: MO, block: "vormittag" })).rejects.toHaveProperty("cause.code", "42501");
  });
});
