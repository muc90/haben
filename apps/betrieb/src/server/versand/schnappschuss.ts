// Schnappschuss eines festgeschriebenen Angebots für den Kundenteil: der kennt weder Haben noch das Schema `innen`. Zeilen und Summe
// kommen aus Haben (maßgeblich), Einsatzort, Dauer, Rechtstexte, Blockzeiten und die Aufstellung der Mengen aus Betrieb.
import { eq } from "drizzle-orm";
import type { VersandInhalt, VersandZeile } from "../../lib/annahme.ts";
import { leistungsort } from "../../lib/angebot-blatt.ts";
import { zeilenBetrag } from "../../lib/haben-angebot.ts";
import { uuid } from "../angebote/eingabe.ts";
import { habenFehlerText } from "../angebote/kunde.ts";
import type { Db } from "../db/index.ts";
import { anfrage, angebot, objekt } from "../db/schema.ts";
import { planungLaden } from "../einstellungen/planung.ts";
import { rechtstexteLaden } from "../einstellungen/rechtstexte.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { type HabenAngebot, type HabenKontakt, habenClient } from "../haben/client.ts";
import { kalkulationMinuten } from "../plan/auftraege.ts";
import { anlageDaten } from "./anlage.ts";

const angebotsId = uuid("Die Angebots-ID ist ungültig");
export const NICHT_FEST = "Das Angebot ist noch nicht festgeschrieben.";
/** Ohne Arbeitszeit ließe sich aus der Annahme kein Auftrag anlegen (`auftragAnlegen` braucht die Minuten der Kalkulation) */
export const KEINE_ARBEITSZEIT = "Die Kalkulation hat keine Arbeitszeit. Trage im Rechner die Zeiten ein, bevor du das Angebot verschickst.";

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
    .select({ a: angebot, anfrageName: anfrage.name, anfrageEmail: anfrage.email, objekt })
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

export type FestesAngebot = Awaited<ReturnType<typeof festesAngebot>>;

/** Was der Kunde auf seiner Seite sieht, muss das PDF aus Haben sein: Arten, die Betrieb nicht darstellt, gehen nicht raus */
function unpassend(l: HabenAngebot["lines"][number]): string | null {
  if (l.kind === "alternative") return "Alternative";
  if (l.kind !== null && l.kind !== "optional") return String(l.kind);
  return l.hidePrice ? "Preis ausgeblendet" : null;
}

/**
 * Zeilen wie im PDF von Haben: `nr` ist die Positionsnummer in Haben (die Annahme meldet sie als `choices` zurück). Nur Bruttopreise:
 * Betrieb legt seine Entwürfe immer so an (entwurf.ts), ein anderes Angebot wird abgelehnt, statt Beträge umzurechnen, die nicht zum
 * PDF passten. Die Zeilen ohne die optionalen müssen genau die Summe ergeben; ein Rabatt in Haben etwa ergäbe sie nicht.
 */
export function versandZeilen(q: HabenAngebot, summeCent: number): VersandZeile[] {
  if (q.priceMode !== "brutto")
    throw new EingabeFehler("Dieses Angebot ist in Haben nicht mit Bruttopreisen angelegt. Lege es über „Neues Angebot daraus“ neu an.");
  for (const l of q.lines) {
    const grund = unpassend(l);
    if (grund)
      throw new EingabeFehler(
        `Dieses Angebot enthält in Haben eine Position, die Betrieb nicht verschicken kann (Pos. ${l.position}: ${grund}). Ändere es in Haben oder lege es neu an.`,
      );
  }
  const zeilen = q.lines.map((l) => ({
    nr: l.position,
    text: l.description,
    detail: l.detail.trim() || null,
    bruttoCent: zeilenBetrag(l.quantity, l.unitPrice),
    optional: l.kind === "optional",
    arbeitskosten: l.arbeitskosten,
    ustBp: l.taxRate,
  }));
  const summe = zeilen.filter((z) => !z.optional).reduce((s, z) => s + z.bruttoCent, 0);
  if (summe !== summeCent) throw new EingabeFehler("Die Positionen ergeben nicht die Summe aus Haben.");
  return zeilen;
}

/** Schnappschuss aus Angebot und Kontakt in Haben; `kontakt` null, wenn Haben ihn nicht mehr kennt (dann der Name der Anfrage) */
export async function schnappschussAus(
  db: Db,
  kopf: Awaited<ReturnType<typeof festesAngebot>>,
  q: HabenAngebot,
  kontakt: HabenKontakt | null,
): Promise<VersandInhalt> {
  const name = kontakt?.name.trim() || kopf.anfrageName;
  // Das Brutto, mit dem Haben festgeschrieben hat; Habens Antwort nur, falls Betrieb es (aus alten Zeiten) nicht kennt
  const summeCent = kopf.a.habenBruttoCent ?? q.gross;
  const zeilen = versandZeilen(q, summeCent);
  const [minuten, rechtstexte, planung, anlage] = await Promise.all([
    kalkulationMinuten(db, kopf.a.id),
    rechtstexteLaden(db),
    planungLaden(db),
    anlageDaten(db, kopf.a.id),
  ]);
  return {
    nummer: kopf.a.habenNummer,
    name,
    anrede: `Guten Tag ${name}`,
    einsatzort: leistungsort(kopf.objekt),
    zeilen,
    summeCent,
    dauerMinuten: minuten.gesamt,
    rechtstexte,
    // Der Kundenteil kann die Einstellungen der Plantafel nicht lesen: Er zeigt die Blöcke („8–12 Uhr“) mit den Zeiten vom Versand
    zeiten: { vormittagAb: planung.vormittagAb, nachmittagAb: planung.nachmittagAb, blockMinuten: planung.blockMinuten },
    anlage: anlage.leistungen,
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
