// Lange Aufträge (Spec §11.9): Was nicht in einen Block passt, läuft über den ganzen Tag. Ob es an einem Tag passt, rechnet
// der Planungskern selbst (tagesablauf mit dem neuen Einsatz am Ende des Vormittags, wie ihn der Server legt): keine
// zweite Zeitrechnung. Rein.
import { ab5 } from "./datum.ts";
import { blockVorbei, type Jetzt } from "./frei.ts";
import { fahrMinutenLuftlinie, luftlinieMeter } from "./naehe.ts";
import { tagesablauf } from "./tagesablauf.ts";
import { type Eintrag, type Fahrt, type FahrtZwischen, type Ort, type Planung, type TagErgebnis, type TagStatus, TAGSTATUS_LEER } from "./typen.ts";

/** Was der Kern für einen Tag braucht; `fahrt` fehlt im Browser: dann bekannte Fahrten des Tages, sonst die Luftlinie */
export type Umfeld = { planung: Planung; startort: Ort; fahrt?: FahrtZwischen };
export type LangTag = TagErgebnis & { eintraege: readonly Eintrag[]; tagStatus: TagStatus };

const NEU = "neu:ganzer-tag";

/** Fahrten, die der Tag schon kennt (Server: ORS), je Ortspaar; für unbekannte Paare die Schätzung über die Luftlinie */
function fahrtenDesTages(tag: LangTag, startort: Ort): FahrtZwischen {
  const ortVon = (id: string) => (id === "start" ? startort : (tag.eintraege.find((e) => e.id === id)?.ort ?? null));
  const bekannt = new Map<string, Fahrt>();
  for (const s of tag.segmente) {
    if (s.art !== "fahrt" || !s.fahrt) continue;
    const [von, nach] = [ortVon(s.fahrt.vonId), ortVon(s.fahrt.nachId)];
    if (von && nach) bekannt.set(`${von.schluessel}>${nach.schluessel}`, { meter: s.fahrt.meter, sekunden: s.fahrt.sekunden, geschaetzt: s.fahrt.geschaetzt });
  }
  return (von, nach) => {
    const da = von && nach ? bekannt.get(`${von.schluessel}>${nach.schluessel}`) : undefined;
    if (da) return da;
    const meter = luftlinieMeter(von, nach);
    return Number.isFinite(meter)
      ? { meter, sekunden: Math.round(fahrMinutenLuftlinie(meter) * 60), geschaetzt: true }
      : { meter: 0, sekunden: 0, geschaetzt: true };
  };
}

/**
 * Passt ein Einsatz über den ganzen Tag (`dauerMinuten` = Zeit vor Ort mit Abbau) an diesen Tag? Regel (Spec §11.9, Wunsch
 * des Inhabers): er beginnt im Vormittag, also braucht der Vormittag ein freies Kästchen; Dauer + Fahrt dorthin reichen in die
 * Restzeit beider Blöcke, so wie die Tafel sie zeigt (der Puffer beider Blöcke bleibt Reserve, die Zeit zwischen den Blöcken
 * zählt nicht). Zuletzt rechnet der Kern den Tag mit dem Einsatz am Ende des Vormittags (wie `einplanen` mit `ganzerTag`):
 * rückt der Nachmittag dahinter, darf kein Block überbucht sein.
 */
export function passtGanzerTag(tag: LangTag, neu: { dauerMinuten: number; ort: Ort }, u: Umfeld): boolean {
  if (tag.gesperrt) return false;
  const fahrt = u.fahrt ?? fahrtenDesTages(tag, u.startort);
  const start = tag.segmente.filter((s) => s.art === "frei" && s.block === "vormittag").at(-1);
  if (!start) return false;
  const von = start.vonOrt ?? u.startort;
  const hin = von && neu.ort ? Math.round(fahrt(von, neu.ort).sekunden / 60) : 0;
  if (neu.dauerMinuten + hin > tag.frei.vormittag + tag.frei.nachmittag) return false;
  const e: Eintrag = {
    id: NEU,
    art: "einsatz",
    block: "vormittag",
    reihenfolge: Number.MAX_SAFE_INTEGER,
    startMinuten: null,
    dauerMinuten: Math.max(1, neu.dauerMinuten - u.planung.abbauMinuten),
    ganzerTag: true,
    ort: neu.ort,
  };
  const t = tagesablauf(tag.datum, [...tag.eintraege, e], u.planung, u.startort, tag.tagStatus, fahrt, null);
  return t.frei.vormittag >= 0 && t.frei.nachmittag >= 0;
}

/** Was ein leerer Block (größtes freies Kästchen) und ein leerer Tag (Einsatz über den ganzen Tag) fassen, in Minuten mit Abbau; mit den Vorgaben 210 und 420 */
export type Fassung = { block: number; tag: number };

/** Ein gewöhnlicher Montag ohne Feiertag: nur für die Rechnung „leerer Tag“ */
const LEERER_TAG = "2027-01-11";
const ohneFahrt: FahrtZwischen = () => ({ meter: 0, sekunden: 0, geschaetzt: true });

export function fassung(p: Planung): Fassung {
  const leer: LangTag = { ...tagesablauf(LEERER_TAG, [], p, null, TAGSTATUS_LEER, ohneFahrt, null), eintraege: [], tagStatus: TAGSTATUS_LEER };
  const block = Math.max(0, ...leer.segmente.filter((s) => s.art === "frei").map((s) => s.ende - s.start));
  const u: Umfeld = { planung: p, startort: null, fahrt: ohneFahrt };
  // Größte Dauer, die noch passt (steigt nie wieder, sobald sie einmal nicht passt)
  let [ja, nein] = [0, 24 * 60 + 1];
  while (nein - ja > 1) {
    const mitte = Math.floor((ja + nein) / 2);
    if (passtGanzerTag(leer, { dauerMinuten: mitte, ort: null }, u)) ja = mitte;
    else nein = mitte;
  }
  return { block, tag: ja };
}

/** Umfang eines Auftrags: passt in einen Block, braucht den ganzen Tag oder ist länger als ein Tag */
export type Umfang = "block" | "tag" | "zuLang";

export const umfangVon = (dauerMinuten: number, f: Fassung): Umfang => (dauerMinuten <= f.block ? "block" : dauerMinuten <= f.tag ? "tag" : "zuLang");

/**
 * Teilen beim Einplanen (länger als ein Tag): Vorgabe für den ersten Teil in Minuten ohne Abbau (wie die Kalkulation) =
 * was ein ganzer Tag fasst, auf 5 Min. abgerundet; mindestens 5 Min. bleiben für den zweiten Teil.
 */
export function ersterTeilVorgabe(f: Fassung, abbauMinuten: number, auftragMinuten: number): number {
  return Math.max(5, Math.min(ab5(f.tag - abbauMinuten), ab5(auftragMinuten - 5)));
}

/** Tage für den ersten Teil: offen, der Vormittag nicht vorbei (dort beginnt der ganze Tag), mit „passt“ je Tag */
export function teilTage(
  tage: readonly LangTag[],
  neu: { dauerMinuten: number; ort: Ort },
  u: Umfeld,
  jetzt: Jetzt & { planung: Pick<Planung, "vormittagAb" | "nachmittagAb" | "blockMinuten"> },
): { datum: string; passt: boolean }[] {
  return tage
    .filter((t) => !t.gesperrt && !blockVorbei(t.datum, "vormittag", jetzt.planung, jetzt))
    .map((t) => ({ datum: t.datum, passt: passtGanzerTag(t, neu, u) }));
}
