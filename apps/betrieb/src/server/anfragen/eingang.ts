import { and, asc, count, eq, inArray, isNotNull, max, notInArray, or } from "drizzle-orm";
import { jetztHier } from "../../lib/plan/datum.ts";
import { type EingangFakten, type EingangStand, type EingangTermin, type LinkStand, eingangStand } from "../../lib/eingang-stand.ts";
import { telefonSchluessel } from "../../lib/telefon.ts";
import type { Db } from "../db/index.ts";
import { anfrage, angebot, auftrag, foto, leistung, link, planeintrag } from "../db/schema.ts";
import { stornoHabenFehler } from "../versand/storno.ts";
import { versandLaden } from "./eingang-versand.ts";

export type { LinkStand };

export type EingangZeile = {
  id: string;
  name: string;
  ort: string;
  leistungen: string[];
  /** Kanal der Anfrage, danach die weiteren, über die der Kunde sich gemeldet hat */
  kanaele: string[];
  eingangAm: Date;
  telefon: string | null;
  email: string | null;
  gelesen: boolean;
  /** Offen und ohne Angebot, Auftrag und Besichtigung: Nur so nimmt der Server sie als Quelle beim Zusammenführen an */
  zusammenfuehrbar: boolean;
  stand: EingangStand;
};
export type EingangDaten = { offen: EingangZeile[]; archiv: EingangZeile[] };

export type AnfrageZeileDb = typeof anfrage.$inferSelect;

/**
 * Stand des Foto-Links. Erledigt geht vor: Hat der Kunde abgeschickt, liegen die Fotos vor, auch wenn der Inhaber den Link danach
 * gesperrt hat oder er inzwischen abgelaufen ist. Gesperrt und abgelaufen gelten nur für Links, die nicht erledigt sind.
 */
export function linkStandAus(l: { gueltigBis: Date; erledigtAm: Date | null; gesperrtAm: Date | null } | null, jetzt = new Date()): LinkStand {
  if (!l) return "kein";
  if (l.erledigtAm) return "erledigt";
  if (l.gesperrtAm) return "gesperrt";
  return l.gueltigBis.getTime() <= jetzt.getTime() ? "abgelaufen" : "offen";
}

/**
 * Doppelte: dieselbe Nummer bei einer anderen sichtbaren offenen Anfrage; zeigt auf die jüngste ältere. Nur für Anfragen, die sich
 * zusammenführen lassen. Sichtbar heißt: nicht in „aus“ (Auftrag eingeplant, erledigt, storniert), sonst stünde das Ziel nicht im Dialog.
 */
function doppelteFinder(anfragen: AnfrageZeileDb[], sichtbar: (a: AnfrageZeileDb) => boolean, zusammenfuehrbar: (a: AnfrageZeileDb) => boolean) {
  const nachSchluessel = new Map<string, AnfrageZeileDb[]>();
  for (const a of anfragen) {
    const s = telefonSchluessel(a.telefon);
    if (s && sichtbar(a)) nachSchluessel.set(s, [...(nachSchluessel.get(s) ?? []), a]);
  }
  return (a: AnfrageZeileDb): EingangFakten["doppeltVon"] => {
    if (!zusammenfuehrbar(a)) return null;
    const s = telefonSchluessel(a.telefon);
    const aelter = (s ? (nachSchluessel.get(s) ?? []) : []).filter((b) => b.id !== a.id && b.erstelltAm < a.erstelltAm);
    const j = aelter.sort((x, y) => y.erstelltAm.getTime() - x.erstelltAm.getTime())[0];
    return j ? { id: j.id, erstelltAm: j.erstelltAm } : null;
  };
}

/** Fotos je Anfrage: alle, die vom Inhaber und der Zeitpunkt des jüngsten */
function fotosSummieren(fotos: { anfrageId: string; quelle: string; anzahl: number; zuletzt: Date | null }[]) {
  const fotosJe = new Map<string, EingangFakten["fotos"]>();
  for (const f of fotos) {
    const summe = fotosJe.get(f.anfrageId) ?? { alle: 0, inhaber: 0, zuletzt: null };
    summe.alle += f.anzahl;
    if (f.quelle === "inhaber") summe.inhaber += f.anzahl;
    if (f.zuletzt && (!summe.zuletzt || f.zuletzt > summe.zuletzt)) summe.zuletzt = f.zuletzt;
    fotosJe.set(f.anfrageId, summe);
  }
  return fotosJe;
}

