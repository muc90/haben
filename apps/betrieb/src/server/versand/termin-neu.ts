// Teil des Versand-Laufs: Ein Kunde hat nach der Annahme einen Termin aus neuen Vorschlägen gewählt (kunde/meldung.ts `terminWaehlen`
// legt nur die Buchung an). Unter der Sperre der Annahme: Einsatz eintragen wie in Schritt 1 (`terminEintragen`), Buchung und Vorschläge
// löschen, den Termin in den Versand spiegeln (termin-spiegel.ts), dann „Ihr Termin“ an den Kunden. Die Buchung verschwindet in jedem
// Ausgang sofort: Den eingetragenen Termin sieht der Kunde über den Spiegel, und ein alter Block bleibt nicht belegt. Scheitert die Mail,
// steht sie mit ihrer Kennung im Protokoll; ein späterer Lauf versucht sie nach dem Abstand von `wiederFaellig` erneut, bis 24 Stunden
// nach dem ersten Fehlschlag, aber nur, solange der Einsatz noch an diesem Termin steht (sonst hat der Inhaber ihn verschoben und den
// Kunden selbst informiert). Nicht eingetragen wird:
// - ein Block, der nicht mehr frei ist, oder ein Termin, der nicht mehr unter den Vorschlägen steht (der Inhaber hat sie inzwischen
//   ersetzt): Kunde (soll neu wählen) und Inhaber erfahren es, Buchung und dieser Vorschlag fallen weg;
// - eine Wahl zu einem Auftrag, der inzwischen auf der Tafel steht: Buchung und Vorschläge weg, nur der Inhaber erfährt es (der Kunde
//   sieht auf „Ihr Auftrag“ den geplanten Termin);
// - eine Wahl zu einem stornierten Auftrag: Buchung weg, keine Mail.
import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { einsatzOrt, type Termin } from "../../lib/annahme.ts";
import { heute as heuteVon } from "../../lib/plan/datum.ts";
import { adresseInnen } from "../anfragen/hintergrund.ts";
import type { Db } from "../db/index.ts";
import { auftrag, planeintrag } from "../db/schema-plan.ts";
import { annahme, buchung, meldung, terminvorschlag, versand } from "../db/schema-versand.ts";
import { neueWaehlbar, termineVon } from "../kunde/auftrag.ts";
import {
  meldungInhaberBetreff,
  meldungInhaberText,
  terminNeuBetreff,
  terminNeuText,
  terminNichtFreiBetreff,
  terminNichtFreiText,
} from "../mail/texte-auftrag.ts";
import { mailVersand } from "../db/schema.ts";
import { kennungTreffer, mailSenden } from "../mail/versand.ts";
import type { Tx } from "../plan/sperre.ts";
import { auftragLinkNeu, kontextLaden, terminLang } from "./bestaetigung.ts";
import { wiederFaellig } from "./lauf-regeln.ts";
import { type Annahme, type AnnahmeStand, annahmeStand, mailStand } from "./lauf-stand.ts";
import { absender, type LaufUmgebung } from "./meldungen.ts";
import { versandTerminSetzen } from "./termin-spiegel.ts";
import { schritt, terminEintragen } from "./verarbeiten.ts";

/** „termin:<Annahme-ID>:<Datum>:<Block>“; ohne Daten des Kunden */
const terminKennung = (annahmeId: string, t: Termin) => `termin:${annahmeId}:${t.datum}:${t.block}`;
const KENNUNG = /^termin:([0-9a-f-]{36}):(\d{4}-\d{2}-\d{2}):(vormittag|nachmittag)$/;

/** Annahmen mit einer Buchung nach Schritt 1 (die eigene löscht Schritt 1): ein später gewählter Termin, der älteste zuerst */
async function kandidaten(db: Db): Promise<string[]> {
  const zeilen = await db
    .select({ id: annahme.id })
    .from(buchung)
    .innerJoin(annahme, eq(annahme.versandId, buchung.versandId))
    .where(isNotNull(annahme.verarbeitetAm))
    .orderBy(asc(buchung.erstelltAm))
    .limit(20);
  return zeilen.map((z) => z.id);
}

