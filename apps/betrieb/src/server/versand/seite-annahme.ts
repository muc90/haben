// Stand einer Annahme für die Seite „Angebot in Haben“: wer wann auf welchem Weg zugesagt hat, Termin, ob Haben Bescheid weiß und wo
// die Bestätigung steht. Welche Knöpfe die Karte dazu zeigt („Bestätigung drucken“, „Übergeben“, „Bestätigung erneut senden“),
// folgt aus `bestaetigung.stand`.
import { and, desc, eq } from "drizzle-orm";
import { type GewaehlteOption, gewaehlteOptionen, summeMitOptionen, type Termin } from "../../lib/annahme.ts";
import { heute } from "../../lib/plan/datum.ts";
import type { Db } from "../db/index.ts";
import { mailVersand } from "../db/schema.ts";
import { auftrag } from "../db/schema-plan.ts";
import type { Tx } from "../plan/sperre.ts";
import { annahme, versand } from "../db/schema-versand.ts";
import { bestaetigungLage } from "./lauf-regeln.ts";
import { WARTET_AUF_LAUF_MS } from "../../lib/eingang-auftrag.ts";
import { kalkulationMinuten } from "../plan/auftraege.ts";
import { type Annahme, annahmeStand, bestaetigungArt } from "./lauf-stand.ts";
import { auftragTermin } from "./termin-spiegel.ts";

/**
 * - `zugestellt`: per Mail angekommen (`an`, `am`) oder vom Inhaber übergeben (`an` null)
 * - `unterwegs`: der Lauf ist noch dran (vor dem Auftrag, oder nach einem Fehlschlag wartet er; `fehler` sagt warum)
 * - `ohne_adresse`: keine E-Mail-Adresse, der Inhaber übergibt sie selbst
 * - `aufgegeben`: 24 Stunden nach dem Hinweis „hängt“ versucht der Lauf es nicht mehr
 * - `entfallen`: der Auftrag wurde storniert, bevor eine Bestätigung hinausging (keine per Mail, keine vorher von Hand übergeben; der
 *   Lauf setzt dann nur die Marke)
 */
export type BestaetigungAnzeige = {
  stand: "zugestellt" | "unterwegs" | "ohne_adresse" | "aufgegeben" | "entfallen";
  am: Date | null;
  an: string | null;
  fehler: string | null;
};

export type AnnahmeAnzeige = {
  id: string;
  name: string;
  weg: "online" | "telefon" | "email" | "persoenlich";
  angenommenAm: Date;
  /** Der Einsatz auf der Plantafel; vor dem Anlegen des Auftrags der gewählte Termin; null: Termin folgt */
  termin: Termin | null;
  /** Der Termin, den der Kunde gewählt bzw. der Inhaber eingetragen hat */
  gewaehlt: Termin | null;
  /** Der gewählte Block war beim Anlegen des Auftrags belegt (`termin_belegt`) und es steht noch kein Einsatz auf der Tafel */
  belegt: boolean;
  /** Die optionalen Positionen, die der Kunde dazu gewählt hat, und der Festpreis mit ihnen */
  optionen: GewaehlteOption[];
  summeCent: number;
  /** Nach dem Ablauf des Angebots zum alten Preis angenommen (Zusage von Hand mit Zustimmung des Inhabers) */
  nachAblauf: boolean;
  verarbeitet: boolean;
  /**
   * Der Auftrag ist zwei Minuten nach der Annahme noch nicht angelegt (wie „Bestätigung offen · Auftrag nicht angelegt“ im Eingang);
   * `grund`: was fehlt, soweit Betrieb es aus den Daten sieht, sonst null. Null, solange der Lauf gleich dran ist oder der Auftrag steht.
   */
  haengt: { grund: string | null } | null;
  habenGemeldet: boolean;
  bestaetigung: BestaetigungAnzeige;
};

export const OHNE_ARBEITSZEIT = "In der Kalkulation fehlt die Arbeitszeit; ohne sie legt Betrieb keinen Auftrag an.";

/** Hängt die Annahme (kein Auftrag zwei Minuten danach, Uhr der Datenbank)? Mit dem Grund, den die Daten verraten */
async function haengtLage(db: Db, a: Annahme, angebotId: string, jetzt: Date): Promise<AnnahmeAnzeige["haengt"]> {
  if (a.verarbeitetAm || jetzt.getTime() - a.angenommenAm.getTime() <= WARTET_AUF_LAUF_MS) return null;
  const { gesamt } = await kalkulationMinuten(db, angebotId);
  return { grund: gesamt <= 0 ? OHNE_ARBEITSZEIT : null };
}

