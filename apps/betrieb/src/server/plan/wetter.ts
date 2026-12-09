// Wetterhinweise der Plantafel (Spec §7): Vorhersage von Bright Sky für den Startort, je Tag ein Wert in `wetter`.
// Nur auf dem Server. Jeder Fehler wird protokolliert und lässt die alten Werte stehen; es wird nie geworfen.
import { inArray, sql } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import { heute, plusTage } from "../../lib/plan/datum.ts";
import type { Ort } from "../../lib/plan/typen.ts";
import { startortHolen } from "./orte.ts";

export type WetterOptionen = { fetch?: typeof fetch; timeoutMs?: number; jetzt?: Date };
export type Tageswetter = { symbol: string; regenProzent: number; windKmh: number };

const BASIS = "https://api.brightsky.dev/weather";
export const WETTER_ZEITLIMIT_MS = 8000;
export const WETTER_TAGE = 10;
/** Arbeitstag, aus dem das Symbol stammt (Stunden 8 bis 17 Uhr Ortszeit) */
const ARBEIT_VON = 8;
const ARBEIT_BIS = 17;

type Stunde = { timestamp?: unknown; icon?: unknown; precipitation_probability?: unknown; wind_speed?: unknown };

const zahl = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** Tageswerte aus den Stunden eines Tages; Symbol: häufigstes der Arbeitszeit (sonst aller Stunden) */
function tagWert(stunden: { stunde: number; s: Stunde }[]): Tageswetter | null {
  const icons = (liste: typeof stunden) => liste.map(({ s }) => s.icon).filter((i): i is string => typeof i === "string" && i !== "");
  let kandidaten = icons(stunden.filter(({ stunde }) => stunde >= ARBEIT_VON && stunde <= ARBEIT_BIS));
  if (!kandidaten.length) kandidaten = icons(stunden);
  if (!kandidaten.length) return null;
  const anzahl = new Map<string, number>();
  for (const i of kandidaten) anzahl.set(i, (anzahl.get(i) ?? 0) + 1);
  // Bei Gleichstand gewinnt das zuerst vorkommende Symbol (Map behält die Einfügereihenfolge)
  const symbol = [...anzahl.entries()].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  const regen = stunden.map(({ s }) => s.precipitation_probability).filter(zahl);
  const wind = stunden.map(({ s }) => s.wind_speed).filter(zahl);
  return {
    symbol,
    regenProzent: regen.length ? Math.round(Math.max(...regen)) : 0,
    windKmh: wind.length ? Math.round(Math.max(...wind)) : 0,
  };
}

/** Stunden nach Ortsdatum gruppieren; der Zeitstempel trägt dank `tz` schon die Ortszeit („2026-12-10T08:00:00+01:00“) */
export function tageswerte(weather: Stunde[]): Map<string, Tageswetter> {
  const nachTag = new Map<string, { stunde: number; s: Stunde }[]>();
  for (const s of weather) {
    const m = typeof s.timestamp === "string" ? /^(\d{4}-\d{2}-\d{2})T(\d{2}):/.exec(s.timestamp) : null;
    if (!m) continue;
    const liste = nachTag.get(m[1]!) ?? [];
    liste.push({ stunde: Number(m[2]), s });
    nachTag.set(m[1]!, liste);
  }
  const ergebnis = new Map<string, Tageswetter>();
  for (const [tag, liste] of nachTag) {
    const w = tagWert(liste);
    if (w) ergebnis.set(tag, w);
  }
  return ergebnis;
}

/** Holt die Vorhersage der nächsten 10 Tage und speichert sie je Tag (Upsert). `true` bei Erfolg, sonst `false` ohne Änderung */
export async function wetterAbrufen(db: Db, startort: Ort, o: WetterOptionen = {}): Promise<boolean> {
  if (!startort) return false;
  try {
    const von = heute(o.jetzt ?? new Date());
    const url = `${BASIS}?${new URLSearchParams({ lat: String(startort.lat), lon: String(startort.lon), date: von, last_date: plusTage(von, WETTER_TAGE), tz: "Europe/Berlin" })}`;
    const antwort = await (o.fetch ?? fetch)(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(o.timeoutMs ?? WETTER_ZEITLIMIT_MS) });
    if (!antwort.ok) throw new Error(`Status ${antwort.status}`);
    const json = (await antwort.json()) as { weather?: unknown };
    if (!Array.isArray(json.weather)) throw new Error("Antwort ohne Wetterdaten");
    const werte = [...tageswerte(json.weather as Stunde[])];
    if (!werte.length) return true;
    await db
      .insert(schema.wetter)
      .values(werte.map(([datum, w]) => ({ datum, ...w })))
      .onConflictDoUpdate({
        target: schema.wetter.datum,
        set: { symbol: sql`excluded.symbol`, regenProzent: sql`excluded.regen_prozent`, windKmh: sql`excluded.wind_kmh`, abgerufenAm: sql`now()` },
      });
    return true;
  } catch (error) {
    console.warn(`Bright Sky: Wetterabruf fehlgeschlagen (${error instanceof Error ? error.message : String(error)}), alte Werte bleiben`);
    return false;
  }
}

/** Stündlicher Lauf des Hintergrunds: Startort holen, Wetter abrufen; wirft nie */
export async function wetterLauf(db: Db): Promise<void> {
  try {
    await wetterAbrufen(db, await startortHolen(db));
  } catch (error) {
    console.warn(`Bright Sky: Wetterlauf fehlgeschlagen (${error instanceof Error ? error.message : String(error)})`);
  }
}

/** Gespeichertes Wetter der gefragten Tage; Tage ohne Wert fehlen */
export async function wetterFuer(db: Db, tage: string[]): Promise<Record<string, Tageswetter>> {
  if (!tage.length) return {};
  const zeilen = await db.select().from(schema.wetter).where(inArray(schema.wetter.datum, tage));
  return Object.fromEntries(zeilen.map((z) => [z.datum, { symbol: z.symbol, regenProzent: z.regenProzent, windKmh: z.windKmh }]));
}
