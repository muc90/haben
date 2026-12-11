// Daten der Plantafel für die Anzeige: Schlüssel der Auswahl, gewählter Eintrag, Texte (Dauer, Ort, Wetter, Sperre).
// Rein; die Typen kommen aus dem Lesemodell des Servers (nur Typen, kein Server-Code im Browser).
import { dauerText, rund5 } from "../../lib/plan/datum.ts";
import type { Wahl } from "../../lib/plan/hinweise.ts";
import { type Fassung, fassung, type Umfang, type Umfeld, umfangVon } from "../../lib/plan/lang.ts";
import { alsPlanung } from "../../lib/plan/planung.ts";
import { MITTAG_AB_WERK, type Segment } from "../../lib/plan/typen.ts";
import type { EintragAnzeige, Kandidat, NochEinzuplanen, PlanStand } from "../../server/plan/stand.ts";
import type { IconName } from "../Icon.tsx";

export type PlanTag = PlanStand["tage"][number];

/** Gewählt bzw. im Drawer: ein Eintrag der Tafel, die Mittagspause eines Tages, ein Auftrag oder eine Besichtigung von links */
export type Gewaehlt =
  | { art: "eintrag"; schluessel: string; e: EintragAnzeige }
  | { art: "mittag"; schluessel: string; datum: string; segment: Segment; e: EintragAnzeige | null }
  | { art: "auftrag"; schluessel: string; a: NochEinzuplanen }
  | { art: "kandidat"; schluessel: string; k: Kandidat };

/** Die Mittagspause ab Werk heißt an jedem Tag „mittag“; ihr Schlüssel nennt deshalb den Tag */
export const segmentSchluessel = (s: Segment, datum: string): string =>
  s.eintragId === MITTAG_AB_WERK ? `mittag:${datum}` : (s.eintragId ?? `${s.art}:${datum}:${s.start}`);
export const auftragSchluessel = (a: NochEinzuplanen) => `auftrag:${a.auftragId}${a.teil ? `:${a.teil}` : ""}`;
export const kandidatSchluessel = (k: Kandidat) => `kandidat:${k.anfrageId}`;

export function finde(stand: PlanStand, schluessel: string | null): Gewaehlt | null {
  if (!schluessel) return null;
  const a = stand.nochEinzuplanen.find((x) => auftragSchluessel(x) === schluessel);
  if (a) return { art: "auftrag", schluessel, a };
  const k = stand.besichtigungKandidaten.find((x) => kandidatSchluessel(x) === schluessel);
  if (k) return { art: "kandidat", schluessel, k };
  for (const tag of stand.tage)
    for (const s of tag.segmente) {
      if (s.art !== "mittagspause" || segmentSchluessel(s, tag.datum) !== schluessel) continue;
      return { art: "mittag", schluessel, datum: tag.datum, segment: s, e: stand.eintraege.find((x) => x.id === s.eintragId) ?? null };
    }
  const e = stand.eintraege.find((x) => x.id === schluessel);
  return e ? { art: "eintrag", schluessel, e } : null;
}

const fassungen = new WeakMap<PlanStand["planung"], Fassung>();
/** Was ein leerer Block und ein leerer Tag mit diesen Einstellungen fassen (je Stand einmal gerechnet) */
export function fassungVon(stand: PlanStand): Fassung {
  const da = fassungen.get(stand.planung);
  if (da) return da;
  const f = fassung(alsPlanung(stand.planung));
  fassungen.set(stand.planung, f);
  return f;
}

/** Einstellungen und Startort für den Kern im Browser (Fahrten: bekannte des Tages, sonst Luftlinie) */
export const umfeldVon = (stand: PlanStand): Umfeld => ({ planung: alsPlanung(stand.planung), startort: stand.startort });

/** Umfang eines Auftrags oder Einsatzes (Minuten ohne Abbau): ein Block, der ganze Tag oder länger als ein Tag */
export const umfangFuer = (stand: PlanStand, minuten: number): Umfang => umfangVon(minuten + stand.planung.abbauMinuten, fassungVon(stand));

/** Wird das Gewählte über den ganzen Tag eingeplant? Wenn es nicht in einen Block passt (auch länger als ein Tag: Überbuchen von Hand) */
export function ganzerTagNoetig(stand: PlanStand, g: Gewaehlt): boolean {
  const u = wahlFuer(stand, g)?.umfang;
  return u === "tag" || u === "zuLang";
}

