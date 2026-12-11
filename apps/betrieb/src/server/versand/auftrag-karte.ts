// Lesemodell der Karte „Auftrag“ im Reiter Termine einer Anfrage (und der Links im Reiter Dokumente): der Auftrag aus einem
// angenommenen Angebot mit Stand, Termin auf der Tafel, neuen Vorschlägen und gewähltem Termin, den Meldungen des Kunden, Storno und
// ob Haben davon weiß, dazu die Adresse für Mails. Ohne Annahme (Auftrag von Hand) gibt es keine Karte. Dazu „Erledigt“ an einer Meldung.
import { and, asc, desc, eq, isNull, ne, sql } from "drizzle-orm";
import {
  type BlockZeiten,
  type GewaehlteOption,
  gewaehlteOptionen,
  type Kundenart,
  type MeldungArt,
  summeMitOptionen,
  type Termin,
  widerrufBis,
} from "../../lib/annahme.ts";
import type { StornoGrund } from "../../lib/auftrag-stand.ts";
import { heute as heuteVon } from "../../lib/plan/datum.ts";
import type { Db } from "../db/index.ts";
import { angebot, mailVersand } from "../db/schema.ts";
import { auftrag } from "../db/schema-plan.ts";
import { annahme, buchung, meldung, terminvorschlag, versand } from "../db/schema-versand.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";
import { neueTermineAb } from "../kunde/auftrag.ts";
import type { Tx } from "../plan/sperre.ts";
import { type Annahme, annahmeStand } from "./lauf-stand.ts";
import { type HabenFehler, stornoHabenFehler } from "./storno.ts";
import { auftragTermin } from "./termin-spiegel.ts";

export type AuftragMeldung = { id: string; art: MeldungArt; erstelltAm: Date; name: string | null; text: string | null; bearbeitetAm: Date | null };

export type AuftragKarteDaten = {
  id: string;
  angebotId: string;
  versandId: string;
  annahmeId: string;
  status: "offen" | "eingeplant" | "erledigt" | "storniert";
  storniertAm: Date | null;
  stornoGrund: StornoGrund | null;
  /** Haben führt das Angebot als abgelehnt; nur nach einem Storno von Bedeutung */
  habenGemeldet: boolean;
  nummer: string;
  name: string;
  /** Mit den gewählten optionalen Positionen */
  summeCent: number;
  /** Die optionalen Positionen, die der Kunde dazu gewählt hat */
  optionen: GewaehlteOption[];
  kundenart: Kundenart;
  angenommenAm: Date;
  weg: Annahme["weg"];
  /** Der Nachweis der Annahme liegt ab (`auftrag.nachweis_datei`) */
  nachweis: boolean;
  anlage: boolean;
  sofortBeginnen: boolean | null;
  fruehestens: string | null;
  /** Letzter Tag der Widerrufsfrist; null bei Firmenkunden */
  widerrufBis: string | null;
  /** Einsatz auf der Tafel, wie der Kunde ihn sieht */
  termin: Termin | null;
  ausgefallenAm: string | null;
  /** Vom Kunden gewählt, vom Lauf noch nicht eingetragen */
  gewaehlt: Termin | null;
  vorschlaege: Termin[];
  /** Offene Meldungen und alle Widerrufe, älteste zuerst */
  meldungen: AuftragMeldung[];
  zeiten: BlockZeiten | undefined;
  /** Wohin Mails an den Kunden gehen; null: keine Adresse */
  kundeMail: string | null;
  /** Die letzte Mail zum Storno */
  stornoMail: { ok: boolean; fehler: string | null; an: string; am: Date } | null;
  /** Erster Tag, den neue Vorschläge haben dürfen (`neueTermineAb`: nach heute, bei Privatkunden ohne „sofort“ nach der Frist) */
  vorschlaegeAb: string;
  /** Nach dem Storno: Haben weiß es noch nicht, weil es nicht erreichbar ist oder die Änderung ablehnt (storno.ts) */
  habenFehler: HabenFehler | null;
};

