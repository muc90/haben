import { describe, expect, it } from "vitest";
import { endpreise, leistungOhneBereich, positionenVon, rechnerTestumgebung } from "./rechner-testumgebung.ts";

const VERSCHMUTZUNG = { gruppe: "verschmutzung" as const, name: "Starke Verschmutzung" };

describe.skipIf(!process.env.TEST_DATABASE_URL)("Bereiche", () => {
  const u = rechnerTestumgebung();
  const b = () => import("./bereiche.ts");
  const p = () => import("./positionen.ts");
  /** Bereiche je Leistung (Fenster vor Solar), darin nach Reihenfolge */
  const bereiche = () => u.sql`
    select b.id, b.art, b.name, b.ebene, b.zuschlaege, b.reihenfolge from innen.angebot_bereich b join innen.leistung l on l.id = b.leistung_id
    where b.angebot_id = ${u.angebotId} order by l.reihenfolge, b.reihenfolge`;
  const umfang = async () => (await u.sql`select ergebnis from innen.kalkulation where leistung_id = ${u.fenster}`)[0]?.ergebnis.umfangText;

  it("bereichAnlegen: Art und Ebene aus dem Namen; Bereich „Hof“ für Stein: aussen, Leistung Stein", async () => {
    const { bereichAnlegen } = await b();
    await leistungOhneBereich(u, u.stein);
    const hof = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.stein, name: " Hof " });
    const [zeile] = await u.sql`select art, name, ebene, leistung_id, reihenfolge from innen.angebot_bereich where id = ${hof.id}`;
    expect(zeile).toEqual({ art: "aussen", name: "Hof", ebene: null, leistung_id: u.stein, reihenfolge: 0 });
  });

  it("bereichAnlegen: Bereich „1. Obergeschoss“ für Fenster: geschoss/og1; anderer Name: Startbereich der Leistung ohne Ebene", async () => {
    const { bereichAnlegen } = await b();
    const og = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "1. Obergeschoss" });
    const garage = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "Garage" });
    const sued = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.solar, name: "Süddach" });
    // Ausdrücklich gewählt gilt Art und Ebene, nicht der Name
    const aussen = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "Erdgeschoss", art: "aussen", ebene: null });
    expect((await bereiche()).map((x) => [x.id, x.art, x.name, x.ebene])).toEqual([
      [u.eg, "geschoss", "Erdgeschoss", "eg"],
      [og.id, "geschoss", "1. Obergeschoss", "og1"],
      [garage.id, "geschoss", "Garage", null],
      [aussen.id, "aussen", "Erdgeschoss", null],
      [u.dach, "dach", "Dach", null],
      [sued.id, "dach", "Süddach", null],
    ]);
    await expect(bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "Anbau", art: "aussen", ebene: "og1" })).rejects.toThrow(
      "Nur Geschosse haben eine Ebene",
    );
    await expect(bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: " " })).rejects.toThrow("Der Name darf nicht leer sein");
    await expect(bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "Keller", art: "keller" as never })).rejects.toThrow(
      "Die Art des Bereichs ist ungültig",
    );
    await expect(bereichAnlegen(u.db, u.angebotId, { leistungId: crypto.randomUUID(), name: "Hof" })).rejects.toThrow("Die Leistung gibt es nicht");
    await expect(bereichAnlegen(u.db, u.angebotId, { leistungId: "x", name: "Hof" })).rejects.toThrow("Die Leistungs-ID ist ungültig");
  });

  it("bereichAnlegen: die Vorschläge „Keller“ und „Wintergarten“ ergeben Keller (ug) und Wintergarten, auch klein geschrieben", async () => {
    const { bereichAnlegen } = await b();
    const keller = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "Keller" });
    const wg = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "Wintergarten" });
    const klein = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "keller" });
    const og = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "1. obergeschoss" });
    const zeilen = await u.sql`select id, art, ebene from innen.angebot_bereich where id in ${u.sql([keller.id, wg.id, klein.id, og.id])}`;
    const je = new Map(zeilen.map((z) => [z.id, [z.art, z.ebene]]));
    expect([je.get(keller.id), je.get(wg.id), je.get(klein.id), je.get(og.id)]).toEqual([
      ["geschoss", "ug"],
      ["wintergarten", null],
      ["geschoss", "ug"],
      ["geschoss", "og1"],
    ]);
  });

  it("bereichAnlegen: nur für eine aktive Leistung mit Kalkulation in diesem Angebot", async () => {
    const { bereichAnlegen } = await b();
    // Stein ist nicht angefragt: keine Kalkulation
    await expect(bereichAnlegen(u.db, u.angebotId, { leistungId: u.stein, name: "Hof" })).rejects.toThrow("Die Leistung ist nicht im Angebot");
    await u.sql`update innen.leistung set aktiv = false where id = ${u.solar}`;
    await expect(bereichAnlegen(u.db, u.angebotId, { leistungId: u.solar, name: "Süddach" })).rejects.toThrow("Die Leistung ist abgeschaltet");
    expect(await u.sql`select id from innen.angebot_bereich where name in ('Hof', 'Süddach')`).toHaveLength(0);
  });

  it("bereichAnlegen an einer Stelle der Leistung: Keller vorn, hinter dem Ende = hinten", async () => {
    const { bereichAnlegen } = await b();
    const og = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "1. Obergeschoss" }, 1);
    const keller = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "Keller", art: "geschoss", ebene: "ug" }, 0);
    const wg = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "Wintergarten", art: "wintergarten", ebene: null }, 99);
    expect((await bereiche()).map((x) => [x.id, x.name, x.reihenfolge])).toEqual([
      [keller.id, "Keller", 0],
      [u.eg, "Erdgeschoss", 1],
      [og.id, "1. Obergeschoss", 2],
      [wg.id, "Wintergarten", 3],
      // Das Dach gehört zu Solar und zählt dort
      [u.dach, "Dach", 0],
    ]);
    await expect(bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "Dach" }, -1)).rejects.toThrow("Die Stelle ist ungültig");
  });

  it("bereichAendern: Ebene wechseln ändert die Höhe sofort, Name geht in den Umfangstext", async () => {
    const { bereichAendern, bereichAnlegen } = await b();
    const { bausteinEinfuegen } = await p();
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    expect(await endpreise(u)).toEqual({ fenster: 800 });
    await bereichAendern(u.db, u.eg, { ebene: "og1" });
    expect(await endpreise(u)).toEqual({ fenster: 960 });
    const anbau = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "Anbau", art: "geschoss", ebene: "eg" });
    await bausteinEinfuegen(u.db, u.angebotId, anbau.id, { leistung: "fenster", art: "tuer" });
    await bereichAendern(u.db, u.eg, { name: "Haupthaus" });
    expect(await umfang()).toBe("Haupthaus: 1 × Fenster normal · Anbau: 1 × Balkon- oder Terrassentür");
    await expect(bereichAendern(u.db, u.dach, { ebene: "og1" })).rejects.toThrow("Nur Geschosse haben eine Ebene");
    await expect(bereichAendern(u.db, crypto.randomUUID(), { name: "x" })).rejects.toThrow("Den Bereich gibt es nicht");
    await expect(bereichAendern(u.db, u.eg, {})).rejects.toThrow("Es gibt nichts zu ändern");
  });

  it("bereichAendern: Ebene Dach setzen: art = dach, ebene null, Name bleibt, Höhe 30 % greift; zurück aufs 1. OG", async () => {
    const { bereichAendern } = await b();
    await (await p()).bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    await bereichAendern(u.db, u.eg, { art: "dach", ebene: null });
    expect((await bereiche()).find((x) => x.id === u.eg)).toMatchObject({ art: "dach", name: "Erdgeschoss", ebene: null });
    expect(await endpreise(u)).toEqual({ fenster: 1040 });
    await bereichAendern(u.db, u.eg, { art: "geschoss", ebene: "og1" });
    expect((await bereiche()).find((x) => x.id === u.eg)).toMatchObject({ art: "geschoss", name: "Erdgeschoss", ebene: "og1" });
    expect(await endpreise(u)).toEqual({ fenster: 960 });
    // Ohne Ebene angegeben: keine Ebene
    await bereichAendern(u.db, u.eg, { art: "aussen" });
    expect((await bereiche()).find((x) => x.id === u.eg)).toMatchObject({ art: "aussen", ebene: null });
    expect(await endpreise(u)).toEqual({ fenster: 800 });
    await expect(bereichAendern(u.db, u.eg, { art: "wintergarten", ebene: "eg" })).rejects.toThrow("Nur Geschosse haben eine Ebene");
  });

  it("Ebene (Höhe) über die Server Function: Schlüssel aus EBENEN_WAHL oder Art und Ebene", async () => {
    const { bereichAenderungFnEingabe } = await import("./eingabe.ts");
    const lesen = (d: unknown) => bereichAenderungFnEingabe.parse(d);
    expect(lesen({ wahl: "boden" })).toEqual({ art: "aussen", ebene: null });
    expect(lesen({ wahl: "og2", name: "Oben" })).toEqual({ art: "geschoss", ebene: "og2", name: "Oben" });
    expect(lesen({ art: "dach", ebene: null })).toEqual({ art: "dach", ebene: null });
    expect(() => lesen({ wahl: "keller" })).toThrow("Die Ebene ist ungültig");
    expect(() => lesen({ art: "dach", ebene: "eg" })).toThrow("Nur Geschosse haben eine Ebene");
    expect(() => lesen({ wahl: "dach", art: "dach" })).toThrow("Entweder eine Ebene aus der Liste oder Art und Ebene");
  });

  it("bereichAendern: Notiz setzen und leeren: leer ergibt null; Kopieren übernimmt die Notiz", async () => {
    const { bereichAendern, bereichKopieren } = await b();
    const notiz = async (id: string) => (await u.sql`select notiz from innen.angebot_bereich where id = ${id}`)[0]?.notiz;
    await (await p()).bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    await bereichAendern(u.db, u.eg, { notiz: " Terrasse hinten, Gefälle " });
    expect(await notiz(u.eg)).toBe("Terrasse hinten, Gefälle");
    const kopie = await bereichKopieren(u.db, u.eg);
    expect(await notiz(kopie.id)).toBe("Terrasse hinten, Gefälle");
    await bereichAendern(u.db, u.eg, { notiz: "   " });
    expect(await notiz(u.eg)).toBeNull();
    await bereichAendern(u.db, kopie.id, { notiz: null });
    expect(await notiz(kopie.id)).toBeNull();
    await expect(bereichAendern(u.db, u.eg, { notiz: "x".repeat(2001) })).rejects.toThrow("Der Text ist zu lang");
  });

  it("bereichVerschieben: tauscht mit dem Nachbarn derselben Leistung, am Rand passiert nichts; die Reihenfolge gilt im Umfangstext", async () => {
    const { bereichVerschieben, bereichAnlegen } = await b();
    const { bausteinEinfuegen } = await p();
    const og = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "1. Obergeschoss" });
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    await bausteinEinfuegen(u.db, u.angebotId, og.id, { leistung: "fenster", art: "normal" });
    expect(await umfang()).toBe("EG: 1 × Fenster normal · 1. OG: 1 × Fenster normal");
    await bereichVerschieben(u.db, og.id, -1);
    expect(await umfang()).toBe("1. OG: 1 × Fenster normal · EG: 1 × Fenster normal");
    await bereichVerschieben(u.db, og.id, -1);
    await bereichVerschieben(u.db, u.dach, -1);
    expect((await bereiche()).map((x) => [x.name, x.reihenfolge])).toEqual([
      ["1. Obergeschoss", 0],
      ["Erdgeschoss", 1],
      ["Dach", 0],
    ]);
    await expect(bereichVerschieben(u.db, og.id, 2 as never)).rejects.toThrow("Die Richtung ist ungültig");
  });

  it("bereichKopieren: nächstes Obergeschoss direkt dahinter, mit Positionen und Zuschlägen; die Höhe gilt sofort", async () => {
    const { bereichKopieren, bereichZuschlag } = await b();
    const { bausteinEinfuegen, positionAendern } = await p();
    const { positionId } = await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    await positionAendern(u.db, positionId, { mengeZehntel: 60 });
    await bereichZuschlag(u.db, u.eg, VERSCHMUTZUNG, true);
    const kopie = await bereichKopieren(u.db, u.eg);
    expect((await bereiche()).map((x) => [x.id, x.name, x.ebene, x.zuschlaege])).toEqual([
      [u.eg, "Erdgeschoss", "eg", [VERSCHMUTZUNG]],
      [kopie.id, "1. Obergeschoss", "og1", [VERSCHMUTZUNG]],
      [u.dach, "Dach", null, []],
    ]);
    expect((await positionenVon(u)).map((x) => [x.bereich_id, x.menge_zehntel])).toEqual([
      [u.eg, 60],
      [kopie.id, 60],
    ]);
    // EG 48 € + 15 % = 55,20 €; 1. OG 48 € + 20 % + 15 % = 64,80 €
    expect(await endpreise(u)).toEqual({ fenster: 5520 + 6480 });
    const zweite = await bereichKopieren(u.db, kopie.id);
    expect((await bereiche()).find((x) => x.id === zweite.id)).toMatchObject({ name: "2. Obergeschoss", ebene: "og2", reihenfolge: 2 });
  });

  it("bereichKopieren: EG bei vorhandenem 1. und 2. OG → 3. OG nach dem 2. OG; Geschosse anderer Leistungen zählen nicht", async () => {
    const { bereichAnlegen, bereichKopieren } = await b();
    const { bausteinEinfuegen } = await p();
    const og1 = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "1. Obergeschoss" });
    const og2 = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "2. Obergeschoss" });
    const garage = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "Garage" });
    // Ein 3. OG bei Solar belegt die Ebene für Fenster nicht
    await bereichAnlegen(u.db, u.angebotId, { leistungId: u.solar, name: "3. Obergeschoss" });
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    const kopie = await bereichKopieren(u.db, u.eg);
    expect((await bereiche()).filter((x) => x.art !== "dach").map((x) => [x.id, x.name, x.ebene, x.reihenfolge])).toEqual([
      [u.eg, "Erdgeschoss", "eg", 0],
      [og1.id, "1. Obergeschoss", "og1", 1],
      [og2.id, "2. Obergeschoss", "og2", 2],
      [kopie.id, "3. Obergeschoss", "og3", 3],
      [garage.id, "Garage", null, 4],
      [expect.any(String), "3. Obergeschoss", "og3", 1],
    ]);
  });

  it("bereichKopieren: „Terrasse“ → „Terrasse (Kopie)“ direkt dahinter mit Positionen, Maßen, Zuschlägen; ein umbenanntes Geschoss auch", async () => {
    const { bereichAnlegen, bereichKopieren, bereichZuschlag } = await b();
    const { bausteinEinfuegen, positionAendern, positionZuschlag } = await p();
    await leistungOhneBereich(u, u.stein);
    const terrasse = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.stein, name: "Terrasse" });
    const hof = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.stein, name: "Hof" });
    await u.sql`insert into innen.zuschlag (leistung_id, gruppe, name, art, wert) values (${u.stein}, 'erschwernis', 'Treppe', 'prozent', 1000)`;
    const { positionId } = await bausteinEinfuegen(u.db, u.angebotId, terrasse.id, { leistung: "stein", art: "flaeche" });
    await positionAendern(u.db, positionId, { mengeZehntel: 560, mass: "10 × 5 + 3 × 2 m" });
    await positionZuschlag(u.db, positionId, { gruppe: "erschwernis", name: "Treppe" }, true);
    await bereichZuschlag(u.db, terrasse.id, { gruppe: "erschwernis", name: "Treppe" }, true);
    const kopie = await bereichKopieren(u.db, terrasse.id);
    const steinBereiche =
      await u.sql`select id, art, name, ebene, zuschlaege, reihenfolge from innen.angebot_bereich where leistung_id = ${u.stein} order by reihenfolge`;
    expect(steinBereiche.map((x) => [x.id, x.art, x.name, x.reihenfolge])).toEqual([
      [terrasse.id, "aussen", "Terrasse", 0],
      [kopie.id, "aussen", "Terrasse (Kopie)", 1],
      [hof.id, "aussen", "Hof", 2],
    ]);
    expect(steinBereiche[1]?.zuschlaege).toEqual([{ gruppe: "erschwernis", name: "Treppe" }]);
    const kopiert = await u.sql`select menge_zehntel, mass, zuschlaege from innen.angebot_position where bereich_id = ${kopie.id}`;
    expect(kopiert).toEqual([{ menge_zehntel: 560, mass: "10 × 5 + 3 × 2 m", zuschlaege: [] }]);
    // Ein Geschoss mit eigenem Namen bleibt auf seiner Ebene
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    await (await b()).bereichAendern(u.db, u.eg, { name: "Haupthaus" });
    const haupthaus = await bereichKopieren(u.db, u.eg);
    expect((await bereiche()).find((x) => x.id === haupthaus.id)).toMatchObject({ art: "geschoss", name: "Haupthaus (Kopie)", ebene: "eg", reihenfolge: 1 });
  });

  it("bereichKopieren: leer → Fehler; ohne freies Geschoss darüber wird es eine Kopie", async () => {
    const { bereichAnlegen, bereichKopieren } = await b();
    await expect(bereichKopieren(u.db, u.eg)).rejects.toThrow("Ein leerer Bereich lässt sich nicht kopieren");
    const dg = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "Dachgeschoss" });
    await (await p()).bausteinEinfuegen(u.db, u.angebotId, dg.id, { leistung: "fenster", art: "normal" });
    const kopie = await bereichKopieren(u.db, dg.id);
    expect((await bereiche()).find((x) => x.id === kopie.id)).toMatchObject({ name: "Dachgeschoss (Kopie)", ebene: "dg", reihenfolge: 2 });
  });

  it("bereichEntfernen: nur leer", async () => {
    const { bereichEntfernen, bereichAnlegen } = await b();
    const leer = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "Wintergarten", art: "wintergarten", ebene: null });
    await (await p()).bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    await expect(bereichEntfernen(u.db, u.eg)).rejects.toThrow("Nur ein leerer Bereich lässt sich entfernen");
    await bereichEntfernen(u.db, leer.id);
    expect((await bereiche()).map((x) => x.name)).toEqual(["Erdgeschoss", "Dach"]);
    expect(await endpreise(u)).toEqual({ fenster: 800 });
  });

  it("bereichZuschlag: je Gruppe einer, ausschalten, unbekannter Zuschlag abgelehnt", async () => {
    const { bereichZuschlag } = await b();
    await (await p()).bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    await u.sql`insert into innen.zuschlag (leistung_id, gruppe, name, art, wert) values (${u.fenster}, 'verschmutzung', 'Sehr stark', 'prozent', 3000)`;
    await bereichZuschlag(u.db, u.eg, VERSCHMUTZUNG, true);
    await bereichZuschlag(u.db, u.eg, { gruppe: "verschmutzung", name: "Sehr stark" }, true);
    expect((await bereiche())[0]?.zuschlaege).toEqual([{ gruppe: "verschmutzung", name: "Sehr stark" }]);
    expect(await endpreise(u)).toEqual({ fenster: 1040 });
    await bereichZuschlag(u.db, u.eg, { gruppe: "verschmutzung", name: "Sehr stark" }, false);
    expect((await bereiche())[0]?.zuschlaege).toEqual([]);
    expect(await endpreise(u)).toEqual({ fenster: 800 });
    await expect(bereichZuschlag(u.db, u.eg, { gruppe: "erschwernis", name: "Gibt es nicht" }, true)).rejects.toThrow(
      "„Gibt es nicht“ gibt es bei Fensterreinigung nicht",
    );
    // Geprüft wird die Leistung des Bereichs: Solar kennt „Starke Verschmutzung“ nicht, auch wenn Fenster sie kennt
    await expect(bereichZuschlag(u.db, u.dach, VERSCHMUTZUNG, true)).rejects.toThrow("„Starke Verschmutzung“ gibt es bei Solarreinigung nicht");
    expect((await bereiche()).find((x) => x.id === u.dach)?.zuschlaege).toEqual([]);
    await expect(bereichZuschlag(u.db, u.eg, { gruppe: "hoehe", name: "Höhe" } as never, true)).rejects.toThrow("Die Gruppe des Zuschlags ist ungültig");
  });
  it("bereichZuschlag an den Bereich: an dessen Positionen gilt er wieder (aus fällt weg), derselbe Zuschlag an der Position fällt weg", async () => {
    const { bereichZuschlag } = await b();
    const pos = await p();
    const eins = await pos.bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    const zwei = await pos.bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "tuer" });
    await bereichZuschlag(u.db, u.eg, VERSCHMUTZUNG, true);
    await pos.positionAus(u.db, eins.positionId, "verschmutzung", true);
    await pos.positionAus(u.db, eins.positionId, "hoehe", true);
    await bereichZuschlag(u.db, u.eg, VERSCHMUTZUNG, false);
    await pos.positionZuschlag(u.db, zwei.positionId, VERSCHMUTZUNG, true);
    await bereichZuschlag(u.db, u.eg, VERSCHMUTZUNG, true);
    const [a, c] = await positionenVon(u);
    expect([a?.aus, a?.zuschlaege, c?.aus, c?.zuschlaege]).toEqual([["hoehe"], [], [], []]);
    // 8 € + 12 €, beide mit 15 %
    expect(await endpreise(u)).toEqual({ fenster: 920 + 1380 });
  });
});
