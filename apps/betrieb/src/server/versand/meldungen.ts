// Teil des Versand-Laufs: Meldungen der Kunden von der Seite „Ihr Auftrag“ (kunde/meldung.ts). Jede Meldung genau einmal, unter der
// Sperre ihrer Zeile (FOR UPDATE SKIP LOCKED): eine Mail an den Inhaber; ein Widerruf zusätzlich die Eingangsbestätigung an den Kunden
// (dann `quittiert_am`); „früher beginnen“ setzt den Auftrag auf „sofort“ ohne „frühestens“. Storniert wird hier nie etwas, das macht
// der Inhaber. „Einmal“ erkennt der Lauf an der Kennung der Mail im Protokoll; gescheiterte Mails versucht er nach `wiederFaellig`
// erneut, längstens zwei Tage nach dem Eingang der Meldung.
import { and, asc, eq, isNull, ne, or, sql } from "drizzle-orm";
import { adresseInnen } from "../anfragen/hintergrund.ts";
import type { Db } from "../db/index.ts";
import { mailVersand } from "../db/schema.ts";
import { auftrag } from "../db/schema-plan.ts";
import { annahme, meldung, versand } from "../db/schema-versand.ts";
import { env } from "../env.ts";
import { meldungInhaberBetreff, meldungInhaberText, widerrufEingangBetreff, widerrufEingangText } from "../mail/texte.ts";
import { absenderName, kennungTreffer, type MailTransport, mailSenden } from "../mail/versand.ts";
import type { Tx } from "../plan/sperre.ts";
import { kontextLaden, terminLage } from "./bestaetigung.ts";
import { wiederFaellig } from "./lauf-regeln.ts";
import { type AnnahmeStand, annahmeStand, mailStand } from "./lauf-stand.ts";

type Meldung = typeof meldung.$inferSelect;
/** `an`: Adresse des Inhabers (undefined: keine Mail an ihn), `mail`: E-Mail-Zugang eingerichtet */
export type LaufUmgebung = { jetzt: Date; transport?: MailTransport; mail: boolean; an: string | undefined };

/** „meldung:<id>:inhaber“ bzw. „…:kunde“ (Eingangsbestätigung); ohne Daten des Kunden */
export const meldungKennung = (id: string, an: "inhaber" | "kunde") => `meldung:${id}:${an}`;

/** Anzeigename des Absenders für die Grußzeile */
export function absender(): string {
  const e = env();
  return e.teil === "innen" && e.mailAbsender ? absenderName(e.mailAbsender) : "";
}

/**
 * Meldungen, bei denen noch etwas fehlen kann (die älteste zuerst): Mail an den Inhaber ohne Erfolg, Widerruf ohne Bestätigung (beides
 * höchstens zwei Tage lang), „früher beginnen“ mit einem Auftrag, der noch nicht „sofort“ ist. Was davon jetzt dran ist, entscheidet
 * `meldungVerarbeiten` unter der Sperre.
 */
async function kandidaten(db: Db): Promise<string[]> {
  const inhaberOk = sql`exists (select 1 from ${mailVersand} where ${kennungTreffer(sql`'meldung:' || ${meldung.id} || ':inhaber'`)} and ${mailVersand.ok})`;
  const auftragNochNichtSofort = sql`exists (select 1 from ${auftrag} where ${auftrag.angebotId} = ${versand.angebotId} and ${auftrag.status} <> 'storniert'
    and (${auftrag.sofortBeginnen} is distinct from true or ${auftrag.fruehestens} is not null))`;
  const zeilen = await db
    .select({ id: meldung.id })
    .from(meldung)
    .innerJoin(versand, eq(versand.id, meldung.versandId))
    .where(
      or(
        and(eq(meldung.art, "sofort_beginnen"), auftragNochNichtSofort),
        and(sql`${meldung.erstelltAm} > now() - interval '2 days'`, or(and(eq(meldung.art, "widerruf"), isNull(meldung.quittiertAm)), sql`not ${inhaberOk}`)),
      ),
    )
    .orderBy(asc(meldung.erstelltAm), asc(meldung.id))
    .limit(100);
  return zeilen.map((z) => z.id);
}

