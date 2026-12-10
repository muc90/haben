// Bedienung der Woche (Spec §8): Markieren über freie Bereiche, Ablage beim Ziehen, Ziele für „Verschieben nach …“ und
// die Startzeit beim Ziehen von Mittagspause und Blockiert. Rein; Lage in Pixeln über die Zeitachse (achse.ts).
import { type Achse, PPM } from "./achse.ts";
import { plusTage, rund5 } from "./datum.ts";
import { blockVorbei, type Jetzt } from "./frei.ts";
import { hinweiseFuer, type Wahl } from "./hinweise.ts";
import type { Umfeld } from "./lang.ts";

export { blockVorbei, type Jetzt };
import { BLOECKE, type Block, type Eintrag, type Planung, type TagErgebnis, type TagStatus } from "./typen.ts";

type Bloecke = Pick<Planung, "vormittagAb" | "nachmittagAb" | "blockMinuten">;

/** Minute auf der Achse aus der Lage in Pixeln (von oben in der Spalte), ungerundet */
export const minuteAus = (a: Achse, y: number): number => a.von + y / PPM;

const klemme = (x: number, von: number, bis: number) => Math.max(von, Math.min(bis, x));
const abVon = (p: Bloecke, b: Block) => (b === "vormittag" ? p.vormittagAb : p.nachmittagAb);

/** Block, in dessen Fenster die Minute liegt; dazwischen null */
export const blockBei = (p: Bloecke, minute: number): Block | null =>
  BLOECKE.find((b) => minute >= abVon(p, b) && minute < abVon(p, b) + p.blockMinuten) ?? null;

export type Punkt = { datum: string; y: number };
export type Bereich = { tage: string[]; startMinuten: number; endeMinuten: number; block: Block | null; einTag: boolean };

/**
 * Markierter Bereich: die Spalten von … bis (in der Reihenfolge der Woche, Richtung egal) und dieselbe Uhrzeit an jedem Tag,
 * auf 5 Min. gerundet, innerhalb der Achse, mindestens 5 Min. `block` ist der Block, in dem der Bereich beginnt.
 */
export function markierBereich(woche: readonly string[], a: Punkt, b: Punkt, achse: Achse, p: Bloecke): Bereich {
  const [i, j] = [woche.indexOf(a.datum), woche.indexOf(b.datum)].sort((x, y) => x - y) as [number, number];
  const tage = woche.slice(i, j + 1);
  const [oben, unten] = [minuteAus(achse, a.y), minuteAus(achse, b.y)].sort((x, y) => x - y) as [number, number];
  const start = klemme(rund5(oben), achse.von, achse.bis - 5);
  const ende = klemme(Math.max(rund5(unten), start + 5), start + 5, achse.bis);
  return { tage, startMinuten: start, endeMinuten: ende, block: blockBei(p, start), einTag: tage.length === 1 };
}

/** Eintrag eines Tages für die Ablage: Block, Reihenfolge und Uhrzeit (über alle Segmente) */
export type AblageEintrag = { id: string; block: Block | null; reihenfolge: number | null; start: number; ende: number };

/**
 * Wohin ein gezogener Termin fällt: der Block nach der Lage (zwischen den Blöcken der nähere) und die Stelle darin.
 * `nachEintragId` wie beim Server: null = Anfang, undefined = Ende, sonst hinter diesen Eintrag. `vorId` ist der Eintrag,
 * vor dem die Linie der Vorschau steht (null = am Ende), `linieMinute` ihre Lage.
 */
export function ablage(
  eintraege: readonly AblageEintrag[],
  p: Bloecke,
  minute: number,
  gezogenId: string,
): { block: Block; nachEintragId: string | null | undefined; vorId: string | null; linieMinute: number } {
  const abstand = (b: Block) => Math.max(0, abVon(p, b) - minute, minute - (abVon(p, b) + p.blockMinuten));
  const block = blockBei(p, minute) ?? (abstand("vormittag") <= abstand("nachmittag") ? "vormittag" : "nachmittag");
  const liste = eintraege
    .filter((e) => e.block === block && e.id !== gezogenId)
    .sort((x, y) => (x.reihenfolge ?? 0) - (y.reihenfolge ?? 0) || x.start - y.start);
  const i = liste.filter((e) => (e.start + e.ende) / 2 <= minute).length;
  const vor = liste[i] ?? null;
  const letzter = liste.at(-1);
  return {
    block,
    nachEintragId: i === 0 ? (vor ? null : undefined) : i === liste.length ? undefined : liste[i - 1]?.id,
    vorId: vor?.id ?? null,
    linieMinute: vor ? vor.start : letzter ? letzter.ende : abVon(p, block),
  };
}

export type ZielTag = TagErgebnis & { eintraege: Eintrag[]; tagStatus?: TagStatus };
export type Ziel = {
  datum: string;
  block: Block;
  passt: boolean;
  /** Ein langer Auftrag passt hier über den ganzen Tag („ganzer Tag · passt“, an beiden Blöcken des Tages) */
  ganzerTag: boolean;
  nah: boolean;
  /** Dort liegt das Gewählte schon */
  hier: boolean;
  frei: number;
  status: TagErgebnis["status"][Block];
  vonHand: TagErgebnis["vonHand"][Block];
};

/**
 * Ziele für „Verschieben nach …“ bzw. „Einplanen in …“: `anzahl` Tage ab `von`, je zwei Blöcke, ohne Sperrtage.
 * Mit `jetzt` fehlen Blöcke, die schon vorbei sind (heute der Vormittag nach seinem Ende). `umfeld` braucht es für lange
 * Aufträge (ganzer Tag, lang.ts).
 */
export function zielKandidaten(tage: readonly ZielTag[], wahl: Wahl, von: string, anzahl = 14, jetzt?: Jetzt & { planung: Bloecke }, umfeld?: Umfeld): Ziel[] {
  const bis = plusTage(von, anzahl - 1);
  const ziele: Ziel[] = [];
  for (const tag of tage) {
    if (tag.datum < von || tag.datum > bis || tag.gesperrt) continue;
    const vorbei = jetzt ? (b: Block) => blockVorbei(tag.datum, b, jetzt.planung, jetzt) : undefined;
    const h = hinweiseFuer(tag, tag.eintraege, wahl, vorbei, umfeld);
    for (const block of BLOECKE) {
      if (jetzt && blockVorbei(tag.datum, block, jetzt.planung, jetzt)) continue;
      const hier = wahl.datum === tag.datum && (wahl.ganzerTag === true || wahl.block === block);
      const passt = h.passt.some((start) => tag.segmente.some((s) => s.art === "frei" && s.block === block && s.start === start));
      ziele.push({
        datum: tag.datum,
        block,
        passt: passt || h.ganzerTag,
        ganzerTag: h.ganzerTag,
        nah: h.nah.includes(block),
        hier,
        frei: tag.frei[block],
        status: tag.status[block],
        vonHand: tag.vonHand[block],
      });
    }
  }
  return ziele;
}

/** Neue Startzeit nach einem Zug um `dy` Pixel: Raster 5 Min., der Eintrag bleibt zwischen 0:00 und 24:00 */
export const startNachZiehen = (start: number, dy: number, dauer: number): number => klemme(rund5(start + dy / PPM), 0, 1440 - dauer);
