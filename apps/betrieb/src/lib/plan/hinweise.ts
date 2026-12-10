// Hinweise beim Wählen (Spec §7): „passt“ an freien Kästchen, „in der Nähe“ an Blöcken. Rein, nur Luftlinie (keine Abfragen).
import { passtIn, passtInKasten } from "./frei.ts";
import { fahrMinutenLuftlinie, inDerNaehe, luftlinieMeter } from "./naehe.ts";
import { BLOECKE, type Block, type Eintrag, type Ort, type TagErgebnis } from "./typen.ts";

/**
 * Was gewählt ist: `dauerMinuten` = Zeit vor Ort (Einsatz/Auftrag mit Abbau). Liegt es schon auf der Tafel, nennen
 * `eintragId`, `datum` und `block` seinen Platz (dort kein „passt“, und es zählt nicht als Nachbar für sich selbst).
 */
export type Wahl = { dauerMinuten: number; ort: Ort; eintragId?: string; datum?: string; block?: Block | null; ganzerTag?: boolean };

/** `passt`: Start-Minuten der freien Kästchen, in die es passt; `nah`: Blöcke mit einem Ort höchstens 10 Min. entfernt */
export type TagHinweise = { nah: Block[]; passt: number[] };

const fahrMinuten = (von: Ort | undefined, nach: Ort) => (von && nach ? fahrMinutenLuftlinie(luftlinieMeter(von, nach)) : 0);

/** `vorbei`: Blöcke, die schon vorbei sind, bekommen kein „passt“ (heute der Vormittag nach seinem Ende) */
export function hinweiseFuer(tag: TagErgebnis, eintraege: readonly Eintrag[], wahl: Wahl, vorbei?: (b: Block) => boolean): TagHinweise {
  if (tag.gesperrt) return { nah: [], passt: [] };
  const eigen = (b: Block) => wahl.datum === tag.datum && (wahl.ganzerTag || wahl.block === b);
  const passt: number[] = [];
  for (const b of BLOECKE) {
    if (eigen(b) || vorbei?.(b) || !passtIn(tag, b, wahl.dauerMinuten)) continue;
    for (const s of tag.segmente)
      if (s.art === "frei" && s.block === b && passtInKasten(s, wahl.dauerMinuten, (von) => fahrMinuten(von, wahl.ort))) passt.push(s.start);
  }
  const nah = inDerNaehe(
    tag,
    wahl.ort,
    eintraege.filter((e) => e.id !== wahl.eintragId),
  );
  return { nah, passt: passt.sort((x, y) => x - y) };
}
