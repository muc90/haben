// Freie Termine für ein Angebot (Spec §5 „Für Kunden“, §6.3): Blöcke der Plantafel, in die der Auftrag samt Abbau und Anfahrt passt,
// höchstens 60 Tage voraus. Daraus der Wochenausschnitt der Seite „Versenden“ und der Abgleich offener Vorschläge mit der Tafel.
import { and, asc, eq, gt, gte, inArray, isNull, lte } from "drizzle-orm";
import { fruehesterTermin, type Termin } from "../../lib/annahme.ts";
import { heute as heuteVon, jetztHier, plusTage, wochentag } from "../../lib/plan/datum.ts";
import { freieBloecke } from "../../lib/plan/frei.ts";
import { alsPlanung } from "../../lib/plan/planung.ts";
import type { Block, FahrtZwischen, Ort, TagErgebnis } from "../../lib/plan/typen.ts";
import { imWunsch, wunschZeitraum } from "../../lib/plan/wunsch.ts";
import { uuid } from "../angebote/eingabe.ts";
import type { Db } from "../db/index.ts";
import { anfrage, angebot, objekt } from "../db/schema.ts";
import { annahme, buchung, terminvorschlag, versand } from "../db/schema-versand.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { kalkulationMinuten } from "../plan/auftraege.ts";
import { fahrtGeschaetzt, ortHolen } from "../plan/orte.ts";
import { type PlanStand, planStand } from "../plan/stand.ts";

/** So weit voraus bekommt ein Kunde Termine angeboten */
export const VORAUS_TAGE = 60;

export type AusschnittBlock = { frei: boolean; ort: string | null; wunsch: boolean; inFrist: boolean };
export type AusschnittTag = { datum: string; gesperrt: string | null; bloecke: Record<Block, AusschnittBlock> };

const angebotsId = uuid("Die Angebots-ID ist ungültig");
const DATUM = /^\d{4}-\d{2}-\d{2}$/;
const schluessel = (t: Termin) => `${t.datum} ${t.block}`;

/**
 * Fahrt vom Ort vor der Lücke zum Einsatzort: geschätzt (Luftlinie × 1,3 bei 50 km/h). Genau genug, um einen Block anzubieten;
 * der Inhaber plant den Tag danach ohnehin auf der Tafel.
 */
const geschaetzt: FahrtZwischen = (von, nach) => (von && nach ? fahrtGeschaetzt(von, nach) : { meter: 0, sekunden: 0, geschaetzt: true });

type Bedarf = { zeitMinuten: number; ort: Ort; wunschzeitraum: string | null };

/** Zeit vor Ort (Kalkulation ohne Abbau; der kommt mit der Planung dazu), Einsatzort und Wunschzeitraum der Anfrage */
async function bedarfLaden(db: Db, angebotId: string): Promise<Bedarf> {
  pruefe(angebotsId, angebotId);
  const [zeile] = await db
    .select({ objekt, anfrage: { strasse: anfrage.strasse, plz: anfrage.plz, ort: anfrage.ort, wunschzeitraum: anfrage.wunschzeitraum } })
    .from(angebot)
    .innerJoin(anfrage, eq(anfrage.id, angebot.anfrageId))
    .leftJoin(objekt, eq(objekt.id, angebot.objektId))
    .where(eq(angebot.id, angebotId));
  if (!zeile) throw new EingabeFehler("Das Angebot gibt es nicht");
  const o = zeile.objekt;
  const f = zeile.anfrage;
  const adresse = o ? { strasse: o.strasse, plz: o.plz, ort: o.ort } : { strasse: f.strasse ?? "", plz: f.plz ?? "", ort: f.ort };
  const [minuten, ort] = await Promise.all([kalkulationMinuten(db, angebotId), ortHolen(db, adresse).catch(() => null)]);
  return { zeitMinuten: minuten.gesamt, ort, wunschzeitraum: f.wunschzeitraum };
}

/** Blöcke, die ein Kunde schon gebucht hat, die der Lauf aber noch nicht auf die Tafel gebracht hat */
async function gebuchteBloecke(db: Db, von: string, bis: string): Promise<Set<string>> {
  const zeilen = await db
    .select({ datum: buchung.datum, block: buchung.block })
    .from(buchung)
    .where(and(gte(buchung.datum, von), lte(buchung.datum, bis)));
  return new Set(zeilen.map(schluessel));
}

