import { eq } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { angebot } from "../db/schema.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Das Angebot, nur wenn es noch Entwurf ist; sperrt die Zeile bis zum Ende der Transaktion */
export async function entwurfSperren(tx: Tx, angebotId: string): Promise<void> {
  const [a] = await tx.select({ status: angebot.status }).from(angebot).where(eq(angebot.id, angebotId)).for("update");
  if (!a) throw new EingabeFehler("Das Angebot gibt es nicht");
  if (a.status !== "entwurf") throw new EingabeFehler("Das Angebot ist festgeschrieben und lässt sich nicht mehr ändern");
}
