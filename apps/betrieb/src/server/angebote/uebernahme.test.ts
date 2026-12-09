import { describe, expect, it } from "vitest";
import type { Eingabe, Ergebnis } from "../../lib/kalkulation.ts";
import { kalkulation } from "../db/schema.ts";
import { regelnLaden } from "./regeln.ts";
import { ANFRAGE, endpreise, positionenVon, rechnerTestumgebung } from "./rechner-testumgebung.ts";

const ZWEITE = "44444444-4444-4444-8444-4444444444bb";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Vorbelegung und Übernahme alter Entwürfe", () => {
  const u = rechnerTestumgebung();
  const k = () => import("./kalkulation.ts");
  const bereiche = (angebotId = u.angebotId) =>
    u.sql`select id, art, name, ebene, reihenfolge from innen.angebot_bereich where angebot_id = ${angebotId} order by reihenfolge`;

  /** Ergebnis im alten Format (Phase 4), wie es der alte Rechenkern gespeichert hat */
  const altesErgebnis = (schritte: Ergebnis["schritte"], grundCent: number, umfangText: string): Ergebnis => {
    const endpreisCent = schritte.reduce((s, x) => s + x.betragCent, 0);
    return {
      schritte,
      grundCent,
      zuschlaegeCent: endpreisCent - grundCent,
      vorMindestCent: endpreisCent,
      endpreisCent,
      mindestGegriffen: false,
      minuten: 0,
      umfangText,
      fehler: [],
    };
  };

  /** Kalkulation im alten Format (Phase 4): Eingabe, Schnappschuss der Regeln und Ergebnis des alten Rechenkerns */
  async function alteKalkulation(leistungId: string, eingabe: Eingabe, ergebnis: Ergebnis, ueberschriebenCent: number | null = null) {
    const regeln = await regelnLaden(u.db, leistungId);
    await u.db.insert(kalkulation).values({
      angebotId: u.angebotId,
      leistungId,
      eingabe,
      regeln,
      ergebnis,
      endpreisCent: ergebnis.endpreisCent,
      ueberschriebenCent,
      ueberschriebenVonCent: ueberschriebenCent === null ? null : ergebnis.endpreisCent,
      ueberschriebenAm: ueberschriebenCent === null ? null : new Date(),
    });
  }

  /** Alter Entwurf: Kalkulationen mit Eingabe (Phase 4), keine Bereiche */
  async function alterEntwurf() {
    await u.sql`delete from innen.angebot_bereich where angebot_id = ${u.angebotId}`;
    const [v] = await u.sql`select id from innen.zuschlag where name = 'Starke Verschmutzung'`;
    const [e] =
      await u.sql`insert into innen.zuschlag (leistung_id, gruppe, name, art, wert) values (${u.fenster}, 'erschwernis', 'Zugang schwierig', 'cent_je_einheit', 100) returning id`;
    const [h] =
      await u.sql`insert into innen.zuschlag (leistung_id, gruppe, name, art, wert) values (${u.fenster}, 'hoehe', 'Leiter', 'prozent', 1000) returning id`;
    await alteKalkulation(
      u.fenster,
      { mengen: { normal: 60, tuer: 20 }, zuschlaege: [{ id: v?.id }, { id: e?.id, mengeZehntel: 20 }, { id: h?.id, typ: "tuer" }] },
      altesErgebnis(
        [
          { text: "6 × Fenster normal à 8,00 €", betragCent: 4800 },
          { text: "2 × Balkon- oder Terrassentür à 12,00 €", betragCent: 2400 },
          { text: "Starke Verschmutzung: +15 %", betragCent: 1080 },
          { text: "Zugang schwierig: 2 von 8 à 1,00 €", betragCent: 200 },
          { text: "Leiter: +10 % auf 2 × Balkon- oder Terrassentür", betragCent: 240 },
        ],
        7200,
        "6 × Fenster normal, 2 × Balkon- oder Terrassentür",
      ),
    );
    await alteKalkulation(
      u.solar,
      { mengen: { menge: 180 }, zuschlaege: [] },
      altesErgebnis([{ text: "18 Module à 5,00 €", betragCent: 9000 }], 9000, "ca. 18 Module"),
      8000,
    );
  }

  it("neuer Entwurf: Erdgeschoss mit allen Angaben des Kunden, dazu Dach, Außenflächen und Wintergarten, wenn angefragt", async () => {
    await u.sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${ZWEITE}, 'website', 'Max', 'Miesbach', ${["fenster", "solar", "stein", "wintergarten"]})`;
    for (const [schluessel, menge] of [
      ["fenster.normal", 9],
      ["fenster.tuer", 2],
      ["solar.module", 18],
      ["stein.flaeche", 40.5],
    ] as const) {
      await u.sql`insert into kunde.angabe (anfrage_id, schluessel, menge) values (${ZWEITE}, ${schluessel}, ${menge})`;
    }
    const { angebotId } = await (await k()).angebotEntwurfHolen(u.db, ZWEITE);
    expect((await bereiche(angebotId)).map((x) => [x.art, x.name, x.ebene])).toEqual([
      ["geschoss", "Erdgeschoss", "eg"],
      ["dach", "Dach", null],
      ["aussen", "Außenflächen", null],
      ["wintergarten", "Wintergarten", null],
    ]);
    const pos = await positionenVon({ ...u, angebotId });
    expect(pos.map((x) => [x.leistung, x.art, x.menge_zehntel])).toEqual([
      ["fenster", "normal", 90],
      ["fenster", "tuer", 20],
      ["solar", "menge", 180],
      ["stein", "menge", 405],
    ]);
    expect(new Set(pos.map((x) => x.bereich_id)).size).toBe(1);
    expect(await endpreise({ ...u, angebotId })).toEqual({ fenster: 9 * 800 + 2 * 1200, solar: 9000, stein: 12_150 });
    // Anlegen gilt nicht als Änderung (Hinweis „Vom Kunden …“ nur bei unverändertem Stand)
    const [a] = await u.sql`select erstellt_am, geaendert_am from innen.angebot where id = ${angebotId}`;
    expect(a?.geaendert_am.getTime()).toBe(a?.erstellt_am.getTime());
  });

  it("alter Entwurf: ein Erdgeschoss, je Menge eine Position, Zuschläge auf ganze Mengen übernommen, Teilmengen mit Hinweis", async () => {
    await alterEntwurf();
    const holen = await (await k()).angebotEntwurfHolen(u.db, ANFRAGE);
    expect(holen).toEqual({ angebotId: u.angebotId, hinweise: ["Zuschläge auf Teilmengen wurden nicht übernommen."] });
    expect((await bereiche()).map((x) => [x.art, x.name, x.ebene])).toEqual([["geschoss", "Erdgeschoss", "eg"]]);
    const v = { gruppe: "verschmutzung", name: "Starke Verschmutzung" };
    expect((await positionenVon(u)).map((x) => [x.leistung, x.art, x.menge_zehntel, x.zuschlaege, x.hoehe_hand])).toEqual([
      ["fenster", "normal", 60, [v], false],
      ["fenster", "tuer", 20, [v], true],
      ["solar", "menge", 180, [], false],
    ]);
    // normal 48 € + 15 %; Tür 24 € + 15 % + Höhe von Hand 20 %
    expect(await endpreise(u)).toEqual({ fenster: 5520 + 3240, solar: 9000 });
    const kalks = await u.sql`select eingabe, ueberschrieben_cent from innen.kalkulation order by endpreis_cent`;
    expect(kalks.map((x) => [x.eingabe, x.ueberschrieben_cent])).toEqual([
      [null, null],
      [null, 8000],
    ]);
    // Läuft nur einmal
    expect(await (await k()).angebotEntwurfHolen(u.db, ANFRAGE)).toEqual({ angebotId: u.angebotId, hinweise: [] });
    expect(await positionenVon(u)).toHaveLength(3);
  });

  it("alter leerer Entwurf ohne Bereiche bekommt die Vorbelegung", async () => {
    await u.sql`delete from innen.angebot_bereich where angebot_id = ${u.angebotId}`;
    expect(await (await k()).angebotEntwurfHolen(u.db, ANFRAGE)).toEqual({ angebotId: u.angebotId, hinweise: [] });
    expect((await bereiche()).map((x) => x.name)).toEqual(["Erdgeschoss", "Dach"]);
  });

  it("festgeschriebenes altes Angebot bleibt unverändert und lesbar", async () => {
    await alterEntwurf();
    await u.sql`update innen.angebot set status = 'festgeschrieben' where id = ${u.angebotId}`;
    expect((await (await k()).angebotEntwurfHolen(u.db, ANFRAGE)).hinweise).toEqual([]);
    expect(await bereiche()).toHaveLength(0);
    expect((await u.sql`select 1 from innen.kalkulation where eingabe is not null`).length).toBe(2);
    const stand = await (await import("./stand.ts")).angebotStand(u.db, ANFRAGE);
    expect(stand?.kalkulationen.map((x) => [x.leistungSchluessel, x.positionen, x.umfangText])).toEqual([
      ["fenster", [], "6 × Fenster normal, 2 × Balkon- oder Terrassentür"],
      ["solar", [], "ca. 18 Module"],
    ]);
    expect(stand?.summeBruttoCent).toBe(stand?.kalkulationen.reduce((s, x) => s + x.wirksamCent, 0));
  });

  it("neues Format: nach dem Entfernen aller Bereiche keine Vorbelegung; altesFormat nur bei Kalkulationen mit Eingabe", async () => {
    const st = () => import("./stand.ts").then((m) => m.angebotStand(u.db, ANFRAGE));
    expect((await st())?.altesFormat).toBe(false);
    const { bereichEntfernen } = await import("./bereiche.ts");
    const { positionEntfernen } = await import("./positionen.ts");
    for (const p of await positionenVon(u)) await positionEntfernen(u.db, p.id);
    for (const b of await bereiche()) await bereichEntfernen(u.db, b.id);
    expect(await (await k()).angebotEntwurfHolen(u.db, ANFRAGE)).toEqual({ angebotId: u.angebotId, hinweise: [] });
    expect(await bereiche()).toHaveLength(0);
    expect((await st())?.altesFormat).toBe(false);
    await alterEntwurf();
    expect((await st())?.altesFormat).toBe(true);
  });

  it("Neues Angebot daraus kopiert Bereiche und Positionen", async () => {
    const { bausteinEinfuegen } = await import("./positionen.ts");
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    await u.sql`update innen.angebot set status = 'festgeschrieben' where id = ${u.angebotId}`;
    const { neuesAngebotDaraus } = await import("./festschreiben.ts");
    const neu = await neuesAngebotDaraus(u.db, u.angebotId);
    expect((await bereiche(neu.angebotId)).map((x) => x.name)).toEqual(["Erdgeschoss", "Dach"]);
    const pos = await positionenVon({ ...u, angebotId: neu.angebotId });
    expect(pos.map((x) => [x.art, x.menge_zehntel])).toEqual([["normal", 10]]);
    expect((await bereiche(neu.angebotId)).map((x) => x.id)).toContain(pos[0]?.bereich_id);
    expect(await positionenVon(u)).toHaveLength(1);
  });
});