/** Der Einsatz, den der Kunde sieht und der Eingang nennt: der nächste ab heute, sind alle vorbei, der letzte (`auftragTermin`) */
async function einsatz(db: Db, angebotId: string): Promise<Termin | null> {
  const [o] = await db.select({ id: auftrag.id }).from(auftrag).where(eq(auftrag.angebotId, angebotId));
  return o ? auftragTermin(db as unknown as Tx, o.id) : null;
}

/** Die letzte erfolgreiche Bestätigung im Protokoll (an wen, wann); null: übergeben oder nie per Mail */
async function zugestellt(db: Db, anfrageId: string, art: ReturnType<typeof bestaetigungArt>) {
  const [m] = await db
    .select({ an: mailVersand.an, am: mailVersand.erstelltAm })
    .from(mailVersand)
    .where(and(eq(mailVersand.anfrageId, anfrageId), eq(mailVersand.art, art), eq(mailVersand.ok, true)))
    .orderBy(desc(mailVersand.erstelltAm))
    .limit(1);
  return m ?? null;
}

/** Die Annahme zum Versand, falls es eine gibt */
export async function annahmeAnzeige(db: Db, versandId: string): Promise<AnnahmeAnzeige | null> {
  const [z] = await db
    .select({ a: annahme, angebotId: versand.angebotId, gueltigBis: versand.gueltigBis, inhalt: versand.inhalt })
    .from(annahme)
    .innerJoin(versand, eq(versand.id, annahme.versandId))
    .where(eq(annahme.versandId, versandId));
  if (!z) return null;
  const a = z.a;
  const s = await annahmeStand(db, a);
  const [plan, mail, [storno]] = await Promise.all([
    einsatz(db, z.angebotId),
    a.bestaetigtAm ? zugestellt(db, s.anfrageId, bestaetigungArt(a.weg)) : null,
    db.select({ am: auftrag.storniertAm }).from(auftrag).where(eq(auftrag.angebotId, z.angebotId)),
  ]);
  const gewaehlt: Termin | null = a.datum && a.block ? { datum: a.datum, block: a.block } : null;
  return {
    id: a.id,
    name: a.name,
    weg: a.weg,
    angenommenAm: a.angenommenAm,
    termin: plan ?? (!a.verarbeitetAm ? gewaehlt : null),
    gewaehlt,
    // Der gespeicherte Ausgang von Schritt 1, nicht der heutige Stand der Tafel (ein später entfernter Einsatz ist kein Belegt)
    belegt: a.terminBelegt === true && plan === null,
    optionen: gewaehlteOptionen(z.inhalt, a.optionen),
    summeCent: summeMitOptionen(z.inhalt, a.optionen),
    nachAblauf: heute(a.angenommenAm) > z.gueltigBis,
    verarbeitet: a.verarbeitetAm !== null,
    haengt: await haengtLage(db, a, z.angebotId, s.jetzt),
    habenGemeldet: a.habenGemeldetAm !== null,
    bestaetigung: bestaetigungAnzeige(s, mail, storno?.am ?? null),
  };
}

/**
 * Wo die Bestätigung steht; `mail`: die erfolgreiche im Protokoll, falls es eine gibt; `storniertAm`: Storno des Auftrags. Entfallen ist
 * sie nur, wenn keine Mail ankam und sie nicht schon vor dem Storno übergeben war (die Marke danach setzt der Lauf beim Storno).
 */
export function bestaetigungAnzeige(
  s: Awaited<ReturnType<typeof annahmeStand>>,
  mail: { an: string; am: Date } | null,
  storniertAm: Date | null = null,
): BestaetigungAnzeige {
  const a = s.annahme;
  const vorherUebergeben = a.bestaetigtAm !== null && storniertAm !== null && a.bestaetigtAm < storniertAm;
  if (s.beendet === "storniert" && !s.bestaetigung.ok && !vorherUebergeben) return { stand: "entfallen", am: null, an: null, fehler: null };
  if (a.bestaetigtAm) return { stand: "zugestellt", am: mail?.am ?? a.bestaetigtAm, an: mail?.an ?? null, fehler: null };
  const fehler = s.bestaetigung.letzterGrund;
  if (!a.verarbeitetAm) return { stand: "unterwegs", am: null, an: null, fehler: null };
  const lage = bestaetigungLage({ bestaetigung: s.bestaetigung, hinweis: s.inhaber["haengt:bestaetigung"], adresse: s.adresse !== "" }, s.jetzt);
  if (lage === "ohne_adresse") return { stand: "ohne_adresse", am: null, an: null, fehler: null };
  return { stand: lage === "eingestellt" ? "aufgegeben" : "unterwegs", am: s.bestaetigung.letzterFehler, an: s.adresse, fehler };
}
