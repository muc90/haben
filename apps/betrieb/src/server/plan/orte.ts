// Orte und Fahrzeiten der Plantafel (Spec §6, §11.7): Zwischenspeicher in `ort` und `fahrt`, sonst openrouteservice,
// sonst Schätzung aus der Luftlinie. Geschätzte Fahrten werden NICHT gespeichert (sonst gälten sie 30 Tage als ORS-Werte);
// beim nächsten Mal wird openrouteservice wieder gefragt. Orte ohne Treffer ebenso: null, nicht gespeichert.
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import { env } from "../env.ts";
import { fahrMinutenLuftlinie, luftlinieMeter, UMWEG_FAKTOR } from "../../lib/plan/naehe.ts";
import type { Fahrt, FahrtZwischen, Ort } from "../../lib/plan/typen.ts";
import { type Koordinate, type OrsOptionen, orsFahren, orsGeokodieren } from "./ors.ts";

export type Adresse = { strasse: string; plz: string; ort: string };
export const FAHRT_GUELTIG_TAGE = 30;
export const PARALLEL = 4;

/** Normalisierter Schlüssel einer Adresse: Groß-/Kleinschreibung, doppelter Leerraum, „ß“ und „Str.“ spielen keine Rolle */
export function ortSchluessel({ strasse, plz, ort }: Adresse): string {
  const glatt = (s: string) =>
    s
      .normalize("NFC")
      .toLowerCase()
      .replace(/ß/g, "ss")
      .replace(/str\.(?=\s|$|\d)/g, "strasse")
      .replace(/\s+/g, " ")
      .trim();
  return [strasse, plz, ort].map(glatt).join("|");
}

/** Standard: Schlüssel aus der Umgebung des Innenteils (fehlt er oder die Umgebung, gibt es keine Aufrufe) */
export function standardOrs(): OrsOptionen {
  try {
    const e = env();
    return { apiKey: e.teil === "innen" ? e.orsApiKey : undefined };
  } catch {
    return {};
  }
}

/** Kein Treffer oder Ausfall werden kurz gemerkt, damit nicht bei jedem Aufbau der Plantafel neu geokodiert wird (Tageskontingent) */
const KEIN_TREFFER_SEKUNDEN = 3600;
const FEHLER_SEKUNDEN = 300;
const erfolglos = new Map<string, number>();
/** Nur für Tests */
export const erfolglosLeeren = () => erfolglos.clear();

async function koordinaten(o: OrsOptionen, a: Adresse): Promise<Koordinate | null | undefined> {
  const ortsteil = [a.plz, a.ort]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" ");
  const voll = [a.strasse.trim(), ortsteil].filter(Boolean).join(", ");
  const treffer = await orsGeokodieren(o, voll);
  // Nur bei leerem Ergebnis den Ort allein suchen, nicht nach einem Fehler (sonst doppelte Wartezeit bei Ausfall)
  if (treffer !== null || !a.strasse.trim() || !ortsteil) return treffer;
  const grob = await orsGeokodieren(o, ortsteil);
  return grob && { ...grob, genauigkeit: "ort" as const };
}

/** Koordinaten zur Adresse: Zwischenspeicher, sonst Geokodierung (Adresse, sonst Ort), sonst null */
export async function ortHolen(db: Db, adresse: Adresse, o: OrsOptionen = standardOrs(), jetzt = new Date()): Promise<Ort> {
  const schluessel = ortSchluessel(adresse);
  const [gespeichert] = await db.select().from(schema.ort).where(eq(schema.ort.schluessel, schluessel)).limit(1);
  if (gespeichert) return { schluessel, lat: gespeichert.lat, lon: gespeichert.lon };
  if (!o.apiKey) return null;
  if ((erfolglos.get(schluessel) ?? 0) > jetzt.getTime()) return null;
  const k = await koordinaten(o, adresse);
  if (!k) {
    erfolglos.set(schluessel, jetzt.getTime() + (k === undefined ? FEHLER_SEKUNDEN : KEIN_TREFFER_SEKUNDEN) * 1000);
    return null;
  }
  await db.insert(schema.ort).values({ schluessel, lat: k.lat, lon: k.lon, genauigkeit: k.genauigkeit, quelle: "ors" }).onConflictDoNothing();
  return { schluessel, lat: k.lat, lon: k.lon };
}

/** Der Startort aus den Einstellungen der Anfahrt (Freitext, z. B. „Hausham“) */
export async function startortHolen(db: Db, o: OrsOptionen = standardOrs()): Promise<Ort> {
  const [zeile] = await db.select({ startort: schema.anfahrt.startort }).from(schema.anfahrt).limit(1);
  const text = zeile?.startort?.trim();
  return text ? ortHolen(db, { strasse: "", plz: "", ort: text }, o) : null;
}

/** Luftlinie × 1,3 bei 50 km/h (Spec §6) */
export function fahrtGeschaetzt(von: NonNullable<Ort>, nach: NonNullable<Ort>): Fahrt {
  const luft = luftlinieMeter(von, nach);
  return { meter: Math.round(luft * UMWEG_FAKTOR), sekunden: Math.round(fahrMinutenLuftlinie(luft) * 60), geschaetzt: true };
}