/**
 * Freie Blöcke auf einer schon geladenen Tafel: ab morgen (ein Vorschlag für heute erreicht den Kunden nicht rechtzeitig), mit
 * `abHeute` auch heute (die Blöcke, die noch nicht vorbei sind), nicht gebucht, höchstens `grenze`
 */
function freiAuf(stand: PlanStand, b: Bedarf, gebucht: Set<string>, jetzt: Date, grenze: string, abHeute = false): Termin[] {
  const planung = alsPlanung(stand.planung);
  const dauer = b.zeitMinuten + planung.abbauMinuten;
  const heute = heuteVon(jetzt);
  const tage: TagErgebnis[] = stand.tage.filter((t) => (abHeute ? t.datum >= heute : t.datum > heute) && t.datum <= grenze);
  return freieBloecke(tage, dauer, b.ort, geschaetzt, { ...jetztHier(jetzt), planung }).filter((t) => !gebucht.has(schluessel(t)));
}

/** Zeitraum ab morgen (mit `abHeute` ab heute) bis höchstens 60 Tage voraus; null, wenn nichts übrig bleibt */
function zeitraum(von: string, bis: string, jetzt: Date, abHeute = false): { von: string; bis: string; grenze: string } | null {
  if (!DATUM.test(von) || !DATUM.test(bis)) throw new EingabeFehler("Das Datum ist ungültig");
  const heute = heuteVon(jetzt);
  const grenze = plusTage(heute, VORAUS_TAGE);
  const erster = abHeute ? heute : plusTage(heute, 1);
  const a = von < erster ? erster : von;
  const e = bis > grenze ? grenze : bis;
  return a <= e ? { von: a, bis: e, grenze } : null;
}

/**
 * Freie Blöcke für die Dauer des Angebots plus Abbau am Einsatzort (mit Anfahrt), von … bis …, ab morgen, höchstens 60 Tage voraus.
 * `abHeute`: auch heute, für eine Zusage, die der Inhaber selbst einträgt (die Regel für Vorschläge per Mail bleibt „ab morgen“).
 */
export async function freieTermine(
  db: Db,
  angebotId: string,
  von: string,
  bis: string,
  jetzt: Date = new Date(),
  o: { abHeute?: boolean } = {},
): Promise<Termin[]> {
  const b = await bedarfLaden(db, angebotId);
  const z = zeitraum(von, bis, jetzt, o.abHeute);
  if (!z) return [];
  const [stand, gebucht] = await Promise.all([planStand(db, z.von, z.bis), gebuchteBloecke(db, z.von, z.bis)]);
  return freiAuf(stand, b, gebucht, jetzt, z.grenze, o.abHeute);
}

const SPERRE: Record<NonNullable<TagErgebnis["gesperrt"]>, string> = { feiertag: "Feiertag", abwesenheit: "Abwesend", ausfall: "Fällt aus" };

/** Ortsname aus „Bezeichnung · Straße, 83734 Hausham“ oder „83734 Hausham“: „Hausham“ */
export const ortsname = (text: string): string => (text.split(", ").at(-1) ?? text).replace(/^\d{4,5}\s+/, "").trim();

/** Ort eines Einsatzes je Block (ein Einsatz über den ganzen Tag zählt zu beiden), dazu je Tag der erste */
function einsatzOrte(stand: PlanStand): Map<string, string> {
  const orte = new Map<string, string>();
  for (const e of stand.eintraege) {
    if (e.art !== "einsatz" || !e.ortText) continue;
    const name = ortsname(e.ortText);
    const bloecke: Block[] = e.ganzerTag || !e.block ? ["vormittag", "nachmittag"] : [e.block];
    for (const block of bloecke) if (!orte.has(`${e.datum} ${block}`)) orte.set(`${e.datum} ${block}`, name);
    if (!orte.has(e.datum)) orte.set(e.datum, name);
  }
  return orte;
}

