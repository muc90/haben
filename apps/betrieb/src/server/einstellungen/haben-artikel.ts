/**
 * Haben-Artikel für Leistungen („L-<KÜRZEL>“) und für Material („L-MAT“), angelegt von Betrieb (Spec §7, Haben-Artikel). Eigene Datei
 * neben leistungen.ts, die sonst zu groß würde; sie liest die Leistung selbst, damit kein Importkreis entsteht.
 */
import { eq } from "drizzle-orm";
import { habenMeldung } from "../../lib/haben-grund.ts";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import { planung } from "../db/schema-plan.ts";
import { type HabenArtikelNeu, habenClient } from "../haben/client.ts";
import { grundAus } from "../haben/grund.ts";
import { EingabeFehler, leistungSchluessel, pruefe } from "./schema.ts";

/** Hinweis, wenn beim Anlegen einer Leistung kein Haben-Artikel entstand (Review Focus 5) */
export const ARTIKEL_HINWEIS = "Haben-Artikel konnte nicht angelegt werden – später unter Haben-Artikel wählen oder neu anlegen.";
const RECHT_ARTIKEL_SCHREIBEN = "Dem Haben-Token fehlt das Recht artikel:schreiben.";

/** Hinweis nach dem Anlegen einer Leistung ohne Artikel; fehlt das Recht, steht es dabei */
export function artikelHinweis(fehler: string): string {
  return fehler === RECHT_ARTIKEL_SCHREIBEN ? `${ARTIKEL_HINWEIS} ${RECHT_ARTIKEL_SCHREIBEN}` : ARTIKEL_HINWEIS;
}

/** Meldung, wenn Haben nicht antwortet; Lesen und Suchen mit dem Grund wie überall in Betrieb */
const habenFehler = (error: unknown) => habenMeldung(grundAus(error));

/** Nur beim Anlegen heißt 403, dass `artikel:schreiben` fehlt (beim Lesen fehlt ein anderes Recht) */
async function anlegen(daten: HabenArtikelNeu): Promise<{ id: string } | { fehler: string }> {
  try {
    return { id: (await habenClient().artikel.anlegen(daten)).id };
  } catch (error) {
    return { fehler: grundAus(error) === "rechte_fehlen" ? RECHT_ARTIKEL_SCHREIBEN : habenFehler(error) };
  }
}

/**
 * Kürzel für die Artikelnummer „L-<KÜRZEL>“: die ersten zwei Buchstaben jedes Worts, groß, höchstens sechs Zeichen. Nur ASCII, damit
 * die Nummer überall gleich aussieht: erst Umlaute umschreiben (ü → ue, ß → ss, also „Fugen füllen“ → FUFU), dann Akzente weg. Wörter
 * ohne Buchstaben („2“) zählen nicht. Ohne Buchstaben „LE“ wie Leistung.
 */
export function artikelKuerzel(name: string): string {
  const ascii = name.replace(/[äÄ]/g, "ae").replace(/[öÖ]/g, "oe").replace(/[üÜ]/g, "ue").replace(/ß/g, "ss").normalize("NFD").replace(/\p{M}/gu, "");
  const woerter = ascii.match(/[A-Za-z]+/g) ?? [];
  const kuerzel = woerter
    .map((w) => w.slice(0, 2).toUpperCase())
    .join("")
    .slice(0, 6);
  return kuerzel === "" ? "LE" : kuerzel;
}

const MATERIAL_NUMMER = "L-MAT";

/** Freie Nummer: „L-<KÜRZEL>“, sonst mit Ziffer („L-FE2“, „L-FE3“ …). Haben prüft Nummern nicht auf Doppel, also prüft Betrieb sie. */
function freieNummer(kuerzel: string, vergeben: readonly string[]): string {
  // L-MAT gehört dem Material-Artikel, auch solange es ihn noch nicht gibt
  const belegt = new Set([...vergeben.map((n) => n.toUpperCase()), MATERIAL_NUMMER]);
  const basis = `L-${kuerzel}`;
  if (!belegt.has(basis)) return basis;
  let n = 2;
  while (belegt.has(`${basis}${n}`)) n++;
  return `${basis}${n}`;
}

