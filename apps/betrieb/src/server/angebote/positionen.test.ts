import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HabenClient } from "../haben/client.ts";
import { setHabenClientForTests } from "../haben/client.ts";
import { HabenApiError } from "../haben/fehler.ts";
import { ANFRAGE, endpreise, leistungOhneBereich, positionenVon, rechnerTestumgebung } from "./rechner-testumgebung.ts";

const VERSCHMUTZUNG = { gruppe: "verschmutzung" as const, name: "Starke Verschmutzung" };

describe.skipIf(!process.env.TEST_DATABASE_URL)("Positionen", () => {
  const u = rechnerTestumgebung();
  // Solar steht auf dem Dach (Höhe +30 %): ein Modul 5 € kostet dort 6,50 €
  const p = () => import("./positionen.ts");
  const b = () => import("./bereiche.ts");
  const geaendertAm = async () => (await u.sql`select geaendert_am from innen.angebot where id = ${u.angebotId}`)[0]?.geaendert_am as Date;

  it("bausteinEinfuegen: neue Position mit Menge 1, dieselbe Art erhöht um 1; Kalkulation und geaendert_am", async () => {
    const vorher = await geaendertAm();
    const { positionId } = await (await p()).bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    const zweite = await (await p()).bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    expect(zweite.positionId).toBe(positionId);
    const pos = await positionenVon(u);
    expect(pos).toHaveLength(1);
    expect(pos[0]).toMatchObject({ leistung: "fenster", art: "normal", menge_zehntel: 20 });
    expect(await endpreise(u)).toEqual({ fenster: 1600 });
    const [k] = await u.sql`select eingabe, regeln, ergebnis from innen.kalkulation where leistung_id = ${u.fenster}`;
    expect(k?.eingabe).toBeNull();
    expect(k?.regeln.hoehen).toMatchObject({ og1: 2000 });
    expect(k?.ergebnis.umfangText).toBe("2 × Fenster normal");
    expect((await geaendertAm()).getTime()).toBeGreaterThan(vorher.getTime());
    await expect((await p()).bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "gibtsnicht" })).rejects.toThrow("Die Art");
  });

  it("bausteinEinfuegen bei einer Pauschale: ein zweiter Klick lässt die Menge bei einer Pauschale", async () => {
    await u.sql`update innen.leistung_typ set einheit = 'pauschale' where schluessel = 'modul'`;
    try {
      const { bausteinEinfuegen } = await p();
      const a = await bausteinEinfuegen(u.db, u.angebotId, u.dach, { leistung: "solar", art: "modul" });
      const c = await bausteinEinfuegen(u.db, u.angebotId, u.dach, { leistung: "solar", art: "modul" });
      expect(c.positionId).toBe(a.positionId);
      const pos = await positionenVon(u);
      expect(pos.map((x) => [x.leistung, x.menge_zehntel])).toEqual([["solar", 10]]);
    } finally {
      await u.sql`update innen.leistung_typ set einheit = 'stueck' where schluessel = 'modul'`;
    }
  });

  it("Review Focus 4: zwei gleichzeitige Klicks auf denselben Baustein ergeben eine Position mit Menge 2", async () => {
    const { bausteinEinfuegen, positionAendern } = await p();
    const [a, c] = await Promise.all([
      bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "tuer" }),
      bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "tuer" }),
    ]);
    expect(a.positionId).toBe(c.positionId);
    let pos = await positionenVon(u);
    expect(pos).toHaveLength(1);
    expect(pos[0]?.menge_zehntel).toBe(20);
    // Klick während einer laufenden Mengenänderung: beide wirken, keine doppelte Position
    await Promise.all([
      positionAendern(u.db, a.positionId, { mengeZehntel: 50 }),
      bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "tuer" }),
    ]);
    pos = await positionenVon(u);
    expect(pos).toHaveLength(1);
    expect([50, 60]).toContain(pos[0]?.menge_zehntel);
    expect(await endpreise(u)).toEqual({ fenster: (pos[0]?.menge_zehntel / 10) * 1200 });
  });

  it("positionAendern: Menge, Art, Einzelpreis von Hand und Höhe von Hand; Höhe von Hand im EG zählt 20 %", async () => {
    const { bausteinEinfuegen, positionAendern } = await p();
    const { positionId } = await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    await positionAendern(u.db, positionId, { mengeZehntel: 60 });
    expect(await endpreise(u)).toEqual({ fenster: 4800 });
    await positionAendern(u.db, positionId, { art: "tuer" });
    expect(await endpreise(u)).toEqual({ fenster: 7200 });
    await positionAendern(u.db, positionId, { handPreisCent: 1000 });
    expect(await endpreise(u)).toEqual({ fenster: 6000 });
    await positionAendern(u.db, positionId, { hoeheHand: true });
    expect(await endpreise(u)).toEqual({ fenster: 7200 });
    await positionAendern(u.db, positionId, { handPreisCent: null, hoeheHand: false });
    expect(await endpreise(u)).toEqual({ fenster: 7200 });
    expect((await positionenVon(u))[0]).toMatchObject({ hand_preis_cent: null, hoehe_hand: false });
    await expect(positionAendern(u.db, positionId, { mengeZehntel: 99_991 })).rejects.toThrow("zu groß");
    await expect(positionAendern(u.db, positionId, { mengeZehntel: 1.5 })).rejects.toThrow("ganze Zahl");
    await expect(positionAendern(u.db, positionId, { handPreisCent: 10_000_001 })).rejects.toThrow("zu hoch");
    await expect(positionAendern(u.db, positionId, { art: "gibtsnicht" })).rejects.toThrow("Die Art");
    await expect(positionAendern(u.db, crypto.randomUUID(), { mengeZehntel: 10 })).rejects.toThrow("Die Position gibt es nicht");
  });

  it("positionAendern: Menge mit Maß speichern und mit +1 ohne Maß: Maß null; das Maß muss zur Menge passen", async () => {
    const { bausteinEinfuegen, positionAendern } = await p();
    const mass = async () => (await positionenVon(u))[0]?.mass;
    const { positionId } = await bausteinEinfuegen(u.db, u.angebotId, u.dach, { leistung: "solar", art: "modul" });
    await positionAendern(u.db, positionId, { mengeZehntel: 240, mass: "4 x 6" });
    expect(await mass()).toBe("4 × 6");
    expect(await endpreise(u)).toEqual({ solar: 24 * 650 });
    // + an der Menge: nur die Menge kommt, das Maß fällt weg
    await positionAendern(u.db, positionId, { mengeZehntel: 250 });
    expect(await mass()).toBeNull();
    // Klick auf den Baustein erhöht die Menge ebenso ohne Maß
    await positionAendern(u.db, positionId, { mengeZehntel: 240, mass: "4 × 6" });
    await bausteinEinfuegen(u.db, u.angebotId, u.dach, { leistung: "solar", art: "modul" });
    expect((await positionenVon(u))[0]).toMatchObject({ menge_zehntel: 250, mass: null });
    // Eine einzelne Zahl ist kein Maß
    await positionAendern(u.db, positionId, { mengeZehntel: 125, mass: "12,5" });
    expect(await mass()).toBeNull();
    await expect(positionAendern(u.db, positionId, { mengeZehntel: 250, mass: "4 × 6" })).rejects.toThrow("Das Maß passt nicht zur Menge");
    await expect(positionAendern(u.db, positionId, { mass: "4 × 6" })).rejects.toThrow("Zum Maß gehört die Menge");
    await expect(positionAendern(u.db, positionId, { mengeZehntel: 240, mass: "4 × abc" })).rejects.toThrow("Das Maß ist ungültig");
    // m²: das Maß endet auf „ m“
    const { bereichAnlegen } = await b();
    await leistungOhneBereich(u, u.stein);
    const hof = await bereichAnlegen(u.db, u.angebotId, { leistungId: u.stein, name: "Hof" });
    const stein = await bausteinEinfuegen(u.db, u.angebotId, hof.id, { leistung: "stein", art: "flaeche" });
    await positionAendern(u.db, stein.positionId, { mengeZehntel: 560, mass: "10x5 + 3*2" });
    expect((await u.sql`select mass from innen.angebot_position where id = ${stein.positionId}`)[0]?.mass).toBe("10 × 5 + 3 × 2 m");
    await positionAendern(u.db, stein.positionId, { mengeZehntel: 560, mass: "10 × 5 + 3 × 2 m" });
    expect((await u.sql`select mass from innen.angebot_position where id = ${stein.positionId}`)[0]?.mass).toBe("10 × 5 + 3 × 2 m");
  });

  it("positionAendern: eine andere Art löscht das Maß; dieselbe Art oder Art mit neuer Menge und Maß nicht", async () => {
    const { bausteinEinfuegen, positionAendern } = await p();
    const { positionId } = await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    const mass = async () => (await u.sql`select mass from innen.angebot_position where id = ${positionId}`)[0]?.mass;
    await u.sql`update innen.angebot_position set menge_zehntel = 60, mass = '2 × 3' where id = ${positionId}`;
    await positionAendern(u.db, positionId, { art: "normal" });
    expect(await mass()).toBe("2 × 3");
    await positionAendern(u.db, positionId, { art: "tuer" });
    expect(await mass()).toBeNull();
    expect((await positionenVon(u))[0]).toMatchObject({ art: "tuer", menge_zehntel: 60 });
  });

  it("Review Focus 5: Solar-Baustein in Fenster-Bereich → Fehler „Dieser Baustein gehört zu Solarreinigung.“", async () => {
    const { bausteinEinfuegen } = await p();
    await expect(bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "solar", art: "modul" })).rejects.toThrow("Dieser Baustein gehört zu Solarreinigung.");
    expect(await positionenVon(u)).toEqual([]);
    expect(await endpreise(u)).toEqual({});
  });

  it("positionVerschieben: ein Teil wandert ins 1. OG und bekommt dessen Höhe; ganze Position vor eine andere; aus wird geleert", async () => {
    const { bausteinEinfuegen, positionAendern, positionVerschieben, positionAus } = await p();
    const og = (await (await b()).bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "1. Obergeschoss" })).id;
    const { positionId } = await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    await positionAendern(u.db, positionId, { mengeZehntel: 60 });
    await positionAus(u.db, positionId, "hoehe", true);
    const teil = await positionVerschieben(u.db, positionId, { bereichId: og, mengeZehntel: 20 });
    expect(teil.id).not.toBe(positionId);
    let pos = await positionenVon(u);
    expect(pos.map((x) => [x.bereich_id, x.menge_zehntel])).toEqual([
      [u.eg, 40],
      [og, 20],
    ]);
    expect(pos[1]?.aus).toEqual([]);
    // EG 4 × 8 € + 1. OG 2 × 8 € + 20 %
    expect(await endpreise(u)).toEqual({ fenster: 3200 + 1600 + 320 });
    const [k] = await u.sql`select ergebnis from innen.kalkulation where leistung_id = ${u.fenster}`;
    expect(k?.ergebnis.umfangText).toBe("EG: 4 × Fenster normal · 1. OG: 2 × Fenster normal");
    // Ganz verschieben vor die Position im 1. OG
    await positionVerschieben(u.db, positionId, { bereichId: og, vorPositionId: teil.id });
    pos = await positionenVon(u);
    expect(pos.map((x) => x.id)).toEqual([positionId, teil.id]);
    expect(pos.every((x) => x.bereich_id === og)).toBe(true);
    expect(await endpreise(u)).toEqual({ fenster: 4800 + 960 });
    await expect(positionVerschieben(u.db, positionId, { bereichId: crypto.randomUUID() })).rejects.toThrow("Den Bereich gibt es nicht");
    await expect(positionVerschieben(u.db, positionId, { bereichId: u.dach })).rejects.toThrow("Diese Position gehört zu Fensterreinigung.");
    // Ganz verschieben behält das Maß, ein Teil verschieben löscht es an beiden Teilen
    await positionAendern(u.db, positionId, { mengeZehntel: 60, mass: "2 × 3" });
    await positionVerschieben(u.db, positionId, { bereichId: u.eg });
    expect((await positionenVon(u)).find((x) => x.id === positionId)?.mass).toBe("2 × 3");
    const rest = await positionVerschieben(u.db, positionId, { bereichId: og, mengeZehntel: 20 });
    pos = await positionenVon(u);
    expect([positionId, rest.id].map((id) => [pos.find((x) => x.id === id)?.menge_zehntel, pos.find((x) => x.id === id)?.mass])).toEqual([
      [40, null],
      [20, null],
    ]);
  });

  it("positionKopieren und positionEntfernen; ohne Position bleibt die Leistung leer stehen (Endpreis 0, zählt nicht), bis sie entfernt wird", async () => {
    const { bausteinEinfuegen, positionKopieren, positionEntfernen } = await p();
    const { positionId } = await bausteinEinfuegen(u.db, u.angebotId, u.dach, { leistung: "solar", art: "modul" });
    const kopie = await positionKopieren(u.db, positionId);
    expect((await positionenVon(u)).map((x) => x.id)).toEqual([positionId, kopie.id]);
    expect(await endpreise(u)).toEqual({ solar: 1300 });
    await positionEntfernen(u.db, positionId);
    expect(await endpreise(u)).toEqual({ solar: 650 });
    await positionEntfernen(u.db, kopie.id);
    expect(await endpreise(u)).toEqual({});
    const stand = await import("./stand.ts").then((s) => s.angebotStand(u.db, ANFRAGE));
    expect(stand?.kalkulationen.find((k) => k.leistungSchluessel === "solar")).toMatchObject({ leer: true, endpreisCent: 0, titel: "Solarreinigung" });
    expect(stand?.summeBruttoCent).toBe(0);
  });

  it("Menge 1 → 0 → 1 behält den Festpreis von Hand; eine Leistung nur mit Menge 0 zählt nicht zur Summe", async () => {
    const { bausteinEinfuegen, positionAendern } = await p();
    const { festpreisSetzen } = await import("./neuberechnung.ts");
    const { angebotStand } = await import("./stand.ts");
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    const s = await bausteinEinfuegen(u.db, u.angebotId, u.dach, { leistung: "solar", art: "modul" });
    await festpreisSetzen(u.db, u.angebotId, u.solar, 700);
    await positionAendern(u.db, s.positionId, { mengeZehntel: 0 });
    let stand = await angebotStand(u.db, ANFRAGE);
    const solar = () => stand?.kalkulationen.find((k) => k.leistungSchluessel === "solar");
    expect(solar()).toMatchObject({ leer: true, ueberschriebenCent: 700, endpreisCent: 0 });
    expect(stand?.kalkulationen.find((k) => k.leistungSchluessel === "fenster")?.leer).toBe(false);
    expect(stand?.summeBruttoCent).toBe(800);
    expect(stand?.ust).toEqual([{ steuersatz: 1900, bruttoCent: 800, ustCent: 128 }]);
    await positionAendern(u.db, s.positionId, { mengeZehntel: 10 });
    stand = await angebotStand(u.db, ANFRAGE);
    expect(solar()).toMatchObject({ leer: false, ueberschriebenCent: 700, wirksamCent: 700, endpreisCent: 650, ueberschriebenVeraltet: false });
    expect(stand?.summeBruttoCent).toBe(1500);
  });

  it("Review Focus 1: Verschmutzung am EG wirkt auf Fenster, Solar ohne diesen Zuschlag bleibt leer, kein Fehler", async () => {
    const { bausteinEinfuegen, positionZuschlag, positionAus } = await p();
    const fenster = await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    const solar = await bausteinEinfuegen(u.db, u.angebotId, u.dach, { leistung: "solar", art: "modul" });
    await (await b()).bereichZuschlag(u.db, u.eg, VERSCHMUTZUNG, true);
    expect(await endpreise(u)).toEqual({ fenster: 800 + 120, solar: 650 });
    const stand = await (await import("./stand.ts")).angebotStand(u.db, ANFRAGE);
    const solarKalk = stand?.kalkulationen.find((k) => k.leistungSchluessel === "solar");
    // Das Dach (Solar) kann ihn nicht bekommen (bereichZuschlag prüft die Leistung des Bereichs): die Zelle bleibt leer
    await expect((await b()).bereichZuschlag(u.db, u.dach, VERSCHMUTZUNG, true)).rejects.toThrow("gibt es bei Solarreinigung nicht");
    expect(solarKalk?.positionen[0]?.zellen.verschmutzung.zustand).toBe("leer");
    expect(stand?.kalkulationen.find((k) => k.leistungSchluessel === "fenster")?.positionen[0]?.zellen.verschmutzung).toMatchObject({
      zustand: "bereich",
      prozent: 1500,
    });
    await expect(positionZuschlag(u.db, solar.positionId, VERSCHMUTZUNG, true)).rejects.toThrow("„Starke Verschmutzung“ gibt es bei Solarreinigung nicht");
    // An der Fenster-Position abschalten, wieder an
    await positionAus(u.db, fenster.positionId, "verschmutzung", true);
    expect(await endpreise(u)).toEqual({ fenster: 800, solar: 650 });
    await positionAus(u.db, fenster.positionId, "verschmutzung", false);
    expect(await endpreise(u)).toEqual({ fenster: 920, solar: 650 });
    // Positionszuschlag ersetzt den der Gruppe; je Gruppe nur einer
    await u.sql`insert into innen.zuschlag (leistung_id, gruppe, name, art, wert) values (${u.fenster}, 'verschmutzung', 'Sehr stark', 'prozent', 3000)`;
    await positionZuschlag(u.db, fenster.positionId, { gruppe: "verschmutzung", name: "Sehr stark" }, true);
    await positionZuschlag(u.db, fenster.positionId, VERSCHMUTZUNG, true);
    expect((await positionenVon(u)).find((x) => x.id === fenster.positionId)?.zuschlaege).toEqual([VERSCHMUTZUNG]);
    await positionZuschlag(u.db, fenster.positionId, VERSCHMUTZUNG, false);
    expect((await positionenVon(u)).find((x) => x.id === fenster.positionId)?.zuschlaege).toEqual([]);
    await expect(positionZuschlag(u.db, fenster.positionId, { gruppe: "verschmutzung", name: "x".repeat(121) }, true)).rejects.toThrow("zu lang");
  });

  it("Review Focus 3: gelöschter Zuschlag bleibt bedienbar mit Hinweis und wird beim nächsten Speichern entfernt", async () => {
    const { bausteinEinfuegen, positionZuschlag } = await p();
    const fenster = await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    await positionZuschlag(u.db, fenster.positionId, VERSCHMUTZUNG, true);
    expect(await endpreise(u)).toEqual({ fenster: 920 });
    await u.sql`delete from innen.zuschlag`;
    const { angebotStand } = await import("./stand.ts");
    const stand = await angebotStand(u.db, ANFRAGE);
    expect(stand?.hinweise).toEqual([
      { positionId: fenster.positionId, text: "Den Zuschlag „Starke Verschmutzung“ gibt es nicht mehr. Er wird beim nächsten Speichern entfernt." },
    ]);
    expect(stand?.kalkulationen[0]).toMatchObject({ endpreisCent: 920, regelnGeaendert: true });
    // Eine andere Änderung speichert und bereinigt
    await bausteinEinfuegen(u.db, u.angebotId, u.dach, { leistung: "solar", art: "modul" });
    expect((await positionenVon(u)).find((x) => x.id === fenster.positionId)?.zuschlaege).toEqual([]);
    expect(await endpreise(u)).toEqual({ fenster: 800, solar: 650 });
    expect((await angebotStand(u.db, ANFRAGE))?.hinweise).toEqual([]);
  });

  it("Review Focus 3: abgeschalteter Typ – Hinweis, beim nächsten Speichern wird die Position entfernt", async () => {
    const { bausteinEinfuegen } = await p();
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "tuer" });
    await u.sql`update innen.leistung_typ set aktiv = false where schluessel = 'tuer'`;
    const { angebotStand } = await import("./stand.ts");
    expect((await angebotStand(u.db, ANFRAGE))?.hinweise[0]?.text).toBe(
      "Die Art „Balkon- oder Terrassentür“ gibt es nicht mehr. Die Position wird beim nächsten Speichern entfernt.",
    );
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    expect((await positionenVon(u)).map((x) => x.art)).toEqual(["normal"]);
    expect(await endpreise(u)).toEqual({ fenster: 800 });
  });

  it("festgeschrieben: alle Änderungen an Bereichen und Positionen werden abgelehnt", async () => {
    const pp = await p();
    const bb = await b();
    const { positionId } = await pp.bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    const { festpreisSetzen, angebotNeuRechnen } = await import("./neuberechnung.ts");
    await u.sql`update innen.angebot set status = 'festgeschrieben' where id = ${u.angebotId}`;
    const versuche = [
      () => bb.bereichAnlegen(u.db, u.angebotId, { leistungId: u.fenster, name: "1. OG" }),
      () => bb.bereichAendern(u.db, u.eg, { name: "Haupthaus" }),
      () => bb.bereichVerschieben(u.db, u.eg, 1),
      () => bb.bereichKopieren(u.db, u.eg),
      () => bb.bereichEntfernen(u.db, u.eg),
      () => bb.bereichZuschlag(u.db, u.eg, VERSCHMUTZUNG, true),
      () => pp.bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" }),
      () => pp.positionAendern(u.db, positionId, { mengeZehntel: 30 }),
      () => pp.positionVerschieben(u.db, positionId, { bereichId: u.eg }),
      () => pp.positionKopieren(u.db, positionId),
      () => pp.positionEntfernen(u.db, positionId),
      () => pp.positionZuschlag(u.db, positionId, VERSCHMUTZUNG, true),
      () => pp.positionAus(u.db, positionId, "hoehe", true),
      () => festpreisSetzen(u.db, u.angebotId, u.fenster, 5000),
      () => angebotNeuRechnen(u.db, u.angebotId),
    ];
    for (const v of versuche) await expect(v()).rejects.toThrow("festgeschrieben");
    expect(await positionenVon(u)).toHaveLength(1);
    expect(await endpreise(u)).toEqual({ fenster: 800 });
  });

  it("Summe angebotStand = Festpreise (von Hand, falls gesetzt) + Zusatzzeilen + Anfahrt; Höhen im Schnappschuss", async () => {
    const { bausteinEinfuegen, positionAendern } = await p();
    const { festpreisSetzen, angebotNeuRechnen } = await import("./neuberechnung.ts");
    const k = await import("./kalkulation.ts");
    const f = await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    await positionAendern(u.db, f.positionId, { mengeZehntel: 100 });
    const s = await bausteinEinfuegen(u.db, u.angebotId, u.dach, { leistung: "solar", art: "modul" });
    await positionAendern(u.db, s.positionId, { mengeZehntel: 180 });
    await festpreisSetzen(u.db, u.angebotId, u.solar, 8000);
    await k.zeileSpeichern(u.db, u.angebotId, {
      art: "zusatz",
      bezeichnung: "Material",
      mengeZehntel: 20,
      einheit: "Std.",
      preisCent: 3000,
      steuersatz: 1900,
      arbeitskosten: true,
    });
    await k.zeileSpeichern(u.db, u.angebotId, {
      art: "optional",
      bezeichnung: "Wunsch",
      mengeZehntel: 10,
      einheit: "Psch.",
      preisCent: 9999,
      steuersatz: 1900,
      arbeitskosten: true,
    });
    await k.angebotKmSetzen(u.db, u.angebotId, 25);
    const { angebotStand } = await import("./stand.ts");
    let stand = await angebotStand(u.db, ANFRAGE);
    expect(stand?.kalkulationen.map((x) => [x.leistungSchluessel, x.endpreisCent, x.wirksamCent])).toEqual([
      ["fenster", 8000, 8000],
      ["solar", 11700, 8000],
    ]);
    expect(stand?.summeBruttoCent).toBe(8000 + 8000 + 6000 + 1500);
    expect(stand?.bereiche.map((x) => x.name)).toEqual(["Erdgeschoss", "Dach"]);
    expect(stand?.positionen).toHaveLength(2);
    expect(stand?.kalkulationen[0]?.umfangText).toBe("10 × Fenster normal");
    expect(stand?.bausteine[0]?.gruppe).toBe("Favoriten");
    expect(stand?.kalkulationen.every((x) => !x.regelnGeaendert)).toBe(true);
    // Höhe ändern: Hinweis „Neu rechnen?“, Neu rechnen übernimmt; der Festpreis von Hand bleibt stehen
    await u.sql`update innen.hoehe set prozent = 2200 where schluessel = 'og1'`;
    stand = await angebotStand(u.db, ANFRAGE);
    expect(stand?.kalkulationen.every((x) => x.regelnGeaendert)).toBe(true);
    await angebotNeuRechnen(u.db, u.angebotId);
    stand = await angebotStand(u.db, ANFRAGE);
    expect(stand?.kalkulationen.every((x) => !x.regelnGeaendert)).toBe(true);
    expect(stand?.kalkulationen[1]).toMatchObject({ wirksamCent: 8000, ueberschriebenVeraltet: false });
    await festpreisSetzen(u.db, u.angebotId, u.solar, null);
    expect((await angebotStand(u.db, ANFRAGE))?.summeBruttoCent).toBe(8000 + 11700 + 6000 + 1500);
    await expect(festpreisSetzen(u.db, u.angebotId, u.stein, 100)).rejects.toThrow("keine Position");
  });

  describe("Unterleistung: erste Menge wie die Hauptleistung", () => {
    // leistungAnlegen legt einen Haben-Artikel an: nie im echten Haben, hier scheitert es (die Leistung entsteht trotzdem)
    beforeEach(() => {
      const weg = async () => Promise.reject(new HabenApiError(0, "nicht_erreichbar", "Haben ist in diesem Test nicht da"));
      setHabenClientForTests({ artikel: { liste: weg, lesen: weg, anlegen: weg } } as unknown as HabenClient);
    });
    afterEach(() => setHabenClientForTests(null));

    /** Unterleistung von Stein mit genau einer aktiven Art in `einheit`; liefert ID, Schlüssel und Art */
    const unterleistung = async (name: string, einheit: "m2" | "stueck" | "pauschale") => {
      let [da] = await u.sql`select id, schluessel from innen.leistung where name = ${name}`;
      if (!da) {
        const { leistungAnlegen } = await import("../einstellungen/leistungen.ts");
        await leistungAnlegen(u.db, { name, startArt: "aussen", hauptLeistungId: u.stein });
        [da] = await u.sql`select id, schluessel from innen.leistung where name = ${name}`;
      }
      await u.sql`delete from innen.leistung_typ where leistung_id = ${da?.id} and schluessel = 'zweite'`;
      await u.sql`update innen.leistung_typ set einheit = ${einheit} where leistung_id = ${da?.id}`;
      const [t] = await u.sql`select schluessel from innen.leistung_typ where leistung_id = ${da?.id}`;
      return { id: da?.id as string, schluessel: da?.schluessel as string, art: t?.schluessel as string };
    };
    /** Stein ins Angebot, mit `zehntel` m² Fläche (0 = ohne Position) */
    const steinMit = async (zehntel: number) => {
      const { leistungHinzufuegen } = await import("./eintraege.ts");
      const { bereichId } = await leistungHinzufuegen(u.db, u.angebotId, u.stein);
      if (zehntel === 0) return;
      const { bausteinEinfuegen, positionAendern } = await p();
      const { positionId } = await bausteinEinfuegen(u.db, u.angebotId, bereichId, { leistung: "stein", art: "flaeche" });
      await positionAendern(u.db, positionId, { mengeZehntel: zehntel });
    };
    /** Unterleistung ins Angebot und ihre Kachel antippen; liefert die Menge der neuen Position */
    const antippen = async (unter: { id: string; schluessel: string; art: string }, art = unter.art) => {
      const { leistungHinzufuegen } = await import("./eintraege.ts");
      const [b] = await u.sql`select id from innen.angebot_bereich where angebot_id = ${u.angebotId} and leistung_id = ${unter.id}`;
      const bereichId = (b?.id as string | undefined) ?? (await leistungHinzufuegen(u.db, u.angebotId, unter.id)).bereichId;
      const { positionId } = await (await p()).bausteinEinfuegen(u.db, u.angebotId, bereichId, { leistung: unter.schluessel, art });
      const [pos] = await u.sql`select menge_zehntel from innen.angebot_position where id = ${positionId}`;
      return pos?.menge_zehntel as number;
    };

    it("Stein 40 m² → Fugen füllen (m²) beginnt mit 40 m²; eine weitere Art der Unterleistung beginnt wieder mit 1", async () => {
      await steinMit(400);
      const fugen = await unterleistung("Fugen füllen", "m2");
      expect(await antippen(fugen)).toBe(400);
      await u.sql`insert into innen.leistung_typ (leistung_id, schluessel, name, einheit, preis_cent, minuten_je_10_einheiten, reihenfolge)
        values (${fugen.id}, 'zweite', 'Zweite Art', 'm2', 100, 10, 9)`;
      expect(await antippen(fugen, "zweite")).toBe(10);
      expect(await endpreise(u)).toMatchObject({ stein: 12_000 });
    });

    it("Stein im Angebot ohne Menge → wie bisher 1", async () => {
      await steinMit(0);
      expect(await antippen(await unterleistung("Fugen füllen", "m2"))).toBe(10);
    });

    it("Stein nicht im Angebot → wie bisher 1", async () => {
      expect(await antippen(await unterleistung("Fugen füllen", "m2"))).toBe(10);
    });

    it("andere Einheit (Stück, Pauschale) als die Flächen der Hauptleistung → wie bisher 1", async () => {
      await steinMit(400);
      expect(await antippen(await unterleistung("Imprägnierung", "stueck"))).toBe(10);
      expect(await antippen(await unterleistung("Polymersand", "pauschale"))).toBe(10);
    });
  });
});