/**
 * Zwei Wochen ab `montag` für die Terminwahl: Mo bis Fr, Samstag und Sonntag nur, wenn ein Block von Hand „offen“ ist. `frei` wie
 * `freieTermine`; `ort` ist der Ort eines Einsatzes im selben Block, sonst am selben Tag (in der Nähe); `wunsch` nach dem
 * erkannten Wunschzeitraum der Anfrage; `inFrist` für Tage vor dem ersten Tag nach der Widerrufsfrist.
 */
export async function terminAusschnitt(db: Db, angebotId: string, montag: string, jetzt: Date = new Date()): Promise<{ tage: AusschnittTag[] }> {
  if (!DATUM.test(montag) || wochentag(montag) !== 0) throw new EingabeFehler("Der Wochenausschnitt beginnt an einem Montag");
  const b = await bedarfLaden(db, angebotId);
  const bis = plusTage(montag, 13);
  const heute = heuteVon(jetzt);
  const [stand, gebucht] = await Promise.all([planStand(db, montag, bis), gebuchteBloecke(db, montag, bis)]);
  const frei = new Set(freiAuf(stand, b, gebucht, jetzt, plusTage(heute, VORAUS_TAGE)).map(schluessel));
  const orte = einsatzOrte(stand);
  const wunsch = wunschZeitraum(b.wunschzeitraum, heute);
  const fruehest = fruehesterTermin(heute);
  const tage = stand.tage.filter((t) => wochentag(t.datum) < 5 || t.vonHand.vormittag === "offen" || t.vonHand.nachmittag === "offen");
  return {
    tage: tage.map((t) => {
      const blockVon = (block: Block): AusschnittBlock => ({
        frei: frei.has(`${t.datum} ${block}`),
        ort: orte.get(`${t.datum} ${block}`) ?? orte.get(t.datum) ?? null,
        wunsch: imWunsch(wunsch, t.datum),
        inFrist: t.datum < fruehest,
      });
      const gesperrt = t.gesperrt ? (t.gesperrt === "feiertag" && t.feiertagName ? t.feiertagName : SPERRE[t.gesperrt]) : null;
      return { datum: t.datum, gesperrt, bloecke: { vormittag: blockVon("vormittag"), nachmittag: blockVon("nachmittag") } };
    }),
  };
}

/**
 * Löscht Vorschläge offener Versände (nicht beendet, nicht angenommen, nicht abgelaufen), deren Block nicht mehr frei ist, etwa nach
 * einem Eintrag auf der Tafel; gibt die Zahl zurück. Vorschläge bis heute bleiben: Wählen kann der Kunde sie ohnehin nicht mehr.
 */
export async function vorschlaegeAbgleichen(db: Db, jetzt: Date = new Date()): Promise<number> {
  const heute = heuteVon(jetzt);
  const offen = await db
    .select({ id: terminvorschlag.id, datum: terminvorschlag.datum, block: terminvorschlag.block, angebotId: versand.angebotId })
    .from(terminvorschlag)
    .innerJoin(versand, eq(versand.id, terminvorschlag.versandId))
    .leftJoin(annahme, eq(annahme.versandId, versand.id))
    .where(and(isNull(versand.beendet), isNull(annahme.id), gte(versand.gueltigBis, heute), gt(terminvorschlag.datum, heute)))
    .orderBy(asc(terminvorschlag.datum));
  if (offen.length === 0) return 0;
  const z = zeitraum(heute, offen.at(-1)?.datum ?? heute, jetzt);
  if (!z) return 0;
  const [stand, gebucht] = await Promise.all([planStand(db, z.von, z.bis), gebuchteBloecke(db, z.von, z.bis)]);
  const weg: string[] = [];
  for (const angebotId of new Set(offen.map((v) => v.angebotId))) {
    const frei = new Set(freiAuf(stand, await bedarfLaden(db, angebotId), gebucht, jetzt, z.grenze).map(schluessel));
    for (const v of offen) if (v.angebotId === angebotId && v.datum <= z.bis && !frei.has(schluessel(v))) weg.push(v.id);
  }
  if (weg.length > 0) await db.delete(terminvorschlag).where(inArray(terminvorschlag.id, weg));
  return weg.length;
}
