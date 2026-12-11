/**
 * Was der Kunde auf „Ihr Auftrag“ (Kundenteil) nach der Annahme tun kann: melden, dass der Termin nicht passt oder keiner der neuen
 * passt, den Vertrag widerrufen, verlangen, schon vor Ablauf der Widerrufsfrist zu beginnen, und einen Termin aus neuen Vorschlägen
 * wählen. Hier wird nur eingetragen (`meldung`, `buchung`); was daraus folgt (Mails, Auftrag, Plantafel), macht der Lauf des
 * Innenteils (versand/meldungen.ts). Jede Abfrage über die Versand-ID aus dem Link; den Stand des Versands prüft diese Datei selbst,
 * denn die Sperre der Datenbank gegen beendete Versände gilt nur für die Annahme.
 */
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { type AnnahmeKunde, type AuftragKunde, type MeldungArt, type MeldungEingabe, NAME_FEHLT, type Termin } from "../../lib/annahme.ts";
import { gleicherTermin } from "../../lib/annahme-anzeige.ts";
import type { Db } from "../db/index.ts";
import { buchung, meldung, versand } from "../db/schema-versand.ts";
import { annahmeLesen, type GelesenerVersand, STAND_MELDUNG, VERGEBEN, type Vergeben, verletzterSchluessel, vergeben, versandFuer } from "./angebot.ts";
import { auftragLesen, termineVon } from "./auftrag.ts";
import { type Ergebnis, type Fehler, fehler } from "./fotoseite.ts";

const NICHT_ANGENOMMEN = "Dieses Angebot ist noch nicht angenommen.";
const WIDERRUFEN = "Ihr Widerruf ist bereits eingegangen.";
const DIREKT = "Bitte melden Sie sich dazu direkt bei uns.";
const HAKEN_FEHLT = "Bitte bestätigen Sie mit dem Haken, dass wir früher beginnen sollen.";
const SCHON_GEWAEHLT = "Sie haben schon einen Termin gewählt. Die Bestätigung bekommen Sie per E-Mail.";
const KEINE_WAHL = "Für diesen Auftrag gibt es gerade keine Termine zur Wahl.";
const KEIN_TERMIN = "Für diesen Auftrag steht noch kein Termin fest. Ich melde mich mit einem Termin bei Ihnen.";
const NICHT_IM_ANGEBOT = "Dieser Termin steht nicht zur Wahl.";
const ZU_LANG = "Bitte fassen Sie sich etwas kürzer.";
/** Grenzen wie in der Datenbank (meldung.text) und auf der Annahmeseite (Name) */
export const TEXT_MAX = 2000;
export const NAME_MAX = 200;

export type { MeldungEingabe };
type Lage = { v: GelesenerVersand; annahme: AnnahmeKunde; auftrag: AuftragKunde };

/** Versand, Annahme und Stand des Auftrags; nur nach der Annahme und solange der Versand nicht storniert oder ersetzt ist */
async function lageFuer(db: Db, token: string, heute: string): Promise<Ergebnis<Lage>> {
  const v = await versandFuer(db, token, heute);
  if (!v.ok) return v;
  const { stand, id, art } = v.wert;
  if (stand === "storniert" || stand === "ersetzt") return fehler(409, STAND_MELDUNG[stand]);
  const annahme = stand === "angenommen" ? await annahmeLesen(db, id) : null;
  if (!annahme) return fehler(409, NICHT_ANGENOMMEN);
  return { ok: true, wert: { v: v.wert, annahme, auftrag: await auftragLesen(db, id, { art, ...annahme, spiegel: v.wert.termin }, heute) } };
}

/**
 * Früher Beginnen gilt einmal je Versand; die anderen einmal, solange der Inhaber sie nicht erledigt hat. Ein Widerruf, den der Inhaber
 * erledigt hat, ohne zu stornieren („Auftrag bleibt“), lässt sich neu erklären: neue Zeile, der Inhaber hört wieder davon.
 */
