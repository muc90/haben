import { and, asc, count, eq, gte, inArray, isNotNull, max, ne } from "drizzle-orm";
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
  stand: EingangStand;
};
export type EingangDaten = { offen: EingangZeile[]; archiv: EingangZeile[] };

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

type AnfrageZeileDb = typeof anfrage.$inferSelect;

/** Je Tabelle eine Abfrage für alle Anfragen, dann Fakten je Anfrage zusammensetzen und den Stand ableiten */
async function zeilenBauen(db: Db, anfragen: AnfrageZeileDb[], jetzt: Date): Promise<EingangZeile[]> {
  if (anfragen.length === 0) return [];
  const ids = anfragen.map((a) => a.id);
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
      .where(and(inArray(angebot.anfrageId, ids), ne(angebot.status, "ersetzt")))
      .orderBy(asc(angebot.erstelltAm)),
    db.select().from(auftrag).where(inArray(auftrag.anfrageId, ids)).orderBy(asc(auftrag.erstelltAm)),
    db
      .select({ anfrageId: planeintrag.anfrageId, datum: planeintrag.datum, block: planeintrag.block })
      .from(planeintrag)
      .where(and(eq(planeintrag.art, "besichtigung"), isNotNull(planeintrag.anfrageId), inArray(planeintrag.anfrageId, ids), gte(planeintrag.datum, heute)))
      .orderBy(asc(planeintrag.datum)),
  ]);

  // Je Anfrage und Zweck gibt es höchstens einen Link (link_anfrage_zweck); die Abfrage nimmt nur den Zweck „fotos“
  const linkJe = new Map(links.map((l) => [l.anfrageId, l]));
  const fotosJe = new Map<string, EingangFakten["fotos"]>();
  for (const f of fotos) {
    const summe = fotosJe.get(f.anfrageId) ?? { alle: 0, inhaber: 0, zuletzt: null };
    summe.alle += f.anzahl;
    if (f.quelle === "inhaber") summe.inhaber += f.anzahl;
    if (f.zuletzt && (!summe.zuletzt || f.zuletzt > summe.zuletzt)) summe.zuletzt = f.zuletzt;
    fotosJe.set(f.anfrageId, summe);
  }
  // Aufsteigend nach erstelltAm sortiert: das jeweils letzte (jüngste) gewinnt
  const angebotJe = new Map(angebote.map((g) => [g.anfrageId, g]));
  const auftragJe = new Map(auftraege.map((t) => [t.anfrageId, t]));
  const besichtigungJe = new Map<string, { datum: string; block: "vormittag" | "nachmittag" }>();
  for (const b of besichtigungen) {
    if (b.anfrageId && b.block && !besichtigungJe.has(b.anfrageId)) besichtigungJe.set(b.anfrageId, { datum: b.datum, block: b.block });
  }

  // Doppelte: dieselbe Nummer bei einer anderen offenen Anfrage; zeigt auf die jüngste ältere
  const nachSchluessel = new Map<string, AnfrageZeileDb[]>();
  for (const a of anfragen) {
    const s = telefonSchluessel(a.telefon);
    if (s && (a.status === "offen" || a.status === "besichtigung")) nachSchluessel.set(s, [...(nachSchluessel.get(s) ?? []), a]);
  }
  const doppeltVon = (a: AnfrageZeileDb): EingangFakten["doppeltVon"] => {
    const s = telefonSchluessel(a.telefon);
    const aelter = (s ? (nachSchluessel.get(s) ?? []) : []).filter((b) => b.id !== a.id && b.erstelltAm < a.erstelltAm);
    const j = aelter.sort((x, y) => y.erstelltAm.getTime() - x.erstelltAm.getTime())[0];
    return j ? { id: j.id, erstelltAm: j.erstelltAm } : null;
  };

  return anfragen.map((a) => {
    const g = angebotJe.get(a.id);
    const t = auftragJe.get(a.id);
    const fakten: EingangFakten = {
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
      doppeltVon: doppeltVon(a),
    };
    return {
      id: a.id,
      name: a.name,
      ort: a.ort,
      leistungen: a.leistungen,
      kanaele: [a.kanal],
      eingangAm: a.erstelltAm,
      telefon: a.telefon,
      email: a.email,
      gelesen: a.gelesenAm !== null,
      stand: eingangStand(fakten, jetzt),
    };
  });
}

const zeit = (z: EingangZeile) => z.stand.zuletzt.getTime();
const ZUTUN_RANG = (z: EingangZeile) => (z.stand.kundeWartet ? 0 : 1);

/** Alle Zeilen laden, Stand ableiten und sortieren: „aus“ (eingeplant, erledigt, storniert) fällt weg, „archiv“ steht für sich */
async function laden(db: Db, jetzt: Date): Promise<EingangDaten> {
  const alle = await zeilenBauen(db, await db.select().from(anfrage), jetzt);
  const offen = alle
    .filter((z) => z.stand.gruppe !== "archiv" && z.stand.gruppe !== "aus")
    .sort((a, b) => {
      if (a.stand.gruppe === "zutun" && b.stand.gruppe === "zutun") return ZUTUN_RANG(a) - ZUTUN_RANG(b) || zeit(a) - zeit(b);
      if (a.stand.gruppe === "angenommen" && b.stand.gruppe === "angenommen") return (a.stand.beginn?.getTime() ?? 0) - (b.stand.beginn?.getTime() ?? 0);
      return zeit(a) - zeit(b);
    });
  const archiv = alle.filter((z) => z.stand.gruppe === "archiv").sort((a, b) => zeit(b) - zeit(a));
  return { offen, archiv };
}

/** Eingang: offene Anfragen mit Stand (Gruppe, Status, nächster Schritt), dazu das Archiv. Eingeplante Aufträge fehlen. */
export async function eingangLaden(db: Db, jetzt: Date = new Date()): Promise<EingangDaten> {
  return laden(db, jetzt);
}

/** Wie viele offene Anfragen warten auf eine Antwort; rechnet wie `eingangLaden` */
export async function kundeWartetZahl(db: Db): Promise<number> {
  return (await laden(db, new Date())).offen.filter((z) => z.stand.kundeWartet).length;
}

/** Für die Startseite: Ist eine Leistung mit einem Artikel in Haben verknüpft? */
export async function eingerichtet(db: Db): Promise<boolean> {
  const [verknuepft] = await db.select({ anzahl: count() }).from(leistung).where(isNotNull(leistung.habenArtikelId));
  return (verknuepft?.anzahl ?? 0) > 0;
}
