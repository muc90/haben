import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bausteine } from "../../lib/rechner/bausteine.ts";
import { leistungenLaden as rechnerLeistungen } from "../angebote/regeln.ts";
import { rechnerTestumgebung } from "../angebote/rechner-testumgebung.ts";
import { type HabenArtikel, type HabenArtikelNeu, type HabenClient, setHabenClientForTests } from "../haben/client.ts";
import { HabenApiError } from "../haben/fehler.ts";
import { typAendern, typAnlegen, typLoeschen, typVerschieben } from "./arten.ts";
import { ARTIKEL_HINWEIS, artikelKuerzel, habenArtikelAnlegen, materialArtikel } from "./haben-artikel.ts";
import { leistungAendern, leistungAnlegen, leistungLoeschen, leistungVerschieben, leistungenLaden, schluesselAus } from "./leistungen.ts";

/**
 * Haben mit Artikeln im Speicher; `kaputt` lässt jedes Anlegen scheitern (nicht erreichbar oder Recht fehlt), „liste-rechte“ schon das
 * Auflisten (403 beim Lesen)
 */
function artikelHaben(vorhanden: HabenArtikel[] = []) {
  const f = { artikel: [...vorhanden], angelegt: [] as HabenArtikelNeu[], kaputt: null as null | "weg" | "rechte" | "liste-rechte" };
  const client = {
    pruefen: async () => ({ ok: true }),
    artikel: {
      liste: async () => {
        if (f.kaputt === "liste-rechte") throw new HabenApiError(403, "forbidden", "Recht fehlt");
        // Wie über das Netz: erst später antworten, damit gleichzeitige Aufrufe sich überholen könnten
        await new Promise((fertig) => setTimeout(fertig, 20));
        return [...f.artikel];
      },
      lesen: async (id: string) => f.artikel.find((a) => a.id === id) ?? null,
      anlegen: async (daten: HabenArtikelNeu) => {
        if (f.kaputt === "weg") throw new HabenApiError(0, "nicht_erreichbar", "Haben ist nicht erreichbar");
        if (f.kaputt === "rechte") throw new HabenApiError(403, "forbidden", "Recht fehlt");
        f.angelegt.push(daten);
        const neu = { id: `00000000-0000-4000-8000-${String(f.artikel.length + 1).padStart(12, "0")}`, ...daten };
        f.artikel.push(neu);
        return neu;
      },
    },
  } as unknown as HabenClient;
  setHabenClientForTests(client);
  return f;
}

const habenArtikel = (id: string, number: string): HabenArtikel => ({
  id,
  number,
  description: number,
  detail: "",
  unit: "Psch.",
  unitPrice: 0,
  taxRate: 1900,
  priceIncludesTax: true,
  arbeitskosten: false,
});

