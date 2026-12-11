// Zwei Anfragen desselben Kunden zusammenführen: Fotos, Mails, Angaben und Link der Quelle wandern zur Ziel-Anfrage, die Quelle
// wird gelöscht. Die Fotodateien liegen unter fotos/<anfrageId>/ und werden zuerst kopiert, dann in der Transaktion umgehängt
// und erst nach dem Commit bei der Quelle entfernt: Bricht etwas ab, bleibt jedes Foto lesbar.
import { copyFile, mkdir, rm, rmdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { and, asc, eq, inArray, notInArray } from "drizzle-orm";
import { formatDatum, formatTagMonat } from "../../lib/datum.ts";
import { telefonSchluessel, telefonSuchSchluessel } from "../../lib/telefon.ts";
import type { Db } from "../db/index.ts";
import { anfrage, angabe, angebot, auftrag, foto, gespraechsnotiz, link, mailVersand, planeintrag, versand } from "../db/schema.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";
import { fotoDatei, istUuid } from "../fotos/ablage.ts";
import { eingangLaden } from "./eingang.ts";

const NOTIZ_MAX = 2000;
const KANDIDATEN_MAX = 6;
const KANAL_NAME: Record<string, string> = { website: "Website", whatsapp: "WhatsApp", telefon: "Telefon", email: "E-Mail", manuell: "manuell" };
const GIBT_ES_NICHT = "Diese Anfrage gibt es nicht mehr.";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Zeile = typeof anfrage.$inferSelect;

/** Kopiert die Fotodateien der Quelle ins Verzeichnis des Ziels; fehlende Dateien überspringt es. Merkt sich, was neu entstand. */
function kopiererFuer(dateien: string, quelleId: string, zielId: string) {
  const kopien: string[] = [];
  const fertig = new Set<string>();
  return {
    async kopieren(fotoIds: string[]) {
      for (const id of fotoIds.filter((i) => !fertig.has(i))) {
        fertig.add(id);
        const ziel = join(dateien, fotoDatei(zielId, id));
        await mkdir(dirname(ziel), { recursive: true });
        try {
          await copyFile(join(dateien, fotoDatei(quelleId, id)), ziel);
          kopien.push(ziel);
        } catch (e) {
          if ((e as { code?: string }).code !== "ENOENT") throw e;
        }
      }
    },
    /** Nach einem Fehler: die eigenen Kopien weg, das Verzeichnis nur, wenn es dadurch leer ist */
    async zuruecknehmen() {
      for (const k of kopien) await rm(k, { force: true });
      await rmdir(join(dateien, "fotos", zielId)).catch(() => undefined);
    },
  };
}

async function fotoIdsVon(db: Db | Tx, anfrageId: string): Promise<string[]> {
  return (await db.select({ id: foto.id }).from(foto).where(eq(foto.anfrageId, anfrageId))).map((f) => f.id);
}

/** Höchstens `grenze` UTF-16-Einheiten, nie mitten in einem Zeichen (Emoji bleiben ganz) */
function kuerzen(text: string, grenze: number): string {
  let aus = "";
  for (const zeichen of Array.from(text)) {
    if (aus.length + zeichen.length > grenze) break;
    aus += zeichen;
  }
  return aus;
}

/**
 * Hängt eine Zeile an die Notiz des Ziels: Kopf (Datum, Anfrage, Kanal), dann Nachricht und eigene Notiz der Quelle.
 * Gekürzt wird nur das Angehängte, mit „…“, der Kopf bleibt möglichst vorn; die bestehende Notiz bleibt immer ganz.
 */
function notizMit(alt: string | null, q: Zeile, jetzt: Date): string {
  const eins = (t: string | null) => (t ?? "").replace(/\s+/g, " ").trim();
  const kanal = KANAL_NAME[q.kanal] ?? q.kanal;
  const kopf = `Zusammengeführt am ${formatDatum(jetzt)}: Anfrage vom ${formatTagMonat(q.erstelltAm)} (${kanal})`;
  const notiz = eins(q.notiz);
  const zeile = `${kopf}: ${eins(q.nachricht) || "ohne Nachricht"}${notiz ? ` · Notiz: ${notiz}` : ""}`;
  const vorn = alt ? `${alt}\n` : "";
  const platz = NOTIZ_MAX - vorn.length;
  if (platz < 1) return alt ?? "";
  return vorn + (zeile.length <= platz ? zeile : `${kuerzen(zeile, platz - 1)}…`);
}

/** Leistungen des Ziels zuerst, dann die neuen der Quelle */
const vereinigt = (ziel: string[], quelle: string[]) => [...new Set([...ziel, ...quelle])];

/** Die frühere der beiden Wiedervorlagen („2026-12-20“ lässt sich als Text vergleichen); fehlt eine, gilt die andere */
const fruehere = (a: string | null, b: string | null) => (a !== null && b !== null ? (a < b ? a : b) : (a ?? b));

/** Ein Angebot (auch ersetzt), ein Auftrag oder eine Besichtigung: dann steht die Anfrage nicht mehr zur Wahl */
async function hatVorgang(tx: Tx, id: string): Promise<boolean> {
  const [a, t, b] = await Promise.all([
    tx.select({ id: angebot.id }).from(angebot).where(eq(angebot.anfrageId, id)).limit(1),
    tx.select({ id: auftrag.id }).from(auftrag).where(eq(auftrag.anfrageId, id)).limit(1),
    tx
      .select({ id: planeintrag.id })
      .from(planeintrag)
      .where(and(eq(planeintrag.art, "besichtigung"), eq(planeintrag.anfrageId, id)))
      .limit(1),
  ]);
  return a.length + t.length + b.length > 0;
}

/**
 * Ein verschicktes Angebot (Versand) über ein Angebot der Anfrage oder einen Angebots-Link an ihr: Die Quelle wird beim Zusammenführen
 * gelöscht, das scheiterte an einer Annahme oder nähme dem Kunden seinen Link
 */
async function hatVersand(tx: Tx, id: string): Promise<boolean> {
  const [v] = await tx.select({ id: versand.id }).from(versand).innerJoin(angebot, eq(angebot.id, versand.angebotId)).where(eq(angebot.anfrageId, id)).limit(1);
  const [l] = await tx
    .select({ id: link.id })
    .from(link)
    .where(and(eq(link.anfrageId, id), eq(link.zweck, "angebot")))
    .limit(1);
  return v !== undefined || l !== undefined;
}

/** Kanäle des Ziels: eigener Kanal vorn nicht doppelt, dann die weiteren des Ziels, dann Kanal und weitere der Quelle */
function kanaeleVon(ziel: Zeile, quelle: Zeile): string[] {
  const alle = [...ziel.weitereKanaele, quelle.kanal, ...quelle.weitereKanaele];
  return [...new Set(alle)].filter((k) => k !== ziel.kanal);
}

async function umhaengen(tx: Tx, q: Zeile, z: Zeile, jetzt: Date, kopierer: ReturnType<typeof kopiererFuer>): Promise<void> {
  // Fotos, die nach dem ersten Lesen dazukamen, jetzt noch kopieren (unter der Sperre kommt keines mehr hinzu)
  const fotoIds = await fotoIdsVon(tx, q.id);
  await kopierer.kopieren(fotoIds);
  for (const id of fotoIds) {
    await tx
      .update(foto)
      .set({ anfrageId: z.id, datei: fotoDatei(z.id, id) })
      .where(eq(foto.id, id));
  }
  await tx.update(mailVersand).set({ anfrageId: z.id }).where(eq(mailVersand.anfrageId, q.id));
  await tx.update(gespraechsnotiz).set({ anfrageId: z.id }).where(eq(gespraechsnotiz.anfrageId, q.id));
  const vorhandeneAngaben = tx.select({ s: angabe.schluessel }).from(angabe).where(eq(angabe.anfrageId, z.id));
  await tx
    .update(angabe)
    .set({ anfrageId: z.id })
    .where(and(eq(angabe.anfrageId, q.id), notInArray(angabe.schluessel, vorhandeneAngaben)));
  const vorhandeneLinks = tx.select({ s: link.zweck }).from(link).where(eq(link.anfrageId, z.id));
  await tx
    .update(link)
    .set({ anfrageId: z.id })
    .where(and(eq(link.anfrageId, q.id), notInArray(link.zweck, vorhandeneLinks)));
  const leer = (w: string | null) => (w === null || w.trim() === "" ? null : w);
  await tx
    .update(anfrage)
    .set({
      weitereKanaele: kanaeleVon(z, q),
      gelesenAm: null,
      leistungen: vereinigt(z.leistungen, q.leistungen),
      habenKontaktId: z.habenKontaktId ?? q.habenKontaktId,
      email: leer(z.email) ?? q.email,
      telefon: leer(z.telefon) ?? q.telefon,
      strasse: leer(z.strasse) ?? q.strasse,
      plz: leer(z.plz) ?? q.plz,
      wunschzeitraum: leer(z.wunschzeitraum) ?? q.wunschzeitraum,
      notiz: notizMit(z.notiz, q, jetzt),
      wiedervorlageAm: fruehere(z.wiedervorlageAm, q.wiedervorlageAm),
    })
    .where(eq(anfrage.id, z.id));
  // Übrige Angaben und Links der Quelle fallen mit ihr weg (on delete cascade)
  await tx.delete(anfrage).where(eq(anfrage.id, q.id));
}

/** Führt die Quelle in die Ziel-Anfrage ein und löscht die Quelle; eine Transaktion, beide Zeilen in ID-Reihenfolge gesperrt */
export async function anfrageZusammenfuehren(db: Db, dateien: string, quelleId: string, zielId: string, jetzt: Date = new Date()): Promise<{ zielId: string }> {
  if (quelleId === zielId) throw new EingabeFehler("Eine Anfrage lässt sich nicht mit sich selbst zusammenführen.");
  if (!istUuid(quelleId) || !istUuid(zielId)) throw new EingabeFehler(GIBT_ES_NICHT);
  const k = kopiererFuer(dateien, quelleId, zielId);
  try {
    await k.kopieren(await fotoIdsVon(db, quelleId));
    await db.transaction(async (tx) => {
      const zeilen = await tx
        .select()
        .from(anfrage)
        .where(inArray(anfrage.id, [quelleId, zielId]))
        .orderBy(asc(anfrage.id))
        .for("update");
      const q = zeilen.find((r) => r.id === quelleId);
      const z = zeilen.find((r) => r.id === zielId);
      if (!q || !z) throw new EingabeFehler(GIBT_ES_NICHT);
      if (!["offen", "besichtigung"].includes(q.status) || !["offen", "besichtigung"].includes(z.status)) {
        throw new EingabeFehler("Archivierte Anfragen lassen sich nicht zusammenführen.");
      }
      if (await hatVersand(tx, q.id)) throw new EingabeFehler("Diese Anfrage hat ein verschicktes Angebot und lässt sich nicht zusammenführen.");
      if (await hatVorgang(tx, q.id)) {
        throw new EingabeFehler("Diese Anfrage hat schon ein Angebot, einen Auftrag oder eine Besichtigung und lässt sich deshalb nicht mehr hinzufügen.");
      }
      await umhaengen(tx, q, z, jetzt, k);
    });
  } catch (e) {
    // Scheitert erst das COMMIT (Verbindung weg), ist ungewiss, ob die Transaktion durchging. Dann kann das Zurücknehmen Kopien
    // löschen, die schon gebraucht werden; die Originale liegen aber bis zum Aufräumen unten noch bei der Quelle.
    await k.zuruecknehmen();
    throw e;
  }
  // Nach dem Commit: Reste bei der Quelle weg. Scheitert das, bleiben nur Waisen übrig.
  try {
    await rm(join(dateien, "fotos", quelleId), { recursive: true, force: true });
  } catch (e) {
    console.warn(`[zusammenfuehren] Verzeichnis der Quelle ${quelleId} nicht entfernt:`, e);
  }
  return { zielId };
}

export type Kandidat = {
  id: string;
  name: string;
  ort: string;
  kanaele: string[];
  eingangAm: Date;
  statusWort: string;
  grund: "telefon" | "email" | null;
};

/** Offene Anfragen, die sich als Ziel eignen: mit gleichem Telefon oder gleicher E-Mail zuerst, dann die neuesten; höchstens 6 */
export async function zusammenfuehrenKandidaten(db: Db, quelleId: string, suche: string, jetzt: Date = new Date()): Promise<Kandidat[]> {
  const [q] = await db.select().from(anfrage).where(eq(anfrage.id, quelleId));
  if (!q) return [];
  const qTelefon = telefonSchluessel(q.telefon);
  const qEmail = q.email?.trim().toLowerCase() || null;
  const text = suche.trim().toLowerCase();
  const nummer = telefonSuchSchluessel(suche);
  const enthaelt = (wert: string | null) => !!wert && wert.toLowerCase().includes(text);

  const { offen } = await eingangLaden(db, jetzt);
  const treffer = offen
    .filter((z) => z.id !== quelleId)
    .filter((z) => {
      if (!text) return true;
      const schluessel = telefonSuchSchluessel(z.telefon);
      return enthaelt(z.name) || enthaelt(z.ort) || enthaelt(z.email) || (nummer !== null && !!schluessel && schluessel.includes(nummer));
    })
    .map((z) => {
      const grund: Kandidat["grund"] =
        qTelefon && telefonSchluessel(z.telefon) === qTelefon ? "telefon" : qEmail && z.email?.trim().toLowerCase() === qEmail ? "email" : null;
      return { id: z.id, name: z.name, ort: z.ort, kanaele: z.kanaele, eingangAm: z.eingangAm, statusWort: z.stand.status.wort, grund };
    });
  // Der Vorschlag der Zeile („Zusammenführen …“) steht immer oben, damit der Dialog ihn vorwählen kann
  const schritt = offen.find((z) => z.id === quelleId)?.stand.schritt;
  const vorschlagId = schritt?.art === "zusammenfuehren" ? schritt.zielId : null;
  const rang = (k: Kandidat) => (k.id === vorschlagId ? -1 : k.grund === "telefon" ? 0 : k.grund === "email" ? 1 : 2);
  return treffer.sort((a, b) => rang(a) - rang(b) || b.eingangAm.getTime() - a.eingangAm.getTime()).slice(0, KANDIDATEN_MAX);
}
