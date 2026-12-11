// Was eine Bedienung auf dem Server auslöst: einplanen bzw. verschieben an eine Stelle, zurück nach links, Reihenfolge.
// Die Aufrufe laufen immer über `ausfuehren` (Fehler als Meldung, danach lädt die Tafel den Stand des Servers).
import { type AblageEintrag, blockVorbei, type Jetzt } from "../../lib/plan/bedienung.ts";
import { plusTage } from "../../lib/plan/datum.ts";
import type { Block } from "../../lib/plan/typen.ts";
import { besichtigungEintragenFn, einplanenFn, verschiebenFn, zurueckFn } from "../../server/functions/plan.ts";
import type { EintragAnzeige, NochEinzuplanen, PlanStand } from "../../server/plan/stand.ts";
import { type Gewaehlt, ganzerTagNoetig, type PlanTag, umfangFuer, zeitVon } from "./plan-daten.ts";

/** Lässt sich auf einen Block legen: Auftrag, Besichtigungs-Kandidat, Einsatz oder Besichtigung auf der Tafel */
export function planbar(g: Gewaehlt | null): boolean {
  if (!g) return false;
  if (g.art === "auftrag" || g.art === "kandidat") return true;
  return g.art === "eintrag" && (g.e.art === "einsatz" || g.e.art === "besichtigung");
}

/** Liegt auf der Tafel und kann zurück nach links */
export const zurueckbar = (g: Gewaehlt | null): g is Extract<Gewaehlt, { art: "eintrag" }> =>
  g?.art === "eintrag" && (g.e.art === "einsatz" || g.e.art === "besichtigung");

/**
 * Ein Auftrag länger als ein Tag (noch nicht geteilt) wird nicht ganz gebucht: Ablegen öffnet „Teilen …“ für diesen Tag.
 * Gibt den Auftrag zurück, sonst null.
 */
export function teilenStatt(stand: PlanStand, g: Gewaehlt | null): NochEinzuplanen | null {
  return g?.art === "auftrag" && !g.a.teil && umfangFuer(stand, g.a.restMinuten) === "zuLang" ? g.a : null;
}

/**
 * Einplanen (Auftrag, Kandidat) bzw. verschieben (Termin) nach Tag und Block, an die Stelle hinter `nach`. Ein langer
 * Auftrag oder Einsatz (passt nicht in einen Block, aber in einen Tag) läuft dort gleich über den ganzen Tag: in einem
 * Aufruf, unter der Sperre des Tages.
 */
export function aufBlock(stand: PlanStand, g: Gewaehlt, datum: string, block: Block, nach?: string | null, kundeInformieren?: boolean): Promise<unknown> {
  const ganzerTag = ganzerTagNoetig(stand, g) || undefined;
  if (g.art === "auftrag") return einplanenFn({ data: { auftragId: g.a.auftragId, datum, block, nachEintragId: nach, ganzerTag, kundeInformieren } });
  // Eine Besichtigung kommt immer ans Ende des Blocks (der Server kennt dafür keine Stelle)
  if (g.art === "kandidat") return besichtigungEintragenFn({ data: { anfrageId: g.k.anfrageId, datum, block } });
  if (g.art === "eintrag") return verschiebenFn({ data: { eintragId: g.e.id, datum, block, nachEintragId: nach, ganzerTag, kundeInformieren } });
  return Promise.reject(new Error("Die Mittagspause verschiebt sich über ihre Uhrzeit"));
}

/**
 * Fragt die Tafel vor dem Speichern „Kunde über den neuen Termin informieren?“ Ja bei einem Auftrag mit festem Kundentermin (per Versand
 * angenommen), der einen anderen Tag oder Block bekommt oder aus „Noch einzuplanen“ einen Termin. Nur die Stelle im Block zu ändern,
 * fragt nicht.
 */
export function kundeFragen(g: Gewaehlt, datum: string, block: Block): boolean {
  if (g.art === "auftrag") return g.a.kundenTermin === true;
  if (g.art !== "eintrag" || g.e.art !== "einsatz" || g.e.kundenTermin !== true) return false;
  return g.e.datum !== datum || (g.e.ganzerTag ? "vormittag" : (g.e.block ?? "vormittag")) !== block;
}

/**
 * Letzter Tag der Widerrufsfrist, wenn der Termin `datum` davor liegt und der Kunde „Sofort beginnen“ nicht verlangt hat; sonst null.
 * Die Tafel verbietet es nicht (der Inhaber entscheidet), sie warnt im Dialog.
 */
export function fristBis(g: Gewaehlt, datum: string): string | null {
  const ab = g.art === "auftrag" ? (g.a.sofortBeginnen === true ? null : g.a.fruehestens) : g.art === "eintrag" ? (g.e.fruehestens ?? null) : null;
  return ab && datum < ab ? plusTage(ab, -1) : null;
}

/** Liegt das Gezogene schon in diesem Block (über den ganzen Tag: in beiden)? Dort abzulegen ändert nichts. */
export function imEigenenBlock(g: Gewaehlt | null, datum: string, block: Block): boolean {
  if (g?.art !== "eintrag" || g.e.datum !== datum) return false;
  return g.e.ganzerTag || (g.e.block ?? "vormittag") === block;
}

/** Was ein Block mit dem Gezogenen tut: nichts (kein Zug), eigen (dort liegt es schon), gesperrt, vorbei oder ablegen */
export type Annahme = "nichts" | "eigen" | "gesperrt" | "vorbei" | "ablegen";

export function ablageAnnahme(
  g: Gewaehlt | null,
  tag: { datum: string; gesperrt: unknown },
  block: Block,
  p: { vormittagAb: number; nachmittagAb: number; blockMinuten: number },
  jetzt: Jetzt,
): Annahme {
  if (!g) return "nichts";
  // Erst „vorbei“: auch der eigene, abgelaufene Block soll sagen, warum dort nichts mehr geht
  if (blockVorbei(tag.datum, block, p, jetzt)) return "vorbei";
  if (imEigenenBlock(g, tag.datum, block)) return "eigen";
  return tag.gesperrt ? "gesperrt" : "ablegen";
}

export const zurueckNachLinks = (g: Extract<Gewaehlt, { art: "eintrag" }>) => zurueckFn({ data: { eintragId: g.e.id } });

/** Einsätze und Besichtigungen eines Tages für die Ablage (Block, Reihenfolge, Uhrzeit) */
export function ablageListe(stand: PlanStand, tag: PlanTag): AblageEintrag[] {
  return stand.eintraege
    .filter((e) => e.datum === tag.datum && (e.art === "einsatz" || e.art === "besichtigung"))
    .flatMap((e) => {
      const z = zeitVon(tag, e.id);
      return z ? [{ id: e.id, block: e.ganzerTag ? "vormittag" : e.block, reihenfolge: e.reihenfolge, start: z.start, ende: z.ende }] : [];
    });
}

/** Stelle im Block (für „Nach oben“/„Nach unten“): Index und Anzahl */
export function stelleImBlock(stand: PlanStand, e: EintragAnzeige): { i: number; n: number } {
  const block = e.ganzerTag ? "vormittag" : e.block;
  const liste = stand.eintraege
    .filter((x) => x.datum === e.datum && (x.art === "einsatz" || x.art === "besichtigung") && (x.ganzerTag ? "vormittag" : x.block) === block)
    .sort((x, y) => (x.reihenfolge ?? 0) - (y.reihenfolge ?? 0));
  return { i: liste.findIndex((x) => x.id === e.id), n: liste.length };
}
