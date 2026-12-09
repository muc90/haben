import { asc, eq } from "drizzle-orm";
import type { Regeln } from "../../lib/kalkulation.ts";
import type { RechnerLeistung } from "../../lib/vorbelegung.ts";
import type { LeistungSchluessel } from "../../lib/katalog.ts";
import type { Db } from "../db/index.ts";
import { anfahrt, leistung, leistungTyp, zuschlag } from "../db/schema.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";

/** Die aktuellen Preisregeln einer Leistung aus den Einstellungen; Grundlage der Berechnung und des Schnappschusses */
export async function regelnLaden(db: Db, leistungId: string): Promise<Regeln> {
  const [l] = await db.select().from(leistung).where(eq(leistung.id, leistungId));
  if (!l) throw new EingabeFehler("Die Leistung gibt es nicht");
  const [typen, zuschlaege] = await Promise.all([
    db.select().from(leistungTyp).where(eq(leistungTyp.leistungId, l.id)).orderBy(asc(leistungTyp.reihenfolge), asc(leistungTyp.name)),
    db.select().from(zuschlag).where(eq(zuschlag.leistungId, l.id)).orderBy(asc(zuschlag.reihenfolge), asc(zuschlag.name)),
  ]);
  return {
    leistung: {
      schluessel: l.schluessel as LeistungSchluessel,
      eingabeEinheit: l.eingabeEinheit as Regeln["leistung"]["eingabeEinheit"],
      grundpreisCent: l.grundpreisCent,
      mindestpreisCent: l.mindestpreisCent,
      minutenJe10Einheiten: l.minutenJe10Einheiten,
      ruestzeitMinuten: l.ruestzeitMinuten,
    },
    typen: typen.map((t) => ({
      schluessel: t.schluessel,
      name: t.name,
      einheit: t.einheit as "stueck" | "m2",
      preisCent: t.preisCent,
      minutenJe10Einheiten: t.minutenJe10Einheiten,
      aktiv: t.aktiv,
    })),
    zuschlaege: zuschlaege.map((z) => ({ id: z.id, gruppe: z.gruppe, name: z.name, art: z.art as Regeln["zuschlaege"][number]["art"], wert: z.wert })),
  };
}

/** Wert ohne Abhängigkeit von Schlüsselreihenfolge (jsonb ordnet Schlüssel um) und von der Reihenfolge der Listen in Typen und Zuschlägen */
function normal(wert: unknown): unknown {
  if (Array.isArray(wert)) {
    return wert
      .map(normal)
      .map((w) => [JSON.stringify(w), w] as const)
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .map(([, w]) => w);
  }
  if (wert !== null && typeof wert === "object") {
    return Object.fromEntries(
      Object.entries(wert as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, w]) => [k, normal(w)]),
    );
  }
  return wert;
}

/** Strukturvergleich zweier Regelsätze, unabhängig von Schlüssel- und Listenreihenfolge */
export function regelnGleich(a: unknown, b: unknown): boolean {
  return JSON.stringify(normal(a)) === JSON.stringify(normal(b));
}

export type AnfahrtRegel = { inklusiveKm: number; pauschaleCent: number; centJeKmDarueber: number };

/** Die aktuelle Anfahrtsregel (nur die Felder, die in die Berechnung eingehen) */
export async function anfahrtRegelLaden(db: Db): Promise<AnfahrtRegel> {
  const [zeile] = await db.select().from(anfahrt).limit(1);
  if (!zeile) throw new Error("Die Anfahrt fehlt in der Datenbank (Migration nicht ausgeführt?)");
  return { inklusiveKm: zeile.inklusiveKm, pauschaleCent: zeile.pauschaleCent, centJeKmDarueber: zeile.centJeKmDarueber };
}

/** Alle Leistungen mit ihren aktuellen Regeln und die Anfahrtsregel: damit rechnet der Rechner im Browser live (gespeichert rechnet der Server) */
export async function rechnerRegelnLaden(db: Db): Promise<{ leistungen: RechnerLeistung[]; anfahrt: AnfahrtRegel }> {
  const [leistungen, regel] = await Promise.all([leistungenLaden(db), anfahrtRegelLaden(db)]);
  return { leistungen, anfahrt: regel };
}

/** Alle Leistungen (auch abgeschaltete) mit ihren aktuellen Regeln, in der Reihenfolge der Einstellungen */
export async function leistungenLaden(db: Db): Promise<RechnerLeistung[]> {
  const zeilen = await db
    .select({ id: leistung.id, schluessel: leistung.schluessel, name: leistung.name, aktiv: leistung.aktiv })
    .from(leistung)
    .orderBy(asc(leistung.reihenfolge), asc(leistung.name));
  return Promise.all(zeilen.map(async (l) => ({ ...l, regeln: await regelnLaden(db, l.id) })));
}
