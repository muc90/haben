import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { KundenLeistung } from "../lib/katalog.ts";
import { heute as heuteVon } from "../lib/plan/datum.ts";
import type { Db } from "./db/index.ts";
import { link } from "./db/schema.ts";
import { env } from "./env.ts";

export type LinkZweck = "fotos" | "angebot";

/**
 * `fenstertypen`: die aktiven Typen bei der Erstellung, der Kundenteil kann `innen` nicht lesen. Fehlt es, gelten alle Typen.
 * `quelle`: wer den Link angelegt hat. „website“ setzt der Formular-Endpunkt (und behält das Nachfassen beim Erneuern bei),
 * „inhaber“ ein Link, den der Inhaber selbst erstellt oder erneuert hat. Nachgefasst wird nur bei „website“; ältere Links ohne
 * Angabe gelten als vom Inhaber.
 */
export type FotoLinkInhalt = { anrede: string; leistungen: KundenLeistung[]; fenstertypen?: string[]; quelle?: "website" | "inhaber" };
/** Der Link zum Angebot zeigt auf den Versand; alles Weitere steht dort */
export type AngebotLinkInhalt = { versandId: string };
type InhaltJeZweck = { fotos: FotoLinkInhalt; angebot: AngebotLinkInhalt };
export type LinkInhalt = InhaltJeZweck[LinkZweck];

export type GueltigerLink<Z extends LinkZweck = "fotos"> = {
  id: string;
  anfrageId: string | null;
  inhalt: InhaltJeZweck[Z];
  gueltigBis: Date;
  erledigtAm: Date | null;
};

export const GUELTIGKEIT_FOTOS_TAGE = 30;
/** Die Seite „Ihr Auftrag“ muss nach der Annahme erreichbar bleiben; ob angenommen werden darf, entscheidet `gueltig_bis` des Versands */
export const NACHLAUF_ANGEBOT_TAGE = 400;

/** Gültigkeit des Angebots-Links in Tagen ab dem Tag in Deutschland: bis `gueltig_bis` des Angebots (YYYY-MM-DD) plus Nachlauf */
export function angebotLinkTage(gueltigBis: string, jetzt: Date = new Date()): number {
  const tage = Math.ceil((Date.parse(`${gueltigBis}T00:00:00Z`) - Date.parse(`${heuteVon(jetzt)}T00:00:00Z`)) / 86_400_000);
  return Math.max(tage, 0) + NACHLAUF_ANGEBOT_TAGE;
}

function neuesToken(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
}

/** Nur der Hash steht in der Datenbank; wer sie liest, kann keinen Link nachbauen */
function hashVon(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

type LinkOptionen = { [Z in LinkZweck]: { anfrageId: string; zweck: Z; inhalt: InhaltJeZweck[Z]; gueltigTage?: number } }[LinkZweck];

function neueWerte(inhalt: LinkInhalt, gueltigTage: number) {
  if (!Number.isInteger(gueltigTage) || gueltigTage < 1) throw new Error("gueltigTage muss eine positive ganze Zahl sein");
  const token = neuesToken();
  const gueltigBis = new Date(Date.now() + gueltigTage * 86_400_000);
  const werte = { tokenHash: hashVon(token), gueltigBis, inhalt, erstelltAm: new Date(), gesperrtAm: null, erledigtAm: null, zuletztBenutztAm: null };
  return { token, gueltigBis, werte };
}

/**
 * Für „fotos“ gilt: Gibt es den Link der Anfrage schon, ersetzt das den Hash: Der alte Link ist danach ungültig, eine Sperre entfällt.
 * Ein erneuerter Link beginnt ganz von vorn: Neben Hash, Gültigkeit und Sperre werden auch `erledigt_am`, `zuletzt_benutzt_am`,
 * `inhalt` und `erstellt_am` neu gesetzt. So kann der Kunde nach einem neuen Link weiter hochladen und erneut abschicken; Fotos
 * und Angaben hängen an der Anfrage und bleiben. Der Hintergrundlauf meldet ein erneutes Abschicken wieder („Fotos da“, weil
 * `erledigt_am` dann nach `fotos_gemeldet_am` liegt).
 */
export async function linkErzeugen(
  db: Db,
  { anfrageId, zweck, inhalt, gueltigTage = GUELTIGKEIT_FOTOS_TAGE }: LinkOptionen,
): Promise<{ id: string; token: string; gueltigBis: Date }> {
  const { token, gueltigBis, werte } = neueWerte(inhalt, gueltigTage);
  // Angebots-Links sind je Versand eigen: immer eine neue Zeile, der Link eines früheren Versands bleibt gültig
  if (zweck !== "fotos") {
    const [neu] = await db
      .insert(link)
      .values({ anfrageId, zweck, ...werte })
      .returning({ id: link.id });
    return { id: String(neu?.id), token, gueltigBis };
  }
  const [zeile] = await db
    .insert(link)
    .values({ anfrageId, zweck, ...werte })
    .onConflictDoUpdate({ target: link.anfrageId, targetWhere: sql`${link.zweck} = 'fotos'`, set: werte })
    .returning({ id: link.id });
  return { id: String(zeile?.id), token, gueltigBis };
}

/**
 * Ein Link mit vorgegebenem Token, höchstens einmal: Gibt es ihn schon (gleicher Hash), bleibt er, wie er ist. Für Links, deren Token
 * sich aus einem Geheimnis des Innenteils ableitet (Seite „Ihr Auftrag“ je Annahme, versand/bestaetigung.ts).
 */
export async function linkMitToken(db: Db, token: string, { anfrageId, zweck, inhalt, gueltigTage = GUELTIGKEIT_FOTOS_TAGE }: LinkOptionen): Promise<void> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new Error("Token in unerwarteter Form");
  const { werte } = neueWerte(inhalt, gueltigTage);
  await db
    .insert(link)
    .values({ anfrageId, zweck, ...werte, tokenHash: hashVon(token) })
    .onConflictDoNothing({ target: link.tokenHash });
}

