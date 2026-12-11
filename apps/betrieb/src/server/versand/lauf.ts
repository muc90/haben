// Der Versand-Lauf des Innenteils, jede Minute (Plugin hintergrund.ts): offene Annahmen verarbeiten, Meldungen und neu gewählte
// Termine von „Ihr Auftrag“ (meldungen.ts, termin-neu.ts), Terminvorschläge mit der Plantafel abgleichen und Stornos, von denen Haben
// noch nichts weiß, nachmelden (storno.ts). Läuft unabhängig von BETRIEB_ANFRAGEN_LAUF; zwei Läufe zugleich (auch in zwei Prozessen) schaden nicht, die
// Sperren je Annahme und Schritt halten sie auseinander (verarbeiten.ts).
import { and, asc, desc, eq, isNull, notExists, or, sql } from "drizzle-orm";
import { inhaberAdresse } from "../anfragen/hintergrund.ts";
import type { Db } from "../db/index.ts";
import { mailVersand } from "../db/schema.ts";
import { annahme, versand } from "../db/schema-versand.ts";
import { kennungTreffer, type MailTransport, mailEingerichtet } from "../mail/versand.ts";
import { annahmeStand, etwasDran, wasIstDran } from "./lauf-stand.ts";
import { meldungenVerarbeiten } from "./meldungen.ts";
import { stornosNachmelden } from "./storno.ts";
import { neueTermineVerarbeiten } from "./termin-neu.ts";
import { annahmeVerarbeiten, fehlerLog } from "./verarbeiten.ts";
import { vorschlaegeAbgleichen } from "./vorschlaege.ts";

/** Je Lauf höchstens so viele Annahmen; der Rest kommt im nächsten Lauf dran */
const GRENZE = 20;

/** `stornos`: Stornos, die Haben in diesem Lauf erfuhr (storno.ts) */
export type VersandLaufErgebnis = { annahmen: number; meldungen: number; vorschlaege: number; stornos: number };

/**
 * Annahmen, bei denen noch etwas fehlt: eine Marke oder (online, von Hand nur bei belegtem Block) die Mail „Angebot angenommen“ an den
 * Inhaber, solange sie dran sein kann (`inhaberMailFaellig`; nicht nach einem Storno). Die ohne Auftrag zuerst, dann
 * die älteste. Was davon jetzt dran ist, entscheidet `wasIstDran`: Wer nur auf etwas wartet, das jetzt nicht geht (Wartezeit nach einem
 * Fehlschlag, keine Adresse, kein E-Mail-Zugang, Bestätigung eingestellt), nimmt keinem anderen den Platz.
 */
export async function annahmenDran(db: Db, jetzt: Date): Promise<string[]> {
  const angenommen = kennungTreffer(sql`'annahme:' || ${annahme.id} || ':angenommen'`);
  // Die Mail „angenommen“ ist noch dran: nicht angekommen, der erste Fehlschlag keine 24 Stunden her, der Versand nicht storniert
  const inhaberMailOffen = and(
    notExists(db.select({ x: sql`1` }).from(mailVersand).where(sql`${mailVersand.art} = 'kunde_meldung' and ${mailVersand.ok} and ${angenommen}`)),
    notExists(
      db
        .select({ x: sql`1` })
        .from(mailVersand)
        .where(
          sql`${mailVersand.art} = 'kunde_meldung' and not ${mailVersand.ok} and ${angenommen} and ${mailVersand.erstelltAm} <= now() - interval '24 hours'`,
        ),
    ),
    notExists(
      db
        .select({ x: sql`1` })
        .from(versand)
        .where(and(eq(versand.id, annahme.versandId), eq(versand.beendet, "storniert"))),
    ),
  );
  const kandidaten = await db
    .select()
    .from(annahme)
    .where(
      or(
        isNull(annahme.verarbeitetAm),
        isNull(annahme.habenGemeldetAm),
        isNull(annahme.bestaetigtAm),
        // Zusagen von Hand bekommen die Mail „Angebot angenommen“ an den Inhaber nur bei belegtem Block (lauf-stand.ts)
        and(or(eq(annahme.weg, "online"), eq(annahme.terminBelegt, true)), inhaberMailOffen),
      ),
    )
    .orderBy(desc(sql`${annahme.verarbeitetAm} is null`), asc(annahme.angenommenAm), asc(annahme.id));
  const mail = mailEingerichtet();
  const o = { mail, inhaber: mail && (await inhaberAdresse(db)) !== undefined };
  const ids: string[] = [];
  for (const a of kandidaten) {
    if (ids.length >= GRENZE) break;
    if (etwasDran(wasIstDran(await annahmeStand(db, a), jetzt, o))) ids.push(a.id);
  }
  return ids;
}

/**
 * Ein Durchgang: die Annahmen, bei denen etwas dran ist, höchstens 20; ein Fehler bei einer hält die anderen nicht auf. `annahmen`
 * zählt die ohne Fehler durchgelaufenen. Danach die Meldungen der Kunden von „Ihr Auftrag“ und die dort gewählten Termine;
 * `meldungen` zählt beide, bei denen etwas getan wurde.
 */
export async function versandLauf(db: Db, jetzt: Date, transport?: MailTransport): Promise<VersandLaufErgebnis> {
  let annahmen = 0;
  // Scheitert schon das Sammeln, laufen Meldungen und Abgleich trotzdem
  const ids = await annahmenDran(db, jetzt).catch((error: unknown) => {
    console.error("Versand-Lauf: Annahmen nicht gesammelt", { fehler: error instanceof Error ? error.name : typeof error });
    return [] as string[];
  });
  for (const id of ids) {
    try {
      await annahmeVerarbeiten(db, id, transport, jetzt);
      annahmen += 1;
    } catch (error) {
      fehlerLog("annahme", id, error);
    }
  }
  const mail = mailEingerichtet();
  const u = { jetzt, transport, mail, an: mail ? await inhaberAdresse(db) : undefined };
  const meldungen = (await meldungenVerarbeiten(db, u)) + (await neueTermineVerarbeiten(db, u));
  const vorschlaege = await vorschlaegeAbgleichen(db, jetzt);
  const stornos = await stornosNachmelden(db, jetzt);
  return { annahmen, meldungen, vorschlaege, stornos };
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
