// Tagesablauf (Spec §5): Uhrzeiten, Fahrten, freie Kästchen, Restzeit und Status je Block eines Tages. Rein, wirft nie:
// Überbuchtes läuft über das Blockende und trägt `ueberBlockende`.
import { feiertagAm } from "./feiertage.ts";
import { abziehen, hintenKuerzen, laenge, type Spanne } from "./spannen.ts";
import { type Fest, fenster, type TourErgebnis, tourLegen } from "./tour.ts";
import {
  BLOECKE,
  type Block,
  type Eintrag,
  FREI_AB_MINUTEN,
  type FahrtZwischen,
  MITTAG_AB_WERK,
  type Ort,
  type Planung,
  type Segment,
  type Sperre,
  type TagErgebnis,
  type TagStatus,
} from "./typen.ts";

/** Warum der Tag nichts annimmt: Vorgabe des Aufrufers (Abwesenheit), sonst Feiertag, „Tag fällt aus“ (Samstag und Sonntag sind planbar) */
function sperreFuer(datum: string, status: TagStatus, gesperrt: Sperre): { gesperrt: Sperre; feiertagName?: string } {
  const feiertagName = feiertagAm(datum);
  const grund: Sperre = gesperrt ?? (feiertagName ? "feiertag" : status.faelltAus ? "ausfall" : null);
  return feiertagName ? { gesperrt: grund, feiertagName } : { gesperrt: grund };
}

/** Mittagspause und Blockiert mit ihrer Zeit; Mittagspause ab Werk, wenn der Tag keine eigene hat */
function festeEintraege(eintraege: Eintrag[], p: Planung, status: TagStatus, mitMittag: boolean): Fest[] {
  const tag = { start: Math.min(p.vormittagAb, p.nachmittagAb), ende: Math.max(fenster(p, "vormittag").ende, fenster(p, "nachmittag").ende) };
  const feste: Fest[] = [];
  for (const e of eintraege) {
    if (e.art !== "blockiert" && e.art !== "mittagspause") continue;
    const ganzerTag = e.art === "blockiert" && (e.ganzerTag || e.startMinuten === null);
    const start = ganzerTag ? tag.start : (e.startMinuten ?? p.mittag.ab);
    feste.push({ id: e.id, art: e.art, start, ende: ganzerTag ? tag.ende : start + e.dauerMinuten });
  }
  const ganzBlockiert = feste.some((f) => f.art === "blockiert" && f.start <= tag.start && f.ende >= tag.ende);
  const abWerk = mitMittag && p.mittag.an && p.mittag.minuten > 0 && !status.mittagGeloescht && !ganzBlockiert;
  if (abWerk && !feste.some((f) => f.art === "mittagspause"))
    feste.push({ id: MITTAG_AB_WERK, art: "mittagspause", start: p.mittag.ab, ende: p.mittag.ab + p.mittag.minuten });
  return feste.sort((a, b) => a.start - b.start);
}

function blockVon(p: Planung, minute: number): Block | null {
  return BLOECKE.find((b) => minute >= fenster(p, b).start && minute < fenster(p, b).ende) ?? null;
}

type BlockRechnung = { frei: number; ueber: number; kaesten: Spanne[]; puffer: Spanne[] };

/** Puffer erscheint erst ab dieser Länge als eigenes Stück */
const PUFFER_AB_MINUTEN = 5;

/**
 * Restzeit = Lücken im Block − Puffer − Überlauf (Spec §5). Lücken = Blockfenster ohne Einträge, gezählte Fahrten,
 * Mittagspause und Blockiert. Puffer und Überlauf werden vom Ende der freien Zeit genommen; Kästchen ab 15 Min.
 */
