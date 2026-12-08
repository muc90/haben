import { db, schema } from "../db/index.ts";
import { type AnfahrtEingabe, anfahrtEingabe, pruefe } from "./schema.ts";

export type Anfahrt = AnfahrtEingabe;

/** Die einzige Zeile der Anfahrtskosten (kommt aus der Migration) */
export async function anfahrtLaden(): Promise<Anfahrt> {
  const [zeile] = await db.select().from(schema.anfahrt).limit(1);
  if (!zeile) throw new Error("Die Anfahrt fehlt in der Datenbank (Migration nicht ausgeführt?)");
  return { inklusiveKm: zeile.inklusiveKm, pauschaleCent: zeile.pauschaleCent, centJeKmDarueber: zeile.centJeKmDarueber, startort: zeile.startort };
}

export async function anfahrtSpeichern(eingabe: AnfahrtEingabe): Promise<void> {
  const werte = pruefe(anfahrtEingabe, eingabe);
  await db
    .insert(schema.anfahrt)
    .values({ id: 1, ...werte })
    .onConflictDoUpdate({ target: schema.anfahrt.id, set: werte });
}
