import { and, asc, count, eq, inArray, isNotNull, max, notInArray } from "drizzle-orm";
import { jetztHier } from "../../lib/plan/datum.ts";
import { type EingangFakten, type EingangStand, type LinkStand, eingangStand } from "../../lib/eingang-stand.ts";
import { telefonSchluessel } from "../../lib/telefon.ts";
import type { Db } from "../db/index.ts";
import { anfrage, angebot, auftrag, foto, leistung, link, planeintrag } from "../db/schema.ts";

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

/**
 * Fakten für den Stand einer Anfrage; die Liste und die Seite der Anfrage rechnen damit gleich. Je Tabelle eine Abfrage über
 * `kontext` (die Anfragen, gegen die Doppelte gesucht werden; Vorgabe: `anfragen`), dann Fakten je Anfrage zusammensetzen.
 */
async function faktenBauen(db: Db, kontext: AnfrageZeileDb[], jetzt: Date) {
  const ids = kontext.map((a) => a.id);
  const heute = jetztHier(jetzt).heute;
  const [links, fotos, angebote, auftraege, besichtigungen] = await Promise.all([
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
    db
      .select({ anfrageId: planeintrag.anfrageId, datum: planeintrag.datum, block: planeintrag.block })
      .from(planeintrag)
      .where(and(eq(planeintrag.art, "besichtigung"), isNotNull(planeintrag.anfrageId), inArray(planeintrag.anfrageId, ids)))
      .orderBy(asc(planeintrag.datum)),
  ]);

  // Je Anfrage und Zweck gibt es höchstens einen Link (link_anfrage_zweck); die Abfrage nimmt nur den Zweck „fotos“
  const linkJe = new Map(links.map((l) => [l.anfrageId, l]));
  const fotosJe = fotosSummieren(fotos);
  // Aufsteigend nach erstelltAm sortiert: das jeweils letzte (jüngste) gewinnt
  const angebotJe = new Map(angebote.filter((g) => g.status !== "ersetzt").map((g) => [g.anfrageId, g]));
  const hatAngebot = new Set(angebote.map((g) => g.anfrageId));
  const auftragJe = new Map(auftraege.map((t) => [t.anfrageId, t]));
  // Früheste Besichtigung ab heute: nach Datum, am selben Tag Vormittag vor Nachmittag
  const hatBesichtigung = new Set<string>();
  const besichtigungJe = new Map<string, { datum: string; block: "vormittag" | "nachmittag" }>();
  const blockRang = (b: string | null) => (b === "vormittag" ? 0 : 1);
  for (const b of [...besichtigungen].sort((x, y) => x.datum.localeCompare(y.datum) || blockRang(x.block) - blockRang(y.block))) {
    if (!b.anfrageId) continue;
    hatBesichtigung.add(b.anfrageId);
    if (b.block && b.datum >= heute && !besichtigungJe.has(b.anfrageId)) besichtigungJe.set(b.anfrageId, { datum: b.datum, block: b.block });
  }
  const hatAuftrag = new Set(auftraege.map((t) => t.anfrageId));

  // Nur Anfragen ohne Angebot, Auftrag und Besichtigung lassen sich zusammenführen (Task 3 lehnt sonst ab)
  const zusammenfuehrbar = (a: AnfrageZeileDb) =>
    (a.status === "offen" || a.status === "besichtigung") && !hatAngebot.has(a.id) && !hatAuftrag.has(a.id) && !hatBesichtigung.has(a.id);
  // Wie die Gruppen in eingang-stand.ts: offen oder Besichtigung, ohne Auftrag, der schon eingeplant, erledigt oder storniert ist
  const sichtbar = (a: AnfrageZeileDb) => (a.status === "offen" || a.status === "besichtigung") && (auftragJe.get(a.id)?.status ?? "offen") === "offen";
  const doppeltVon = doppelteFinder(kontext, sichtbar, zusammenfuehrbar);

  const faktenVon = (a: AnfrageZeileDb): EingangFakten => {
    const g = angebotJe.get(a.id);
    const t = auftragJe.get(a.id);
    return {
      status: a.status as EingangFakten["status"],
      gelesen: a.gelesenAm !== null,
      erstelltAm: a.erstelltAm,
      link: { stand: linkStandAus(linkJe.get(a.id) ?? null, jetzt), gueltigBis: linkJe.get(a.id)?.gueltigBis ?? null },
      fotos: fotosJe.get(a.id) ?? { alle: 0, inhaber: 0, zuletzt: null },
      angebot: g
        ? { status: g.status as "entwurf" | "festgeschrieben", geaendertAm: g.geaendertAm, festgeschriebenAm: g.festgeschriebenAm, bruttoCent: g.bruttoCent }
        : null,
      auftrag: t
        ? { status: t.status, dauerMinuten: t.dauerMinuten, sofortBeginnen: t.sofortBeginnen, fruehestens: t.fruehestens, erstelltAm: t.erstelltAm }
        : null,
      besichtigung: besichtigungJe.get(a.id) ?? null,
      telefon: a.telefon,
      email: a.email,
      doppeltVon: doppeltVon(a),
      wiedervorlage: a.wiedervorlageAm,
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
  if (a.stand.gruppe === "zutun") return Number(b.stand.kundeWartet) - Number(a.stand.kundeWartet) || zeit(a) - zeit(b);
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
