// Lesemodell der Karte „Versenden“ auf der Seite „Angebot in Haben“: Kundenart, Wunsch, Wochenausschnitt, Vorschau der Mail und,
// nach dem Versand, dessen Stand. Haben nicht erreichbar ist kein Fehler der Seite: Sie zeigt es als Satz.
import { and, asc, desc, eq, gte } from "drizzle-orm";
import { type BlockZeiten, fruehesterTermin, type Kundenart, type Termin, type VersandStand, versandStand } from "../../lib/annahme.ts";
import { heute as heuteVon, plusTage } from "../../lib/plan/datum.ts";
import { montagVon } from "../../lib/plan/woche.ts";
import { ersterMontag } from "../../lib/termin-auswahl.ts";
import { angebotMailGescheitert } from "../anfragen/eingang-versand.ts";
import { habenFehlerText } from "../angebote/kunde.ts";
import { dateiname } from "../angebote/pdf-antwort.ts";
import type { Db } from "../db/index.ts";
import { rechtstexteLaden } from "../einstellungen/rechtstexte.ts";
import { anfrage, mailVersand } from "../db/schema.ts";
import { annahme, terminvorschlag, versand } from "../db/schema-versand.ts";
import { env } from "../env.ts";
import { habenClient } from "../haben/client.ts";
import { angebotBetreff, angebotMailText } from "../mail/texte.ts";
import { absenderName } from "../mail/versand.ts";
import { kalkulationMinuten } from "../plan/auftraege.ts";
import { planungLaden } from "../einstellungen/planung.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";
import { festesAngebot, KEINE_ARBEITSZEIT, versandZeilen } from "./schnappschuss.ts";
import { bestaetigungAn } from "./lauf-stand.ts";
import { type AnnahmeAnzeige, annahmeAnzeige } from "./seite-annahme.ts";
import { type AusschnittTag, freieTermine, terminAusschnitt, VORAUS_TAGE } from "./vorschlaege.ts";

export type VersandErfolgt = {
  id: string;
  verschicktAm: Date;
  kundenart: Kundenart;
  termine: Termin[];
  termineSpaeter: boolean;
  wunsch: "beruecksichtigt" | "nicht_moeglich" | null;
  gueltigBis: string;
  stand: VersandStand;
  /** Der letzte Versuch der Mail nach dem Versand, für Grund und Adresse; null, wenn keiner protokolliert ist (auch: Zusage von Hand) */
  mail: { ok: boolean; fehler: string | null; an: string } | null;
  /** Kam die Mail nicht an? Dieselbe Regel wie der Eingang (`angebotMailGescheitert`); nach einer Annahme nie */
  mailGescheitert: boolean;
  /** Wohin die Mail mit dem Angebot ankam (die erste gelungene seit dem Versand, wie `angebotMailAn`); null ohne */
  angekommenAn: string | null;
  annahme: AnnahmeAnzeige | null;
  /** Optionale Zeilen des Schnappschusses (für die Zusage von Hand) */
  optionen: ZusageOption[];
};

export type ZusageOption = { nr: number; text: string; bruttoCent: number };

/** Was der Dialog „Kunde hat zugesagt“ braucht; `termine`: freie Blöcke ab heute, 60 Tage voraus; `an`: Adresse der Bestätigung */
export type ZusageDaten = { name: string; optionen: ZusageOption[]; termine: Termin[]; an: string | null; zeiten: BlockZeiten };

export type VersandSeite = {
  angebotId: string;
  nummer: string;
  heute: string;
  /** Erster Tag nach der Widerrufsfrist, wenn heute verschickt wird */
  fruehester: string;
  gueltigBis: string;
  abgelaufen: boolean;
  kundenart: Kundenart;
  /** Wunschzeitraum aus der Anfrage, wie der Kunde ihn schrieb */
  wunschText: string | null;
  /** Zeit vor Ort mit Abbau */
  dauerMinuten: number;
  /** E-Mail des Kontakts in Haben; null ohne Adresse oder wenn Haben nicht antwortet */
  email: string | null;
  habenFehler: string | null;
  /** Das Angebot in Haben lässt sich so nicht verschicken (keine Bruttopreise, eine Alternative, Summe passt nicht) */
  angebotFehler: string | null;
  /** Die Rechtstexte sind „Vom Anwalt geprüft“; sonst warnt die Seite vor dem Senden und der Zusage (beides bleibt möglich) */
  rechtstexteGeprueft: boolean;
  vorschau: { betreff: string; mitTerminen: string; ohneTermine: string; anhaenge: string[] };
  /** Erster Montag des Wochenausschnitts und die Grenzen zum Blättern */
  montag: string;
  montagVon: string;
  montagBis: string;
  tage: AusschnittTag[];
  /** In den nächsten 60 Tagen ist kein Block frei */
  keinFreierTermin: boolean;
  versand: VersandErfolgt | null;
  zusage: ZusageDaten;
};