/**
 * Für den Kundenteil: ein einfaches INSERT. Die Rolle betrieb_kunde darf kunde.link nur lesen, anlegen und zwei Spalten ändern;
 * ON CONFLICT DO UPDATE verlangt das Änderungsrecht auf alle Spalten, auch wenn kein Konflikt entsteht. Gibt es den Link schon,
 * schlägt das mit einem Fehler fehl (Unique), und der alte Link bleibt unberührt.
 */
export async function linkNeu(
  db: Db,
  { anfrageId, zweck, inhalt, gueltigTage = GUELTIGKEIT_FOTOS_TAGE }: LinkOptionen,
): Promise<{ token: string; gueltigBis: Date }> {
  const { token, gueltigBis, werte } = neueWerte(inhalt, gueltigTage);
  await db.insert(link).values({ anfrageId, zweck, ...werte });
  return { token, gueltigBis };
}

/**
 * `null` bei unbekanntem, abgelaufenem oder gesperrtem Link und falschem Zweck, ohne die Fälle zu unterscheiden. Erledigte Links kommen zurück.
 * Gewollt: Ein gesperrter Link ist für den Kunden „ungültig“, auch wenn er schon abgeschickt hatte; im Eingang und auf der Seite
 * der Anfrage geht „abgeschickt“ dagegen vor „gesperrt“ (eingang.ts, linkStandAus).
 */
export async function linkLesen<Z extends LinkZweck>(db: Db, token: string, zweck: Z): Promise<GueltigerLink<Z> | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [zeile] = await db
    .select()
    .from(link)
    .where(and(eq(link.tokenHash, hashVon(token)), eq(link.zweck, zweck)));
  if (!zeile || zeile.gesperrtAm || zeile.gueltigBis.getTime() <= Date.now()) return null;
  return { id: zeile.id, anfrageId: zeile.anfrageId, inhalt: zeile.inhalt as InhaltJeZweck[Z], gueltigBis: zeile.gueltigBis, erledigtAm: zeile.erledigtAm };
}

export async function linkSperren(db: Db, anfrageId: string, zweck: LinkZweck): Promise<void> {
  await db
    .update(link)
    .set({ gesperrtAm: new Date() })
    .where(and(eq(link.anfrageId, anfrageId), eq(link.zweck, zweck)));
}

const PFAD: Record<LinkZweck, string> = { fotos: "f", angebot: "a" };

/** Nur im Innenteil: Die Adresse des Kundenteils kennt nur er. Fotos unter /k/f/, Angebote unter /k/a/ */
export function linkAdresse(token: string, zweck: LinkZweck = "fotos"): string {
  const e = env();
  if (e.teil !== "innen") throw new Error("Link-Adressen gibt es nur im Innenteil");
  return `${e.kundeUrl.replace(/\/+$/, "")}/k/${PFAD[zweck]}/${token}`;
}