const einmalig = (art: MeldungArt) => art === "sofort_beginnen";

type Eingang = { id: string; erstelltAm: string };

async function vorhandene(db: Db, versandId: string, art: MeldungArt): Promise<Eingang | null> {
  const [m] = await db
    .select({ id: meldung.id, erstelltAm: meldung.erstelltAm })
    .from(meldung)
    .where(and(eq(meldung.versandId, versandId), eq(meldung.art, art), einmalig(art) ? undefined : isNull(meldung.bearbeitetAm)))
    .orderBy(desc(meldung.erstelltAm))
    .limit(1);
  return m ? { id: m.id, erstelltAm: m.erstelltAm.toISOString() } : null;
}

/**
 * Der Stand des Versands noch einmal in der Transaktion, unmittelbar vor dem Einfügen: Ein Storno, das seit dem ersten Lesen fertig wurde,
 * zählt so mit. Ganz zu ist das Fenster damit nicht (die Rolle darf den Versand nicht sperren); was danach noch durchrutscht, räumt der
 * Lauf weg (Buchung: termin-neu.ts, Meldung: meldungen.ts).
 */
async function beendetJetzt(db: Db, versandId: string): Promise<"storniert" | "ersetzt" | null> {
  const [v] = await db.select({ beendet: versand.beendet }).from(versand).where(eq(versand.id, versandId));
  return v?.beendet ?? null;
}

/** Ein Termin, zu dem „passt nicht“ Sinn hat: eingeplant, gewählt und noch nicht eingetragen, oder vor Schritt 1 der der Annahme */
const terminDa = (l: Lage): boolean =>
  l.auftrag.terminStand === "geplant" || l.auftrag.gewaehlt !== null || (l.auftrag.terminStand === null && l.annahme.termin !== null);

/** Prüft die Meldung gegen den Stand; gibt Name und Text zurück, wie sie gespeichert werden (getrimmt, nur was zur Art gehört) */
function pruefen(e: MeldungEingabe, l: Lage, heute: string): Fehler | { name: string | null; text: string | null } {
  if (l.auftrag.widerrufOffen && e.art !== "widerruf") return fehler(409, WIDERRUFEN);
  const name = e.name?.trim() ?? "";
  const text = e.text?.trim() ?? "";
  const { art } = l.v;
  // Ein Privatkunde kann den Widerruf immer erklären, auch nach dem letzten Tag; ob er gilt, entscheidet der Inhaber (Mail „verspätet“)
  if (e.art === "widerruf") {
    if (art !== "privat") return fehler(409, DIREKT);
    return name ? { name, text: null } : fehler(400, NAME_FEHLT);
  }
  if (e.art === "sofort_beginnen") {
    const bis = l.auftrag.widerrufBis;
    if (art !== "privat" || l.annahme.sofortBeginnen !== false || !bis || heute > bis) return fehler(409, DIREKT);
    if (e.bestaetigt !== true) return fehler(400, HAKEN_FEHLT);
    return name ? { name, text: null } : fehler(400, NAME_FEHLT);
  }
  if (e.art === "termin_passt_nicht" && !terminDa(l)) return fehler(409, KEIN_TERMIN);
  if (e.art === "neue_termine" && l.auftrag.neueTermine.length === 0) return fehler(409, KEINE_WAHL);
  return { name: null, text: text || null };
}

/**
 * Eine Meldung des Kunden. Je Art und Versand höchstens eine offene (Widerruf und früher Beginnen überhaupt nur eine): Eine zweite
 * gibt dieselbe zurück, ohne Zeile. Gegen zwei gleichzeitige hält eine Sperre der Transaktion je Versand und Art (die Rolle darf
 * nichts sperren oder ändern, aber Advisory Locks nehmen). Eingefügt mit SQL, weil die Rolle nur bestimmte Spalten setzen darf.
 */