async function versandLesen(db: Db, angebotId: string, anfrageId: string, jetzt: Date): Promise<VersandErfolgt | null> {
  const [v] = await db
    .select({ v: versand, annahmeId: annahme.id })
    .from(versand)
    .leftJoin(annahme, eq(annahme.versandId, versand.id))
    .where(eq(versand.angebotId, angebotId));
  if (!v) return null;
  const [termine, mails] = await Promise.all([
    db
      .select({ datum: terminvorschlag.datum, block: terminvorschlag.block })
      .from(terminvorschlag)
      .where(eq(terminvorschlag.versandId, v.v.id))
      .orderBy(terminvorschlag.datum, desc(terminvorschlag.block)),
    db
      .select({ art: mailVersand.art, ok: mailVersand.ok, fehler: mailVersand.fehler, an: mailVersand.an, erstelltAm: mailVersand.erstelltAm })
      .from(mailVersand)
      .where(and(eq(mailVersand.anfrageId, anfrageId), eq(mailVersand.art, "angebot"), gte(mailVersand.erstelltAm, v.v.verschicktAm)))
      .orderBy(asc(mailVersand.erstelltAm), asc(mailVersand.id)),
  ]);
  const letzte = mails.at(-1);
  return {
    id: v.v.id,
    annahme: v.annahmeId ? await annahmeAnzeige(db, v.v.id) : null,
    optionen: optionenAus(v.v.inhalt.zeilen),
    verschicktAm: v.v.verschicktAm,
    kundenart: v.v.kundenart ?? "privat",
    termine,
    termineSpaeter: v.v.termineSpaeter,
    wunsch: v.v.wunsch ?? null,
    gueltigBis: v.v.gueltigBis,
    stand: versandStand({ gueltigBis: v.v.gueltigBis, beendet: v.v.beendet ?? null, angenommen: Boolean(v.annahmeId) }, heuteVon(jetzt)),
    mail: letzte ? { ok: letzte.ok, fehler: letzte.fehler, an: letzte.an } : null,
    mailGescheitert: !v.annahmeId && angebotMailGescheitert(v.v.verschicktAm, mails, jetzt),
    angekommenAn: mails.find((m) => m.ok)?.an ?? null,
  };
}

type HabenStand = { email: string | null; name: string | null; habenFehler: string | null; angebotFehler: string | null; optionen: ZusageOption[] };

const optionenAus = (zeilen: { nr: number; text: string; bruttoCent: number; optional: boolean }[]): ZusageOption[] =>
  zeilen.filter((z) => z.optional).map(({ nr, text, bruttoCent }) => ({ nr, text, bruttoCent }));

/** E-Mail und Name des Kontakts und ob sich das Angebot so verschicken lässt; ein Fehler von Haben wird zum Satz für die Seite */
async function habenLesen(kopf: Awaited<ReturnType<typeof festesAngebot>>): Promise<HabenStand> {
  const { habenKontaktId, habenAngebotId, habenBruttoCent } = kopf.a;
  try {
    const [k, q] = await Promise.all([habenKontaktId ? habenClient().kontakte.lesen(habenKontaktId) : null, habenClient().angebote.lesen(habenAngebotId)]);
    let angebotFehler: string | null = q ? null : "Das Angebot gibt es in Haben nicht mehr.";
    let optionen: ZusageOption[] = [];
    try {
      if (q) optionen = optionenAus(versandZeilen(q, habenBruttoCent ?? q.gross));
    } catch (error) {
      if (!(error instanceof EingabeFehler)) throw error;
      angebotFehler = error.message;
    }
    return { email: k?.email.trim() || null, name: k?.name.trim() || null, habenFehler: null, angebotFehler, optionen };
  } catch (error) {
    return { email: null, name: null, habenFehler: habenFehlerText(error, "Angebote lesen"), angebotFehler: null, optionen: [] };
  }
}

