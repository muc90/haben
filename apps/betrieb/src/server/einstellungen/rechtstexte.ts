import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/index.ts";
import { rechtstext } from "../db/schema-versand.ts";
import { pruefe } from "./schema.ts";

const HOECHSTENS = 50_000;
const text = (name: string) => z.string({ error: `${name} fehlt` }).max(HOECHSTENS, `${name}: höchstens 50 000 Zeichen`);

/** `geprueft` fehlt = false: Wer die Texte ändert, bestätigt die Prüfung durch den Anwalt neu */
export const rechtstexteEingabe = z.object({
  agb: text("Die AGB"),
  widerruf: text("Die Widerrufsbelehrung"),
  datenschutz: text("Die Datenschutzerklärung"),
  geprueft: z.boolean({ error: "Vom Anwalt geprüft: ja oder nein" }).optional(),
});

export type Rechtstexte = { agb: string; widerruf: string; datenschutz: string; geprueft: boolean };

/** Die Startwerte (Platzhalter) setzt die Migration; fehlt die Zeile doch, ist das ein Fehler der Datenbank, kein Zustand der App */
export async function rechtstexteLaden(db: Db): Promise<Rechtstexte> {
  const [zeile] = await db.select().from(rechtstext).where(eq(rechtstext.id, 1));
  if (!zeile) throw new Error("Die Rechtstexte fehlen");
  const { id: _id, ...werte } = zeile;
  return werte;
}

export async function rechtstexteSpeichern(db: Db, eingabe: unknown): Promise<void> {
  const { geprueft, ...texte } = pruefe(rechtstexteEingabe, eingabe);
  const werte = { ...texte, geprueft: geprueft ?? false };
  await db
    .insert(rechtstext)
    .values({ id: 1, ...werte })
    .onConflictDoUpdate({ target: rechtstext.id, set: werte });
}
