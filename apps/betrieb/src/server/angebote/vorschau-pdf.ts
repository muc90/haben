import { eq } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { angebot } from "../db/schema.ts";
import { pruefe } from "../einstellungen/schema.ts";
import { habenClient } from "../haben/client.ts";
import { uuid } from "./eingabe.ts";
import { PdfFehler } from "./festschreiben.ts";
import { habenFehlerText } from "./kunde.ts";

const RECHT = "API: Angebote lesen, Entwürfe anlegen, ändern und löschen";
const angebotsId = uuid("Die Angebots-ID ist ungültig");

/**
 * Das echte PDF des Entwurfs aus Haben (Fork-Endpunkt `/angebote/{id}/vorschau`, „ENTWURF“ statt Nummer), wie es beim Festschreiben
 * aussähe. Nur solange Haben denselben Stand hat wie Betrieb (wie `geaendert` auf der Seite „Angebot in Haben“): sonst zeigte das PDF
 * einen älteren Stand, und der Inhaber hielte ihn für den aktuellen.
 */
export async function angebotVorschau(db: Db, angebotId: string): Promise<Uint8Array> {
  pruefe(angebotsId, angebotId);
  const [kopf] = await db.select().from(angebot).where(eq(angebot.id, angebotId));
  if (!kopf) throw new PdfFehler("Das Angebot gibt es nicht", 404);
  if (kopf.status !== "entwurf") throw new PdfFehler("Das Angebot ist kein Entwurf mehr. Sein PDF steht unter „PDF ansehen“.", 409);
  const habenId = kopf.habenAngebotId;
  if (!habenId) throw new PdfFehler("Es gibt noch keinen Entwurf in Haben.", 409);
  try {
    const q = await habenClient().angebote.lesen(habenId);
    if (!q) throw new PdfFehler("Den Entwurf gibt es in Haben nicht mehr.", 404);
    if (kopf.geaendertAm.getTime() > new Date(q.updatedAt).getTime()) throw new PdfFehler("Erst Entwurf aktualisieren, dann zeigt das PDF den Stand.", 409);
    return await habenClient().angebote.vorschau(habenId);
  } catch (error) {
    if (error instanceof PdfFehler) throw error;
    throw new PdfFehler(habenFehlerText(error, RECHT), 502);
  }
}
