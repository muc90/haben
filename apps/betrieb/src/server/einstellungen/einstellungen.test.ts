import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { FENSTERTYPEN } from "../../lib/katalog.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import { HabenApiError } from "../haben/fehler.ts";
import { type HabenArtikel, type HabenClient, setHabenClientForTests } from "../haben/client.ts";

const ARTIKEL_ID = "11111111-1111-4111-8111-111111111111";
const FREMDE_ID = "22222222-2222-4222-8222-222222222222";

const artikel = { id: ARTIKEL_ID, number: "A-1", description: "Fensterreinigung", unit: "m²", unitPrice: 450 } as unknown as HabenArtikel;

function fakeHaben(modus: "da" | "weg" | "token" | "rechte"): HabenClient {
  return {
    async pruefen() {
      return { ok: true };
    },
    kontakte: { suchen: async () => [], lesen: async () => null, anlegen: async () => Promise.reject(new Error("nicht vorgesehen")) },
    angebote: {} as HabenClient["angebote"],
    artikel: {
      async liste() {
        return [artikel];
      },
      async lesen(id) {
        if (modus === "weg") throw new HabenApiError(0, "nicht_erreichbar", "Haben ist nicht erreichbar");
        if (modus === "token") throw new HabenApiError(401, "unauthorized", "Missing token");
        if (modus === "rechte") throw new HabenApiError(403, "forbidden", "Missing scope");
        return id === ARTIKEL_ID ? artikel : null;
      },
    },
  };
}

