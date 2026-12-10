// Uhrzeiten der Tour eines Tages (Spec §5, §11.1, §11.9): Einsätze und Besichtigungen folgen je Block ihrer Reihenfolge,
// Mittagspause und Blockiert liegen fest und die Tour fließt um sie herum.
import { type Spanne, ueberlappt } from "./spannen.ts";
import type { Block, Eintrag, FahrtZwischen, Ort, Planung, Segment } from "./typen.ts";

/** Fester Eintrag (Mittagspause, Blockiert) mit seiner Zeit */
export type Fest = Spanne & { id: string; art: "blockiert" | "mittagspause" };

export type TourErgebnis = {
  segmente: Segment[];
  /** Was im Block Zeit kostet: wie `segmente`, nur ohne den Teil einer Ankunfts-Fahrt vor ihrem Blockstart */
  zaehlt: Spanne[];
  /** Hat der Block eigene Einsätze/Besichtigungen (Einsatz über den ganzen Tag zählt zu beiden) */
  eigene: Record<Block, boolean>;
  /** Minuten der Tour (Einträge und Fahrten, ohne feste Einträge und Wartezeit) nach dem Blockende;
   *  ein Einsatz über den ganzen Tag zählt zum Nachmittag */
  ueber: Record<Block, number>;
  /** Ende jedes Eintrags mit Ort, für „von wo fährt man in die Lücke“ */
  orte: { ende: number; ort: Ort }[];
  /** Einsatz über den ganzen Tag läuft über das Ende des Vormittags */
  durchlaufend: boolean;
};

export const fenster = (p: Planung, b: Block): Spanne =>
  b === "vormittag" ? { start: p.vormittagAb, ende: p.vormittagAb + p.blockMinuten } : { start: p.nachmittagAb, ende: p.nachmittagAb + p.blockMinuten };

/** Abbau nur am Einsatz (Spec §4 „Dauer eines Einsatzes“; Entwurf: Besichtigung 30 Min. ohne Abbau) */
export const dauerMitAbbau = (e: Eintrag, p: Planung) => e.dauerMinuten + (e.art === "einsatz" ? p.abbauMinuten : 0);

const festIn = (feste: Fest[], s: Spanne) => feste.find((f) => ueberlappt(f, s));

/** Frühester Beginn ab `s`, an dem `d` Minuten ohne festen Eintrag frei sind */
function hinterFesten(s: number, d: number, feste: Fest[]): number {
  for (let f = festIn(feste, { start: s, ende: s + d }); f; f = festIn(feste, { start: s, ende: s + d })) s = f.ende;
  return s;
}

/**
 * Abfahrt und Beginn eines Eintrags mit Fahrt `f` und Dauer `d`, frühestens Abfahrt `ab`. Feste Einträge schieben den
 * Eintrag samt Fahrt dahinter. Ausnahme (Entwurf): beim ersten Eintrag eines Blocks, dessen Termin erst nach der
 * Mittagspause beginnt und nur die Fahrt in die Pause fiele, fährt man vorher hin (Fahrt endet zu Pausenbeginn),
 * sofern die Abfahrt nicht vor `abMin` läge.
 */
function legen(ab: number, abMin: number, f: number, d: number, feste: Fest[], ersterImBlock: boolean): { ab: number; start: number } {
  for (;;) {
    const start = ab + f;
    const x = festIn(feste, { start: ab, ende: start + d });
    if (!x) return { ab, start };
    const vorher = x.start - f;
    const nurFahrt = ersterImBlock && start >= x.ende;
    if (x.art === "mittagspause" && nurFahrt && vorher >= abMin && !festIn(feste, { start: vorher, ende: x.start }))
      return { ab: vorher, start: hinterFesten(start, d, feste) };
    ab = Math.max(ab, x.ende);
  }
}

/** Ein Einsatz über den ganzen Tag läuft um feste Einträge herum weiter: Stücke mit zusammen `d` Minuten */
function stuecke(start: number, d: number, feste: Fest[]): Spanne[] {
  const teile: Spanne[] = [];
  let s = start,
    rest = d;
  while (rest > 0) {
    const x = feste.filter((f) => f.ende > s && f.start < s + rest).sort((a, b) => a.start - b.start)[0];
    if (!x) {
      teile.push({ start: s, ende: s + rest });
      break;
    }
    if (x.start > s) {
      teile.push({ start: s, ende: x.start });
      rest -= x.start - s;
    }
    s = Math.max(s, x.ende);
  }
  return teile;
}