type Ausgang = "neu" | "schon" | "nein" | "ueberholt" | "storniert";

/**
 * Trägt den Termin ein, wenn es geht. „schon“: der Einsatz steht bereits genau dort (der Inhaber plante ihn so ein); „ueberholt“: der Auftrag steht schon
 * an einem anderen Termin auf der Tafel; „nein“: nicht mehr vorgeschlagen oder nicht mehr frei
 */
async function eintragen(tx: Tx, a: Annahme, t: Termin, jetzt: Date): Promise<Ausgang> {
  const [k] = await tx
    .select({ angebotId: versand.angebotId, beendet: versand.beendet, auftragId: auftrag.id, status: auftrag.status })
    .from(versand)
    .innerJoin(auftrag, eq(auftrag.angebotId, versand.angebotId))
    .where(eq(versand.id, a.versandId));
  if (!k || k.beendet || k.status === "storniert") return "storniert";
  const einsaetze = await tx
    .select({ datum: planeintrag.datum, block: planeintrag.block })
    .from(planeintrag)
    .where(and(eq(planeintrag.auftragId, k.auftragId), eq(planeintrag.art, "einsatz")));
  if (einsaetze.some((e) => e.datum === t.datum && e.block === t.block)) return "schon";
  if (einsaetze.length > 0) return "ueberholt";
  const [vorgeschlagen] = await tx
    .select({ id: terminvorschlag.id })
    .from(terminvorschlag)
    .where(and(eq(terminvorschlag.versandId, a.versandId), eq(terminvorschlag.datum, t.datum), eq(terminvorschlag.block, t.block)));
  if (!vorgeschlagen) return "nein";
  // Die eigene Buchung belegt den Block für freieTermine: Sie fällt vor dem Prüfen weg und kommt nicht wieder (der Spiegel zeigt den Termin)
  await tx.delete(buchung).where(eq(buchung.versandId, a.versandId));
  const ok = await terminEintragen(tx, { auftragId: k.auftragId, angebotId: k.angebotId, annahmeId: a.id, abHeute: false }, t, jetzt);
  if (!ok) {
    await versandTerminSetzen(tx, a.versandId, null);
    return "nein";
  }
  await versandTerminSetzen(tx, a.versandId, t);
  await tx.delete(terminvorschlag).where(eq(terminvorschlag.versandId, a.versandId));
  return "neu";
}

/** Der Kunde soll neu wählen (oder hört, dass neue Termine kommen), einmal mit Kennung; Art `termin_vorschlaege` */
async function nichtFreiKunde(db: Db, tx: Tx, s: AnnahmeStand, t: Termin, u: LaufUmgebung): Promise<void> {
  if (!u.mail || !s.adresse) return;
  const k = await kontextLaden(tx, s.annahme);
  const text = terminNichtFreiText({
    anrede: k.inhalt.anrede,
    termin: terminLang(t, k.inhalt.zeiten),
    adresse: await auftragLinkNeu(db, s.annahme, k),
    weitere: (await nochWaehlbar(tx, s, u.jetzt)).length > 0,
    absender: absender(),
  });
  const kennung = `${terminKennung(s.annahme.id, t)}:kunde-frei`;
  const betreff = terminNichtFreiBetreff(k.inhalt.nummer);
  await mailSenden(db, { anfrageId: s.anfrageId, art: "termin_vorschlaege", an: s.adresse, kennung, betreff, text }, u.transport);
}

