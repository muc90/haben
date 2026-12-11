// Neue Terminvorschläge nach der Annahme („Neue Terminvorschläge schicken“ auf der Anfrage): wenn noch kein Termin steht, der Termin
// ausfiel oder der Kunde einen anderen will (lib/auftrag-stand.ts `neueVorschlaegeMoeglich`). In einer Transaktion, gesperrt wie der Lauf
// (Annahme, Tage, Auftrag): ein Termin auf der Tafel geht zurück nach „Noch einzuplanen“, eine noch nicht eingetragene Wahl des Kunden
// fällt weg, die alten Vorschläge auch; 1 bis 3 neue, jeder frei, ab morgen, bei Privatkunden ohne „Sofort beginnen“ erst nach der
// Widerrufsfrist; „Termin passt nicht“ und „Keiner passt“ sind damit erledigt. Danach die Mail mit dem Link zu „Ihr Auftrag“.
// Wählt der Kunde im selben Augenblick noch aus den alten Vorschlägen: Kam seine Wahl vor dieser Transaktion an, ist sie hier gelöscht;
// kam sie danach, trägt der Lauf sie nicht ein (sie steht nicht mehr unter den Vorschlägen, termin-neu.ts), und der Kunde soll neu wählen.
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Kundenart, Termin } from "../../lib/annahme.ts";
import { tagMonat } from "../../lib/annahme-anzeige.ts";
import { neueVorschlaegeMoeglich } from "../../lib/auftrag-stand.ts";
import { heute as heuteVon } from "../../lib/plan/datum.ts";
import { MAX_VORSCHLAEGE, terminText } from "../../lib/termin-auswahl.ts";
import { uuid } from "../angebote/eingabe.ts";
import type { Db } from "../db/index.ts";
import { auftrag, planeintrag } from "../db/schema-plan.ts";
import { annahme, buchung, meldung, terminvorschlag, versand } from "../db/schema-versand.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { neueTermineAb } from "../kunde/auftrag.ts";
import { neueVorschlaegeBetreff, neueVorschlaegeText } from "../mail/texte-auftrag.ts";
import { type MailErgebnis, type MailTransport, mailSenden } from "../mail/versand.ts";
import { auftragSperren, auftragStatusNachziehen, blockOrdnen, tageSperren, type Tx } from "../plan/sperre.ts";
import { auftragLinkNeu, kontextLaden, terminLang } from "./bestaetigung.ts";
import { type Annahme, annahmeStand } from "./lauf-stand.ts";
import { absender } from "./meldungen.ts";
import { auftragTermin } from "./termin-spiegel.ts";
import { freieTermine } from "./vorschlaege.ts";

const ANZAHL = "Wähle einen bis drei Termine.";
const termin = z.object({
  datum: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Das Datum eines Termins ist ungültig"),
  block: z.enum(["vormittag", "nachmittag"], { error: "Vormittags oder nachmittags" }),
});
export const neueVorschlaegeEingabe = z.object({
  auftragId: uuid("Die Auftrags-ID ist ungültig"),
  termine: z.array(termin, { error: ANZAHL }).min(1, ANZAHL).max(MAX_VORSCHLAEGE, ANZAHL),
});
export type NeueVorschlaegeEingabe = z.infer<typeof neueVorschlaegeEingabe>;

type Lage = { angebotId: string; versandId: string; a: Annahme; kundenart: Kundenart };

/** Auftrag, Versand und (gesperrt) Annahme; nur zu einem angenommenen, nicht beendeten Versand */
async function lageLaden(tx: Tx, auftragId: string): Promise<Lage> {
  const [k] = await tx
    .select({ angebotId: auftrag.angebotId, versandId: versand.id, beendet: versand.beendet, kundenart: versand.kundenart, annahmeId: annahme.id })
    .from(auftrag)
    .leftJoin(versand, eq(versand.angebotId, auftrag.angebotId))
    .leftJoin(annahme, eq(annahme.versandId, versand.id))
    .where(eq(auftrag.id, auftragId));
  if (!k) throw new EingabeFehler("Den Auftrag gibt es nicht.");
  if (!k.versandId || !k.annahmeId) throw new EingabeFehler("Dieser Auftrag kam nicht über ein verschicktes Angebot. Plane ihn auf der Plantafel ein.");
  if (k.beendet) throw new EingabeFehler("Der Auftrag ist storniert.");
  const [a] = await tx.select().from(annahme).where(eq(annahme.id, k.annahmeId)).for("update");
  if (!a) throw new EingabeFehler("Den Auftrag gibt es nicht.");
  return { angebotId: k.angebotId, versandId: k.versandId, a, kundenart: k.kundenart ?? "privat" };
}

/** Ab morgen, nicht doppelt, nicht vor der Widerrufsfrist (wie die Seite „Ihr Auftrag“ wählen lässt) */
function termineRegeln(termine: Termin[], ab: string, heute: string): void {
  if (new Set(termine.map((t) => `${t.datum} ${t.block}`)).size < termine.length) throw new EingabeFehler("Jeder Termin nur einmal.");
  if (termine.some((t) => t.datum <= heute)) throw new EingabeFehler("Vorschläge gehen erst ab morgen.");
  const zuFrueh = termine.find((t) => t.datum < ab);
  if (zuFrueh) throw new EingabeFehler(`${terminText(zuFrueh)}: Bei diesem Kunden gehen Termine erst ab dem ${tagMonat(ab)} (nach der Widerrufsfrist).`);
}

