// Was der Versand-Lauf über eine Annahme wissen muss, um zu entscheiden, was dran ist (lauf-regeln.ts): Anfrage, Adresse des Kunden,
// Uhr der Datenbank und der Stand der Mails im Protokoll. Mails an den Inhaber finden sich über ihre Kennung, die Bestätigung über
// Anfrage, Art und Zeit nach `verarbeitet_am` (sie geht erst nach Schritt 1 hinaus; ihre Fehler sieht der Inhaber in der Liste der
// Nachrichten, darum ohne Kennung).
import { and, asc, desc, eq, gte, type SQL, sql } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { anfrage, angebot, mailVersand } from "../db/schema.ts";
import { type annahme, versand } from "../db/schema-versand.ts";
import { kennungTreffer, type MailArt } from "../mail/versand.ts";
import type { Tx } from "../plan/sperre.ts";
import {
  type BestaetigungsLage,
  bestaetigungLage,
  haengtAuftragFaellig,
  haengtBestaetigungFaellig,
  type MailStand,
  OHNE_MAIL,
  versuchFaellig,
  wiederFaellig,
} from "./lauf-regeln.ts";

export type Annahme = typeof annahme.$inferSelect;
type Lesend = Db | Tx;

/** Art der Bestätigung im Mailprotokoll: online angenommen oder vom Inhaber eingetragen (Zusage von Hand) */
export const bestaetigungArt = (weg: Annahme["weg"]) => (weg === "online" ? ("annahme_bestaetigung" as const) : ("zusage_bestaetigung" as const));

export type InhaberMail = "angenommen" | "haengt:auftrag" | "haengt:bestaetigung";

/** „annahme:<id>:angenommen“: ohne Daten des Kunden, steht im Protokoll (mailSenden mit `kennung`) */
export const kennung = (annahmeId: string, was: InhaberMail) => `annahme:${annahmeId}:${was}`;

export type AnnahmeStand = {
  annahme: Annahme;
  anfrageId: string;
  /** Uhr der Datenbank, mit der auch das Mailprotokoll schreibt */
  jetzt: Date;
  /** Adresse für die Bestätigung; leer: keine */
  adresse: string;
  bestaetigung: MailStand;
  inhaber: Record<InhaberMail, MailStand>;
  /** Der Versand ist beendet (Storno): Bestätigung und Hinweise „hängt“ gehen dann nicht mehr hinaus */
  beendet: "storniert" | "ersetzt" | null;
};

/** Stand einer Mail der Anfrage (Art und Bedingung, etwa eine Kennung) im Protokoll, mit der Uhr der Datenbank */
export async function mailStand(db: Lesend, anfrageId: string, art: MailArt, bedingung: SQL | undefined) {
  const erstellt = (filter: SQL) => sql`${filter}`.mapWith(mailVersand.erstelltAm);
  const [z] = await db
    .select({
      jetzt: erstellt(sql`now()`),
      ok: sql<boolean | null>`bool_or(${mailVersand.ok})`,
      okAm: erstellt(sql`min(${mailVersand.erstelltAm}) filter (where ${mailVersand.ok})`),
      fehlversuche: sql<number>`(count(*) filter (where not ${mailVersand.ok}))::int`,
      ersterFehler: erstellt(sql`min(${mailVersand.erstelltAm}) filter (where not ${mailVersand.ok})`),
      letzterFehler: erstellt(sql`max(${mailVersand.erstelltAm}) filter (where not ${mailVersand.ok})`),
      letzterGrund: sql<string | null>`(array_agg(${mailVersand.fehler} order by ${mailVersand.erstelltAm} desc) filter (where not ${mailVersand.ok}))[1]`,
    })
    .from(mailVersand)
    .where(and(eq(mailVersand.anfrageId, anfrageId), eq(mailVersand.art, art), bedingung));
  const { jetzt, ...stand } = z ?? { jetzt: new Date(), ...OHNE_MAIL };
  return { jetzt: jetzt ?? new Date(), stand: { ...stand, ok: stand.ok === true } as MailStand };
}

/**
 * Empfänger der Mails an den Kunden nach der Annahme (Bestätigung, Widerruf, Termine, Storno), für den Dialog der Zusage wie für den Lauf
 * und die Seite. In dieser Reihenfolge die erste nicht leere:
 * - `kontakt`: die E-Mail des Kontakts in Haben. Nur zusage.ts und seite.ts fragen Haben gerade; der Lauf (`annahmeStand`) gibt dafür
 *   `annahme.bestaetigung_an` mit, bei einer Zusage von Hand die Adresse, die der Inhaber im Dialog sah (online leer);
 * - `frueher`: die Adresse eines früheren Versuchs der Bestätigung (sie wurde ja so bestimmt);
 * - `angebot`: die, an die die Mail mit dem Angebot dieses Versands ging;
 * - `anfrage`: die der Anfrage.
 * Leer: keine Adresse.
 */
export const bestaetigungAn = (k: { kontakt?: string | null; frueher?: string | null; angebot?: string | null; anfrage?: string | null }): string =>
  [k.kontakt, k.frueher, k.angebot, k.anfrage].map((x) => x?.trim() ?? "").find((x) => x !== "") ?? "";

/** Die Mail mit dem Angebot dieses Versands: die erste gelungene seit `verschickt_am` (ältere gehören zu früheren Angeboten der Anfrage) */
export async function angebotMailAn(db: Lesend, anfrageId: string, verschicktAm: Date): Promise<string | null> {
  const [m] = await db
    .select({ an: mailVersand.an })
    .from(mailVersand)
    .where(and(eq(mailVersand.anfrageId, anfrageId), eq(mailVersand.art, "angebot"), eq(mailVersand.ok, true), gte(mailVersand.erstelltAm, verschicktAm)))
    .orderBy(asc(mailVersand.erstelltAm))
    .limit(1);
  return m?.an ?? null;
}

