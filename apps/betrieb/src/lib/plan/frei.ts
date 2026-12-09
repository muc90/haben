// Freie Blöcke für Kunden (Spec §5 „Für Kunden“, genutzt ab Phase 6) und „passt“ auf der Tafel
import { wochentag } from "./datum.ts";
import { BLOECKE, type Block, type FahrtZwischen, type Ort, type Segment, type TagErgebnis } from "./typen.ts";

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
 * - von Hand „offen“ ist, oder (nur Mo–Fr) automatisch: nicht voll/überbucht und ein Kästchen ≥ Dauer + Fahrt
 *   (vom Ort vor der Lücke, sonst Startort) frei ist. Von Hand „voll“ wird nie angeboten; Samstag nur „offen“.
 */
export function freieBloecke(tage: TagErgebnis[], dauerMinuten: number, ort: Ort, fahrtZwischen: FahrtZwischen): { datum: string; block: Block }[] {
  const fahrMinuten = (von: Ort | undefined) => (von && ort ? Math.round(fahrtZwischen(von, ort).sekunden / 60) : 0);
  const treffer: { datum: string; block: Block }[] = [];
  for (const tag of tage) {
    const wt = wochentag(tag.datum);
    // Von Hand „offen“ hebt Feiertag, Abwesenheit, Ausfall und Sonntag nie auf
    if (tag.gesperrt || wt === 6) continue;
    for (const block of BLOECKE) {
      const wahl = tag.vonHand[block];
      const angeboten =
        wahl === "offen" ||
        (wahl === "auto" && wt < 5 && tag.status[block] === "frei" && kaesten(tag, block).some((s) => passtInKasten(s, dauerMinuten, fahrMinuten)));
      if (angeboten) treffer.push({ datum: tag.datum, block });
    }
  }
  return treffer;
}