async function versandTeile(db: Db, versandId: string) {
  return Promise.all([
    db.select({ datum: buchung.datum, block: buchung.block }).from(buchung).where(eq(buchung.versandId, versandId)),
    db
      .select({ datum: terminvorschlag.datum, block: terminvorschlag.block })
      .from(terminvorschlag)
      .where(eq(terminvorschlag.versandId, versandId))
      .orderBy(asc(terminvorschlag.datum), desc(terminvorschlag.block)),
    db
      .select({ id: meldung.id, art: meldung.art, erstelltAm: meldung.erstelltAm, name: meldung.name, text: meldung.text, bearbeitetAm: meldung.bearbeitetAm })
      .from(meldung)
      .where(eq(meldung.versandId, versandId))
      .orderBy(asc(meldung.erstelltAm)),
  ]);
}

async function stornoMailVon(db: Db, anfrageId: string, versandId: string) {
  const [m] = await db
    .select({ ok: mailVersand.ok, fehler: mailVersand.fehler, an: mailVersand.an, am: mailVersand.erstelltAm })
    .from(mailVersand)
    .where(and(eq(mailVersand.anfrageId, anfrageId), eq(mailVersand.art, "storno"), eq(mailVersand.kennung, `storno:${versandId}`)))
    .orderBy(desc(mailVersand.erstelltAm))
    .limit(1);
  return m ?? null;
}

/** Das aktuelle Angebot der Anfrage (das jüngste nicht ersetzte, wie im Eingang), als Teilabfrage */
const aktuellesAngebot = (db: Db, anfrageId: string) =>
  db
    .select({ id: angebot.id })
    .from(angebot)
    .where(and(eq(angebot.anfrageId, anfrageId), ne(angebot.status, "ersetzt")))
    .orderBy(desc(angebot.erstelltAm))
    .limit(1);

/**
 * Die Karte zum Auftrag des aktuellen Angebots, wenn er aus einer Annahme kam; null ohne. Ein stornierter Auftrag eines ersetzten
 * Angebots gehört zur Geschichte der Anfrage, nicht auf die Karte.
 */
export async function auftragKarte(db: Db, anfrageId: string, jetzt: Date = new Date()): Promise<AuftragKarteDaten | null> {
  const aktuell = aktuellesAngebot(db, anfrageId);
  const [k] = await db
    .select({ auftrag, versand, a: annahme })
    .from(auftrag)
    .innerJoin(versand, eq(versand.angebotId, auftrag.angebotId))
    .innerJoin(annahme, eq(annahme.versandId, versand.id))
    .where(and(eq(auftrag.anfrageId, anfrageId), eq(auftrag.angebotId, sql`(${aktuell})`)))
    .limit(1);
  if (!k) return null;
  const { auftrag: o, versand: v, a } = k;
  const [[gewaehlt], vorschlaege, meldungen] = await versandTeile(db, v.id);
  const [termin, s, stornoMail] = await Promise.all([auftragTermin(db as unknown as Tx, o.id, jetzt), annahmeStand(db, a), stornoMailVon(db, anfrageId, v.id)]);
  const kundenart = v.kundenart ?? "privat";
  const sofort = a.sofortBeginnen === true || meldungen.some((m) => m.art === "sofort_beginnen");
  const ab = neueTermineAb({ art: kundenart, angenommenAm: a.angenommenAm.toISOString(), sofort }, heuteVon(jetzt));
  return {
    id: o.id,
    angebotId: o.angebotId,
    versandId: v.id,
    annahmeId: a.id,
    status: o.status,
    storniertAm: o.storniertAm,
    stornoGrund: o.stornoGrund,
    habenGemeldet: o.habenAbgelehntAm !== null,
    nummer: v.inhalt.nummer,
    name: a.name,
    summeCent: summeMitOptionen(v.inhalt, a.optionen),
    optionen: gewaehlteOptionen(v.inhalt, a.optionen),
    kundenart,
    angenommenAm: a.angenommenAm,
    weg: a.weg,
    nachweis: o.nachweisDatei !== null,
    anlage: v.anlageDatei !== null,
    sofortBeginnen: o.sofortBeginnen,
    fruehestens: o.fruehestens,
    widerrufBis: kundenart === "privat" ? widerrufBis(a.angenommenAm.toISOString()) : null,
    termin,
    ausgefallenAm: o.ausgefallenAm,
    gewaehlt: gewaehlt ?? null,
    vorschlaege,
    meldungen: meldungen.filter((m) => m.bearbeitetAm === null || m.art === "widerruf"),
    zeiten: v.inhalt.zeiten,
    kundeMail: s.adresse || null,
    stornoMail,
    vorschlaegeAb: ab,
    habenFehler: o.status === "storniert" && o.habenAbgelehntAm === null ? stornoHabenFehler(o.id) : null,
  };
}