/** Auftrag „sofort“, ohne „frühestens“; nur wenn es ihn gibt (Schritt 1 gelaufen) und er nicht storniert ist. true: geändert */
async function frueherBeginnen(tx: Tx, m: Meldung): Promise<boolean> {
  const [v] = await tx.select({ angebotId: versand.angebotId }).from(versand).where(eq(versand.id, m.versandId));
  if (!v) return false;
  const geaendert = await tx
    .update(auftrag)
    .set({ sofortBeginnen: true, fruehestens: null })
    .where(
      and(
        eq(auftrag.angebotId, v.angebotId),
        ne(auftrag.status, "storniert"),
        sql`(${auftrag.sofortBeginnen} is distinct from true or ${auftrag.fruehestens} is not null)`,
      ),
    )
    .returning({ id: auftrag.id });
  if (geaendert.length > 0) console.info("Versand-Lauf: früher beginnen eingetragen", { meldungId: m.id, auftragId: geaendert[0]?.id });
  return geaendert.length > 0;
}

async function inhaberMelden(db: Db, tx: Tx, m: Meldung, s: AnnahmeStand, u: LaufUmgebung & { an: string }): Promise<boolean> {
  const kennung = meldungKennung(m.id, "inhaber");
  const { stand } = await mailStand(tx, s.anfrageId, "kunde_meldung", kennungTreffer(kennung));
  if (stand.ok || !wiederFaellig(stand, s.jetzt)) return false;
  const k = await kontextLaden(tx, s.annahme);
  const lage = m.art === "termin_passt_nicht" ? (await terminLage(tx, s.annahme, k)).inhaber : null;
  const text = meldungInhaberText({
    art: m.art,
    name: m.name ?? s.annahme.name,
    nummer: k.inhalt.nummer,
    am: m.erstelltAm,
    text: m.text,
    termin: lage && lage.art !== "folgt" ? lage.text : null,
    adresseInnen: adresseInnen(s.anfrageId),
  });
  const betreff = meldungInhaberBetreff(m.art, k.inhalt.nummer);
  await mailSenden(db, { anfrageId: s.anfrageId, art: "kunde_meldung", an: u.an, kennung, betreff, text }, u.transport);
  return true;
}

/** Eingangsbestätigung des Widerrufs; gelungen (auch früher schon) → `quittiert_am`. true: etwas getan */
async function eingangBestaetigen(db: Db, tx: Tx, m: Meldung, s: AnnahmeStand, u: LaufUmgebung): Promise<boolean> {
  const kennung = meldungKennung(m.id, "kunde");
  const { stand } = await mailStand(tx, s.anfrageId, "widerruf_eingang", kennungTreffer(kennung));
  const quittieren = () => tx.update(meldung).set({ quittiertAm: sql`now()` }).where(eq(meldung.id, m.id));
  if (stand.ok) {
    await quittieren();
    return true;
  }
  if (!s.adresse || !wiederFaellig(stand, s.jetzt)) return false;
  const { inhalt } = await kontextLaden(tx, s.annahme);
  const text = widerrufEingangText({ anrede: inhalt.anrede, nummer: inhalt.nummer, eingegangenAm: m.erstelltAm, absender: absender() });
  const mail = { anfrageId: s.anfrageId, art: "widerruf_eingang" as const, an: s.adresse, kennung, betreff: widerrufEingangBetreff(inhalt.nummer), text };
  const r = await mailSenden(db, mail, u.transport);
  if (r.ok) await quittieren();
  return true;
}

/** Eine Meldung so weit wie möglich; false, wenn nichts zu tun war oder ein anderer Lauf sie gerade hält */
async function meldungVerarbeiten(db: Db, id: string, u: LaufUmgebung): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [m] = await tx.select().from(meldung).where(eq(meldung.id, id)).for("update", { skipLocked: true });
    if (!m) return false;
    const [a] = await tx.select().from(annahme).where(eq(annahme.versandId, m.versandId));
    if (!a) return false;
    const s = await annahmeStand(tx, a);
    const sofort = m.art === "sofort_beginnen" && (await frueherBeginnen(tx, m));
    const inhaber = u.mail && u.an !== undefined && (await inhaberMelden(db, tx, m, s, { ...u, an: u.an }));
    const kunde = m.art === "widerruf" && m.quittiertAm === null && u.mail && (await eingangBestaetigen(db, tx, m, s, u));
    return sofort || inhaber || kunde;
  });
}

/** Alle offenen Meldungen; ein Fehler bei einer hält die anderen nicht auf. Gibt zurück, bei wie vielen etwas getan wurde */
export async function meldungenVerarbeiten(db: Db, u: LaufUmgebung): Promise<number> {
  let getan = 0;
  for (const id of await kandidaten(db)) {
    try {
      if (await meldungVerarbeiten(db, id, u)) getan += 1;
    } catch (error) {
      console.error("Versand-Lauf: Meldung fehlgeschlagen", { meldungId: id, fehler: error instanceof Error ? error.name : typeof error });
    }
  }
  return getan;
}
