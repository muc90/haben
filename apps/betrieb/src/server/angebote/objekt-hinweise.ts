/** Hinweise am Objekt (Zugang, Hund, Wasser, Parken): der Inhaber ändert sie auf der Seite der Anfrage */
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/index.ts";
import { objekt } from "../db/schema.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { istUuid } from "../fotos/ablage.ts";

const GIBT_ES_NICHT = "Diesen Einsatzort gibt es nicht.";
const hinweiseEingabe = z.string().trim().max(1000, "Die Hinweise sind zu lang (höchstens 1000 Zeichen).");

/** Höchstens 1000 Zeichen; leer löscht die Hinweise */
export async function objektHinweiseSetzen(db: Db, objektId: string, hinweise: string): Promise<void> {
  const text = pruefe(hinweiseEingabe, hinweise);
  if (!istUuid(objektId)) throw new EingabeFehler(GIBT_ES_NICHT);
  const geaendert = await db
    .update(objekt)
    .set({ hinweise: text === "" ? null : text })
    .where(eq(objekt.id, objektId))
    .returning({ id: objekt.id });
  if (geaendert.length === 0) throw new EingabeFehler(GIBT_ES_NICHT);
}
