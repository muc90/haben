// Freie Blöcke für Kunden (Spec §5 „Für Kunden“, genutzt ab Phase 6) und „passt“ auf der Tafel
import { wochentag } from "./datum.ts";
import { BLOECKE, type Block, type FahrtZwischen, type Ort, type Segment, type TagErgebnis } from "./typen.ts";

type Bloecke = { vormittagAb: number; nachmittagAb: number; blockMinuten: number };

/** Jetzt in Deutschland: Datum und Minuten ab Mitternacht (`heute`, `minutenJetzt`) */
export type Jetzt = { heute: string; minuten: number };

/** Ist der Block schon vorbei? Vortage immer; heute, sobald sein Ende erreicht ist */
export function blockVorbei(datum: string, block: Block, p: Bloecke, jetzt: Jetzt): boolean {
  if (datum !== jetzt.heute) return datum < jetzt.heute;
  return (block === "vormittag" ? p.vormittagAb : p.nachmittagAb) + p.blockMinuten <= jetzt.minuten;
}

const kaesten = (tag: TagErgebnis, block: Block) => (tag.gesperrt ? [] : tag.segmente.filter((s) => s.art === "frei" && s.block === block));

/**
 * Passt etwas mit `dauerMinuten` (Zeit vor Ort inkl. Abbau, ggf. plus Fahrt) in ein freies Kästchen des Blocks?
 * Puffer ist in den Kästchen schon abgezogen.
 */
export function passtIn(tag: TagErgebnis, block: Block, dauerMinuten: number): boolean {
  return kaesten(tag, block).some((s) => s.ende - s.start >= dauerMinuten);
}

/** Passt etwas mit `dauerMinuten` plus Fahrt vom Ort vor der Lücke (`fahrMinuten`) in dieses freie Kästchen? */
export function passtInKasten(kasten: Segment, dauerMinuten: number, fahrMinuten: (von: Ort | undefined) => number): boolean {
  return kasten.ende - kasten.start >= dauerMinuten + fahrMinuten(kasten.vonOrt);
}

/**
 * Blöcke, die einem Kunden für einen Auftrag angeboten werden. `dauerMinuten` = Zeit vor Ort inkl. Abbau
 * (Auftragsdauer + `planung.abbauMinuten`). Angeboten wird ein Block, wenn
 * - der Tag nicht gesperrt ist (Feiertag, Abwesenheit, Ausfall, Sonntag) und kein Sonntag ist,
 * - nicht schon vorbei ist (mit `jetzt`: keine Vortage, heute nur die Zeit ab jetzt),
 * - von Hand „offen“ ist, oder (nur Mo–Fr) automatisch: nicht voll/überbucht und ein Kästchen ≥ Dauer + Fahrt
 *   (vom Ort vor der Lücke, sonst Startort) frei ist. Von Hand „voll“ wird nie angeboten; Samstag nur „offen“.
 */
export function freieBloecke(
  tage: TagErgebnis[],
  dauerMinuten: number,
  ort: Ort,
  fahrtZwischen: FahrtZwischen,
  jetzt?: Jetzt & { planung: Bloecke },
): { datum: string; block: Block }[] {
  const fahrMinuten = (von: Ort | undefined) => (von && ort ? Math.round(fahrtZwischen(von, ort).sekunden / 60) : 0);
  const treffer: { datum: string; block: Block }[] = [];
  for (const tag of tage) {
    const wt = wochentag(tag.datum);
    // Von Hand „offen“ hebt Feiertag, Abwesenheit, Ausfall und Sonntag nie auf
    if (tag.gesperrt || wt === 6) continue;
    // Heute zählt nur die Zeit ab jetzt
    const ab = jetzt && tag.datum === jetzt.heute ? jetzt.minuten : 0;
    for (const block of BLOECKE) {
      if (jetzt && blockVorbei(tag.datum, block, jetzt.planung, jetzt)) continue;
      const wahl = tag.vonHand[block];
      const angeboten =
        wahl === "offen" ||
        (wahl === "auto" &&
          wt < 5 &&
          tag.status[block] === "frei" &&
          kaesten(tag, block).some((s) => s.ende > ab && passtInKasten({ ...s, start: Math.max(s.start, ab) }, dauerMinuten, fahrMinuten)));
      if (angeboten) treffer.push({ datum: tag.datum, block });
    }
  }
  return treffer;
}