/** Artikel „L-MAT“ für Materialzeilen: ohne § 35a (Material ist keine Arbeit), sonst wie die Artikel der Leistungen */
const MATERIAL_ARTIKEL: HabenArtikelNeu = {
  number: MATERIAL_NUMMER,
  description: "Material",
  detail: "",
  unit: "Psch.",
  unitPrice: 0,
  taxRate: 1900,
  priceIncludesTax: true,
  arbeitskosten: false,
};

/**
 * Sucht in Haben den Artikel „L-MAT“ oder legt ihn an und merkt sich seine ID (`planung.material_artikel_id`). Nur Stammdaten in Haben,
 * damit der Inhaber ihn dort sieht: Die Materialzeilen des Angebots gehen weiter ohne Artikel (Ruling 2). Unter der Zeilensperre der
 * Einstellung, damit zwei gleichzeitige Aufrufe ihn nicht doppelt anlegen. Gibt es den gemerkten in Haben nicht mehr, sucht oder legt
 * Betrieb ihn neu an.
 */
export async function materialArtikel(db: Db): Promise<{ id: string } | { fehler: string }> {
  await db.insert(planung).values({ id: 1 }).onConflictDoNothing();
  return db.transaction(async (tx) => {
    const [zeile] = await tx.select({ id: planung.materialArtikelId }).from(planung).where(eq(planung.id, 1)).for("update");
    let vorhanden: { id: string } | undefined;
    try {
      const gemerkt = zeile?.id;
      if (gemerkt && (await habenClient().artikel.lesen(gemerkt))) return { id: gemerkt };
      vorhanden = (await habenClient().artikel.liste()).find((a) => a.number.toUpperCase() === MATERIAL_NUMMER);
    } catch (error) {
      return { fehler: habenFehler(error) };
    }
    const artikel = vorhanden ?? (await anlegen(MATERIAL_ARTIKEL));
    if ("id" in artikel) await tx.update(planung).set({ materialArtikelId: artikel.id }).where(eq(planung.id, 1));
    return "id" in artikel ? { id: artikel.id } : artikel;
  });
}

/**
 * Legt in Haben den Artikel der Leistung an (Nummer „L-<KÜRZEL>“, Name, Text leer, Pauschale zu 0 €, 19 %, brutto, § 35a an; der Preis
 * steht in Betrieb) und verknüpft ihn. Ist schon ein Artikel verknüpft, den es in Haben gibt, bleibt es dabei. Die Zeile der Leistung ist
 * dabei gesperrt (wie bei `materialArtikel`): Ein zweiter, gleichzeitiger Aufruf wartet und findet dann den verknüpften Artikel, statt
 * einen zweiten anzulegen. Danach sorgt Betrieb auch für „L-MAT“; scheitert das, holt es das nächste Anlegen nach.
 */
export async function habenArtikelAnlegen(db: Db, schluessel: string): Promise<{ id: string } | { fehler: string }> {
  pruefe(leistungSchluessel, schluessel);
  const ergebnis = await db.transaction(async (tx): Promise<{ id: string } | { fehler: string }> => {
    const [leistung] = await tx.select().from(schema.leistung).where(eq(schema.leistung.schluessel, schluessel)).for("update");
    if (!leistung) throw new EingabeFehler("Die Leistung gibt es nicht");
    let nummern: string[];
    try {
      const verknuepft = leistung.habenArtikelId ? await habenClient().artikel.lesen(leistung.habenArtikelId) : null;
      if (verknuepft) return { id: verknuepft.id };
      nummern = (await habenClient().artikel.liste()).map((a) => a.number);
    } catch (error) {
      return { fehler: habenFehler(error) };
    }
    const neu = await anlegen({
      number: freieNummer(artikelKuerzel(leistung.name), nummern),
      description: leistung.name,
      detail: "",
      unit: "Psch.",
      unitPrice: 0,
      taxRate: 1900,
      priceIncludesTax: true,
      arbeitskosten: true,
    });
    if ("id" in neu) await tx.update(schema.leistung).set({ habenArtikelId: neu.id }).where(eq(schema.leistung.id, leistung.id));
    return neu;
  });
  if ("id" in ergebnis) await materialArtikel(db);
  return ergebnis;
}
