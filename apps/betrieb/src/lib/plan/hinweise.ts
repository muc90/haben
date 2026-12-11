// Hinweise beim Wählen (Spec §7): „passt“ an freien Kästchen, „in der Nähe“ an Blöcken. Rein, nur Luftlinie (keine Abfragen).
import { passtIn, passtInKasten } from "./frei.ts";
import { passtGanzerTag, type Umfang, type Umfeld } from "./lang.ts";
import { fahrMinutenLuftlinie, inDerNaehe, luftlinieMeter } from "./naehe.ts";
import { BLOECKE, type Block, type Eintrag, type Ort, type TagErgebnis, type TagStatus, TAGSTATUS_LEER } from "./typen.ts";

/**
 * Was gewählt ist: `dauerMinuten` = Zeit vor Ort (Einsatz/Auftrag mit Abbau). Liegt es schon auf der Tafel, nennen
 * `eintragId`, `datum` und `block` seinen Platz (dort kein „passt“, und es zählt nicht als Nachbar für sich selbst).
 * `umfang` (lang.ts): „tag“ = passt nur über den ganzen Tag, „zuLang“ = nicht einmal das; fehlt er, gilt ein Block.
 */
export type Wahl = {
  dauerMinuten: number;
  ort: Ort;
  eintragId?: string;
  datum?: string;
  block?: Block | null;
  ganzerTag?: boolean;
  umfang?: Umfang;
  /** Erster Tag nach der Widerrufsfrist, wenn der Kunde „Sofort beginnen“ nicht verlangt hat: davor passt nichts */
  fruehestens?: string | null;
};

/**
 * `passt`: Start-Minuten der freien Kästchen, in die es passt; `nah`: Blöcke mit einem Ort höchstens 10 Min. entfernt.
 * `ganzerTag`: ein langer Auftrag passt über den ganzen Tag; die Tafel zeigt das am ganzen Tag (beide Blöcke), nie an einzelnen
 * Kästchen (`passt` bleibt dann leer: in ein Kästchen allein passt er nicht).
 */
export type TagHinweise = { nah: Block[]; passt: number[]; ganzerTag: boolean };

const fahrMinuten = (von: Ort | undefined, nach: Ort) => (von && nach ? fahrMinutenLuftlinie(luftlinieMeter(von, nach)) : 0);

/** Ganzer Tag: nie am eigenen Tag, nicht wenn der Vormittag vorbei ist (dort beginnt er) */
function ganzerTagPasst(
  tag: TagErgebnis & { tagStatus?: TagStatus },
  eintraege: readonly Eintrag[],
  wahl: Wahl,
  vorbei: ((b: Block) => boolean) | undefined,
  u: Umfeld,
) {
  if (wahl.datum === tag.datum || vorbei?.("vormittag") || vorbei?.("nachmittag")) return false;
  return passtGanzerTag({ ...tag, eintraege, tagStatus: tag.tagStatus ?? TAGSTATUS_LEER }, wahl, u);
}

/**
 * `vorbei`: Blöcke, die schon vorbei sind, bekommen kein „passt“ (heute der Vormittag nach seinem Ende). `umfeld` braucht
 * es für lange Aufträge (`wahl.umfang` „tag“): ohne Umfeld bekommen sie kein „passt“.
 */
export function hinweiseFuer(
  tag: TagErgebnis & { tagStatus?: TagStatus },
  eintraege: readonly Eintrag[],
  wahl: Wahl,
  vorbei?: (b: Block) => boolean,
  umfeld?: Umfeld,
): TagHinweise {
  if (tag.gesperrt) return { nah: [], passt: [], ganzerTag: false };
  // In der Widerrufsfrist (ohne „Sofort beginnen“) ist kein Block ein guter Vorschlag; erlaubt bleibt es, die Tafel warnt (InformierenDialog)
  if (wahl.fruehestens && tag.datum < wahl.fruehestens)
    return {
      nah: inDerNaehe(
        tag,
        wahl.ort,
        eintraege.filter((e) => e.id !== wahl.eintragId),
      ),
      passt: [],
      ganzerTag: false,
    };
  const eigen = (b: Block) => wahl.datum === tag.datum && (wahl.ganzerTag || wahl.block === b);
  const ganzerTag = wahl.umfang === "tag" && !!umfeld && ganzerTagPasst(tag, eintraege, wahl, vorbei, umfeld);
  const passt: number[] = [];
  for (const b of wahl.umfang && wahl.umfang !== "block" ? [] : BLOECKE) {
    if (eigen(b) || vorbei?.(b) || !passtIn(tag, b, wahl.dauerMinuten)) continue;
    for (const s of tag.segmente)
      if (s.art === "frei" && s.block === b && passtInKasten(s, wahl.dauerMinuten, (von) => fahrMinuten(von, wahl.ort))) passt.push(s.start);
  }
  const nah = inDerNaehe(
    tag,
    wahl.ort,
    eintraege.filter((e) => e.id !== wahl.eintragId),
  );
  return { nah, passt: passt.sort((x, y) => x - y), ganzerTag };
}
