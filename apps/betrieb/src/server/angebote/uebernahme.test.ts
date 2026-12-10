import { describe, expect, it } from "vitest";
import type { Eingabe, Ergebnis } from "../../lib/kalkulation.ts";
import { kalkulation } from "../db/schema.ts";
import { regelnLaden } from "./regeln.ts";
import { ANFRAGE, endpreise, positionenVon, rechnerTestumgebung } from "./rechner-testumgebung.ts";

const ZWEITE = "44444444-4444-4444-8444-4444444444bb";

describe.skipIf(!process.env.TEST_DATABASE_URL)("Vorbelegung und Übernahme alter Entwürfe", () => {
  const u = rechnerTestumgebung();
  const k = () => import("./kalkulation.ts");
  /** Bereiche je Leistung (Reihenfolge der Einstellungen), darin nach Reihenfolge */
  const bereiche = (angebotId = u.angebotId) => u.sql`
    select b.id, l.schluessel as leistung, b.art, b.name, b.ebene, b.reihenfolge
    from innen.angebot_bereich b join innen.leistung l on l.id = b.leistung_id
    where b.angebot_id = ${angebotId} order by l.reihenfolge, b.reihenfolge`;
  /** Bereiche, in denen eine Position einer anderen Leistung steht */
  const fremde = () => u.sql`select 1 from innen.angebot_position p join innen.angebot_bereich b on b.id = p.bereich_id where p.leistung_id <> b.leistung_id`;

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
    await u.sql`delete from innen.kalkulation where angebot_id = ${u.angebotId}`;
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
      // Nach der Migration 0024 steht die Menge unter der Art „modul“
      { mengen: { modul: 180 }, zuschlaege: [] },
      altesErgebnis([{ text: "18 Module à 5,00 €", betragCent: 9000 }], 9000, "ca. 18 Module"),
      8000,
    );
  }

  it("neuer Entwurf: je angefragter Leistung ihr Startbereich mit ihren Angaben; Leistungen in der Reihenfolge der Einstellungen", async () => {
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
    expect((await bereiche(angebotId)).map((x) => [x.leistung, x.art, x.name, x.ebene, x.reihenfolge])).toEqual([
      ["fenster", "geschoss", "Erdgeschoss", "eg", 0],
      ["wintergarten", "wintergarten", "Wintergarten", null, 0],
      ["solar", "dach", "Dach", null, 0],
      ["stein", "aussen", "Außenbereich", null, 0],
    ]);
    const pos = await positionenVon({ ...u, angebotId });
    expect(pos.map((x) => [x.leistung, x.art, x.menge_zehntel])).toEqual([
      ["fenster", "normal", 90],
      ["fenster", "tuer", 20],
      ["solar", "modul", 180],
      ["stein", "flaeche", 405],
    ]);
    // Jeder Bereich hat genau eine Leistung: Fenster, Solar und Stein stehen je in ihrem eigenen Bereich
    expect(new Set(pos.map((x) => x.bereich_id)).size).toBe(3);
    expect(await fremde()).toHaveLength(0);
    // Solar steht auf dem Dach: 18 Module à 5 € + Höhe Dach 30 %
    expect(await endpreise({ ...u, angebotId })).toEqual({ fenster: 9 * 800 + 2 * 1200, solar: 11_700, stein: 12_150 });
    const kalks =
      await u.sql`select l.schluessel, k.reihenfolge from innen.kalkulation k join innen.leistung l on l.id = k.leistung_id where k.angebot_id = ${angebotId} order by k.reihenfolge`;
    // Wintergarten ohne Angabe steht leer dabei (angefragt, noch keine Menge)
    expect(kalks.map((x) => [x.schluessel, x.reihenfolge])).toEqual([
      ["fenster", 0],
      ["wintergarten", 1],
      ["solar", 2],
      ["stein", 3],
    ]);
    // Anlegen gilt nicht als Änderung (Hinweis „Vom Kunden …“ nur bei unverändertem Stand)
    const [a] = await u.sql`select erstellt_am, geaendert_am from innen.angebot where id = ${angebotId}`;
    expect(a?.geaendert_am.getTime()).toBe(a?.erstellt_am.getTime());
  });

  it("neuer Entwurf ohne Angaben: je angefragter Leistung Startbereich und leere Kalkulation; Summe und Haben-Zeilen ohne sie", async () => {
    await u.sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${ZWEITE}, 'website', 'Max', 'Miesbach', ${["fenster", "solar"]})`;
    const { angebotId } = await (await k()).angebotEntwurfHolen(u.db, ZWEITE);
    expect((await bereiche(angebotId)).map((x) => [x.leistung, x.name])).toEqual([
      ["fenster", "Erdgeschoss"],
      ["solar", "Dach"],
    ]);
    expect(await positionenVon({ ...u, angebotId })).toHaveLength(0);
    const stand = await (await import("./stand.ts")).angebotStand(u.db, ZWEITE);
    expect(stand?.kalkulationen.map((x) => [x.leistungSchluessel, x.titel, x.leer, x.endpreisCent, x.reihenfolge])).toEqual([
      ["fenster", "Fensterreinigung", true, 0, 0],
      ["solar", "Solarreinigung", true, 0, 1],
    ]);
    expect(stand?.eintraege.map((e) => e.art)).toEqual(["leistung", "leistung"]);
    expect(stand?.summeBruttoCent).toBe(0);
    // Keine Zeile an Haben, nur die Anfahrt, falls es eine gibt
    const { angebotZeilen } = await import("../../lib/angebot-zeilen.ts");
    if (!stand) throw new Error("Stand fehlt");
    expect(angebotZeilen({ ...stand, anfahrt: null }, {})).toEqual([]);
  });

  it("alter Entwurf: je Leistung ein Erdgeschoss, je Menge eine Position, Zuschläge auf ganze Mengen übernommen, Teilmengen mit Hinweis", async () => {
    await alterEntwurf();
    const holen = await (await k()).angebotEntwurfHolen(u.db, ANFRAGE);
    expect(holen).toEqual({ angebotId: u.angebotId, hinweise: ["Zuschläge auf Teilmengen wurden nicht übernommen."] });
    expect((await bereiche()).map((x) => [x.leistung, x.art, x.name, x.ebene])).toEqual([
      ["fenster", "geschoss", "Erdgeschoss", "eg"],
      ["solar", "geschoss", "Erdgeschoss", "eg"],
    ]);
    expect(await fremde()).toHaveLength(0);
    const v = { gruppe: "verschmutzung", name: "Starke Verschmutzung" };
    expect((await positionenVon(u)).map((x) => [x.leistung, x.art, x.menge_zehntel, x.zuschlaege, x.hoehe_hand])).toEqual([
      ["fenster", "normal", 60, [v], false],
      ["fenster", "tuer", 20, [v], true],
      ["solar", "modul", 180, [], false],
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