/** Leistungen und Arten selbst anlegen (Plan 2, Task 2). Die Umgebung legt vor jedem Test ein Angebot mit Fenster und Solar an. */
describe.skipIf(!process.env.TEST_DATABASE_URL)("Leistungen und Arten anlegen, ändern, ordnen, löschen", () => {
  const u = rechnerTestumgebung();
  beforeEach(() => {
    // Nie das echte Haben: jeder Test hat ein Haben im Speicher, das anlegen kann
    artikelHaben();
  });
  afterEach(async () => {
    setHabenClientForTests(null);
    await u.sql`update innen.planung set material_artikel_id = null`;
    // Selbst angelegte Leistungen wieder weg, damit jeder Test bei den fünf aus der Migration beginnt
    await u.sql`update innen.leistung set haupt_leistung_id = null`;
    await u.sql`delete from innen.leistung where schluessel not in ('fenster', 'wintergarten', 'solar', 'stein', 'dachrinne')`;
    await u.sql`delete from innen.leistung_typ where schluessel not in ('klein', 'normal', 'gross', 'tuer', 'schiebetuer', 'dach', 'gelaender', 'vordach', 'sonstiges', 'glas', 'modul', 'flaeche', 'rinne')`;
  });

  const zeile = async (schluessel: string) => (await u.sql`select * from innen.leistung where schluessel = ${schluessel}`)[0];
  const typen = async (leistungId: string) =>
    u.sql`select id, schluessel, name, einheit, preis_cent, material_cent, aktiv from innen.leistung_typ where leistung_id = ${leistungId} order by reihenfolge, name`;
  const reihenfolge = async () => (await u.sql`select schluessel from innen.leistung order by reihenfolge, name`).map((z) => z.schluessel as string);

  it("bildet den Schlüssel aus dem Namen: klein, Umlaute umgeschrieben, Nicht-Buchstaben zu „-“", () => {
    expect(schluesselAus("Fugen füllen")).toBe("fugen-fuellen");
    expect(schluesselAus("  Größe & Maß / Öl ")).toBe("groesse-mass-oel");
    expect(schluesselAus("Fassade 2")).toBe("fassade-2");
    expect(schluesselAus("!!!")).toBe("leistung");
  });

  it("„Fugen füllen“ anlegen ergibt fugen-fuellen mit einer Art (Name der Leistung, Stück, 0 €)", async () => {
    const neu = await leistungAnlegen(u.db, { name: "Fugen füllen", startArt: "aussen" });
    expect(neu.schluessel).toBe("fugen-fuellen");
    const l = await zeile("fugen-fuellen");
    expect(l).toMatchObject({ id: neu.id, name: "Fugen füllen", start_art: "aussen", haupt_leistung_id: null, aktiv: true, gruppen_name: "Reinigung" });
    expect(await typen(neu.id)).toMatchObject([
      { schluessel: "fugen-fuellen", name: "Fugen füllen", einheit: "stueck", preis_cent: 0, material_cent: 0, aktiv: true },
    ]);
    // Neue Leistungen stehen am Ende
    expect((await reihenfolge()).at(-1)).toBe("fugen-fuellen");
  });

  it("ein doppelter Name ergibt „-2“, ein leerer Name wird abgelehnt", async () => {
    await leistungAnlegen(u.db, { name: "Fugen füllen", startArt: "aussen" });
    expect((await leistungAnlegen(u.db, { name: "Fugen Füllen", startArt: "aussen" })).schluessel).toBe("fugen-fuellen-2");
    expect((await leistungAnlegen(u.db, { name: "Fugen füllen", startArt: "aussen" })).schluessel).toBe("fugen-fuellen-3");
    await expect(leistungAnlegen(u.db, { name: " ", startArt: "aussen" })).rejects.toThrow("Der Name braucht 1 bis 60 Zeichen");
    await expect(leistungAnlegen(u.db, { name: "X", startArt: "keller" as "aussen" })).rejects.toThrow("Der Startbereich ist ungültig");
  });

  it("Hauptleistung: nicht sie selbst, nur eine Ebene, Unterleistung steht direkt unter ihr", async () => {
    const fugen = await leistungAnlegen(u.db, { name: "Fugen füllen", startArt: "aussen", hauptLeistungId: u.stein });
    expect((await zeile("fugen-fuellen"))?.haupt_leistung_id).toBe(u.stein);
    // Unterleistungen stehen in der Reihenfolge direkt hinter ihrer Hauptleistung (für Bausteine und Angebot)
    const r = await reihenfolge();
    expect(r.indexOf("fugen-fuellen")).toBe(r.indexOf("stein") + 1);

    await expect(leistungAendern(u.db, "stein", { hauptLeistungId: u.stein })).rejects.toThrow("Eine Leistung kann nicht ihre eigene Hauptleistung sein.");
    // Zwei Ebenen: Unterleistung als Hauptleistung, oder eine Hauptleistung mit Unterleistungen unter eine andere
    await expect(leistungAnlegen(u.db, { name: "Imprägnieren", startArt: "aussen", hauptLeistungId: fugen.id })).rejects.toThrow(
      "„Fugen füllen“ ist selbst eine Unterleistung und kann keine Hauptleistung sein.",
    );
    await expect(leistungAendern(u.db, "stein", { hauptLeistungId: u.fenster })).rejects.toThrow(
      "„Steinreinigung“ hat Unterleistungen und kann deshalb keiner Hauptleistung zugeordnet werden.",
    );
    // Die Datenbank lehnt es ebenfalls ab
    await expect(u.sql`update innen.leistung set haupt_leistung_id = id where schluessel = 'stein'`).rejects.toThrow("leistung_nicht_eigene_hauptleistung");

    // Lösen geht
    await leistungAendern(u.db, "fugen-fuellen", { hauptLeistungId: null, name: "Fugen", gruppenName: "Grundreinigung" });
    expect(await zeile("fugen-fuellen")).toMatchObject({ haupt_leistung_id: null, name: "Fugen", gruppen_name: "Grundreinigung" });
    // Der Schlüssel bleibt nach dem Umbenennen fest
    expect(await zeile("fugen")).toBeUndefined();
  });

  it("ändert Startbereich, Mindestpreis, Rüstzeit, Erinnerung und aktiv; unbekannte Leistung wird abgelehnt", async () => {
    await leistungAendern(u.db, "solar", { startArt: "aussen", mindestpreisCent: 5000, ruestzeitMinuten: 15, erinnerungMonate: 12, aktiv: false });
    expect(await zeile("solar")).toMatchObject({ start_art: "aussen", mindestpreis_cent: 5000, ruestzeit_minuten: 15, erinnerung_monate: 12, aktiv: false });
    await expect(leistungAendern(u.db, "gibtsnicht", { name: "x" })).rejects.toThrow("Die Leistung gibt es nicht");
    await expect(leistungAendern(u.db, "solar", { gruppenName: "" })).rejects.toThrow("Der Name in der Gruppe braucht 1 bis 60 Zeichen");
  });

  it("Löschen einer Leistung in einem Angebot wird abgelehnt (Review Focus 3); ohne Angebot geht es", async () => {
    // Fenster steckt durch die Vorbelegung im Angebot (Kalkulation und Bereich)
    await expect(leistungLoeschen(u.db, "fenster")).rejects.toThrow("Diese Leistung steckt in einem Angebot. Du kannst sie ausblenden.");
    const neu = await leistungAnlegen(u.db, { name: "Fassade", startArt: "aussen" });
    // Nur ein Bereich (ohne Kalkulation) reicht auch
    await u.sql`insert into innen.angebot_bereich (angebot_id, leistung_id, art, name, reihenfolge) values (${u.angebotId}, ${neu.id}, 'aussen', 'Außenbereich', 1)`;
    await expect(leistungLoeschen(u.db, "fassade")).rejects.toThrow("Diese Leistung steckt in einem Angebot. Du kannst sie ausblenden.");
    await u.sql`delete from innen.angebot_bereich where leistung_id = ${neu.id}`;
    await u.sql`insert into innen.baustein_favorit (schluessel, reihenfolge) values ('fassade:fassade', 9)`;
    await leistungLoeschen(u.db, "fassade");
    expect(await zeile("fassade")).toBeUndefined();
    expect(await typen(neu.id)).toEqual([]);
    expect(await u.sql`select 1 from innen.baustein_favorit where schluessel = 'fassade:fassade'`).toHaveLength(0);
  });

  it("Löschen einer Hauptleistung mit Unterleistungen und einer Leistung für Kunden wird abgelehnt", async () => {
    const haupt = await leistungAnlegen(u.db, { name: "Fassade", startArt: "aussen" });
    await leistungAnlegen(u.db, { name: "Fassade imprägnieren", startArt: "aussen", hauptLeistungId: haupt.id });
    await expect(leistungLoeschen(u.db, "fassade")).rejects.toThrow(
      "„Fassade“ hat Unterleistungen. Ordne sie zuerst einer anderen Hauptleistung zu oder lösche sie.",
    );
    await expect(leistungLoeschen(u.db, "dachrinne")).rejects.toThrow("Diese Leistung können Kunden anfragen. Du kannst sie ausblenden.");
  });

  it("eine neue Hauptleistung macht betroffene Entwürfe geändert, festgeschriebene Angebote nicht", async () => {
    const geaendertAm = async () => (await u.sql`select geaendert_am from innen.angebot where id = ${u.angebotId}`)[0]?.geaendert_am as Date;
    const alt = new Date("2020-01-01T00:00:00Z");
    const plaetze = await u.sql`select id, reihenfolge from innen.leistung`;
    await u.sql`update innen.angebot set geaendert_am = ${alt} where id = ${u.angebotId}`;
    // Das Angebot hat Fenster und Solar: Solar unter Fenster ändert seine Gruppen in Haben
    await leistungAendern(u.db, "solar", { hauptLeistungId: u.fenster });
    expect((await geaendertAm()).getTime()).toBeGreaterThan(alt.getTime());
    // Andere Felder ändern die Gruppen nicht
    await u.sql`update innen.angebot set geaendert_am = ${alt} where id = ${u.angebotId}`;
    await leistungAendern(u.db, "solar", { aktiv: true, gruppenName: "Reinigung" });
    expect(await geaendertAm()).toEqual(alt);
    await u.sql`update innen.angebot set status = 'festgeschrieben' where id = ${u.angebotId}`;
    await leistungAendern(u.db, "solar", { hauptLeistungId: null });
    expect(await geaendertAm()).toEqual(alt);
    // Die Reihenfolge wie vorher, für die folgenden Tests
    for (const p of plaetze) await u.sql`update innen.leistung set reihenfolge = ${p.reihenfolge} where id = ${p.id}`;
  });

  it("Ausblenden nimmt die Leistung aus den Bausteinen; das Angebot bleibt unverändert", async () => {
    const vorher = await u.sql`select endpreis_cent, regeln from innen.kalkulation where angebot_id = ${u.angebotId} order by reihenfolge`;
    expect(bausteine(await rechnerLeistungen(u.db), []).map((g) => g.leistung)).toContain("solar");
    await leistungAendern(u.db, "solar", { aktiv: false });
    expect(bausteine(await rechnerLeistungen(u.db), []).map((g) => g.leistung)).not.toContain("solar");
    expect(await u.sql`select endpreis_cent, regeln from innen.kalkulation where angebot_id = ${u.angebotId} order by reihenfolge`).toEqual(vorher);
  });

  it("verschiebt Leistungen unter ihren Geschwistern; Unterleistungen wandern mit", async () => {
    const fugen = await leistungAnlegen(u.db, { name: "Fugen füllen", startArt: "aussen", hauptLeistungId: u.stein });
    expect(await reihenfolge()).toEqual(["fenster", "wintergarten", "solar", "stein", "fugen-fuellen", "dachrinne"]);
    await leistungVerschieben(u.db, "stein", -1);
    expect(await reihenfolge()).toEqual(["fenster", "wintergarten", "stein", "fugen-fuellen", "solar", "dachrinne"]);
    await leistungVerschieben(u.db, "fenster", -1);
    expect((await reihenfolge())[0]).toBe("fenster");
    // Die einzige Unterleistung hat keine Geschwister: nichts ändert sich
    await leistungVerschieben(u.db, "fugen-fuellen", 1);
    expect(await reihenfolge()).toEqual(["fenster", "wintergarten", "stein", "fugen-fuellen", "solar", "dachrinne"]);
    expect(fugen.schluessel).toBe("fugen-fuellen");
  });

  it("Art anlegen, umbenennen, ausblenden, ordnen", async () => {
    const neu = await typAnlegen(u.db, "stein", { name: "Terrasse groß", einheit: "m2", preisCent: 900, materialCent: 200, minutenJe10Einheiten: 30 });
    expect(neu.schluessel).toBe("terrasse-gross");
    expect((await typAnlegen(u.db, "stein", { name: "Terrasse Groß", einheit: "m2", preisCent: 0, materialCent: 0, minutenJe10Einheiten: 0 })).schluessel).toBe(
      "terrasse-gross-2",
    );
    expect((await typen(u.stein)).map((t) => t.name)).toEqual(["Fläche", "Terrasse groß", "Terrasse Groß"]);
    await typAendern(u.db, neu.id, { name: "Terrasse", aktiv: false });
    expect((await typen(u.stein)).find((t) => t.id === neu.id)).toMatchObject({
      name: "Terrasse",
      schluessel: "terrasse-gross",
      aktiv: false,
      preis_cent: 900,
    });
    await typVerschieben(u.db, neu.id, -1);
    expect((await typen(u.stein)).map((t) => t.name)).toEqual(["Terrasse", "Fläche", "Terrasse Groß"]);
    await typVerschieben(u.db, neu.id, -1);
    expect((await typen(u.stein)).map((t) => t.name)).toEqual(["Terrasse", "Fläche", "Terrasse Groß"]);
    await expect(typAendern(u.db, "11111111-1111-4111-8111-999999999999", { name: "x" })).rejects.toThrow("Die Art gibt es nicht");
    await expect(typAnlegen(u.db, "stein", { name: "x", einheit: "liter" as "m2", preisCent: 0, materialCent: 0, minutenJe10Einheiten: 0 })).rejects.toThrow(
      "Die Einheit ist ungültig",
    );
  });

  it("Einheitswechsel bei einer Art in einem Angebot wird abgelehnt, ohne Angebot geht er", async () => {
    const { bausteinEinfuegen } = await import("../angebote/positionen.ts");
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    const [normal, klein] = await u.sql`select id, schluessel from innen.leistung_typ where schluessel in ('normal', 'klein') order by schluessel desc`;
    if (!normal || !klein) throw new Error("Fenstertypen fehlen");
    await expect(typAendern(u.db, normal.id, { einheit: "m2" })).rejects.toThrow(
      "Diese Art steckt in einem Angebot. Die Einheit lässt sich nicht mehr ändern.",
    );
    // Gleiche Einheit und andere Felder gehen
    await typAendern(u.db, normal.id, { einheit: "stueck", preisCent: 850 });
    await typAendern(u.db, klein.id, { einheit: "m2" });
    await typAendern(u.db, klein.id, { einheit: "stueck" });
    expect((await typen(u.fenster)).find((t) => t.id === normal.id)?.preis_cent).toBe(850);
  });

  it("Art löschen: nicht in einem Angebot, nicht die letzte", async () => {
    const { bausteinEinfuegen } = await import("../angebote/positionen.ts");
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    const [normal] = await u.sql`select id from innen.leistung_typ where schluessel = 'normal'`;
    await expect(typLoeschen(u.db, normal?.id)).rejects.toThrow("Diese Art steckt in einem Angebot. Du kannst sie ausblenden.");

    const neu = await leistungAnlegen(u.db, { name: "Fassade", startArt: "aussen" });
    const [einzige] = await typen(neu.id);
    await expect(typLoeschen(u.db, einzige?.id)).rejects.toThrow("Eine Leistung braucht mindestens eine Art.");
    const zweite = await typAnlegen(u.db, "fassade", { name: "Putz", einheit: "m2", preisCent: 0, materialCent: 0, minutenJe10Einheiten: 0 });
    await u.sql`insert into innen.baustein_favorit (schluessel, reihenfolge) values ('fassade:fassade', 9)`;
    await typLoeschen(u.db, einzige?.id);
    expect((await typen(neu.id)).map((t) => t.id)).toEqual([zweite.id]);
    expect(await u.sql`select 1 from innen.baustein_favorit where schluessel = 'fassade:fassade'`).toHaveLength(0);
  });

  it("Material größer als der Preis wird abgelehnt, auch beim Ändern nur eines Felds und in der Datenbank", async () => {
    const meldung = "Material darf nicht mehr kosten als der Preis.";
    await expect(typAnlegen(u.db, "stein", { name: "Teuer", einheit: "m2", preisCent: 100, materialCent: 101, minutenJe10Einheiten: 0 })).rejects.toThrow(
      meldung,
    );
    const neu = await typAnlegen(u.db, "stein", { name: "Teuer", einheit: "m2", preisCent: 100, materialCent: 100, minutenJe10Einheiten: 0 });
    await expect(typAendern(u.db, neu.id, { preisCent: 50 })).rejects.toThrow(meldung);
    await expect(typAendern(u.db, neu.id, { materialCent: 150 })).rejects.toThrow(meldung);
    await expect(u.sql`update innen.leistung_typ set material_cent = 101 where id = ${neu.id}`).rejects.toThrow("leistung_typ_material");
  });

  it("leistungenLaden liefert Leistungen mit Arten, ohne Haben-Artikel ohne Verknüpfung, und was Angebote nutzen", async () => {
    // Ohne Verknüpfung: Haben legt hier keinen Artikel an
    artikelHaben().kaputt = "weg";
    await leistungAnlegen(u.db, { name: "Fugen füllen", startArt: "aussen", hauptLeistungId: u.stein });
    const alle = await leistungenLaden(u.db);
    const fugen = alle.find((l) => l.schluessel === "fugen-fuellen");
    expect(fugen).toMatchObject({ hauptLeistungId: u.stein, artikel: null, imAngebot: false });
    expect(fugen?.typen.map((t) => [t.name, t.imAngebot])).toEqual([["Fugen füllen", false]]);
    // Fenster steckt im Angebot (Vorbelegung); die Art „normal“ erst mit einer Position
    const { bausteinEinfuegen } = await import("../angebote/positionen.ts");
    await bausteinEinfuegen(u.db, u.angebotId, u.eg, { leistung: "fenster", art: "normal" });
    const fenster = (await leistungenLaden(u.db)).find((l) => l.schluessel === "fenster");
    expect(fenster?.imAngebot).toBe(true);
    expect(fenster?.typen.filter((t) => t.imAngebot).map((t) => t.schluessel)).toEqual(["normal"]);
  });

  it("kaputte IDs, Schlüssel und Richtungen werden deutsch abgelehnt statt als Datenbankfehler", async () => {
    await expect(typLoeschen(u.db, "keine-uuid")).rejects.toThrow("Die Art gibt es nicht");
    await expect(typAendern(u.db, "keine-uuid", { name: "x" })).rejects.toThrow("Die Art gibt es nicht");
    await expect(typVerschieben(u.db, "keine-uuid", 1)).rejects.toThrow("Die Art gibt es nicht");
    const [normal] = await u.sql`select id from innen.leistung_typ where schluessel = 'normal'`;
    await expect(typVerschieben(u.db, normal?.id, 2 as 1)).rejects.toThrow("Die Richtung ist ungültig");
    await expect(leistungLoeschen(u.db, "")).rejects.toThrow("Die Leistung gibt es nicht");
    await expect(leistungLoeschen(u.db, "Fenster; drop")).rejects.toThrow("Die Leistung gibt es nicht");
    await expect(leistungVerschieben(u.db, "fenster", 0 as 1)).rejects.toThrow("Die Richtung ist ungültig");
  });

  describe("Haben-Artikel (Task 5)", () => {
    it("Kürzel: zwei Buchstaben je Wort, groß, höchstens sechs", () => {
      // Nur ASCII: Umlaute umgeschrieben, bevor die Buchstaben genommen werden
      expect(artikelKuerzel("Fugen füllen")).toBe("FUFU");
      expect(artikelKuerzel("Fenster")).toBe("FE");
      expect(artikelKuerzel("Dach und Rinne reinigen sauber")).toBe("DAUNRI");
      expect(artikelKuerzel("Fassade 2 / Ölen")).toBe("FAOE");
      expect(artikelKuerzel("Straße außen Café")).toBe("STAUCA");
      expect(artikelKuerzel("Über Äste")).toBe("UEAE");
      expect(artikelKuerzel("!!!")).toBe("LE");
    });

    it("Anlegen mit erreichbarem Haben legt L-<Kürzel> an und verknüpft ihn", async () => {
      const haben = artikelHaben([habenArtikel("00000000-0000-4000-8000-0000000000f1", "L-FUFU")]);
      const neu = await leistungAnlegen(u.db, { name: "Fugen füllen", startArt: "aussen" });
      expect(neu.hinweis).toBeNull();
      // L-FUFU gibt es schon: eindeutig mit Ziffer
      expect(haben.angelegt[0]).toEqual({
        number: "L-FUFU2",
        description: "Fugen füllen",
        detail: "",
        unit: "Psch.",
        unitPrice: 0,
        taxRate: 1900,
        priceIncludesTax: true,
        arbeitskosten: true,
      });
      const id = haben.artikel.find((a) => a.number === "L-FUFU2")?.id;
      expect((await zeile("fugen-fuellen"))?.haben_artikel_id).toBe(id);
    });

    it("Review Focus 5: Haben nicht erreichbar: Leistung ohne Artikel mit Hinweis; „Artikel in Haben anlegen“ holt es nach", async () => {
      const haben = artikelHaben();
      haben.kaputt = "weg";
      const neu = await leistungAnlegen(u.db, { name: "Fassade", startArt: "aussen" });
      expect(neu.hinweis).toBe("Haben-Artikel konnte nicht angelegt werden – später unter Haben-Artikel wählen oder neu anlegen.");
      expect(neu.hinweis).toBe(ARTIKEL_HINWEIS);
      expect(await zeile("fassade")).toMatchObject({ name: "Fassade", haben_artikel_id: null });

      expect(await habenArtikelAnlegen(u.db, "fassade")).toEqual({ fehler: "Haben ist gerade nicht erreichbar." });
      haben.kaputt = null;
      const nach = await habenArtikelAnlegen(u.db, "fassade");
      expect(nach).toEqual({ id: haben.artikel.find((a) => a.number === "L-FA")?.id });
      expect((await zeile("fassade"))?.haben_artikel_id).toBe("id" in nach ? nach.id : "");
      // Ein zweiter Klick legt keinen zweiten an
      expect(await habenArtikelAnlegen(u.db, "fassade")).toEqual(nach);
      expect(haben.angelegt.filter((a) => a.number.startsWith("L-FA"))).toHaveLength(1);
    });

    it("fehlt dem Token das Recht, sagt der Hinweis es", async () => {
      artikelHaben().kaputt = "rechte";
      const neu = await leistungAnlegen(u.db, { name: "Fassade", startArt: "aussen" });
      expect(neu.hinweis).toBe(`${ARTIKEL_HINWEIS} Dem Haben-Token fehlt das Recht artikel:schreiben.`);
      expect(await habenArtikelAnlegen(u.db, "fassade")).toEqual({ fehler: "Dem Haben-Token fehlt das Recht artikel:schreiben." });
    });

    it("ein 403 beim Lesen nennt nicht artikel:schreiben, sondern die allgemeine Meldung", async () => {
      artikelHaben().kaputt = "liste-rechte";
      const neu = await leistungAnlegen(u.db, { name: "Fassade", startArt: "aussen" });
      expect(neu.hinweis).toBe(ARTIKEL_HINWEIS);
      const ergebnis = await habenArtikelAnlegen(u.db, "fassade");
      expect(ergebnis).toEqual({ fehler: expect.stringContaining("Dem API-Schlüssel für Haben fehlen Rechte.") });
      expect(JSON.stringify(ergebnis)).not.toContain("artikel:schreiben");
    });

    it("zwei gleichzeitige Klicks legen nur einen Artikel an", async () => {
      const haben = artikelHaben();
      haben.kaputt = "weg";
      await leistungAnlegen(u.db, { name: "Fassade", startArt: "aussen" });
      haben.kaputt = null;
      const [a, b] = await Promise.all([habenArtikelAnlegen(u.db, "fassade"), habenArtikelAnlegen(u.db, "fassade")]);
      expect(a).toEqual(b);
      expect(haben.angelegt.filter((x) => x.number.startsWith("L-FA"))).toHaveLength(1);
    });

    it("Material-Artikel L-MAT wird nur einmal angelegt und gemerkt; einen vorhandenen nutzt Betrieb", async () => {
      const haben = artikelHaben();
      const erst = await materialArtikel(u.db);
      const zweit = await materialArtikel(u.db);
      expect(zweit).toEqual(erst);
      expect(haben.angelegt).toEqual([
        { number: "L-MAT", description: "Material", detail: "", unit: "Psch.", unitPrice: 0, taxRate: 1900, priceIncludesTax: true, arbeitskosten: false },
      ]);
      expect((await u.sql`select material_artikel_id from innen.planung`)[0]?.material_artikel_id).toBe("id" in erst ? erst.id : "");
      // Eine neue Leistung legt L-MAT nicht noch einmal an
      await leistungAnlegen(u.db, { name: "Fassade", startArt: "aussen" });
      expect(haben.angelegt.filter((a) => a.number === "L-MAT")).toHaveLength(1);

      // Gibt es L-MAT in Haben schon (etwa von Hand), wird er nur verknüpft
      await u.sql`update innen.planung set material_artikel_id = null`;
      const vorhanden = artikelHaben([habenArtikel("00000000-0000-4000-8000-0000000000f2", "L-MAT")]);
      expect(await materialArtikel(u.db)).toEqual({ id: "00000000-0000-4000-8000-0000000000f2" });
      expect(vorhanden.angelegt).toEqual([]);
    });
  });
});