describe.skipIf(!process.env.TEST_DATABASE_URL)("Einstellungen", () => {
  let testDb: BetriebTestDb;
  let l: typeof import("./leistungen.ts");
  let a: typeof import("./anfahrt.ts");

  beforeAll(async () => {
    const { betriebTestDb } = await import("../db/test-db.ts");
    testDb = await betriebTestDb();
    Object.assign(process.env, {
      BETRIEB_TEIL: "innen",
      BETRIEB_DATABASE_URL: testDb.url("innen"),
      BETRIEB_AUTH_URL: "http://localhost:3100",
      BETRIEB_AUTH_SECRET: "test-geheimnis-mindestens-32-zeichen-lang",
      HABEN_API_URL: "http://localhost:3000",
      HABEN_API_TOKEN: "test-token",
      BETRIEB_DATEIEN: "/tmp/betrieb-test",
      BETRIEB_KUNDE_URL: "http://localhost:3101",
    });
    l = await import("./leistungen.ts");
    a = await import("./anfahrt.ts");
  });
  afterEach(() => setHabenClientForTests(null));
  afterAll(async () => {
    const { closeDatabase } = await import("../db/index.ts");
    await closeDatabase(1);
    await testDb.close();
  });

  const eingabe = {
    habenArtikelId: ARTIKEL_ID,
    grundpreisCent: 0,
    mindestpreisCent: 8000,
    minutenJe10Einheiten: 30,
    ruestzeitMinuten: 20,
    erinnerungMonate: 3,
  };
  const fenster = async () => (await l.leistungenLaden()).find((x) => x.schluessel === "fenster");
  const zeile = async () => (await testDb.sql("eigentuemer")`select * from innen.leistung where schluessel = 'fenster'`)[0];

  it("die Migration legt fünf Leistungen und die Anfahrt mit 20 km an", async () => {
    setHabenClientForTests(fakeHaben("da"));
    const alle = await l.leistungenLaden();
    // Seit 0024 rechnet jede Leistung über Arten
    expect(alle.map((x) => [x.schluessel, x.eingabeEinheit, x.startArt])).toEqual([
      ["fenster", "typen", "geschoss"],
      ["wintergarten", "typen", "wintergarten"],
      ["solar", "typen", "dach"],
      ["stein", "typen", "aussen"],
      ["dachrinne", "typen", "dach"],
    ]);
    expect(alle.every((x) => x.mindestpreisCent === 0 && x.zuschlaege.length === 0 && x.habenArtikelId === null)).toBe(true);
    expect(await a.anfahrtLaden()).toMatchObject({ inklusiveKm: 20, startort: "Hausham", pauschaleCent: 0, centJeKmDarueber: 0 });
  });

  it("fenster hat genau die Fenstertypen aus dem Katalog mit Preis 0; die anderen haben je eine Art", async () => {
    setHabenClientForTests(fakeHaben("da"));
    const alle = await l.leistungenLaden();
    const f = alle.find((x) => x.schluessel === "fenster");
    expect(f?.typen.map((t) => [t.schluessel, t.name, t.einheit])).toEqual(FENSTERTYPEN.map((t) => [t.schluessel, t.name, t.einheit]));
    expect(f?.typen.every((t) => t.preisCent === 0 && t.minutenJe10Einheiten === 0 && t.aktiv)).toBe(true);
    expect(alle.filter((x) => x.schluessel !== "fenster").map((x) => x.typen.map((t) => [t.schluessel, t.einheit, t.preisCent]))).toEqual([
      [["glas", "m2", 0]],
      [["modul", "stueck", 0]],
      [["flaeche", "m2", 0]],
      [["rinne", "meter", 0]],
    ]);
  });

  it("typSpeichern lehnt einen negativen Preis mit deutscher Meldung ab und speichert gültige Werte", async () => {
    setHabenClientForTests(fakeHaben("da"));
    const typ = (await fenster())?.typen[0];
    if (!typ) throw new Error("kein Typ");
    await expect(l.typSpeichern(typ.id, { preisCent: -1, minutenJe10Einheiten: 0, aktiv: true })).rejects.toThrow("Der Betrag muss eine ganze Zahl ab 0 sein");
    await l.typSpeichern(typ.id, { preisCent: 450, minutenJe10Einheiten: 12, aktiv: false });
    expect((await fenster())?.typen[0]).toMatchObject({ preisCent: 450, minutenJe10Einheiten: 12, aktiv: false });
    await l.typSpeichern(typ.id, { preisCent: 0, minutenJe10Einheiten: 0, aktiv: true });
    await expect(l.typSpeichern("11111111-1111-4111-8111-999999999999", { preisCent: 1, minutenJe10Einheiten: 0, aktiv: true })).rejects.toThrow(
      "Den Typ gibt es nicht",
    );
  });

  it("speichert Artikel und Werte; leistungenLaden liefert den Artikel mit Preis aus Haben", async () => {
    setHabenClientForTests(fakeHaben("da"));
    await l.leistungSpeichern("fenster", eingabe);
    const f = await fenster();
    expect(f).toMatchObject({ habenArtikelId: ARTIKEL_ID, mindestpreisCent: 8000, minutenJe10Einheiten: 30, ruestzeitMinuten: 20, erinnerungMonate: 3 });
    expect(f?.artikel).toMatchObject({ id: ARTIKEL_ID });
  });

  it("grundpreisCent: Standard 0, ungültiger Wert wird deutsch abgelehnt; alle Leistungen haben Arten, der Grundpreis bleibt 0", async () => {
    setHabenClientForTests(fakeHaben("da"));
    const alle = await l.leistungenLaden();
    expect(alle.every((x) => x.grundpreisCent === 0)).toBe(true);
    await expect(l.leistungSpeichern("wintergarten", { ...eingabe, habenArtikelId: undefined, grundpreisCent: -1 })).rejects.toThrow(
      "Der Betrag muss eine ganze Zahl ab 0 sein",
    );
    await l.leistungSpeichern("wintergarten", { ...eingabe, habenArtikelId: undefined, grundpreisCent: 450 });
    expect((await testDb.sql("eigentuemer")`select grundpreis_cent from innen.leistung where schluessel = 'wintergarten'`)[0]).toMatchObject({
      grundpreis_cent: 0,
    });
    // Die Preise stehen in den Arten: Der Grundpreis wird ignoriert
    await l.leistungSpeichern("fenster", { ...eingabe, grundpreisCent: 999 });
    expect(await zeile()).toMatchObject({ grundpreis_cent: 0 });
  });

  it("lehnt eine unbekannte Artikel-ID ab und speichert nichts", async () => {
    setHabenClientForTests(fakeHaben("da"));
    await expect(l.leistungSpeichern("fenster", { ...eingabe, habenArtikelId: FREMDE_ID, mindestpreisCent: 1 })).rejects.toThrow(
      "Artikel gibt es in Haben nicht",
    );
    expect(await zeile()).toMatchObject({ haben_artikel_id: ARTIKEL_ID, mindestpreis_cent: 8000 });
  });

  it("meldet den echten Grund, wenn Haben den Artikel nicht liefert", async () => {
    setHabenClientForTests(fakeHaben("token"));
    expect((await fenster())?.artikel).toBe("token_ungueltig");
    setHabenClientForTests(fakeHaben("rechte"));
    expect((await fenster())?.artikel).toBe("rechte_fehlen");
    setHabenClientForTests(fakeHaben("weg"));
    expect((await fenster())?.artikel).toBe("nicht_erreichbar");
  });

  it("lehnt eine neue Artikelverknüpfung mit dem echten Grund ab (Schlüssel ungültig, Rechte fehlen)", async () => {
    setHabenClientForTests(fakeHaben("token"));
    await expect(l.leistungSpeichern("fenster", { ...eingabe, habenArtikelId: FREMDE_ID, mindestpreisCent: 1 })).rejects.toThrow(
      "API-Schlüssel für Haben ist ungültig",
    );
    setHabenClientForTests(fakeHaben("rechte"));
    await expect(l.leistungSpeichern("fenster", { ...eingabe, habenArtikelId: FREMDE_ID, mindestpreisCent: 1 })).rejects.toThrow("fehlen Rechte");
  });

  it("ohne Haben: Laden ohne Fehler, Speichern ohne Artikeländerung klappt, neuer Artikel wird abgelehnt", async () => {
    setHabenClientForTests(fakeHaben("weg"));
    expect((await fenster())?.artikel).toBe("nicht_erreichbar");
    await l.leistungSpeichern("fenster", { ...eingabe, mindestpreisCent: 9000 });
    expect(await zeile()).toMatchObject({ mindestpreis_cent: 9000 });
    await l.leistungSpeichern("fenster", { grundpreisCent: 0, mindestpreisCent: 9500, minutenJe10Einheiten: 30, ruestzeitMinuten: 20, erinnerungMonate: 3 });
    expect(await zeile()).toMatchObject({ mindestpreis_cent: 9500, haben_artikel_id: ARTIKEL_ID });
    await expect(l.leistungSpeichern("fenster", { ...eingabe, habenArtikelId: FREMDE_ID, mindestpreisCent: 1 })).rejects.toThrow(
      "Haben ist gerade nicht erreichbar",
    );
    expect(await zeile()).toMatchObject({ mindestpreis_cent: 9500, haben_artikel_id: ARTIKEL_ID });
  });

  it("Verknüpfung lösen geht auch ohne Haben; Artikel, den es nicht mehr gibt, ist null", async () => {
    setHabenClientForTests(fakeHaben("da"));
    await l.leistungSpeichern("wintergarten", { ...eingabe, habenArtikelId: ARTIKEL_ID });
    expect((await l.leistungenLaden()).find((x) => x.schluessel === "wintergarten")?.artikel).not.toBeNull();
    setHabenClientForTests(fakeHaben("weg"));
    await l.leistungSpeichern("wintergarten", { ...eingabe, habenArtikelId: null });
    expect((await l.leistungenLaden()).find((x) => x.schluessel === "wintergarten")?.artikel).toBeNull();
  });

  it("prüft Beträge und Namen", async () => {
    setHabenClientForTests(fakeHaben("da"));
    await expect(l.leistungSpeichern("fenster", { ...eingabe, mindestpreisCent: -1 })).rejects.toThrow("Der Betrag muss eine ganze Zahl ab 0 sein");
    await expect(l.leistungSpeichern("fenster", { ...eingabe, mindestpreisCent: 1.5 })).rejects.toThrow("Der Betrag muss eine ganze Zahl ab 0 sein");
    await expect(l.leistungSpeichern("gibtsnicht", eingabe)).rejects.toThrow("Die Leistung gibt es nicht");
    expect((await zeile())?.mindestpreis_cent).toBe(9500);
  });

  it("legt Zuschläge an, ändert und löscht sie; -1 ist ein Validierungsfehler", async () => {
    const { id } = await l.zuschlagSpeichern("fenster", { gruppe: "hoehe", name: "2. OG", art: "prozent", wert: 2000 });
    expect((await fenster())?.zuschlaege).toMatchObject([{ id, gruppe: "hoehe", name: "2. OG", art: "prozent", wert: 2000 }]);
    await l.zuschlagSpeichern("fenster", { id, gruppe: "hoehe", name: "3. OG", art: "prozent", wert: 3500 });
    expect((await fenster())?.zuschlaege).toMatchObject([{ id, name: "3. OG", wert: 3500 }]);
    await expect(l.zuschlagSpeichern("fenster", { gruppe: "hoehe", name: "x", art: "prozent", wert: -1 })).rejects.toThrow(
      "Der Betrag muss eine ganze Zahl ab 0 sein",
    );
    await expect(l.zuschlagSpeichern("fenster", { gruppe: "hoehe", name: "x", art: "prozent", wert: 50_001 })).rejects.toThrow(
      "Prozent liegen zwischen 0 und 500",
    );
    await expect(l.zuschlagSpeichern("fenster", { gruppe: "hoehe", name: "", art: "cent_fest", wert: 1 })).rejects.toThrow("Der Name braucht 1 bis 60 Zeichen");
    await expect(l.zuschlagSpeichern("fenster", { gruppe: "hoehe", name: "y".repeat(61), art: "cent_fest", wert: 1 })).rejects.toThrow(
      "Der Name braucht 1 bis 60 Zeichen",
    );
    // Ein Zuschlag einer anderen Leistung lässt sich nicht über diese ändern
    await expect(l.zuschlagSpeichern("solar", { id, gruppe: "hoehe", name: "x", art: "cent_fest", wert: 1 })).rejects.toThrow("Den Zuschlag gibt es nicht");
    await l.zuschlagLoeschen(id);
    expect((await fenster())?.zuschlaege).toEqual([]);
  });

  it("sortiert Zuschläge innerhalb einer Gruppe", async () => {
    const eins = await l.zuschlagSpeichern("fenster", { gruppe: "erschwernis", name: "Eins", art: "cent_fest", wert: 100 });
    const zwei = await l.zuschlagSpeichern("fenster", { gruppe: "erschwernis", name: "Zwei", art: "cent_je_einheit", wert: 20 });
    await l.zuschlagVerschieben(zwei.id, "hoch");
    expect((await fenster())?.zuschlaege.map((z) => z.name)).toEqual(["Zwei", "Eins"]);
    await l.zuschlagVerschieben(zwei.id, "hoch");
    expect((await fenster())?.zuschlaege.map((z) => z.name)).toEqual(["Zwei", "Eins"]);
    await l.zuschlagLoeschen(eins.id);
    await l.zuschlagLoeschen(zwei.id);
  });

  it("eine Leistung lässt sich nur deaktivieren, nicht löschen", async () => {
    await l.leistungSpeichern("stein", {
      grundpreisCent: 0,
      mindestpreisCent: 0,
      minutenJe10Einheiten: 0,
      ruestzeitMinuten: 0,
      erinnerungMonate: null,
      aktiv: false,
    });
    expect((await l.leistungenLaden()).find((x) => x.schluessel === "stein")?.aktiv).toBe(false);
    expect(l).not.toHaveProperty("leistungLoeschen");
  });

  it("speichert die Anfahrt und prüft sie", async () => {
    await a.anfahrtSpeichern({ inklusiveKm: 25, pauschaleCent: 1500, centJeKmDarueber: 80, startort: "Miesbach" });
    expect(await a.anfahrtLaden()).toMatchObject({ inklusiveKm: 25, pauschaleCent: 1500, centJeKmDarueber: 80, startort: "Miesbach" });
    await expect(a.anfahrtSpeichern({ inklusiveKm: -1, pauschaleCent: 0, centJeKmDarueber: 0, startort: "X" })).rejects.toThrow(
      "Der Betrag muss eine ganze Zahl ab 0 sein",
    );
    await expect(a.anfahrtSpeichern({ inklusiveKm: 1, pauschaleCent: 0, centJeKmDarueber: 0, startort: " " })).rejects.toThrow(
      "Der Startort darf nicht leer sein",
    );
    expect((await a.anfahrtLaden()).inklusiveKm).toBe(25);
  });

  it("der Kundenteil hat keinen Zugriff auf die neuen Tabellen", async () => {
    const kunde = testDb.sql("kunde");
    for (const tabelle of ["leistung", "zuschlag", "anfahrt"]) {
      await expect(kunde.unsafe(`select 1 from innen.${tabelle}`)).rejects.toThrow();
    }
  });
});