/** Fahrt zwischen zwei Orten: Zwischenspeicher (30 Tage), sonst openrouteservice, sonst Schätzung */
export async function fahrtHolen(db: Db, von: Ort, nach: Ort, o: OrsOptionen = standardOrs(), jetzt = new Date()): Promise<Fahrt> {
  if (!von || !nach) return { meter: 0, sekunden: 0, geschaetzt: true };
  if (von.schluessel === nach.schluessel) return { meter: 0, sekunden: 0, geschaetzt: false };
  const [z] = await db
    .select()
    .from(schema.fahrt)
    .where(and(eq(schema.fahrt.von, von.schluessel), eq(schema.fahrt.nach, nach.schluessel)))
    .limit(1);
  if (z && z.quelle === "ors" && jetzt.getTime() - z.geprueftAm.getTime() < FAHRT_GUELTIG_TAGE * 86_400_000) {
    return { meter: z.meter, sekunden: z.sekunden, geschaetzt: false };
  }
  const s = await orsFahren(o, von, nach);
  if (!s) return fahrtGeschaetzt(von, nach);
  const werte = { meter: s.meter, sekunden: s.sekunden, quelle: "ors" as const, geprueftAm: jetzt };
  await db
    .insert(schema.fahrt)
    .values({ von: von.schluessel, nach: nach.schluessel, ...werte })
    .onConflictDoUpdate({ target: [schema.fahrt.von, schema.fahrt.nach], set: werte });
  return { meter: s.meter, sekunden: s.sekunden, geschaetzt: false };
}

/** Orte eines Tages in Reihenfolge; Rückfahrt zählt nicht (Spec §2) */
export type TagOrte = { start: Ort; vormittag: Ort[]; nachmittag: Ort[] };

/** Die Paare, die ein Tag braucht: Start → erster, dann aufeinanderfolgende; nachmittags ab dem letzten Ort des Vormittags, sonst ab Start */
export function tagesPaare(tag: TagOrte): [NonNullable<Ort>, NonNullable<Ort>][] {
  const paare: [NonNullable<Ort>, NonNullable<Ort>][] = [];
  let davor: Ort = tag.start;
  for (const block of [tag.vormittag, tag.nachmittag]) {
    let von: Ort = davor;
    for (const ort of block) {
      if (von && ort) paare.push([von, ort]);
      von = ort;
    }
    if (block.length) davor = block[block.length - 1] ?? null;
  }
  return paare;
}

/** Läuft höchstens `grenze` Aufgaben gleichzeitig */
async function begrenzt<T>(aufgaben: (() => Promise<T>)[], grenze: number): Promise<void> {
  let naechste = 0;
  const arbeiter = Array.from({ length: Math.min(grenze, aufgaben.length) }, async () => {
    while (naechste < aufgaben.length) await aufgaben[naechste++]?.();
  });
  await Promise.all(arbeiter);
}

/**
 * Holt alle Fahrten der Tage vorab (je Paar einmal, höchstens 4 gleichzeitig, 8 s je Aufruf) und liefert die
 * synchrone Funktion für den Kern. Unbekannte Paare (z. B. Vorschau beim Ziehen) werden geschätzt.
 */
export async function fahrtenFuerTage(db: Db, tage: TagOrte[], o: OrsOptionen = standardOrs()): Promise<FahrtZwischen> {
  const paare = new Map<string, [NonNullable<Ort>, NonNullable<Ort>]>();
  for (const tag of tage) for (const p of tagesPaare(tag)) paare.set(`${p[0].schluessel}\n${p[1].schluessel}`, p);
  const ergebnis = new Map<string, Fahrt>();
  await begrenzt(
    [...paare].map(([schluessel, [von, nach]]) => async () => {
      ergebnis.set(schluessel, await fahrtHolen(db, von, nach, o));
    }),
    PARALLEL,
  );
  return (von, nach) => {
    if (!von || !nach) return { meter: 0, sekunden: 0, geschaetzt: true };
    if (von.schluessel === nach.schluessel) return { meter: 0, sekunden: 0, geschaetzt: false };
    return ergebnis.get(`${von.schluessel}\n${nach.schluessel}`) ?? fahrtGeschaetzt(von, nach);
  };
}

/** Vorschlag für das km-Feld im Rechner: Fahrstrecke Startort → Einsatzort des Angebots in km (gerundet); null, wenn ein Ort fehlt */
export async function kmVorschlag(db: Db, angebotId: string, o: OrsOptionen = standardOrs()): Promise<number | null> {
  const [zeile] = await db
    .select({ strasse: schema.objekt.strasse, plz: schema.objekt.plz, ort: schema.objekt.ort })
    .from(schema.angebot)
    .innerJoin(schema.objekt, eq(schema.angebot.objektId, schema.objekt.id))
    .where(eq(schema.angebot.id, angebotId))
    .limit(1);
  if (!zeile) return null;
  const [start, ziel] = [await startortHolen(db, o), await ortHolen(db, zeile, o)];
  if (!start || !ziel) return null;
  return Math.round((await fahrtHolen(db, start, ziel, o)).meter / 1000);
}