/** Was die Seite „Ihr Auftrag“ dem Kunden noch zur Wahl anbietet (dieselbe Regel: nicht gebucht, nicht vorbei, nicht vor der Frist) */
async function nochWaehlbar(tx: Tx, s: AnnahmeStand, jetzt: Date): Promise<Termin[]> {
  const versandId = s.annahme.versandId;
  const [v] = await tx.select({ kundenart: versand.kundenart }).from(versand).where(eq(versand.id, versandId));
  const verlangt = await tx
    .select({ id: meldung.id })
    .from(meldung)
    .where(and(eq(meldung.versandId, versandId), eq(meldung.art, "sofort_beginnen")));
  const a = {
    art: v?.kundenart ?? "privat",
    angenommenAm: s.annahme.angenommenAm.toISOString(),
    sofort: s.annahme.sofortBeginnen === true || verlangt.length > 0,
  };
  return neueWaehlbar(await termineVon(tx as unknown as Db, versandId), a, heuteVon(jetzt));
}

async function nichtFreiMelden(db: Db, tx: Tx, s: AnnahmeStand, t: Termin, u: LaufUmgebung, art: "termin_nicht_frei" | "wahl_ueberholt"): Promise<void> {
  if (art === "termin_nicht_frei") await nichtFreiKunde(db, tx, s, t, u);
  if (!u.mail || !u.an) return;
  const k = await kontextLaden(tx, s.annahme);
  const text = meldungInhaberText({
    art,
    name: s.annahme.name,
    nummer: k.inhalt.nummer,
    am: s.jetzt,
    text: null,
    termin: terminLang(t, k.inhalt.zeiten),
    adresseInnen: adresseInnen(s.anfrageId),
  });
  const betreff = meldungInhaberBetreff(art, k.inhalt.nummer);
  await mailSenden(
    db,
    { anfrageId: s.anfrageId, art: "kunde_meldung", an: u.an, kennung: `${terminKennung(s.annahme.id, t)}:frei`, betreff, text },
    u.transport,
  );
}

/** „Ihr Termin“, ein Versuch, wenn er dran ist: nicht schon angekommen, Zugang und Adresse da, Abstand nach einem Fehlschlag gewahrt */
async function terminMitteilen(db: Db, tx: Tx, s: AnnahmeStand, t: Termin, u: LaufUmgebung): Promise<void> {
  const kennung = terminKennung(s.annahme.id, t);
  const { stand } = await mailStand(tx, s.anfrageId, "termin_neu", kennungTreffer(kennung));
  if (stand.ok || !u.mail || !s.adresse || !wiederFaellig(stand, s.jetzt)) return;
  const { inhalt } = await kontextLaden(tx, s.annahme);
  const ort = einsatzOrt(inhalt);
  const text = terminNeuText({ anrede: inhalt.anrede, nummer: inhalt.nummer, termin: terminLang(t, inhalt.zeiten), ort, absender: absender() });
  await mailSenden(db, { anfrageId: s.anfrageId, art: "termin_neu", an: s.adresse, kennung, betreff: terminNeuBetreff(inhalt.nummer), text }, u.transport);
}

/** Ein gewählter Termin; true: etwas getan. Die Buchung fällt in jedem Ausgang weg */
async function buchungVerarbeiten(db: Db, annahmeId: string, u: LaufUmgebung): Promise<boolean> {
  const r = await schritt(db, annahmeId, async (tx, a) => {
    const [b] = await tx.select().from(buchung).where(eq(buchung.versandId, a.versandId));
    if (!b || !a.verarbeitetAm) return false;
    const t: Termin = { datum: b.datum, block: b.block };
    const ergebnis = await eintragen(tx, a, t, u.jetzt);
    await tx.delete(buchung).where(eq(buchung.versandId, a.versandId));
    const s = await annahmeStand(tx, a);
    if (ergebnis === "neu" || ergebnis === "schon") {
      await terminMitteilen(db, tx, s, t, u);
      return true;
    }
    if (ergebnis === "storniert") return true;
    // Überholt: Der Auftrag hat seinen Termin, offene Vorschläge gelten nicht mehr; sonst fällt nur der gewählte weg
    const weg = ergebnis === "ueberholt" ? undefined : and(eq(terminvorschlag.datum, t.datum), eq(terminvorschlag.block, t.block));
    await tx.delete(terminvorschlag).where(and(eq(terminvorschlag.versandId, a.versandId), weg));
    await nichtFreiMelden(db, tx, s, t, u, ergebnis === "ueberholt" ? "wahl_ueberholt" : "termin_nicht_frei");
    return true;
  });
  return r === true;
}