/**
 * Angenommen, aber der Auftrag ist noch nicht angelegt (der Lauf hängt): Ohne Karte stehen die offenen Meldungen des Kunden (etwa ein
 * Widerruf) im Reiter Termine allein, mit „Erledigt“. Mit Auftrag oder ohne Annahme leer.
 */
export async function meldungenOhneAuftrag(db: Db, anfrageId: string): Promise<AuftragMeldung[]> {
  const [v] = await db
    .select({ id: versand.id, auftragId: auftrag.id })
    .from(versand)
    .innerJoin(annahme, eq(annahme.versandId, versand.id))
    .leftJoin(auftrag, eq(auftrag.angebotId, versand.angebotId))
    .where(eq(versand.angebotId, sql`(${aktuellesAngebot(db, anfrageId)})`));
  if (!v || v.auftragId) return [];
  return db
    .select({ id: meldung.id, art: meldung.art, erstelltAm: meldung.erstelltAm, name: meldung.name, text: meldung.text, bearbeitetAm: meldung.bearbeitetAm })
    .from(meldung)
    .where(and(eq(meldung.versandId, v.id), isNull(meldung.bearbeitetAm)))
    .orderBy(asc(meldung.erstelltAm));
}

/** Der Festpreis mit den gewählten Optionen, wenn das Angebot angenommen ist; sonst null (Reiter Angebot, Übersicht, Weg) */
export async function angenommenCent(db: Db, angebotId: string): Promise<number | null> {
  const [v] = await db
    .select({ inhalt: versand.inhalt, optionen: annahme.optionen })
    .from(versand)
    .innerJoin(annahme, eq(annahme.versandId, versand.id))
    .where(eq(versand.angebotId, angebotId));
  return v ? summeMitOptionen(v.inhalt, v.optionen) : null;
}

/**
 * „Erledigt“ an einer Meldung des Kunden auf der Karte: `bearbeitet_am`, nur für eine Meldung zum Versand eines Angebots dieser Anfrage
 * (die ID kommt vom Browser und wird hier gegen die Anfrage geprüft). Schon erledigt: nichts zu tun.
 */
export async function meldungErledigt(db: Db, e: { anfrageId: string; meldungId: string }): Promise<void> {
  const [m] = await db
    .select({ id: meldung.id, bearbeitetAm: meldung.bearbeitetAm })
    .from(meldung)
    .innerJoin(versand, eq(versand.id, meldung.versandId))
    .innerJoin(angebot, eq(angebot.id, versand.angebotId))
    .where(and(eq(meldung.id, e.meldungId), eq(angebot.anfrageId, e.anfrageId)));
  if (!m) throw new EingabeFehler("Diese Meldung gibt es bei dieser Anfrage nicht. Lade die Seite neu.");
  if (m.bearbeitetAm) return;
  await db
    .update(meldung)
    .set({ bearbeitetAm: sql`now()` })
    .where(and(eq(meldung.id, m.id), isNull(meldung.bearbeitetAm)));
}