/** Die Adresse des letzten Versuchs der Bestätigung dieser Annahme (ab `verarbeitet_am`) */
async function frueherAn(db: Lesend, anfrageId: string, a: Annahme): Promise<string | null> {
  if (!a.verarbeitetAm) return null;
  const [m] = await db
    .select({ an: mailVersand.an })
    .from(mailVersand)
    .where(and(eq(mailVersand.anfrageId, anfrageId), eq(mailVersand.art, bestaetigungArt(a.weg)), gte(mailVersand.erstelltAm, a.verarbeitetAm)))
    .orderBy(desc(mailVersand.erstelltAm))
    .limit(1);
  return m?.an ?? null;
}

/** Der Stand einer (schon gelesenen, unter Sperre: frischen) Annahme */
export async function annahmeStand(db: Lesend, a: Annahme): Promise<AnnahmeStand> {
  const [k] = await db
    .select({ anfrageId: angebot.anfrageId, email: anfrage.email, verschicktAm: versand.verschicktAm, beendet: versand.beendet })
    .from(versand)
    .innerJoin(angebot, eq(angebot.id, versand.angebotId))
    .innerJoin(anfrage, eq(anfrage.id, angebot.anfrageId))
    .where(eq(versand.id, a.versandId));
  if (!k) throw new Error("Versand oder Anfrage zur Annahme fehlt");
  const inhaber = (was: InhaberMail) => mailStand(db, k.anfrageId, "kunde_meldung", kennungTreffer(kennung(a.id, was)));
  const [frueher, angebotAn, bestaetigung, angenommen, haengtAuftrag, haengtBestaetigung] = await Promise.all([
    frueherAn(db, k.anfrageId, a),
    angebotMailAn(db, k.anfrageId, k.verschicktAm),
    a.verarbeitetAm ? mailStand(db, k.anfrageId, bestaetigungArt(a.weg), gte(mailVersand.erstelltAm, a.verarbeitetAm)) : null,
    inhaber("angenommen"),
    inhaber("haengt:auftrag"),
    inhaber("haengt:bestaetigung"),
  ]);
  return {
    annahme: a,
    anfrageId: k.anfrageId,
    jetzt: angenommen.jetzt,
    adresse: bestaetigungAn({ kontakt: a.bestaetigungAn, frueher, angebot: angebotAn, anfrage: k.email }),
    bestaetigung: bestaetigung?.stand ?? OHNE_MAIL,
    inhaber: { angenommen: angenommen.stand, "haengt:auftrag": haengtAuftrag.stand, "haengt:bestaetigung": haengtBestaetigung.stand },
    beendet: k.beendet ?? null,
  };
}

export type Dran = {
  auftrag: boolean;
  haengtAuftrag: boolean;
  inhaber: boolean;
  haben: boolean;
  bestaetigung: BestaetigungsLage | null;
  haengtBestaetigung: boolean;
};

/**
 * Was bei der Annahme jetzt dran ist. `mail`: E-Mail-Zugang eingerichtet, `inhaber`: es gibt eine Adresse des Inhabers. `jetzt` ist die
 * Uhr des Laufs (Versuche im Speicher), die Mails rechnen mit der Uhr der Datenbank (`s.jetzt`).
 */
export function wasIstDran(s: AnnahmeStand, jetzt: Date, o: { mail: boolean; inhaber: boolean }): Dran {
  const a = s.annahme;
  const offen = a.verarbeitetAm !== null && a.bestaetigtAm === null;
  // Nach dem Storno bestätigt niemand mehr einen Auftrag, den es nicht mehr gibt: nur die Marke, kein Hinweis „hängt“
  const storniert = s.beendet === "storniert";
  const lage = !offen
    ? null
    : storniert
      ? "markieren"
      : bestaetigungLage({ bestaetigung: s.bestaetigung, hinweis: s.inhaber["haengt:bestaetigung"], adresse: s.adresse !== "" }, s.jetzt);
  const anInhaber = o.mail && o.inhaber && !storniert;
  return {
    auftrag: !a.verarbeitetAm && versuchFaellig("auftrag", a.id, jetzt),
    haengtAuftrag: anInhaber && haengtAuftragFaellig({ ...a, hinweis: s.inhaber["haengt:auftrag"] }, s.jetzt),
    // Eine Zusage von Hand hat der Inhaber selbst eingetragen: keine Mail „Angebot angenommen“ an ihn, außer ihr Block war belegt
    // (dann mit der Bitte um neue Termine, bis sie einmal ankam)
    inhaber:
      anInhaber &&
      (a.weg === "online" || a.terminBelegt === true) &&
      a.verarbeitetAm !== null &&
      !s.inhaber.angenommen.ok &&
      wiederFaellig(s.inhaber.angenommen, s.jetzt),
    haben: a.verarbeitetAm !== null && !a.habenGemeldetAm && versuchFaellig("haben", a.id, jetzt),
    bestaetigung: lage === "markieren" || (lage === "senden" && o.mail) ? lage : null,
    haengtBestaetigung: anInhaber && offen && haengtBestaetigungFaellig({ bestaetigung: s.bestaetigung, hinweis: s.inhaber["haengt:bestaetigung"] }, s.jetzt),
  };
}

export const etwasDran = (d: Dran): boolean => Object.values(d).some((x) => x !== false && x !== null);
