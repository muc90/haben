// Zeitleiste (Spec §8): acht Wochen als Zeilen, je Tag zwei Zellen (Vormittag, Nachmittag) mit Auslastung und den Einträgen
// als kleine Marken. Rein; die Restzeit kommt aus dem Planungskern (`TagErgebnis.frei`).
import { kalenderwoche, montagVon } from "./woche.ts";
import { ab5, rund5 } from "./datum.ts";
import { type Block, type Eintrag, FREI_AB_MINUTEN, type Planung, type TagErgebnis } from "./typen.ts";

type Bloecke = Pick<Planung, "vormittagAb" | "nachmittagAb" | "blockMinuten">;
export type BlockEintrag = Pick<Eintrag, "art" | "block" | "startMinuten" | "dauerMinuten" | "ganzerTag">;

const fenster = (p: Bloecke, b: Block) => {
  const start = b === "vormittag" ? p.vormittagAb : p.nachmittagAb;
  return { start, ende: start + p.blockMinuten };
};

/**
 * Gehört der Eintrag zum Block? Einsatz und Besichtigung nach ihrem Block (über den ganzen Tag: beide), Blockiert nach
 * seiner Uhrzeit (ganzer Tag oder ohne Start: beide). Die Mittagspause zählt nicht als Eintrag.
 */
export function imBlock(e: BlockEintrag, p: Bloecke, b: Block): boolean {
  if (e.art === "mittagspause") return false;
  if (e.art === "blockiert") {
    if (e.ganzerTag || e.startMinuten === null) return true;
    const w = fenster(p, b);
    return e.startMinuten < w.ende && e.startMinuten + e.dauerMinuten > w.start;
  }
  return e.ganzerTag || e.block === b;
}

export type Auslastung = { prozent: number; ueber: boolean; leer: boolean };

/**
 * Belegter Anteil des Blocks: (Blocklänge − Puffer − Restzeit) / (Blocklänge − Puffer), für den Balken auf 0–100 %.
 * Ohne Einträge oder an einem gesperrten Tag: leer. `ueber` nach dem Status des Kerns (nur Überlauf über das Blockende).
 */
export function auslastung(
  tag: Pick<TagErgebnis, "frei" | "gesperrt" | "status">,
  eintraege: readonly BlockEintrag[],
  p: Bloecke & Pick<Planung, "pufferMinuten">,
  b: Block,
): Auslastung {
  if (tag.gesperrt || !eintraege.some((e) => imBlock(e, p, b))) return { prozent: 0, ueber: false, leer: true };
  const platz = p.blockMinuten - p.pufferMinuten > 0 ? p.blockMinuten - p.pufferMinuten : p.blockMinuten;
  const anteil = Math.round(((platz - tag.frei[b]) / platz) * 100);
  return { prozent: Math.max(0, Math.min(100, anteil)), ueber: tag.status[b] === "ueberbucht", leer: false };
}

/** Tage als Wochen ab Montag, mit Kalenderwoche */
export function wochenZeilen<T extends { datum: string }>(tage: readonly T[]): { montag: string; kw: number; tage: T[] }[] {
  const zeilen: { montag: string; kw: number; tage: T[] }[] = [];
  for (const t of tage) {
    const montag = montagVon(t.datum);
    const z = zeilen.at(-1);
    if (z?.montag === montag) z.tage.push(t);
    else zeilen.push({ montag, kw: kalenderwoche(montag), tage: [t] });
  }
  return zeilen;
}

const monatVon = (datum: string) => Number(datum.slice(5, 7));

/** Jeder zweite Monat (die geraden) trägt eine kaum sichtbare Tönung: so liest sich die Monatsgrenze wie im Kalender */
export const monatGetoent = (datum: string): boolean => monatVon(datum) % 2 === 0;

/** Monat (1–12) für die KW-Spalte: wo in der Zeile ein Monat beginnt, in der ersten Zeile der Monat ihres ersten Tages */
export function monatInZeile(tage: readonly { datum: string }[], ersteZeile: boolean): number | null {
  const erster = tage.find((t) => t.datum.endsWith("-01"));
  if (erster) return monatVon(erster.datum);
  return ersteZeile && tage[0] ? monatVon(tage[0].datum) : null;
}

const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;

/**
 * Freie Zeit einer Tageshälfte, kurz: „3:30 frei“ (auf 5 Min. abgerundet), „voll“ unter 15 Min., „über 0:20“ bei
 * Überbuchung laut Kern (`ueberbucht`; auf 5 Min. gerundet, mindestens 5). `ton` wählt die Farbe.
 */
export function freiKurz(frei: number, mitEintraegen: boolean, ueberbucht: boolean): { text: string; ton: "frei" | "voll" | "ueber" } {
  if (ueberbucht && mitEintraegen) return { text: `über ${hm(Math.max(5, rund5(-frei)))}`, ton: "ueber" };
  if (mitEintraegen && frei < FREI_AB_MINUTEN) return { text: "voll", ton: "voll" };
  return { text: `${hm(ab5(Math.max(0, frei)))} frei`, ton: "frei" };
}

/**
 * Ablegen auf eine Tageshälfte (Wunsch des Inhabers): Welche Hälfte liegt bei `y` Pixeln (ab Oberkante der Zelle)?
 * `kopf` = Höhe der Kopfzeile oben; sie zählt zum Vormittag, darunter teilen sich die zwei Hälften die Höhe.
 */
export function blockInZelle(y: number, hoehe: number, kopf: number): Block {
  return y < kopf + (hoehe - kopf) / 2 ? "vormittag" : "nachmittag";
}

/** `ganzerTag`: ein langer Auftrag passt über den ganzen Tag (beide Hälften zeigen „passt“ als eine Einheit) */
export type HaelfteMarken = { passt: boolean; nah: boolean; hier: boolean; ganzerTag: boolean };

/**
 * Hervorhebung einer Hälfte, solange etwas gewählt oder gezogen ist: `passt` (ein freies Kästchen des Blocks fasst es,
 * aus `hinweiseFuer`), `nah` (ein Ort ≤ 10 Min. entfernt), `hier` (Ablagestelle unter dem Zeiger). Abgelaufene Blöcke und
 * gesperrte Tage zeigen nichts (sie nehmen nichts an).
 */
export function haelfteMarken(
  tag: Pick<TagErgebnis, "segmente">,
  block: Block,
  hinweise: { passt: number[]; nah: Block[]; ganzerTag?: boolean } | undefined,
  lage: { vorbei: boolean; gesperrt: boolean; hier: Block | null },
): HaelfteMarken {
  if (lage.vorbei || lage.gesperrt) return { passt: false, nah: false, hier: false, ganzerTag: false };
  const ganzerTag = hinweise?.ganzerTag === true;
  const passt = ganzerTag || (!!hinweise && tag.segmente.some((s) => s.art === "frei" && s.block === block && hinweise.passt.includes(s.start)));
  return { passt, nah: hinweise?.nah.includes(block) ?? false, hier: lage.hier === block, ganzerTag };
}
