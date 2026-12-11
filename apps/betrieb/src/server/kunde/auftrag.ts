/**
 * Was die Seite „Ihr Auftrag“ (Kundenteil) über den Stand eines angenommenen Versands weiß. Die Rolle betrieb_kunde liest nur
 * `buchung`, `terminvorschlag` und von `meldung` Art, Eingang und `bearbeitet_am`; den Auftrag und die Plantafel sieht sie nicht.
 * Den geltenden Termin spiegelt der Innenteil in `versand.termin_*` (versand/termin-spiegel.ts). Außerdem gilt: Nach Schritt 1 des Laufs stehen in `terminvorschlag` nur neue Vorschläge zur Wahl
 * (Schritt 1 verbraucht die des Angebots, der Lauf löscht sie, sobald ein gewählter Termin eingetragen ist), und eine `buchung` zu
 * einem angenommenen Versand ist ein gewählter, noch nicht eingetragener Termin.
 */
import { asc, desc, eq, inArray } from "drizzle-orm";
import { type AuftragKunde, fruehesterTermin, type Kundenart, type Termin, widerrufBis } from "../../lib/annahme.ts";
import { gleicherTermin } from "../../lib/annahme-anzeige.ts";
import { deutscherTag } from "../../lib/datum.ts";
import { plusTage } from "../../lib/plan/datum.ts";
import type { Db } from "../db/index.ts";
import { buchung, meldung, terminvorschlag } from "../db/schema-versand.ts";

/** Vorschläge des Versands und welche davon schon gebucht sind (von wem auch immer) */
export async function termineVon(db: Db, versandId: string): Promise<{ vorschlaege: Termin[]; gebucht: Termin[] }> {
  const vorschlaege = await db
    .select({ datum: terminvorschlag.datum, block: terminvorschlag.block })
    .from(terminvorschlag)
    .where(eq(terminvorschlag.versandId, versandId))
    .orderBy(asc(terminvorschlag.datum), desc(terminvorschlag.block));
  if (vorschlaege.length === 0) return { vorschlaege, gebucht: [] };
  const gebucht = await db
    .select({ datum: buchung.datum, block: buchung.block })
    .from(buchung)
    .where(
      inArray(
        buchung.datum,
        vorschlaege.map((t) => t.datum),
      ),
    );
  return { vorschlaege, gebucht };
}

export type AnnahmeFuerAuftrag = {
  art: Kundenart;
  angenommenAm: string;
  sofortBeginnen: boolean | null;
  /** Der vom Innenteil gespiegelte Termin des Versands (`termin_stand`, `termin_datum`, `termin_block`) */
  spiegel: { stand: "geplant" | "offen" | null; geplant: Termin | null };
};

/**
 * Erster Tag, an dem ein neuer Termin wählbar ist: morgen (für heute bleibt keine Vorlaufzeit), bei Privatkunden ohne „Sofort beginnen“
 * (auch nicht später verlangt) frühestens der erste Tag nach der Widerrufsfrist, gerechnet ab dem Tag der Annahme. Die eine Regel für
 * die Seite des Kunden, den Eingang (anfragen/eingang-versand.ts), die Karte „Auftrag“ (versand/auftrag-karte.ts), die Vorschläge des
 * Inhabers (versand/neue-vorschlaege.ts) und die Mail „nicht mehr frei“ (versand/termin-neu.ts).
 */
export function neueTermineAb(a: { art: Kundenart; angenommenAm: string; sofort: boolean }, heute: string): string {
  const morgen = plusTage(heute, 1);
  if (a.art === "firma" || a.sofort) return morgen;
  const frist = fruehesterTermin(deutscherTag(new Date(a.angenommenAm)));
  // Datumstexte (YYYY-MM-DD) vergleichen sich wie Daten; Math.max ginge hier nicht
  if (frist <= morgen) return morgen;
  return frist;
}

/** Neue Vorschläge, die der Kunde wählen kann: nicht gebucht (von wem auch immer), ab `neueTermineAb` (also nach heute) */
export function neueWaehlbar(
  t: { vorschlaege: Termin[]; gebucht: Termin[] },
  a: Pick<AnnahmeFuerAuftrag, "art" | "angenommenAm"> & { sofort: boolean },
  heute: string,
): Termin[] {
  const ab = neueTermineAb(a, heute);
  return t.vorschlaege.filter((v) => v.datum >= ab && !t.gebucht.some((g) => gleicherTermin(g, v)));
}

type MeldungZeile = { art: string; erstelltAm: Date; bearbeitetAm: Date | null };

/** Eingang der ersten Meldung dieser Art (`offen`: nur unbearbeitete, dann die jüngste) als ISO */
function eingang(zeilen: MeldungZeile[], art: string, offen: boolean): string | null {
  const passend = zeilen.filter((m) => m.art === art && (!offen || m.bearbeitetAm === null));
  const m = offen ? passend.at(-1) : passend[0];
  return m ? m.erstelltAm.toISOString() : null;
}

/** Der Stand nach der Annahme; jede Abfrage über die Versand-ID aus dem Link */
export async function auftragLesen(db: Db, versandId: string, a: AnnahmeFuerAuftrag, heute: string): Promise<AuftragKunde> {
  const [[b], zeilen] = await Promise.all([
    db.select({ datum: buchung.datum, block: buchung.block }).from(buchung).where(eq(buchung.versandId, versandId)),
    db
      .select({ art: meldung.art, erstelltAm: meldung.erstelltAm, bearbeitetAm: meldung.bearbeitetAm })
      .from(meldung)
      .where(eq(meldung.versandId, versandId))
      .orderBy(asc(meldung.erstelltAm)),
  ]);
  // Der letzte Widerruf; offen, solange der Inhaber ihn weder storniert noch erledigt hat
  const widerruf = zeilen.filter((m) => m.art === "widerruf").at(-1) ?? null;
  const widerrufOffen = widerruf !== null && widerruf.bearbeitetAm === null;
  const frueherVerlangt = eingang(zeilen, "sofort_beginnen", false);
  const gewaehlt = b ? { datum: b.datum, block: b.block } : null;
  const sofort = a.sofortBeginnen === true || frueherVerlangt !== null;
  const neueTermine = gewaehlt || widerrufOffen ? [] : neueWaehlbar(await termineVon(db, versandId), { ...a, sofort }, heute);
  return {
    gewaehlt,
    neueTermine,
    widerrufBis: a.art === "privat" ? widerrufBis(a.angenommenAm) : null,
    widerruf: widerruf ? widerruf.erstelltAm.toISOString() : null,
    widerrufOffen,
    frueherVerlangt,
    terminPasstNicht: eingang(zeilen, "termin_passt_nicht", true),
    keinerPasst: eingang(zeilen, "neue_termine", true),
    terminStand: a.spiegel.stand,
    geplant: a.spiegel.stand === "geplant" ? a.spiegel.geplant : null,
  };
}