type OffeneMail = { annahmeId: string; termin: Termin };

/**
 * Gescheiterte „Ihr Termin“, die noch dran sind: nie angekommen, der erste Fehlschlag keine 24 Stunden her, der Abstand nach dem
 * letzten gewahrt (Uhr der Datenbank). Erst aussortieren, dann die Grenze: Wer wartet, nimmt keinem anderen den Platz.
 */
async function offeneTerminMails(db: Db): Promise<OffeneMail[]> {
  const zeilen = await db
    .select({
      kennung: mailVersand.kennung,
      jetzt: sql`now()`.mapWith(mailVersand.erstelltAm),
      ersterFehler: sql`min(${mailVersand.erstelltAm})`.mapWith(mailVersand.erstelltAm),
      letzterFehler: sql`max(${mailVersand.erstelltAm})`.mapWith(mailVersand.erstelltAm),
    })
    .from(mailVersand)
    .where(and(eq(mailVersand.art, "termin_neu"), sql`${mailVersand.kennung} like 'termin:%'`))
    .groupBy(mailVersand.kennung)
    .having(sql`not bool_or(${mailVersand.ok}) and min(${mailVersand.erstelltAm}) > now() - interval '24 hours'`);
  const offen: OffeneMail[] = [];
  for (const z of zeilen) {
    const k = KENNUNG.exec(z.kennung ?? "");
    if (!k || !wiederFaellig(z, z.jetzt)) continue;
    offen.push({ annahmeId: k[1] as string, termin: { datum: k[2] as string, block: k[3] as Termin["block"] } });
  }
  return offen.slice(0, 20);
}

/** Noch einmal „Ihr Termin“, wenn der Einsatz noch an diesem Termin steht und der Auftrag läuft; true: versucht */
async function terminMailNachholen(db: Db, m: OffeneMail, u: LaufUmgebung): Promise<boolean> {
  const r = await schritt(db, m.annahmeId, async (tx, a) => {
    const [k] = await tx
      .select({ beendet: versand.beendet, status: auftrag.status, einsatz: planeintrag.id })
      .from(versand)
      .innerJoin(auftrag, eq(auftrag.angebotId, versand.angebotId))
      .leftJoin(
        planeintrag,
        and(
          eq(planeintrag.auftragId, auftrag.id),
          eq(planeintrag.art, "einsatz"),
          eq(planeintrag.datum, m.termin.datum),
          eq(planeintrag.block, m.termin.block),
        ),
      )
      .where(eq(versand.id, a.versandId))
      .limit(1);
    if (!k || k.beendet || k.status === "storniert" || !k.einsatz) return false;
    await terminMitteilen(db, tx, await annahmeStand(tx, a), m.termin, u);
    return true;
  });
  return r === true;
}

/**
 * Alle gewählten Termine nach der Annahme, danach gescheiterte „Ihr Termin“; ein Fehler bei einem hält die anderen nicht auf. Gibt
 * zurück, bei wie vielen etwas getan wurde.
 */
export async function neueTermineVerarbeiten(db: Db, u: LaufUmgebung): Promise<number> {
  let getan = 0;
  for (const id of await kandidaten(db)) {
    try {
      if (await buchungVerarbeiten(db, id, u)) getan += 1;
    } catch (error) {
      console.error("Versand-Lauf: gewählter Termin fehlgeschlagen", { annahmeId: id, fehler: error instanceof Error ? error.name : typeof error });
    }
  }
  if (!u.mail) return getan;
  for (const m of await offeneTerminMails(db)) {
    try {
      if (await terminMailNachholen(db, m, u)) getan += 1;
    } catch (error) {
      console.error("Versand-Lauf: „Ihr Termin“ nicht nachgeholt", { annahmeId: m.annahmeId, fehler: error instanceof Error ? error.name : typeof error });
    }
  }
  return getan;
}