/** Was „passt“ und „in der Nähe“ prüfen; Blockiert und Mittagspause zeigen keine Hinweise */
export function wahlFuer(stand: PlanStand, g: Gewaehlt | null): Wahl | null {
  if (!g) return null;
  const abbau = stand.planung.abbauMinuten;
  if (g.art === "auftrag")
    return {
      dauerMinuten: g.a.restMinuten + abbau,
      ort: g.a.ort,
      umfang: umfangFuer(stand, g.a.restMinuten),
      fruehestens: g.a.sofortBeginnen === true ? null : g.a.fruehestens,
    };
  if (g.art === "kandidat") return { dauerMinuten: stand.planung.besichtigungMinuten, ort: g.k.ort };
  if (g.art !== "eintrag" || (g.e.art !== "einsatz" && g.e.art !== "besichtigung")) return null;
  const e = g.e;
  return {
    dauerMinuten: e.dauerMinuten + (e.art === "einsatz" ? abbau : 0),
    ort: e.ort,
    eintragId: e.id,
    datum: e.datum,
    block: e.block,
    ganzerTag: e.ganzerTag,
    ...(e.art === "einsatz" ? { umfang: umfangFuer(stand, e.dauerMinuten), fruehestens: e.fruehestens ?? null } : {}),
  };
}

/** Uhrzeit eines Eintrags am Tag (über alle seine Segmente) */
export function zeitVon(tag: PlanTag | undefined, eintragId: string): { start: number; ende: number } | null {
  const teile = tag?.segmente.filter((s) => s.eintragId === eintragId && s.art !== "fahrt") ?? [];
  if (!teile.length) return null;
  return { start: Math.min(...teile.map((s) => s.start)), ende: Math.max(...teile.map((s) => s.ende)) };
}

export const fahrtDavor = (tag: PlanTag | undefined, eintragId: string): Segment | null =>
  tag?.segmente.find((s) => s.art === "fahrt" && s.fahrt?.nachId === eintragId) ?? null;

export { dauerText };

/** Dauer für die Anzeige, auf 5 Min. gerundet, nie unter 5 Min. */
export const dauerRund = (minuten: number): string => dauerText(Math.max(5, rund5(minuten)));

/** Ort aus „Straße 1, 83734 Hausham“: „Hausham“ */
export function ortKurz(ortText: string | null): string {
  if (!ortText) return "";
  const letzter = ortText.split(",").at(-1)?.trim() ?? "";
  return letzter.replace(/^\d{4,5}\s+/, "");
}

/** „Hofer, Hausham“; Blockiert zeigt den Titel */
export function eintragName(e: Pick<EintragAnzeige, "art" | "kunde" | "titel" | "ortText">): string {
  if (e.art === "blockiert") return e.titel?.trim() || "Blockiert";
  if (e.art === "mittagspause") return "Mittagspause";
  const ort = ortKurz(e.ortText);
  return [e.kunde ?? "Ohne Namen", ort].filter(Boolean).join(", ");
}

type Wetter = NonNullable<PlanTag["wetter"]>;

/** Bright-Sky-Symbol als Zeichen und Wort; „nass“ hebt Regen, Schnee und starken Wind hervor */
export function wetterInfo(w: Wetter): { icon: IconName; wort: string; nass: boolean; text: string } {
  const s = w.symbol;
  const [icon, wort]: [IconName, string] = s.startsWith("clear")
    ? ["sun", "sonnig"]
    : s === "rain" || s === "thunderstorm" || s === "hail"
      ? ["rain", s === "thunderstorm" ? "Gewitter" : s === "hail" ? "Hagel" : "Regen"]
      : s === "snow" || s === "sleet"
        ? ["snow", s === "sleet" ? "Schneeregen" : "Schnee"]
        : s === "wind"
          ? ["wind", "windig"]
          : s === "fog"
            ? ["cloud", "Nebel"]
            : ["cloud", "bewölkt"];
  const nass = icon === "rain" || icon === "snow" || w.windKmh >= 40;
  return { icon, wort, nass, text: `${wort}, Regen ${w.regenProzent} %, Wind ${w.windKmh} km/h` };
}

const ABWESEND: Record<string, string> = { urlaub: "Urlaub", krank: "Krank", sonstiges: "Abwesend" };

/** Warum der Tag nichts annimmt, mit Zeichen; null an einem offenen Tag */
export function sperrGrund(tag: PlanTag, stand: PlanStand): { icon: IconName; text: string } | null {
  switch (tag.gesperrt) {
    case "feiertag":
      return { icon: "star", text: tag.feiertagName ?? "Feiertag" };
    case "ausfall":
      return { icon: "rain", text: "Tag fällt aus" };
    case "abwesenheit": {
      const a = stand.abwesenheiten.find((x) => x.von <= tag.datum && x.bis >= tag.datum);
      const name = ABWESEND[a?.art ?? "sonstiges"] ?? "Abwesend";
      return { icon: "suitcase", text: a?.notiz ? `${name}: ${a.notiz}` : name };
    }
    default:
      return null;
  }
}