type PlanZeile = { art: string; anfrageId: string | null; auftragId: string | null; datum: string; block: "vormittag" | "nachmittag" | null };
const blockRang = (b: string | null) => (b === "vormittag" ? 0 : 1);
const nachTermin = (x: PlanZeile, y: PlanZeile) => x.datum.localeCompare(y.datum) || blockRang(x.block) - blockRang(y.block);

/** Besichtigungen (früheste ab heute je Anfrage, und welche Anfragen überhaupt eine haben) und Einsätze (je Auftrag) der Plantafel */
function planOrdnen(zeilen: PlanZeile[], heute: string) {
  const hatBesichtigung = new Set<string>();
  const besichtigungJe = new Map<string, EingangTermin>();
  const einsatzJe = new Map<string, EingangTermin>();
  for (const z of [...zeilen].sort(nachTermin)) {
    if (z.art === "besichtigung" && z.anfrageId) {
      hatBesichtigung.add(z.anfrageId);
      if (z.block && z.datum >= heute && !besichtigungJe.has(z.anfrageId)) besichtigungJe.set(z.anfrageId, { datum: z.datum, block: z.block });
    }
    // Der nächste Einsatz ab heute, sind alle vorbei der letzte (wie der Spiegel für den Kunden); ganzer Tag beginnt vormittags
    if (z.art === "einsatz" && z.auftragId) {
      const bisher = einsatzJe.get(z.auftragId);
      if (!bisher || bisher.datum < heute) einsatzJe.set(z.auftragId, { datum: z.datum, block: z.block ?? "vormittag" });
    }
  }
  return { hatBesichtigung, besichtigungJe, einsatzJe };
}

type AuftragDb = typeof auftrag.$inferSelect;

/** Der Auftrag für die Fakten: Stand, Termin der Plantafel, nach einem Storno Grund und ob Haben es weiß */
function auftragFakten(t: AuftragDb, termin: EingangTermin | null): NonNullable<EingangFakten["auftrag"]> {
  const haben = t.habenAbgelehntAm ? "informiert" : stornoHabenFehler(t.id)?.art === "abgelehnt" ? "lehnt_ab" : "offen";
  return {
    status: t.status,
    dauerMinuten: t.dauerMinuten,
    sofortBeginnen: t.sofortBeginnen,
    fruehestens: t.fruehestens,
    erstelltAm: t.erstelltAm,
    ausgefallenAm: t.ausgefallenAm,
    termin,
    storno: t.status === "storniert" ? { am: t.storniertAm ?? t.erstelltAm, grund: t.stornoGrund, haben } : null,
  };
}

/**
 * Fakten für den Stand einer Anfrage; die Liste und die Seite der Anfrage rechnen damit gleich. Je Tabelle eine Abfrage über
 * `kontext` (die Anfragen, gegen die Doppelte gesucht werden; Vorgabe: `anfragen`), dann Fakten je Anfrage zusammensetzen.
 */