const reihe = (a: Eintrag, b: Eintrag) => a.reihenfolge - b.reihenfolge || a.id.localeCompare(b.id);

/**
 * Einsätze/Besichtigungen je Block in Tour-Reihenfolge; ein Einsatz über den ganzen Tag beginnt im Vormittag. Was im
 * Vormittag hinter einem durchlaufenden ganzen Tag folgt, rückt `tourLegen` an den Anfang des Nachmittags.
 */
function touren(eintraege: Eintrag[]): Record<Block, Eintrag[]> {
  const tour = eintraege.filter((e) => e.art === "einsatz" || e.art === "besichtigung");
  const imVormittag = (e: Eintrag) => (e.art === "einsatz" && e.ganzerTag) || e.block !== "nachmittag";
  return { vormittag: tour.filter(imVormittag).sort(reihe), nachmittag: tour.filter((e) => !imVormittag(e)).sort(reihe) };
}

export function tourLegen(eintraege: Eintrag[], p: Planung, startort: Ort, feste: Fest[], fahrtZwischen: FahrtZwischen): TourErgebnis {
  const erg: TourErgebnis = {
    segmente: [],
    zaehlt: [],
    eigene: { vormittag: false, nachmittag: false },
    ueber: { vormittag: 0, nachmittag: 0 },
    orte: [],
    durchlaufend: false,
  };
  let t = Number.NEGATIVE_INFINITY,
    von: Ort = startort,
    vonId = "start";
  const liste = touren(eintraege);
  for (const b of ["vormittag", "nachmittag"] as const) {
    const ws = fenster(p, b).start;
    for (let i = 0; i < liste[b].length; i++) {
      const e = liste[b][i] as Eintrag;
      const fahrt = e.ort && von ? fahrtZwischen(von, e.ort) : null;
      const f = fahrt ? Math.round(fahrt.sekunden / 60) : 0;
      const ankunft = p.zeitGiltFuer === "ankunft";
      const ab = i > 0 ? t : ankunft ? Math.max(ws - f, t) : Math.max(ws, t);
      const abMin = i > 0 || ankunft ? t : ab;
      const ganz = e.art === "einsatz" && e.ganzerTag;
      const d = dauerMitAbbau(e, p);
      const lage = legen(ab, abMin, f, ganz ? 1 : d, feste, i === 0);
      const heim: Block = ganz ? "nachmittag" : b;
      const heimEnde = fenster(p, heim).ende;
      const danach = (s: Spanne) => Math.max(0, s.ende - Math.max(s.start, heimEnde));
      const teile = ganz ? stuecke(lage.start, d, feste) : [{ start: lage.start, ende: lage.start + d }];
      if (fahrt && f > 0) {
        erg.segmente.push({ art: "fahrt", start: lage.ab, ende: lage.ab + f, block: b, fahrt: { ...fahrt, vonId, nachId: e.id } });
        // Ankunft: die Fahrt zum ersten Eintrag liegt vor dem Block und zählt dort nicht
        const zaehltAb = ankunft && i === 0 ? Math.max(lage.ab, ws) : lage.ab;
        if (zaehltAb < lage.ab + f) erg.zaehlt.push({ start: zaehltAb, ende: lage.ab + f });
        erg.ueber[heim] += danach({ start: lage.ab, ende: lage.ab + f });
      }
      const ende = teile.at(-1)?.ende ?? lage.start;
      for (const teil of teile) erg.ueber[heim] += danach(teil);
      const ueber = ende > heimEnde ? erg.ueber[heim] : 0;
      teile.forEach((teil, k) => {
        const block: Block = ganz && teil.start >= fenster(p, "vormittag").ende ? "nachmittag" : b;
        const s: Segment = { art: e.art, eintragId: e.id, start: teil.start, ende: teil.ende, block };
        if (k === teile.length - 1 && ueber > 0) s.ueberBlockende = ueber;
        erg.segmente.push(s);
        erg.zaehlt.push(teil);
      });
      erg.eigene[b] = true;
      erg.eigene[heim] = true;
      if (ganz && ende > fenster(p, "vormittag").ende) {
        erg.durchlaufend = true;
        // Was danach kommt, liegt im Nachmittag: zählt dort (Block, Überlauf), wie im Nachmittag eingeplant
        if (b === "vormittag") liste.nachmittag.unshift(...liste.vormittag.splice(i + 1));
      }
      t = ende;
      if (e.ort) {
        von = e.ort;
        vonId = e.id;
        erg.orte.push({ ende, ort: e.ort });
      }
    }
  }
  return erg;
}