/** Die Einsätze des Auftrags gehen zurück nach „Noch einzuplanen“ (Tage gesperrt); Status und Spiegel ziehen nach */
async function vonDerTafel(tx: Tx, auftragId: string, einsaetze: { id: string; datum: string; block: Termin["block"] | null }[]): Promise<void> {
  if (einsaetze.length === 0) return;
  await tx.delete(planeintrag).where(
    inArray(
      planeintrag.id,
      einsaetze.map((e) => e.id),
    ),
  );
  for (const b of [...new Set(einsaetze.map((e) => `${e.datum}|${e.block ?? "vormittag"}`))].sort()) {
    const [datum, block] = b.split("|") as [string, Termin["block"]];
    await blockOrdnen(tx, datum, block);
  }
  await auftragStatusNachziehen(tx, auftragId);
}

/** Der Datenbankteil; gibt die Annahme für die Mail zurück */
async function schreiben(tx: Tx, e: NeueVorschlaegeEingabe, jetzt: Date): Promise<Annahme> {
  const l = await lageLaden(tx, e.auftragId);
  const fuer = and(eq(planeintrag.auftragId, e.auftragId), eq(planeintrag.art, "einsatz"));
  const tage = (await tx.select({ datum: planeintrag.datum }).from(planeintrag).where(fuer)).map((x) => x.datum);
  await tageSperren(tx, [...tage, ...e.termine.map((t) => t.datum)]);
  const k = await auftragSperren(tx, e.auftragId);
  if (!k) throw new EingabeFehler("Den Auftrag gibt es nicht.");
  if (k.status === "erledigt") throw new EingabeFehler("Der Auftrag ist schon erledigt.");
  if (k.status === "storniert") throw new EingabeFehler("Der Auftrag ist storniert.");
  const meldungen = await tx.select({ art: meldung.art, bearbeitetAm: meldung.bearbeitetAm }).from(meldung).where(eq(meldung.versandId, l.versandId));
  if (meldungen.some((m) => m.art === "widerruf" && !m.bearbeitetAm))
    throw new EingabeFehler("Der Kunde hat widerrufen. Storniere den Auftrag oder kläre es mit ihm.");
  const einsaetze = await tx.select({ id: planeintrag.id, datum: planeintrag.datum, block: planeintrag.block }).from(planeintrag).where(fuer);
  if (einsaetze.some((x) => !tage.includes(x.datum))) throw new EingabeFehler("Der Auftrag wurde gerade auf der Plantafel geändert. Versuch es noch einmal.");
  const lage = {
    status: k.status,
    storniertAm: null,
    termin: await auftragTermin(tx, k.id, jetzt),
    ausgefallenAm: k.ausgefallenAm,
    gewaehlt: null,
    vorschlaege: [],
    meldungen,
  };
  if (!neueVorschlaegeMoeglich(lage))
    throw new EingabeFehler("Der Auftrag hat einen Termin. Verschiebe ihn auf der Plantafel; der Kunde bekommt dann eine Mail.");
  const heute = heuteVon(jetzt);
  const sofort = l.a.sofortBeginnen === true || meldungen.some((m) => m.art === "sofort_beginnen");
  termineRegeln(e.termine, neueTermineAb({ art: l.kundenart, angenommenAm: l.a.angenommenAm.toISOString(), sofort }, heute), heute);
  await vonDerTafel(tx, k.id, einsaetze);
  await tx.delete(buchung).where(eq(buchung.versandId, l.versandId));
  await tx.delete(terminvorschlag).where(eq(terminvorschlag.versandId, l.versandId));
  const daten = e.termine.map((t) => t.datum).sort();
  const frei = await freieTermine(tx as unknown as Db, l.angebotId, daten[0] as string, daten.at(-1) as string, jetzt);
  const belegt = e.termine.find((t) => !frei.some((f) => f.datum === t.datum && f.block === t.block));
  if (belegt) throw new EingabeFehler(`${terminText(belegt)} ist nicht frei. Wähle einen anderen Block.`);
  await tx.insert(terminvorschlag).values(e.termine.map((t) => ({ versandId: l.versandId, datum: t.datum, block: t.block })));
  await tx
    .update(meldung)
    .set({ bearbeitetAm: sql`now()` })
    .where(and(eq(meldung.versandId, l.versandId), isNull(meldung.bearbeitetAm), inArray(meldung.art, ["termin_passt_nicht", "neue_termine"])));
  return l.a;
}

/**
 * Schickt 1 bis 3 neue Vorschläge (siehe oben). `mail`: Ergebnis der Mail an den Kunden; null ohne Adresse (dann gibt der Inhaber ihm
 * den Link selbst, die Seite „Ihr Auftrag“ zeigt die Vorschläge ohnehin).
 */
export async function neueVorschlaege(
  db: Db,
  eingabe: NeueVorschlaegeEingabe,
  transport?: MailTransport,
  jetzt: Date = new Date(),
): Promise<{ mail: MailErgebnis | null }> {
  const e = pruefe(neueVorschlaegeEingabe, eingabe);
  const a = await db.transaction((tx) => schreiben(tx, e, jetzt));
  console.info("Neue Terminvorschläge eingetragen", { auftragId: e.auftragId, anzahl: e.termine.length });
  const s = await annahmeStand(db, a);
  if (!s.adresse) return { mail: null };
  const k = await kontextLaden(db as unknown as Tx, a);
  const termine = [...e.termine].sort((x, y) => x.datum.localeCompare(y.datum) || y.block.localeCompare(x.block)).map((t) => terminLang(t, k.inhalt.zeiten));
  const text = neueVorschlaegeText({
    anrede: k.inhalt.anrede,
    nummer: k.inhalt.nummer,
    termine,
    adresse: await auftragLinkNeu(db, a, k),
    absender: absender(),
  });
  const mail = { anfrageId: s.anfrageId, art: "termin_vorschlaege" as const, an: s.adresse, betreff: neueVorschlaegeBetreff(k.inhalt.nummer), text };
  return { mail: await mailSenden(db, mail, transport) };
}
