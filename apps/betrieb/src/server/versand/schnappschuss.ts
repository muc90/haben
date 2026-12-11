// Schnappschuss eines festgeschriebenen Angebots für den Kundenteil: der kennt weder Haben noch das Schema `innen`. Zeilen und Summe
// kommen aus Haben (maßgeblich), Einsatzort, Dauer und Rechtstexte aus Betrieb.
import { eq } from "drizzle-orm";
import type { VersandInhalt, VersandZeile } from "../../lib/annahme.ts";
import { leistungsort } from "../../lib/angebot-blatt.ts";
import { zeilenBetrag } from "../../lib/haben-angebot.ts";
import { uuid } from "../angebote/eingabe.ts";
import { habenFehlerText } from "../angebote/kunde.ts";
import type { Db } from "../db/index.ts";
import { anfrage, angebot, objekt } from "../db/schema.ts";
import { rechtstexteLaden } from "../einstellungen/rechtstexte.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { type HabenAngebot, type HabenKontakt, habenClient } from "../haben/client.ts";
import { kalkulationMinuten } from "../plan/auftraege.ts";

const angebotsId = uuid("Die Angebots-ID ist ungültig");
export const NICHT_FEST = "Das Angebot ist noch nicht festgeschrieben.";

/** Liest aus Haben; jeder Fehler wird zur Meldung für den Inhaber („Haben ist gerade nicht erreichbar.“ …) */
export async function ausHaben<T>(arbeit: () => Promise<T>): Promise<T> {
  try {
    return await arbeit();
  } catch (error) {
    throw error instanceof EingabeFehler ? error : new EingabeFehler(habenFehlerText(error, "Angebote lesen"));
  }
}

/** Kopf des Angebots mit Anfrage und Einsatzort; wirft, wenn es fehlt oder nicht festgeschrieben ist */
export async function festesAngebot(db: Db, angebotId: string) {
  pruefe(angebotsId, angebotId);
  const [kopf] = await db
    .select({ a: angebot, anfrageName: anfrage.name, objekt })
    .from(angebot)
    .innerJoin(anfrage, eq(anfrage.id, angebot.anfrageId))
    .leftJoin(objekt, eq(objekt.id, angebot.objektId))
    .where(eq(angebot.id, angebotId));
  if (!kopf) throw new EingabeFehler("Das Angebot gibt es nicht");
  const { a } = kopf;
  if (a.status === "ersetzt") throw new EingabeFehler("Das Angebot wurde ersetzt. Verschicke das neue Angebot.");
  if (a.status !== "festgeschrieben" || !a.habenAngebotId || !a.habenNummer || !a.gueltigBis) throw new EingabeFehler(NICHT_FEST);
  return { ...kopf, a: { ...a, habenAngebotId: a.habenAngebotId, habenNummer: a.habenNummer, gueltigBis: a.gueltigBis } };
}

/** Zeilenbetrag brutto: bei Preisen inkl. USt wie in Haben, sonst mit dem Steuersatz der Zeile (Basispunkte), auf Cent gerundet */
const brutto = (q: HabenAngebot, l: HabenAngebot["lines"][number]) => {
  const betrag = zeilenBetrag(l.quantity, l.unitPrice);
  return q.priceMode === "brutto" ? betrag : Math.round((betrag * (10_000 + l.taxRate)) / 10_000);
};

/** Zeilen wie im PDF von Haben: `nr` ist die Positionsnummer in Haben (die Annahme meldet sie als `choices` zurück) */
function zeilenAus(q: HabenAngebot): VersandZeile[] {
  return q.lines.map((l) => ({
    nr: l.position,
    text: l.description,
    detail: l.detail.trim() || null,
    bruttoCent: brutto(q, l),
    optional: l.kind === "optional",
    arbeitskosten: l.arbeitskosten,
  }));
}

/** Schnappschuss aus Angebot und Kontakt in Haben; `kontakt` null, wenn Haben ihn nicht mehr kennt (dann der Name der Anfrage) */
export async function schnappschussAus(
  db: Db,
  kopf: Awaited<ReturnType<typeof festesAngebot>>,
  q: HabenAngebot,
  kontakt: HabenKontakt | null,
): Promise<VersandInhalt> {
  const name = kontakt?.name.trim() || kopf.anfrageName;
  const [minuten, rechtstexte] = await Promise.all([kalkulationMinuten(db, kopf.a.id), rechtstexteLaden(db)]);
  return {
    nummer: kopf.a.habenNummer,
    name,
    anrede: `Guten Tag ${name}`,
    einsatzort: leistungsort(kopf.objekt),
    zeilen: zeilenAus(q),
    // Das Brutto, mit dem Haben festgeschrieben hat; Habens Antwort nur, falls Betrieb es (aus alten Zeiten) nicht kennt
    summeCent: kopf.a.habenBruttoCent ?? q.gross,
    dauerMinuten: minuten.gesamt,
    rechtstexte,
  };
}

/** Das Angebot, wie der Kunde es beim Versand bekommt: nur für ein festgeschriebenes Angebot */
export async function schnappschuss(db: Db, angebotId: string): Promise<VersandInhalt> {
  const kopf = await festesAngebot(db, angebotId);
  const { habenAngebotId, habenKontaktId } = kopf.a;
  const [q, kontakt] = await ausHaben(() =>
    Promise.all([habenClient().angebote.lesen(habenAngebotId), habenKontaktId ? habenClient().kontakte.lesen(habenKontaktId) : null]),
  );
  if (!q) throw new EingabeFehler("Das Angebot gibt es in Haben nicht mehr.");
  return schnappschussAus(db, kopf, q, kontakt);
}
