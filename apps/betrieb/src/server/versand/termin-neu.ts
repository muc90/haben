// Teil des Versand-Laufs: Ein Kunde hat nach der Annahme einen Termin aus neuen Vorschlägen gewählt (kunde/meldung.ts `terminWaehlen`
// legt nur die Buchung an). Unter der Sperre der Annahme: Einsatz eintragen wie in Schritt 1 (`terminEintragen`), Vorschläge löschen,
// den Termin in den Versand spiegeln (termin-spiegel.ts), dann „Ihr Termin“ an den Kunden. Die Buchung bleibt stehen, bis diese Mail angekommen ist (oder nicht gehen kann): Solange zeigt
// die Seite „Ihr Auftrag“ den gewählten Termin, und ein späterer Lauf versucht die Mail erneut, ohne doppelt einzutragen. Ist der
// Block nicht mehr frei, steht schon ein Einsatz auf der Tafel oder ist der Auftrag storniert, wird nichts eingetragen; Kunde (soll neu
// wählen) und Inhaber erfahren es (außer beim Storno), Buchung und dieser Vorschlag fallen weg.
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { einsatzOrt, type Termin } from "../../lib/annahme.ts";
import { adresseInnen } from "../anfragen/hintergrund.ts";
import type { Db } from "../db/index.ts";
import { auftrag, planeintrag } from "../db/schema-plan.ts";
import { annahme, buchung, terminvorschlag, versand } from "../db/schema-versand.ts";
import {
  meldungInhaberBetreff,
  meldungInhaberText,
  terminNeuBetreff,
  terminNeuText,
  terminNichtFreiBetreff,
  terminNichtFreiText,
} from "../mail/texte-auftrag.ts";
import { kennungTreffer, mailSenden } from "../mail/versand.ts";
import type { Tx } from "../plan/sperre.ts";
import { auftragLinkNeu, kontextLaden, terminLang } from "./bestaetigung.ts";
import { wiederFaellig } from "./lauf-regeln.ts";
import { type Annahme, type AnnahmeStand, annahmeStand, mailStand } from "./lauf-stand.ts";
import { absender, type LaufUmgebung } from "./meldungen.ts";
import { versandTerminSetzen } from "./termin-spiegel.ts";
import { schritt, terminEintragen } from "./verarbeiten.ts";

const TAG_MS = 24 * 60 * 60_000;

/** „termin:<Annahme-ID>:<Datum>:<Block>“; ohne Daten des Kunden */
const terminKennung = (annahmeId: string, t: Termin) => `termin:${annahmeId}:${t.datum}:${t.block}`;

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

/** Einträgt den Termin, wenn es geht; „schon“: er steht bereits (früherer Lauf, Mail noch offen), „nein“: geht nicht */
async function eintragen(tx: Tx, a: Annahme, t: Termin, jetzt: Date): Promise<"neu" | "schon" | "nein" | "storniert"> {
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
  if (einsaetze.length > 0) return "nein";
  // Die eigene Buchung belegt den Block für freieTermine: erst weg, bei Bedarf danach wieder hinein (dieselbe Transaktion)
  await tx.delete(buchung).where(eq(buchung.versandId, a.versandId));
  const ok = await terminEintragen(tx, { auftragId: k.auftragId, angebotId: k.angebotId, annahmeId: a.id, abHeute: false }, t, jetzt);
  if (!ok) {
    await versandTerminSetzen(tx, a.versandId, null);
    return "nein";
  }
  await versandTerminSetzen(tx, a.versandId, t);
  await tx.delete(terminvorschlag).where(eq(terminvorschlag.versandId, a.versandId));
  await tx.insert(buchung).values({ ...t, versandId: a.versandId });
  return "neu";
}

/** Der Kunde soll neu wählen (oder hört, dass neue Termine kommen), einmal mit Kennung; Art `termin_vorschlaege` */
async function nichtFreiKunde(db: Db, tx: Tx, s: AnnahmeStand, t: Termin, u: LaufUmgebung): Promise<void> {
  if (!u.mail || !s.adresse) return;
  const k = await kontextLaden(tx, s.annahme);
  const weitere = await tx.select({ id: terminvorschlag.id }).from(terminvorschlag).where(eq(terminvorschlag.versandId, s.annahme.versandId));
  const text = terminNichtFreiText({
    anrede: k.inhalt.anrede,
    termin: terminLang(t, k.inhalt.zeiten),
    adresse: await auftragLinkNeu(db, s.annahme, k),
    weitere: weitere.length > 0,
    absender: absender(),
  });
  const kennung = `${terminKennung(s.annahme.id, t)}:kunde-frei`;
  const betreff = terminNichtFreiBetreff(k.inhalt.nummer);
  await mailSenden(db, { anfrageId: s.anfrageId, art: "termin_vorschlaege", an: s.adresse, kennung, betreff, text }, u.transport);
}

