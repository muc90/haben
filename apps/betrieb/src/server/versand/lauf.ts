// Der Versand-Lauf des Innenteils, jede Minute (Plugin hintergrund.ts): offene Annahmen verarbeiten und Terminvorschläge mit der
// Plantafel abgleichen. Läuft unabhängig von BETRIEB_ANFRAGEN_LAUF; zwei Läufe zugleich (auch in zwei Prozessen) schaden nicht, die
// Sperren je Annahme und Schritt halten sie auseinander (verarbeiten.ts).
import { asc, isNull, or } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { annahme } from "../db/schema-versand.ts";
import type { MailTransport } from "../mail/versand.ts";
import { annahmeVerarbeiten, fehlerLog } from "./verarbeiten.ts";
import { vorschlaegeAbgleichen } from "./vorschlaege.ts";

/** Je Lauf höchstens so viele Annahmen; der Rest kommt im nächsten Lauf dran */
const GRENZE = 20;

export type VersandLaufErgebnis = { annahmen: number; meldungen: number; vorschlaege: number };

/**
 * Ein Durchgang: Annahmen mit einer offenen Marke, die älteste zuerst; ein Fehler bei einer hält die anderen nicht auf.
 * `annahmen` zählt die ohne Fehler durchgelaufenen. `meldungen` (Meldungen der Kunden) kommt später dazu.
 */
export async function versandLauf(db: Db, jetzt: Date, transport?: MailTransport): Promise<VersandLaufErgebnis> {
  const offen = await db
    .select({ id: annahme.id })
    .from(annahme)
    .where(or(isNull(annahme.verarbeitetAm), isNull(annahme.habenGemeldetAm), isNull(annahme.bestaetigtAm)))
    .orderBy(asc(annahme.angenommenAm), asc(annahme.id))
    .limit(GRENZE);
  let annahmen = 0;
  for (const { id } of offen) {
    try {
      await annahmeVerarbeiten(db, id, transport, jetzt);
      annahmen += 1;
    } catch (error) {
      fehlerLog("annahme", id, error);
    }
  }
  const vorschlaege = await vorschlaegeAbgleichen(db, jetzt);
  return { annahmen, meldungen: 0, vorschlaege };
}

let laeuft = false;

/** Für das Plugin: Überlappende Läufe im selben Prozess werden übersprungen, Fehler brechen die Schleife nicht ab */
export async function versandLaufGeschuetzt(db: Db): Promise<void> {
  if (laeuft) return;
  laeuft = true;
  try {
    await versandLauf(db, new Date());
  } catch (error) {
    console.error("Versand-Lauf fehlgeschlagen", { fehler: error instanceof Error ? error.name : typeof error });
  } finally {
    laeuft = false;
  }
}
