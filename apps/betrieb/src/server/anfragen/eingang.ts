import { and, count, desc, eq, inArray, isNotNull, isNull, notInArray } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { anfrage, angebot, foto, leistung, link } from "../db/schema.ts";

export type LinkStand = "kein" | "offen" | "erledigt" | "abgelaufen" | "gesperrt";
export type EingangGruppe = "neu" | "wartet_auf_fotos" | "fotos_da" | "angebot_entwurf" | "angebot_fertig" | "ohne_fotos" | "besichtigung" | "archiv";

export type AnfrageZeile = {
  id: string;
  name: string;
  ort: string;
  leistungen: string[];
  kanal: string;
  erstelltAm: Date;
  /** Alle Fotos der Anfrage, vom Kunden und vom Inhaber */
  fotos: number;
  linkStand: LinkStand;
  /** Ungelesene stehen fett */
  gelesen: boolean;
};

export type Eingang = { gruppen: { schluessel: EingangGruppe; titel: string; anfragen: AnfrageZeile[] }[] };

const TITEL: Record<EingangGruppe, string> = {
  neu: "Neu",
  wartet_auf_fotos: "Wartet auf Fotos",
  fotos_da: "Bereit zur Kalkulation",
  angebot_entwurf: "Angebot in Arbeit",
  angebot_fertig: "Angebot festgeschrieben, noch nicht versendet",
  ohne_fotos: "Ohne Fotos",
  besichtigung: "Besichtigung",
  archiv: "Archiv",
};
const REIHENFOLGE: readonly EingangGruppe[] = [
  "neu",
  "wartet_auf_fotos",
  "fotos_da",
  "angebot_entwurf",
  "angebot_fertig",
  "ohne_fotos",
  "besichtigung",
  "archiv",
];
const ARCHIVIERT = ["abgesagt", "erledigt"];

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

/** Stand des jüngsten Angebots: Entwurf zuerst; ein ersetztes zählt nicht (es gibt dann einen neuen Entwurf) */
export type AngebotStandEingang = "entwurf" | "festgeschrieben" | null;

function gruppeVon(status: string, gelesen: boolean, stand: LinkStand, inhaberFotos: number, angebotStand: AngebotStandEingang): EingangGruppe {
  if (ARCHIVIERT.includes(status)) return "archiv";
  if (angebotStand === "entwurf") return "angebot_entwurf";
  if (angebotStand === "festgeschrieben") return "angebot_fertig";
  if (!gelesen) return "neu";
  if (status === "besichtigung") return "besichtigung";
  if (stand === "erledigt" || inhaberFotos > 0) return "fotos_da";
  return stand === "kein" ? "ohne_fotos" : "wartet_auf_fotos";
}

/**
 * Eingang: offene Anfragen nach Stand gruppiert, je Gruppe die neuesten zuerst. Leere Gruppen fehlen.
 * Abgesagte und erledigte stehen nur mit `archiv` in der letzten Gruppe „Archiv“.
 */
export async function eingangLaden(db: Db, optionen: { archiv?: boolean } = {}): Promise<Eingang> {
  const anfragen = await db
    .select()
    .from(anfrage)
    .where(optionen.archiv ? undefined : notInArray(anfrage.status, ARCHIVIERT))
    .orderBy(desc(anfrage.erstelltAm));
  if (anfragen.length === 0) return { gruppen: [] };
  const ids = anfragen.map((a) => a.id);
  const [links, fotos, angebote] = await Promise.all([
    db
      .select({ anfrageId: link.anfrageId, gueltigBis: link.gueltigBis, erledigtAm: link.erledigtAm, gesperrtAm: link.gesperrtAm })
      .from(link)
      .where(and(eq(link.zweck, "fotos"), inArray(link.anfrageId, ids))),
    db
      .select({ anfrageId: foto.anfrageId, quelle: foto.quelle, anzahl: count() })
      .from(foto)
      .where(inArray(foto.anfrageId, ids))
      .groupBy(foto.anfrageId, foto.quelle),
    db.select({ anfrageId: angebot.anfrageId, status: angebot.status }).from(angebot).where(inArray(angebot.anfrageId, ids)),
  ]);
  const angebotJeAnfrage = new Map<string, AngebotStandEingang>();
  for (const g of angebote) {
    if (g.status === "entwurf") angebotJeAnfrage.set(g.anfrageId, "entwurf");
    else if (g.status === "festgeschrieben" && angebotJeAnfrage.get(g.anfrageId) !== "entwurf") angebotJeAnfrage.set(g.anfrageId, "festgeschrieben");
  }

  // Je Anfrage und Zweck gibt es höchstens einen Link (link_anfrage_zweck); die Abfrage nimmt nur den Zweck „fotos“
  const linkJeAnfrage = new Map(links.map((l) => [l.anfrageId, l]));
  const fotosJeAnfrage = new Map<string, { alle: number; inhaber: number }>();
  for (const f of fotos) {
    const summe = fotosJeAnfrage.get(f.anfrageId) ?? { alle: 0, inhaber: 0 };
    summe.alle += f.anzahl;
    if (f.quelle === "inhaber") summe.inhaber += f.anzahl;
    fotosJeAnfrage.set(f.anfrageId, summe);
  }

  const jetzt = new Date();
  const zeilen = new Map<EingangGruppe, AnfrageZeile[]>();
  for (const a of anfragen) {
    const stand = linkStandAus(linkJeAnfrage.get(a.id) ?? null, jetzt);
    const { alle, inhaber } = fotosJeAnfrage.get(a.id) ?? { alle: 0, inhaber: 0 };
    const gruppe = gruppeVon(a.status, a.gelesenAm !== null, stand, inhaber, angebotJeAnfrage.get(a.id) ?? null);
    const liste = zeilen.get(gruppe) ?? [];
    liste.push({
      id: a.id,
      name: a.name,
      ort: a.ort,
      leistungen: a.leistungen,
      kanal: a.kanal,
      erstelltAm: a.erstelltAm,
      fotos: alle,
      linkStand: stand,
      gelesen: a.gelesenAm !== null,
    });
    zeilen.set(gruppe, liste);
  }
  return {
    gruppen: REIHENFOLGE.flatMap((schluessel) => {
      const liste = zeilen.get(schluessel);
      return liste ? [{ schluessel, titel: TITEL[schluessel], anfragen: liste }] : [];
    }),
  };
}

/** Für die Startseite: Ist eine Leistung mit einem Artikel in Haben verknüpft, und wie viele Anfragen sind ungelesen? */
export async function startStand(db: Db): Promise<{ eingerichtet: boolean; neu: number }> {
  const [[verknuepft], [ungelesen]] = await Promise.all([
    db.select({ anzahl: count() }).from(leistung).where(isNotNull(leistung.habenArtikelId)),
    db
      .select({ anzahl: count() })
      .from(anfrage)
      .where(and(isNull(anfrage.gelesenAm), notInArray(anfrage.status, ARCHIVIERT))),
  ]);
  return { eingerichtet: (verknuepft?.anzahl ?? 0) > 0, neu: ungelesen?.anzahl ?? 0 };
}