async function faktenBauen(db: Db, kontext: AnfrageZeileDb[], jetzt: Date) {
  const ids = kontext.map((a) => a.id);
  const heute = jetztHier(jetzt).heute;
  const [links, fotos, angebote, auftraege, plan, nachVersand] = await Promise.all([
    db
      .select({ anfrageId: link.anfrageId, gueltigBis: link.gueltigBis, erledigtAm: link.erledigtAm, gesperrtAm: link.gesperrtAm })
      .from(link)
      .where(and(eq(link.zweck, "fotos"), inArray(link.anfrageId, ids))),
    db
      .select({ anfrageId: foto.anfrageId, quelle: foto.quelle, anzahl: count(), zuletzt: max(foto.erstelltAm) })
      .from(foto)
      .where(inArray(foto.anfrageId, ids))
      .groupBy(foto.anfrageId, foto.quelle),
    db
      .select({
        id: angebot.id,
        anfrageId: angebot.anfrageId,
        status: angebot.status,
        geaendertAm: angebot.geaendertAm,
        festgeschriebenAm: angebot.festgeschriebenAm,
        bruttoCent: angebot.habenBruttoCent,
      })
      .from(angebot)
      .where(inArray(angebot.anfrageId, ids))
      .orderBy(asc(angebot.erstelltAm)),
    db.select().from(auftrag).where(inArray(auftrag.anfrageId, ids)).orderBy(asc(auftrag.erstelltAm)),
    // Besichtigungen hängen an der Anfrage, Einsätze am Auftrag
    db
      .select({ art: planeintrag.art, anfrageId: planeintrag.anfrageId, auftragId: planeintrag.auftragId, datum: planeintrag.datum, block: planeintrag.block })
      .from(planeintrag)
      .leftJoin(auftrag, eq(auftrag.id, planeintrag.auftragId))
      .where(
        or(
          and(eq(planeintrag.art, "besichtigung"), isNotNull(planeintrag.anfrageId), inArray(planeintrag.anfrageId, ids)),
          and(eq(planeintrag.art, "einsatz"), inArray(auftrag.anfrageId, ids)),
        ),
      ),
    versandLaden(db, ids, jetzt),
  ]);

  // Je Anfrage gibt es höchstens einen Foto-Link (link_anfrage_fotos); die Abfrage nimmt nur den Zweck „fotos“
  const linkJe = new Map(links.map((l) => [l.anfrageId, l]));
  const fotosJe = fotosSummieren(fotos);
  // Aufsteigend nach erstelltAm sortiert: das jeweils letzte (jüngste) gewinnt
  const angebotJe = new Map(angebote.filter((g) => g.status !== "ersetzt").map((g) => [g.anfrageId, g]));
  const hatAngebot = new Set(angebote.map((g) => g.anfrageId));
  // Der Auftrag des aktuellen Angebots; ein stornierter Auftrag eines ersetzten Angebots ist Geschichte, kein Stand
  const auftragZu = new Map(auftraege.map((t) => [t.angebotId, t]));
  const auftragVon = (anfrageId: string) => {
    const g = angebotJe.get(anfrageId);
    return g ? auftragZu.get(g.id) : undefined;
  };
  // Früheste Besichtigung ab heute: nach Datum, am selben Tag Vormittag vor Nachmittag
  const { hatBesichtigung, besichtigungJe, einsatzJe } = planOrdnen(plan, heute);
  const hatAuftrag = new Set(auftraege.map((t) => t.anfrageId));

  // Nur Anfragen ohne Angebot, Auftrag und Besichtigung lassen sich zusammenführen (Task 3 lehnt sonst ab)
  const zusammenfuehrbar = (a: AnfrageZeileDb) =>
    (a.status === "offen" || a.status === "besichtigung") && !hatAngebot.has(a.id) && !hatAuftrag.has(a.id) && !hatBesichtigung.has(a.id);
  // Wie die Gruppen in eingang-stand.ts: offen oder Besichtigung, ohne Auftrag, der schon eingeplant, erledigt oder storniert ist
  const sichtbar = (a: AnfrageZeileDb) => (a.status === "offen" || a.status === "besichtigung") && (auftragVon(a.id)?.status ?? "offen") === "offen";
  const doppeltVon = doppelteFinder(kontext, sichtbar, zusammenfuehrbar);

  const faktenVon = (a: AnfrageZeileDb): EingangFakten => {
    const g = angebotJe.get(a.id);
    const t = auftragVon(a.id);
    return {
      status: a.status as EingangFakten["status"],
      gelesen: a.gelesenAm !== null,
      erstelltAm: a.erstelltAm,
      link: { stand: linkStandAus(linkJe.get(a.id) ?? null, jetzt), gueltigBis: linkJe.get(a.id)?.gueltigBis ?? null },
      fotos: fotosJe.get(a.id) ?? { alle: 0, inhaber: 0, zuletzt: null },
      angebot: g
        ? { status: g.status as "entwurf" | "festgeschrieben", geaendertAm: g.geaendertAm, festgeschriebenAm: g.festgeschriebenAm, bruttoCent: g.bruttoCent }
        : null,
      auftrag: t ? auftragFakten(t, einsatzJe.get(t.id) ?? null) : null,
      besichtigung: besichtigungJe.get(a.id) ?? null,
      telefon: a.telefon,
      email: a.email,
      doppeltVon: doppeltVon(a),
      wiedervorlage: a.wiedervorlageAm,
      versand: g ? nachVersand.versandVon(g.id, a.id, a.email) : null,
      meldungen: g ? nachVersand.meldungenVon(g.id) : [],
    };
  };
  return { faktenVon, zusammenfuehrbar };
}

