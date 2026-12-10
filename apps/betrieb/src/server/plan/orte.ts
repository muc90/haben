// Orte und Fahrzeiten der Plantafel (Spec §6, §11.7): Zwischenspeicher in `ort` und `fahrt`, sonst openrouteservice,
// sonst Schätzung aus der Luftlinie. Geschätzte Fahrten werden NICHT gespeichert (sonst gälten sie 30 Tage als ORS-Werte);
// beim nächsten Mal wird openrouteservice wieder gefragt. Orte ohne Treffer ebenso: null, nicht gespeichert.
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import { env } from "../env.ts";
import { fahrMinutenLuftlinie, luftlinieMeter, UMWEG_FAKTOR } from "../../lib/plan/naehe.ts";
import type { Fahrt, FahrtZwischen, Ort } from "../../lib/plan/typen.ts";
import { type Koordinate, type OrsOptionen, orsFahren, orsGeokodieren, orsPausiert, orsPauseLeeren } from "./ors.ts";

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
/** Dasselbe je Fahrt-Paar („von\nnach“) */
const fahrtErfolglos = new Map<string, number>();
/** Nur für Tests: Merker und die Ausfall-Sicherung leeren */
export const erfolglosLeeren = () => {
  erfolglos.clear();
  fahrtErfolglos.clear();
  orsPauseLeeren();
};
/** Uhr der Ausfall-Sicherung = `jetzt` des Aufrufs */
const mitUhr = (o: OrsOptionen, jetzt: Date): OrsOptionen => ({ ...o, jetzt: () => jetzt.getTime() });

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

/** Koordinaten zur Adresse nur aus dem Zwischenspeicher (kein Aufruf, nichts geschrieben); null, wenn unbekannt */
export async function ortGespeichert(db: Db, adresse: Adresse): Promise<Ort> {
  const schluessel = ortSchluessel(adresse);
  const [gespeichert] = await db.select().from(schema.ort).where(eq(schema.ort.schluessel, schluessel)).limit(1);
  return gespeichert ? { schluessel, lat: gespeichert.lat, lon: gespeichert.lon } : null;
}

/** Koordinaten zur Adresse: Zwischenspeicher, sonst Geokodierung (Adresse, sonst Ort), sonst null */
export async function ortHolen(db: Db, adresse: Adresse, o: OrsOptionen = standardOrs(), jetzt = new Date()): Promise<Ort> {
  const schluessel = ortSchluessel(adresse);
  const gespeichert = await ortGespeichert(db, adresse);
  if (gespeichert) return gespeichert;
  const mit = mitUhr(o, jetzt);
  if (!o.apiKey || orsPausiert(mit)) return null;
  if ((erfolglos.get(schluessel) ?? 0) > jetzt.getTime()) return null;
  const k = await koordinaten(mit, adresse);
  if (!k) {
    erfolglos.set(schluessel, jetzt.getTime() + (k === undefined ? FEHLER_SEKUNDEN : KEIN_TREFFER_SEKUNDEN) * 1000);
    return null;
  }
  await db.insert(schema.ort).values({ schluessel, lat: k.lat, lon: k.lon, genauigkeit: k.genauigkeit, quelle: "ors" }).onConflictDoNothing();
  return { schluessel, lat: k.lat, lon: k.lon };
}

/** Startort-Text aus den Einstellungen der Anfahrt (Freitext, z. B. „Hausham“); null, wenn keiner eingetragen ist */
export async function startortText(db: Db): Promise<string | null> {
  const [zeile] = await db.select({ startort: schema.anfahrt.startort }).from(schema.anfahrt).limit(1);
  return zeile?.startort?.trim() || null;
}

/** Adresse des Startorts: nur der Ort */
export const startortAdresse = (text: string): Adresse => ({ strasse: "", plz: "", ort: text });

/** Der Startort aus den Einstellungen der Anfahrt; `text` schon gelesen, sonst wird er gelesen */
export async function startortHolen(db: Db, o: OrsOptionen = standardOrs(), text?: string | null): Promise<Ort> {
  const t = text === undefined ? await startortText(db) : text;
  return t ? ortHolen(db, startortAdresse(t), o) : null;
}

/** Luftlinie × 1,3 bei 50 km/h (Spec §6) */
export function fahrtGeschaetzt(von: NonNullable<Ort>, nach: NonNullable<Ort>): Fahrt {
  const luft = luftlinieMeter(von, nach);
  return { meter: Math.round(luft * UMWEG_FAKTOR), sekunden: Math.round(fahrMinutenLuftlinie(luft) * 60), geschaetzt: true };
}

/** Gültige Fahrt aus dem Zwischenspeicher (ORS, höchstens 30 Tage alt), sonst null */
async function fahrtGespeichert(db: Db, von: NonNullable<Ort>, nach: NonNullable<Ort>, jetzt: Date): Promise<Fahrt | null> {
  const [z] = await db
    .select()
    .from(schema.fahrt)
    .where(and(eq(schema.fahrt.von, von.schluessel), eq(schema.fahrt.nach, nach.schluessel)))
    .limit(1);
  const gueltig = z && z.quelle === "ors" && jetzt.getTime() - z.geprueftAm.getTime() < FAHRT_GUELTIG_TAGE * 86_400_000;
  return gueltig ? { meter: z.meter, sekunden: z.sekunden, geschaetzt: false } : null;
}

