// Blöcke ohne Zeitachse (2 Wochen, Handy; Entwurf blockHtml): Fahrten, Termine und Mittagspause eines Blocks untereinander,
// nach Uhrzeit. Freie Kästchen erscheinen dort nicht; die Restzeit steht als Text („noch … frei“).
import { ab5, dauerText, rund5 } from "./datum.ts";
import { type Block, FREI_AB_MINUTEN, type Planung, type Segment } from "./typen.ts";

/**
 * Segmente je Block, ohne „frei“ und „puffer“ (die Restzeit steht als Text). Mittagspause und Blockiert zwischen den Blöcken (ohne `block`) zählen nach ihrer Uhrzeit:
 * vor Beginn des Nachmittags zum Vormittag (ans Ende), sonst zum Nachmittag.
 */
export function blockFolge(segmente: readonly Segment[], p: Pick<Planung, "nachmittagAb">): Record<Block, Segment[]> {
  const folge: Record<Block, Segment[]> = { vormittag: [], nachmittag: [] };
  for (const s of segmente) {
    if (s.art === "frei" || s.art === "puffer") continue;
    const b: Block = s.block ?? (s.start < p.nachmittagAb ? "vormittag" : "nachmittag");
    folge[b].push(s);
  }
  for (const b of ["vormittag", "nachmittag"] as const) folge[b].sort((x, y) => x.start - y.start || x.ende - y.ende);
  return folge;
}

/**
 * Restzeit als Text (Entwurf kapazitaet): frei auf 5 Min. abgerundet, „voll“ unter 15 Min., „überbucht …“ nur, wenn der
 * Kern den Block überbucht nennt (`ueberbucht`: die Tour läuft über das Blockende; fehlt nur Puffer, ist er „voll“).
 */
export function restText(frei: number, mitEintraegen: boolean, ueberbucht: boolean): string {
  if (!mitEintraegen) return `frei · ${dauerText(ab5(Math.max(0, frei)))}`;
  if (ueberbucht) return `überbucht ${dauerText(Math.max(5, rund5(-frei)))}`;
  if (frei < FREI_AB_MINUTEN) return "voll";
  return `noch ${dauerText(ab5(frei))} frei`;
}
