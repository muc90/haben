// Fakten des Eingangs ab dem Versand: das verschickte Angebot mit Annahme, offene Meldungen des Kunden und die Mails dazu, für alle
// Anfragen mit je einer Abfrage (Versand mit Annahme, Meldungen, Mails). Ob die Bestätigung einer Annahme den Inhaber braucht, rechnet
// dieselbe Regel wie der Lauf (`bestaetigungLage`), nur aus den schon geladenen Zeilen des Mailprotokolls.
import { and, asc, eq, inArray, isNull, like, or, sql } from "drizzle-orm";
import type { Termin } from "../../lib/annahme.ts";
import { gleicherTermin } from "../../lib/annahme-anzeige.ts";
import { deutscherTag } from "../../lib/datum.ts";
import type { EingangFakten, KundenMeldung, VersandFakten } from "../../lib/eingang-stand.ts";
import type { Db } from "../db/index.ts";
import { angebot, mailVersand } from "../db/schema.ts";
import { annahme, meldung, versand } from "../db/schema-versand.ts";
import { bestaetigungLage, type MailStand, OHNE_MAIL } from "../versand/lauf-regeln.ts";
import { neueWaehlbar } from "../kunde/auftrag.ts";
import { bestaetigungAn, bestaetigungArt, kennung } from "../versand/lauf-stand.ts";

const MELDUNGEN: KundenMeldung[] = ["termin_passt_nicht", "neue_termine", "widerruf"];
const MAIL_ARTEN = ["angebot", "annahme_bestaetigung", "zusage_bestaetigung"];
/** So lange nach dem Versand darf die Mail mit dem Angebot noch fehlen, ohne dass es als gescheitert gilt */
const MAIL_UNTERWEGS_MS = 2 * 60_000;

type MailZeile = { anfrageId: string | null; art: string; an: string; ok: boolean; fehler: string | null; kennung: string | null; erstelltAm: Date };
type VersandZeile = Awaited<ReturnType<typeof versandZeilen>>[number];

const versandZeilen = (db: Db, ids: string[]) =>
  db
    .select({
      id: versand.id,
      angebotId: versand.angebotId,
      verschicktAm: versand.verschicktAm,
      gueltigBis: versand.gueltigBis,
      beendet: versand.beendet,
      kundenart: versand.kundenart,
      // Vorschläge des Versands und welche davon jemand gebucht hat (wie termineVon auf der Seite des Kunden), dazu „früher beginnen“
      vorschlaege: sql<Termin[]>`(select coalesce(json_agg(json_build_object('datum', t.datum, 'block', t.block)), '[]'::json)
        from kunde.terminvorschlag t where t.versand_id = ${versand.id})`,
      gebucht: sql<Termin[]>`(select coalesce(json_agg(json_build_object('datum', b.datum, 'block', b.block)), '[]'::json)
        from kunde.buchung b join kunde.terminvorschlag t on t.datum = b.datum and t.block = b.block where t.versand_id = ${versand.id})`,
      frueherVerlangt: sql<boolean>`exists (select 1 from kunde.meldung m where m.versand_id = ${versand.id} and m.art = 'sofort_beginnen')`,
      a: annahme,
    })
    .from(versand)
    .innerJoin(angebot, eq(angebot.id, versand.angebotId))
    .leftJoin(annahme, eq(annahme.versandId, versand.id))
    .where(inArray(angebot.anfrageId, ids));

const meldungZeilen = (db: Db, ids: string[]) =>
  db
    .select({ angebotId: versand.angebotId, art: meldung.art, am: meldung.erstelltAm })
    .from(meldung)
    .innerJoin(versand, eq(versand.id, meldung.versandId))
    .innerJoin(angebot, eq(angebot.id, versand.angebotId))
    .where(and(inArray(angebot.anfrageId, ids), isNull(meldung.bearbeitetAm), inArray(meldung.art, MELDUNGEN)))
    .orderBy(asc(meldung.erstelltAm));

/** Mails mit dem Angebot, Bestätigungen und die Hinweise „Bestätigung hängt“ an den Inhaber, älteste zuerst */
const mailZeilen = (db: Db, ids: string[]): Promise<MailZeile[]> =>
  db
    .select({
      anfrageId: mailVersand.anfrageId,
      art: mailVersand.art,
      an: mailVersand.an,
      ok: mailVersand.ok,
      fehler: mailVersand.fehler,
      kennung: mailVersand.kennung,
      erstelltAm: mailVersand.erstelltAm,
    })
    .from(mailVersand)
    .where(
      and(
        inArray(mailVersand.anfrageId, ids),
        or(inArray(mailVersand.art, MAIL_ARTEN), and(eq(mailVersand.art, "kunde_meldung"), like(mailVersand.kennung, "annahme:%:haengt:bestaetigung"))),
      ),
    )
    .orderBy(asc(mailVersand.erstelltAm));

/** Stand einer Mail wie `mailStand` (lauf-stand.ts), aus Zeilen in zeitlicher Reihenfolge */
function mailStandAus(zeilen: MailZeile[]): MailStand {
  const fehl = zeilen.filter((m) => !m.ok);
  const ok = zeilen.find((m) => m.ok);
  if (zeilen.length === 0) return OHNE_MAIL;
  return {
    ok: ok !== undefined,
    okAm: ok?.erstelltAm ?? null,
    fehlversuche: fehl.length,
    ersterFehler: fehl[0]?.erstelltAm ?? null,
    letzterFehler: fehl.at(-1)?.erstelltAm ?? null,
    letzterGrund: fehl.at(-1)?.fehler ?? null,
  };
}