/** Vorschau der Mail; im Link steht statt des Tokens „…“ (den gibt es erst beim Senden) */
function vorschau(a: { nummer: string; summeCent: number; gueltigBis: string; name: string }) {
  const e = env();
  const absender = e.teil === "innen" && e.mailAbsender ? absenderName(e.mailAbsender) : "";
  const adresse = e.teil === "innen" ? `${e.kundeUrl.replace(/\/+$/, "")}/k/a/…` : "…";
  const text = (termine: number) =>
    angebotMailText({ anrede: `Guten Tag ${a.name}`, nummer: a.nummer, summeCent: a.summeCent, adresse, gueltigBis: a.gueltigBis, termine, absender });
  return {
    betreff: angebotBetreff(a.nummer, absender),
    mitTerminen: text(1),
    ohneTermine: text(0),
    anhaenge: [dateiname(a.nummer), dateiname(a.nummer, "Anlage")],
  };
}

/** Alles für die Karte „Versenden“ eines festgeschriebenen Angebots; der Wochenausschnitt beginnt mit `ersterMontag` */
export async function versandSeite(db: Db, angebotId: string, jetzt: Date = new Date()): Promise<VersandSeite> {
  const kopf = await festesAngebot(db, angebotId);
  const { a } = kopf;
  const heute = heuteVon(jetzt);
  const [kontakt, [f], minuten, planung, abHeute, erfolgt, rechtstexte] = await Promise.all([
    habenLesen(kopf),
    db.select({ wunsch: anfrage.wunschzeitraum, email: anfrage.email }).from(anfrage).where(eq(anfrage.id, a.anfrageId)),
    kalkulationMinuten(db, a.id),
    planungLaden(db),
    // Ab heute für die Zusage von Hand; Vorschläge per Mail gibt es erst ab morgen
    freieTermine(db, a.id, heute, plusTage(heute, VORAUS_TAGE), jetzt, { abHeute: true }),
    versandLesen(db, a.id, a.anfrageId, jetzt),
    rechtstexteLaden(db),
  ]);
  const frei = abHeute.filter((t) => t.datum > heute);
  const erste = ersterMontag(heute);
  // Ist in den ersten zwei Wochen nichts frei, beginnt der Ausschnitt mit der Woche des ersten freien Blocks
  const erster = frei[0]?.datum;
  const montag = erster && erster > plusTage(erste, 13) ? montagVon(erster) : erste;
  const { tage } = await terminAusschnitt(db, a.id, montag, jetzt);
  return {
    angebotId: a.id,
    nummer: a.habenNummer,
    heute,
    fruehester: fruehesterTermin(heute),
    gueltigBis: a.gueltigBis,
    abgelaufen: a.gueltigBis < heute,
    kundenart: erfolgt?.kundenart ?? a.kundenart,
    wunschText: f?.wunsch?.trim() || null,
    dauerMinuten: minuten.gesamt + planung.abbauMinuten,
    email: kontakt.email,
    habenFehler: kontakt.habenFehler,
    angebotFehler: kontakt.angebotFehler ?? (minuten.gesamt <= 0 ? KEINE_ARBEITSZEIT : null),
    rechtstexteGeprueft: rechtstexte.geprueft,
    vorschau: vorschau({
      nummer: a.habenNummer,
      summeCent: a.habenBruttoCent ?? 0,
      gueltigBis: a.gueltigBis,
      name: kontakt.name ?? kopf.anfrageName,
    }),
    montag,
    montagVon: erste,
    montagBis: montagVon(plusTage(heute, VORAUS_TAGE)),
    tage,
    keinFreierTermin: frei.length === 0,
    versand: erfolgt,
    zusage: {
      name: erfolgt?.annahme?.name ?? kontakt.name ?? kopf.anfrageName,
      optionen: erfolgt ? erfolgt.optionen : kontakt.optionen,
      termine: abHeute,
      zeiten: { vormittagAb: planung.vormittagAb, nachmittagAb: planung.nachmittagAb, blockMinuten: planung.blockMinuten },
      // Dieselbe Wahl wie für die Bestätigung selbst (lauf-stand.ts)
      an: bestaetigungAn({ kontakt: kontakt.email, angebot: erfolgt?.angekommenAn, anfrage: f?.email }) || null,
    },
  };
}