function blockRechnen(b: Block, p: Planung, tour: TourErgebnis, feste: Fest[], alle: Spanne[]): BlockRechnung {
  const w = fenster(p, b);
  const luecken = abziehen(w, [...tour.zaehlt, ...feste]);
  const puffer = b === "vormittag" && tour.durchlaufend ? 0 : p.pufferMinuten;
  const ueber = tour.ueber[b];
  const roh = luecken.reduce((s, l) => s + laenge(l), 0) - puffer - ueber;
  // Ohne eigene Einträge ist ein Block höchstens voll (z. B. ganz blockiert), nie überbucht
  const frei = tour.eigene[b] ? roh : Math.max(0, roh);
  const kaesten = hintenKuerzen(luecken, puffer + ueber)
    .flatMap((k) => abziehen(k, alle))
    .filter((k) => laenge(k) >= FREI_AB_MINUTEN);
  // Was der Puffer vom Ende der freien Zeit nimmt (nur ohne Überlauf; eine nicht gezählte Fahrt darf darüber liegen)
  const ohnePuffer = hintenKuerzen(luecken, puffer);
  const pufferTeile = ueber > 0 ? [] : luecken.flatMap((l) => abziehen(l, ohnePuffer)).filter((k) => laenge(k) >= PUFFER_AB_MINUTEN);
  return { frei, ueber, kaesten, puffer: pufferTeile };
}

function blockStatus(b: Block, r: BlockRechnung, status: TagStatus, ganzerTag: boolean): TagErgebnis["status"][Block] {
  // Überbucht nur, wenn die Tour über das Blockende läuft; fehlt nur Puffer, ist der Block bloß voll
  if (r.ueber > 0) return "ueberbucht";
  if (status[b] !== "auto") return status[b] === "offen" ? "frei" : "voll";
  if (ganzerTag) return "voll"; // Einsatz über den ganzen Tag belegt für Kunden beide Blöcke (Spec §11.9)
  return r.kaesten.length ? "frei" : "voll";
}

const vonOrtFuer = (tour: TourErgebnis, start: number, startort: Ort): Ort => tour.orte.filter((o) => o.ende <= start).at(-1)?.ort ?? startort;

export function tagesablauf(
  datum: string,
  eintraege: Eintrag[],
  planung: Planung,
  startort: Ort,
  status: TagStatus,
  fahrtZwischen: FahrtZwischen,
  gesperrt: Sperre,
): TagErgebnis {
  const sperre = sperreFuer(datum, status, gesperrt);
  const feste = festeEintraege(eintraege, planung, status, !sperre.gesperrt);
  const tour = tourLegen(eintraege, planung, startort, feste, fahrtZwischen);
  const segmente: Segment[] = [
    ...tour.segmente,
    ...feste.map((f): Segment => ({ art: f.art, eintragId: f.id, start: f.start, ende: f.ende, block: blockVon(planung, f.start) })),
  ];
  const vonHand = { vormittag: status.vormittag, nachmittag: status.nachmittag };
  if (sperre.gesperrt) {
    return {
      datum,
      ...sperre,
      segmente: segmente.sort((a, b) => a.start - b.start),
      frei: { vormittag: 0, nachmittag: 0 },
      status: { vormittag: "voll", nachmittag: "voll" },
      vonHand,
    };
  }
  const ganzerTag = eintraege.some((e) => e.art === "einsatz" && e.ganzerTag);
  const r = { vormittag: blockRechnen("vormittag", planung, tour, feste, segmente), nachmittag: blockRechnen("nachmittag", planung, tour, feste, segmente) };
  for (const b of BLOECKE) {
    for (const k of r[b].kaesten) segmente.push({ art: "frei", start: k.start, ende: k.ende, block: b, vonOrt: vonOrtFuer(tour, k.start, startort) });
    for (const k of r[b].puffer) segmente.push({ art: "puffer", start: k.start, ende: k.ende, block: b });
  }
  return {
    datum,
    ...sperre,
    segmente: segmente.sort((a, b) => a.start - b.start || a.ende - b.ende),
    frei: { vormittag: r.vormittag.frei, nachmittag: r.nachmittag.frei },
    status: { vormittag: blockStatus("vormittag", r.vormittag, status, ganzerTag), nachmittag: blockStatus("nachmittag", r.nachmittag, status, ganzerTag) },
    vonHand,
  };
}