/** Braucht die Bestätigung der Annahme den Inhaber (keine Adresse, der Lauf hat aufgegeben)? Wie der Lauf, siehe `wasIstDran` */
function bestaetigung(v: VersandZeile, mails: MailZeile[], email: string | null, jetzt: Date): "ok" | "ohne_adresse" | "aufgegeben" {
  const a = v.a;
  if (!a?.verarbeitetAm || a.bestaetigtAm || v.beendet === "storniert") return "ok";
  const seit = a.verarbeitetAm;
  const versuche = mails.filter((m) => m.art === bestaetigungArt(a.weg) && m.erstelltAm >= seit);
  const angebotMail = mails.find((m) => m.art === "angebot" && m.ok && m.erstelltAm >= v.verschicktAm);
  const adresse = bestaetigungAn({ kontakt: a.bestaetigungAn, frueher: versuche.at(-1)?.an, angebot: angebotMail?.an, anfrage: email });
  const hinweis = mailStandAus(mails.filter((m) => m.kennung === kennung(a.id, "haengt:bestaetigung")));
  const lage = bestaetigungLage({ bestaetigung: mailStandAus(versuche), hinweis, adresse: adresse !== "" }, jetzt);
  return lage === "ohne_adresse" ? "ohne_adresse" : lage === "eingestellt" ? "aufgegeben" : "ok";
}

/**
 * Kam die Mail mit dem Angebot nicht an? Die eine Regel für Eingang, Seite der Anfrage und die Seite „Angebot in Haben“ (versand/seite.ts).
 * Gezählt wird nur seit diesem Versand (ältere gehören zu früheren Angeboten oder zum Link vor dem erneuten Senden). Kam eine an, ist es
 * nicht gescheitert, auch wenn ein späterer Versuch scheiterte. Ohne gelungene Mail ist es gescheitert, auch ganz ohne Versuch im
 * Protokoll (Absturz zwischen Versand und Mail), außer in den ersten zwei Minuten: Dann ist die Mail noch unterwegs. Eine Zusage von
 * Hand legt einen Versand ohne Mail an; sie ist angenommen und nie „verschickt“ (das prüft, wer fragt).
 */
export function angebotMailGescheitert(verschicktAm: Date, mails: Pick<MailZeile, "art" | "ok" | "erstelltAm">[], jetzt: Date): boolean {
  const seit = mails.filter((m) => m.art === "angebot" && m.erstelltAm >= verschicktAm);
  if (seit.some((m) => m.ok)) return false;
  return seit.length > 0 || jetzt.getTime() - verschicktAm.getTime() > MAIL_UNTERWEGS_MS;
}

/** Neue Vorschläge, die der Kunde jetzt noch wählen kann: dieselbe Regel wie seine Seite (`neueWaehlbar`) */
function zurWahl(v: VersandZeile, jetzt: Date): number {
  const heute = deutscherTag(jetzt);
  const a = v.a;
  if (!a) return v.vorschlaege.filter((t) => t.datum >= heute && !v.gebucht.some((g) => gleicherTermin(g, t))).length;
  const sofort = a.sofortBeginnen === true || v.frueherVerlangt;
  return neueWaehlbar(v, { art: v.kundenart ?? "privat", angenommenAm: a.angenommenAm.toISOString(), sofort }, heute).length;
}

function versandFakten(v: VersandZeile, mails: MailZeile[], email: string | null, jetzt: Date): VersandFakten {
  const a = v.a;
  return {
    verschicktAm: v.verschicktAm,
    gueltigBis: v.gueltigBis,
    termineOffen: zurWahl(v, jetzt),
    gescheitert: angebotMailGescheitert(v.verschicktAm, mails, jetzt),
    annahme: a
      ? {
          am: a.angenommenAm,
          weg: a.weg,
          verarbeitet: a.verarbeitetAm !== null,
          belegt: a.terminBelegt === true && a.datum && a.block ? { datum: a.datum, block: a.block } : null,
          bestaetigung: bestaetigung(v, mails, email, jetzt),
        }
      : null,
  };
}

/**
 * Lädt für die Anfragen `ids` Versand, Meldungen und Mails (drei Abfragen, gleich wie viele Anfragen) und gibt zurück, was zum Angebot
 * einer Anfrage gehört: `versandVon(angebotId, anfrageId, email)` und `meldungenVon(angebotId)`.
 */
export async function versandLaden(db: Db, ids: string[], jetzt: Date) {
  const [versaende, meldungen, mails] = await Promise.all([versandZeilen(db, ids), meldungZeilen(db, ids), mailZeilen(db, ids)]);
  const versandJe = new Map(versaende.map((v) => [v.angebotId, v]));
  const mailsJe = new Map<string, MailZeile[]>();
  for (const m of mails) if (m.anfrageId) mailsJe.set(m.anfrageId, [...(mailsJe.get(m.anfrageId) ?? []), m]);
  return {
    versandVon: (angebotId: string, anfrageId: string, email: string | null): VersandFakten | null => {
      const v = versandJe.get(angebotId);
      return v ? versandFakten(v, mailsJe.get(anfrageId) ?? [], email, jetzt) : null;
    },
    meldungenVon: (angebotId: string): EingangFakten["meldungen"] =>
      meldungen.filter((m) => m.angebotId === angebotId).map((m) => ({ art: m.art as KundenMeldung, am: m.am })),
  };
}