/** Fakten einer Anfrage für ihre Seite; `kontext` sind die Anfragen mit derselben Nummer (auch die eigene), für „gehört wohl zu“ */
export async function eingangFakten(db: Db, a: AnfrageZeileDb, kontext: AnfrageZeileDb[], jetzt: Date): Promise<EingangFakten> {
  return (await faktenBauen(db, kontext.some((k) => k.id === a.id) ? kontext : [...kontext, a], jetzt)).faktenVon(a);
}

/** Je Tabelle eine Abfrage für alle Anfragen, dann den Stand ableiten */
async function zeilenBauen(db: Db, anfragen: AnfrageZeileDb[], jetzt: Date): Promise<EingangZeile[]> {
  if (anfragen.length === 0) return [];
  const { faktenVon, zusammenfuehrbar } = await faktenBauen(db, anfragen, jetzt);
  return anfragen.map((a) => ({
    id: a.id,
    name: a.name,
    ort: a.ort,
    leistungen: a.leistungen,
    kanaele: [a.kanal, ...a.weitereKanaele],
    eingangAm: a.erstelltAm,
    telefon: a.telefon,
    email: a.email,
    gelesen: a.gelesenAm !== null,
    zusammenfuehrbar: zusammenfuehrbar(a),
    stand: eingangStand(faktenVon(a), jetzt),
  }));
}

const zeit = (z: EingangZeile) => z.stand.zuletzt.getTime();
const GRUPPEN_RANG: Record<string, number> = { zutun: 0, wartet: 1, angenommen: 2 };
const FERN = Number.POSITIVE_INFINITY;

/** Gruppe zuerst; in „zutun“ erst wartende Kunden; „angenommen“ nach Beginn (ohne Beginn zuletzt), sonst nach letzter Aktivität */
function reihenfolge(a: EingangZeile, b: EingangZeile): number {
  const g = (GRUPPEN_RANG[a.stand.gruppe] ?? 9) - (GRUPPEN_RANG[b.stand.gruppe] ?? 9);
  if (g) return g;
  // In „Zu tun“: erst wartende Kunden, dann die Dringlichkeit des Stands (Widerruf vor Terminproblemen), dann die älteste Bewegung
  if (a.stand.gruppe === "zutun") return Number(b.stand.kundeWartet) - Number(a.stand.kundeWartet) || a.stand.rang - b.stand.rang || zeit(a) - zeit(b);
  if (a.stand.gruppe === "angenommen") {
    const x = a.stand.beginn?.getTime() ?? FERN;
    const y = b.stand.beginn?.getTime() ?? FERN;
    return x === y ? 0 : x < y ? -1 : 1;
  }
  return zeit(a) - zeit(b);
}

/** Zeilen laden, Stand ableiten und sortieren: „aus“ (eingeplant, erledigt, storniert) fällt weg, „archiv“ steht für sich */
async function laden(db: Db, jetzt: Date, nurOffene = false): Promise<EingangDaten> {
  const anfragen = await db
    .select()
    .from(anfrage)
    .where(nurOffene ? notInArray(anfrage.status, ["abgesagt", "erledigt"]) : undefined);
  const alle = await zeilenBauen(db, anfragen, jetzt);
  const offen = alle.filter((z) => z.stand.gruppe !== "archiv" && z.stand.gruppe !== "aus").sort(reihenfolge);
  const archiv = alle.filter((z) => z.stand.gruppe === "archiv").sort((a, b) => zeit(b) - zeit(a));
  return { offen, archiv };
}

/** Eingang: offene Anfragen mit Stand (Gruppe, Status, nächster Schritt), dazu das Archiv. Eingeplante Aufträge fehlen. */
export async function eingangLaden(db: Db, jetzt: Date = new Date()): Promise<EingangDaten> {
  return laden(db, jetzt);
}

/** Wie viele offene Anfragen warten auf eine Antwort; rechnet wie `eingangLaden`, lädt aber keine archivierten */
export async function kundeWartetZahl(db: Db): Promise<number> {
  return (await laden(db, new Date(), true)).offen.filter((z) => z.stand.kundeWartet).length;
}

/** Für die Startseite: Ist eine Leistung mit einem Artikel in Haben verknüpft? */
export async function eingerichtet(db: Db): Promise<boolean> {
  const [verknuepft] = await db.select({ anzahl: count() }).from(leistung).where(isNotNull(leistung.habenArtikelId));
  return (verknuepft?.anzahl ?? 0) > 0;
}
