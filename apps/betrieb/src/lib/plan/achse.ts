// Zeitachse der Woche (Spec §8, Werte aus dem Entwurf): 7–18 Uhr, 1,2 px je Minute. Segmente des Planungskerns werden nach
// ihrer Uhrzeit (`start`/`ende`) gezeichnet, nicht nach Block: Im Modus „Ankunft“ liegt die Fahrt zum ersten Kunden am
// Nachmittag vor der Pause. Jedes Rechteck verliert unten 3 px, so bleibt zwischen bündigen Rechtecken eine Lücke.
import type { Block, Segment } from "./typen.ts";

/** Pixel je Minute */
export const PPM = 1.2;
/** Sichtbare Lücke zwischen gestapelten Rechtecken; der Beginn bleibt auf der Achse */
export const LUECKE = 3;
/** Termine sind mindestens so hoch (eine Zeile „8:00 Name“), Fahrten mit Text ebenso */
const KARTE_MIN = 20;
const FAHRT_MIN = 16;

export type Achse = { von: number; bis: number };
export const ACHSE_STANDARD: Achse = { von: 420, bis: 1080 };

type Bloecke = { vormittagAb: number; nachmittagAb: number; blockMinuten: number };

/** 7–18 Uhr; reichen Blöcke oder Segmente darüber hinaus, wächst die Achse auf volle Stunden */
export function achseFuer(p: Bloecke, tage: readonly (readonly Segment[])[]): Achse {
  const segmente = tage.flat();
  const anfaenge = [p.vormittagAb, p.nachmittagAb, ...segmente.map((s) => s.start)];
  const enden = [p.vormittagAb + p.blockMinuten, p.nachmittagAb + p.blockMinuten, ...segmente.map((s) => s.ende)];
  return {
    von: Math.min(ACHSE_STANDARD.von, Math.floor(Math.min(...anfaenge) / 60) * 60),
    bis: Math.max(ACHSE_STANDARD.bis, Math.ceil(Math.max(...enden) / 60) * 60),
  };
}

export const py = (a: Achse, minuten: number): number => (minuten - a.von) * PPM;
export const achsenHoehe = (a: Achse): number => (a.bis - a.von) * PPM;

/** Volle Stunden von Anfang bis Ende der Achse */
export function stunden(a: Achse): number[] {
  const liste: number[] = [];
  for (let m = a.von; m <= a.bis; m += 60) liste.push(m);
  return liste;
}

/** Gezeichnete Höhe: die Lücke geht ab, sehr kleine Rechtecke bleiben sichtbar */
export const gezeichnet = (h: number): number => (h < 6 ? Math.max(h - 1, 2) : h - LUECKE);

/** Blockfenster (fast unsichtbare Fläche hinter den Rechtecken) */
export type Fenster = { block: Block; top: number; hoehe: number };
export function blockFenster(a: Achse, p: Bloecke): [Fenster, Fenster] {
  return [
    { block: "vormittag", top: py(a, p.vormittagAb), hoehe: p.blockMinuten * PPM },
    { block: "nachmittag", top: py(a, p.nachmittagAb), hoehe: p.blockMinuten * PPM },
  ];
}

export type Rechteck = {
  segment: Segment;
  top: number;
  /** gezeichnete Höhe (ohne Lücke) */
  hoehe: number;
  /** Termine: kurz = eine Zeile „8:00 Name“, mittel = Name einzeilig und Uhrzeit, lang = Name bis zwei Zeilen */
  groesse: "kurz" | "mittel" | "lang";
  /** Fahrt: 0 = ohne Text, 1 = „Fahrt 15 Min.“, 2 = dazu „ab …“; frei: 1 = nur Dauer, 2 = eine Zeile, 3 = drei Zeilen */
  zeilen: 0 | 1 | 2 | 3;
  /** Erstes Rechteck dieses Eintrags (ein Einsatz über den ganzen Tag hat zwei) */
  erstes: boolean;
};

const istTermin = (s: Segment) => s.art !== "fahrt" && s.art !== "frei" && s.art !== "puffer";

function zeilenFuer(s: Segment, h: number): Rechteck["zeilen"] {
  if (s.art === "fahrt") return h >= 30 ? 2 : h >= FAHRT_MIN ? 1 : 0;
  if (s.art === "frei") return h >= 58 ? 3 : h >= 30 ? 2 : 1;
  // Puffer: 2 = „Puffer · 30 Min.“, 1 = „Puffer“, 0 = ohne Text
  if (s.art === "puffer") return h >= 30 ? 2 : h >= 14 ? 1 : 0;
  return 1;
}

/** Puffer liegt unter allem und verschiebt nichts: genau nach Uhrzeit, ohne Mindesthöhe */
function pufferRechteck(a: Achse, s: Segment): Rechteck {
  const h = (s.ende - s.start) * PPM;
  return { segment: s, top: Math.round(py(a, s.start)), hoehe: Math.round(gezeichnet(h)), groesse: "kurz", zeilen: zeilenFuer(s, h), erstes: true };
}

/** Rechtecke eines Tages nach Uhrzeit (Puffer zuerst, sie liegen unter den anderen) */
export function rechtecke(a: Achse, segmente: readonly Segment[]): Rechteck[] {
  const puffer = segmente.filter((s) => s.art === "puffer").map((s) => pufferRechteck(a, s));
  const liste = segmente.filter((s) => s.art !== "puffer").sort((x, y) => x.start - y.start);
  const gesehen = new Set<string>();
  const ergebnis: Rechteck[] = [];
  let untenDavor = Number.NEGATIVE_INFINITY;
  liste.forEach((s, i) => {
    let top = py(a, s.start);
    const roh = (s.ende - s.start) * PPM;
    const folgt = liste[i + 1];
    const naechster = folgt ? py(a, folgt.start) : Number.POSITIVE_INFINITY;
    let h = roh;
    if (istTermin(s)) h = Math.max(roh, Math.min(KARTE_MIN, naechster - top));
    if (s.art === "fahrt" && roh < FAHRT_MIN) {
      // Kurze Fahrt mit Text: nach oben verlängern, soweit darüber nichts liegt (sie endet weiter bei der Ankunft)
      const mehr = Math.min(FAHRT_MIN - roh, Math.max(0, top - untenDavor));
      top -= mehr;
      h += mehr;
    }
    const erstes = !s.eintragId || !gesehen.has(s.eintragId);
    if (s.eintragId) gesehen.add(s.eintragId);
    // Ganze Pixel, damit Kanten scharf bleiben
    ergebnis.push({
      segment: s,
      top: Math.round(top),
      hoehe: Math.round(gezeichnet(h)),
      groesse: h < 46 ? "kurz" : h < 66 ? "mittel" : "lang",
      zeilen: zeilenFuer(s, h),
      erstes,
    });
    untenDavor = top + h;
  });
  return [...puffer, ...ergebnis];
}