/** Fahrt zwischen zwei Orten: Zwischenspeicher (30 Tage), sonst openrouteservice, sonst Schätzung */
export async function fahrtHolen(db: Db, von: Ort, nach: Ort, o: OrsOptionen = standardOrs(), jetzt = new Date()): Promise<Fahrt> {
  if (!von || !nach) return { meter: 0, sekunden: 0, geschaetzt: true };
  if (von.schluessel === nach.schluessel) return { meter: 0, sekunden: 0, geschaetzt: false };
  const gespeichert = await fahrtGespeichert(db, von, nach, jetzt);
  if (gespeichert) return gespeichert;
  const mit = mitUhr(o, jetzt);
  const paar = `${von.schluessel}\n${nach.schluessel}`;
  if (orsPausiert(mit) || (fahrtErfolglos.get(paar) ?? 0) > jetzt.getTime()) return fahrtGeschaetzt(von, nach);
  const s = await orsFahren(mit, von, nach);
  if (!s) {
    if (o.apiKey) fahrtErfolglos.set(paar, jetzt.getTime() + (s === undefined ? FEHLER_SEKUNDEN : KEIN_TREFFER_SEKUNDEN) * 1000);
    return fahrtGeschaetzt(von, nach);
  }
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
 * Holt alle Fahrten der Tage vorab (je Paar einmal, höchstens 4 gleichzeitig, 3 s je Aufruf; nach einem Ausfall ruht ORS 5 Min.) und liefert die
 * synchrone Funktion für den Kern. Unbekannte Paare (z. B. Vorschau beim Ziehen) werden geschätzt.
 */
export async function fahrtenFuerTage(db: Db, tage: TagOrte[], o: OrsOptionen = standardOrs()): Promise<FahrtZwischen> {
  return fahrtenSammeln(tage, (von, nach) => fahrtHolen(db, von, nach, o));
}

/** Wie `fahrtenFuerTage`, nur aus dem Zwischenspeicher: kein Aufruf, nichts geschrieben; unbekannte Paare geschätzt */
export async function fahrtenAusSpeicher(db: Db, tage: TagOrte[], jetzt = new Date()): Promise<FahrtZwischen> {
  return fahrtenSammeln(tage, async (von, nach) => (await fahrtGespeichert(db, von, nach, jetzt)) ?? fahrtGeschaetzt(von, nach));
}

async function fahrtenSammeln(tage: TagOrte[], holen: (von: NonNullable<Ort>, nach: NonNullable<Ort>) => Promise<Fahrt>): Promise<FahrtZwischen> {
  const paare = new Map<string, [NonNullable<Ort>, NonNullable<Ort>]>();
  for (const tag of tage) for (const p of tagesPaare(tag)) paare.set(`${p[0].schluessel}\n${p[1].schluessel}`, p);
  const ergebnis = new Map<string, Fahrt>();
  await begrenzt(
    [...paare].map(([schluessel, [von, nach]]) => async () => {
      ergebnis.set(schluessel, von.schluessel === nach.schluessel ? { meter: 0, sekunden: 0, geschaetzt: false } : await holen(von, nach));
    }),
    PARALLEL,
  );
  return (von, nach) => {
    if (!von || !nach) return { meter: 0, sekunden: 0, geschaetzt: true };
    if (von.schluessel === nach.schluessel) return { meter: 0, sekunden: 0, geschaetzt: false };
    return ergebnis.get(`${von.schluessel}\n${nach.schluessel}`) ?? fahrtGeschaetzt(von, nach);
  };
}

/**
 * Vorschlag für das km-Feld im Rechner: Fahrstrecke Startort → Einsatzort des Angebots in km (gerundet), `geschaetzt` bei
 * Luftlinie (openrouteservice nicht erreichbar); null, wenn ein Ort fehlt
 */
export async function kmVorschlag(db: Db, angebotId: string, o: OrsOptionen = standardOrs()): Promise<{ km: number; geschaetzt: boolean } | null> {
  const [zeile] = await db
    .select({ strasse: schema.objekt.strasse, plz: schema.objekt.plz, ort: schema.objekt.ort })
    .from(schema.angebot)
    .innerJoin(schema.objekt, eq(schema.angebot.objektId, schema.objekt.id))
    .where(eq(schema.angebot.id, angebotId))
    .limit(1);
  if (!zeile) return null;
  const [start, ziel] = [await startortHolen(db, o), await ortHolen(db, zeile, o)];
  if (!start || !ziel) return null;
  const f = await fahrtHolen(db, start, ziel, o);
  return { km: Math.round(f.meter / 1000), geschaetzt: f.geschaetzt };
}