async function nichtFreiMelden(db: Db, tx: Tx, s: AnnahmeStand, t: Termin, u: LaufUmgebung): Promise<void> {
  await nichtFreiKunde(db, tx, s, t, u);
  if (!u.mail || !u.an) return;
  const k = await kontextLaden(tx, s.annahme);
  const text = meldungInhaberText({
    art: "termin_nicht_frei",
    name: s.annahme.name,
    nummer: k.inhalt.nummer,
    am: s.jetzt,
    text: null,
    termin: terminLang(t, k.inhalt.zeiten),
    adresseInnen: adresseInnen(s.anfrageId),
  });
  const betreff = meldungInhaberBetreff("termin_nicht_frei", k.inhalt.nummer);
  await mailSenden(
    db,
    { anfrageId: s.anfrageId, art: "kunde_meldung", an: u.an, kennung: `${terminKennung(s.annahme.id, t)}:frei`, betreff, text },
    u.transport,
  );
}

/** „Ihr Termin“; die Buchung fällt weg, sobald die Mail angekommen ist oder nicht gehen kann (keine Adresse, kein Zugang, 24 Stunden) */
async function terminMitteilen(db: Db, tx: Tx, s: AnnahmeStand, t: Termin, u: LaufUmgebung): Promise<boolean> {
  const kennung = terminKennung(s.annahme.id, t);
  const { stand } = await mailStand(tx, s.anfrageId, "termin_neu", kennungTreffer(kennung));
  const loeschen = () => tx.delete(buchung).where(eq(buchung.versandId, s.annahme.versandId));
  const aufgegeben = stand.ersterFehler !== null && s.jetzt.getTime() - stand.ersterFehler.getTime() > TAG_MS;
  if (stand.ok || !u.mail || !s.adresse || aufgegeben) {
    await loeschen();
    return true;
  }
  if (!wiederFaellig(stand, s.jetzt)) return false;
  const { inhalt } = await kontextLaden(tx, s.annahme);
  const ort = einsatzOrt(inhalt);
  const text = terminNeuText({ anrede: inhalt.anrede, nummer: inhalt.nummer, termin: terminLang(t, inhalt.zeiten), ort, absender: absender() });
  const r = await mailSenden(
    db,
    { anfrageId: s.anfrageId, art: "termin_neu", an: s.adresse, kennung, betreff: terminNeuBetreff(inhalt.nummer), text },
    u.transport,
  );
  if (r.ok) await loeschen();
  return true;
}

/** Ein gewählter Termin; true: etwas getan */
async function buchungVerarbeiten(db: Db, annahmeId: string, u: LaufUmgebung): Promise<boolean> {
  const r = await schritt(db, annahmeId, async (tx, a) => {
    const [b] = await tx.select().from(buchung).where(eq(buchung.versandId, a.versandId));
    if (!b || !a.verarbeitetAm) return false;
    const t: Termin = { datum: b.datum, block: b.block };
    const ergebnis = await eintragen(tx, a, t, u.jetzt);
    const s = await annahmeStand(tx, a);
    if (ergebnis === "neu" || ergebnis === "schon") return (await terminMitteilen(db, tx, s, t, u)) || ergebnis === "neu";
    await tx.delete(buchung).where(eq(buchung.versandId, a.versandId));
    if (ergebnis === "storniert") return true;
    await tx
      .delete(terminvorschlag)
      .where(and(eq(terminvorschlag.versandId, a.versandId), eq(terminvorschlag.datum, t.datum), eq(terminvorschlag.block, t.block)));
    await nichtFreiMelden(db, tx, s, t, u);
    return true;
  });
  return r === true;
}

/** Alle gewählten Termine nach der Annahme; ein Fehler bei einem hält die anderen nicht auf. Gibt zurück, bei wie vielen etwas getan wurde */
export async function neueTermineVerarbeiten(db: Db, u: LaufUmgebung): Promise<number> {
  let getan = 0;
  for (const id of await kandidaten(db)) {
    try {
      if (await buchungVerarbeiten(db, id, u)) getan += 1;
    } catch (error) {
      console.error("Versand-Lauf: gewählter Termin fehlgeschlagen", { annahmeId: id, fehler: error instanceof Error ? error.name : typeof error });
    }
  }
  return getan;
}