export async function meldungSenden(db: Db, token: string, e: MeldungEingabe, ip: string | null, heute: string): Promise<Ergebnis<Eingang>> {
  if ((e.name?.trim().length ?? 0) > NAME_MAX || (e.text?.trim().length ?? 0) > TEXT_MAX) return fehler(400, ZU_LANG);
  const l = await lageFuer(db, token, heute);
  if (!l.ok) return l;
  const versandId = l.wert.v.id;
  const schon = await vorhandene(db, versandId, e.art);
  if (schon) return { ok: true, wert: schon };
  const g = pruefen(e, l.wert, heute);
  if ("ok" in g) return g;
  const eingang = await db.transaction(async (tx): Promise<Eingang | Fehler> => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`meldung:${versandId}:${e.art}`}, 0))`);
    const beendet = await beendetJetzt(tx as unknown as Db, versandId);
    if (beendet) return fehler(409, STAND_MELDUNG[beendet]);
    const inzwischen = await vorhandene(tx as unknown as Db, versandId, e.art);
    if (inzwischen) return inzwischen;
    const id = crypto.randomUUID();
    const [neu] = (await tx.execute(sql`insert into kunde.meldung (id, versand_id, art, name, text, ip)
      values (${id}, ${versandId}, ${e.art}, ${g.name}, ${g.text}, ${ip}) returning erstellt_am`)) as unknown as { erstellt_am: Date }[];
    return { id, erstelltAm: new Date(neu?.erstellt_am ?? Date.now()).toISOString() };
  });
  return "ok" in eingang ? eingang : { ok: true, wert: eingang };
}

/**
 * Ein Termin aus neuen Vorschlägen: nur nach der Annahme, ohne Widerruf, solange keiner gewählt ist und der Termin zur Wahl steht.
 * Trägt nur die Buchung ein; wer den Block zuerst bucht, hat ihn, der andere bekommt 409 mit den übrigen. Ob schon ein Einsatz auf
 * der Plantafel steht, sieht die Rolle nicht: Das prüft der Lauf, bevor er den Termin einträgt.
 */
export async function terminWaehlen(db: Db, token: string, termin: Termin, heute: string): Promise<Ergebnis<{ ok: true }> | Vergeben> {
  const l = await lageFuer(db, token, heute);
  if (!l.ok) return l;
  const { v, auftrag } = l.wert;
  if (auftrag.widerrufOffen) return fehler(409, WIDERRUFEN);
  if (auftrag.gewaehlt) return fehler(409, SCHON_GEWAEHLT);
  if (auftrag.neueTermine.length === 0) return fehler(409, KEINE_WAHL);
  if (!auftrag.neueTermine.some((t) => gleicherTermin(t, termin))) {
    const t = await termineVon(db, v.id);
    const weg = t.vorschlaege.some((x) => gleicherTermin(x, termin)) && t.gebucht.some((x) => gleicherTermin(x, termin));
    return weg ? vergeben(VERGEBEN, auftrag.neueTermine) : fehler(400, NICHT_IM_ANGEBOT);
  }
  try {
    const beendet = await db.transaction(async (tx) => {
      const jetzt = await beendetJetzt(tx as unknown as Db, v.id);
      if (!jetzt) await tx.insert(buchung).values({ datum: termin.datum, block: termin.block, versandId: v.id });
      return jetzt;
    });
    return beendet ? fehler(409, STAND_MELDUNG[beendet]) : { ok: true, wert: { ok: true } };
  } catch (error) {
    const schluessel = verletzterSchluessel(error);
    if (schluessel === "buchung_versand_id_unique") return fehler(409, SCHON_GEWAEHLT);
    if (schluessel !== "buchung_datum_block_pk") throw error;
    const jetzt = await auftragLesen(db, v.id, { art: v.art, ...l.wert.annahme, spiegel: v.termin }, heute);
    return vergeben(VERGEBEN, jetzt.neueTermine);
  }
}
