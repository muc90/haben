// Wunschzeitraum der Anfrage (Spec §11.4): freier Text wie „Frühjahr“, „vor Ostern“, „ab März“, „KW 12“. Rein: erkennt
// gängige deutsche Wendungen relativ zu heute (Europe/Berlin), immer das nächste Vorkommen, das noch nicht vorbei ist; ein
// laufender Zeitraum beginnt heute. Unbekanntes ergibt null (die Karte zeigt dann den Text wie bisher).
import { plusTage } from "./datum.ts";
import { feiertageBayern } from "./feiertage.ts";
import { montagVon } from "./woche.ts";

export type Wunsch = { von: string; bis: string; label: string };

const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
/** Schreibweisen (nach dem Vereinfachen: klein, Umlaute als ae/oe/ue); Kürzel allein nur mit Punkt („Sept.“) */
const VOLL = "januar|februar|maerz|marz|april|mai|juni|juli|august|september|oktober|november|dezember";
const KURZ = "jan|feb|maer|mar|apr|jun|jul|aug|sept|sep|okt|nov|dez";
/** Nach einem Wort wie „im“, „ab“, „bis“, „Mitte“ gilt auch das Kürzel ohne Punkt */
const MONAT = `(?:${VOLL}|${KURZ})(?![a-z])\\.?`;
const MONAT_NR: Record<string, number> = { jan: 1, feb: 2, mae: 3, mar: 3, apr: 4, mai: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, nov: 11, dez: 12 };
const monatAus = (wort: string): number => MONAT_NR[wort.slice(0, 3)] ?? 0;
const name = (wort: string) => MONATE[monatAus(wort) - 1] ?? "";

const zwei = (n: number) => String(n).padStart(2, "0");
const datum = (j: number, m: number, t: number) => `${j}-${zwei(m)}-${zwei(t)}`;
const letzter = (j: number, m: number) => new Date(Date.UTC(j, m, 0)).getUTCDate();
const monatsEnde = (j: number, m: number) => datum(j, m, letzter(j, m));
/** Monat m + n (über Jahresgrenzen) */
const plusMonate = (j: number, m: number, n: number): [number, number] => [j + Math.floor((m - 1 + n) / 12), ((m - 1 + n) % 12) + 1];

/** Klein, Umlaute vereinfacht; „nicht vor …“ heißt „ab …“ bzw. „nach Ostern“ */
function vereinfacht(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\bnicht vor ostern\b/g, "nach ostern")
    .replace(/\bnicht vor\b/g, "ab");
}

/** Nächstes Vorkommen: Zeitraum dieses Jahres, sonst des nächsten; ein laufender beginnt heute */
function naechstes(heute: string, label: string, fuer: (jahr: number) => [string, string]): Wunsch {
  const jahr = Number(heute.slice(0, 4));
  for (const j of [jahr - 1, jahr, jahr + 1]) {
    const [von, bis] = fuer(j);
    if (bis >= heute) return { von: von < heute ? heute : von, bis, label };
  }
  const [von, bis] = fuer(jahr + 2);
  return { von, bis, label };
}

const ostern = (jahr: number, name: string) => feiertageBayern(jahr).find((f) => f.name === name)?.datum ?? `${jahr}-04-01`;

/** Montag der ISO-Woche n (Woche 1 enthält den 4. Januar) */
const kwMontag = (jahr: number, n: number) => plusTage(montagVon(datum(jahr, 1, 4)), (n - 1) * 7);

/** „ab 15.3.“: sechs Wochen ab dem Tag; ein 29.2. ohne Schaltjahr wird der 28.2.; ein ausdrückliches Jahr, das vorbei ist: null */
function abDatum(t: number, mo: number, jahrText: string | undefined, heute: string): Wunsch | null {
  if (mo < 1 || mo > 12 || t < 1 || t > letzter(2000, mo)) return null;
  const jahre = jahrText ? [Number(jahrText)] : [Number(heute.slice(0, 4)), Number(heute.slice(0, 4)) + 1];
  for (const j of jahre) {
    const tag = Math.min(t, letzter(j, mo));
    const von = datum(j, mo, tag);
    const bis = plusTage(von, 6 * 7 - 1);
    if (bis >= heute) return { von: von < heute ? heute : von, bis, label: `ab ${tag}.${mo}.` };
  }
  return null;
}

type Regel = { muster: RegExp; wunsch: (m: RegExpMatchArray, heute: string) => Wunsch | null };

const JAHRESZEITEN: [RegExp, string, number, number][] = [
  [/\b(fruehjahr|fruehling)\b/, "Frühjahr", 3, 5],
  [/\bsommer\b/, "Sommer", 6, 8],
  [/\bherbst\b/, "Herbst", 9, 11],
  [/\bwinter\b/, "Winter", 12, 2],
];

const DRITTEL: Record<string, [string, number, number | null]> = { anfang: ["Anfang", 1, 10], mitte: ["Mitte", 11, 20], ende: ["Ende", 21, null] };
const drittel = (wort: string | undefined) => DRITTEL[wort ?? "anfang"] ?? ["Anfang", 1, 10];
/** „ab März“ (auch „ab Mitte März“): vom Tag an drei Monate (bis zum Ende des übernächsten Monats) */
const abMonat = (h: string, label: string, mo: number, ab: number) =>
  naechstes(h, label, (j) => {
    const [j2, m2] = plusMonate(j, mo, 2);
    return [datum(j, mo, ab), monatsEnde(j2, m2)];
  });

const OSTER_REGELN: Regel[] = [
  // Acht Wochen vor Karfreitag bis Karfreitag (gleich nach Ostern: das nächste Ostern)
  { muster: /\bvor ostern\b/, wunsch: (_m, h) => naechstes(h, "vor Ostern", (j) => [plusTage(ostern(j, "Karfreitag"), -56), ostern(j, "Karfreitag")]) },
  {
    muster: /\bnach ostern\b/,
    wunsch: (_m, h) =>
      naechstes(h, "nach Ostern", (j) => {
        const von = plusTage(ostern(j, "Ostermontag"), 1);
        return [von, plusTage(von, 6 * 7 - 1)];
      }),
  },
];

const MONATS_REGELN: Regel[] = [
  {
    muster: new RegExp(`\\bbis (?:ende )?(${MONAT})`),
    wunsch: (m, h) => naechstes(h, `bis Ende ${name(m[1] ?? "")}`, (j) => [h, monatsEnde(j, monatAus(m[1] ?? ""))]),
  },
  {
    muster: new RegExp(`\\bab (?:(anfang|mitte|ende) )?(${MONAT})`),
    wunsch: (m, h) => {
      const [wort, ab] = drittel(m[1]);
      return abMonat(h, m[1] ? `ab ${wort} ${name(m[2] ?? "")}` : `ab ${name(m[2] ?? "")}`, monatAus(m[2] ?? ""), ab);
    },
  },
  {
    muster: new RegExp(`\\b(anfang|mitte|ende) (${MONAT})`),
    wunsch: (m, h) => {
      const mo = monatAus(m[2] ?? "");
      const [wort, ab, bis] = drittel(m[1]);
      return naechstes(h, `${wort} ${name(m[2] ?? "")}`, (j) => [datum(j, mo, ab), datum(j, mo, bis ?? letzter(j, mo))]);
    },
  },
  {
    muster: new RegExp(`\\bvor (${MONAT})`),
    wunsch: (m, h) => naechstes(h, `vor ${name(m[1] ?? "")}`, (j) => [h, plusTage(datum(j, monatAus(m[1] ?? ""), 1), -1)]),
  },
  {
    muster: new RegExp(`\\bnach (${MONAT})`),
    wunsch: (m, h) => {
      const mo = monatAus(m[1] ?? "");
      return naechstes(h, `nach ${name(m[1] ?? "")}`, (j) => {
        const [j1, m1] = plusMonate(j, mo, 1);
        const [j3, m3] = plusMonate(j, mo, 3);
        return [datum(j1, m1, 1), monatsEnde(j3, m3)];
      });
    },
  },
];

const REGELN: Regel[] = [
  ...OSTER_REGELN,
  {
    muster: /\bkw ?(\d{1,2})\b/,
    wunsch: (m, h) => {
      const n = Number(m[1]);
      if (n < 1 || n > 53) return null;
      return naechstes(h, `KW ${n}`, (j) => [kwMontag(j, n), plusTage(kwMontag(j, n), 6)]);
    },
  },
  { muster: /\bab (?:dem )?(\d{1,2})\.(\d{1,2})(?:\.(\d{4})?)?(?!\d)/, wunsch: (m, h) => abDatum(Number(m[1]), Number(m[2]), m[3], h) },
  ...MONATS_REGELN,
  { muster: /\b(naechste|kommende) woche\b/, wunsch: (_m, h) => ({ von: plusTage(montagVon(h), 7), bis: plusTage(montagVon(h), 13), label: "nächste Woche" }) },
  {
    muster: /\b(diesen|dieser|im laufenden) monat\b/,
    wunsch: (_m, h) => ({ von: h, bis: monatsEnde(Number(h.slice(0, 4)), Number(h.slice(5, 7))), label: "diesen Monat" }),
  },
  {
    muster: /\b(naechsten|naechster|kommenden) monat\b/,
    wunsch: (_m, h) => {
      const [j, mo] = plusMonate(Number(h.slice(0, 4)), Number(h.slice(5, 7)), 1);
      return { von: datum(j, mo, 1), bis: monatsEnde(j, mo), label: "nächsten Monat" };
    },
  },
  ...JAHRESZEITEN.map(
    ([muster, label, ab, bis]): Regel => ({
      muster,
      // Der Winter reicht ins nächste Jahr (Dezember bis Februar)
      wunsch: (_m, h) => naechstes(h, label, (j) => [datum(j, ab, 1), bis < ab ? monatsEnde(j + 1, bis) : monatsEnde(j, bis)]),
    }),
  ),
  {
    // Ein Monat allein: ausgeschrieben, als Kürzel nur mit Punkt („Sept.“) oder nach „im“
    muster: new RegExp(`\\b(?:im (${MONAT})|(${VOLL})\\b|(${KURZ})\\.)`),
    wunsch: (m, h) => {
      const wort = m[1] ?? m[2] ?? m[3] ?? "";
      return naechstes(h, name(wort), (j) => [datum(j, monatAus(wort), 1), monatsEnde(j, monatAus(wort))]);
    },
  },
  // Zuletzt: „bald“ nur, wenn nichts Genaueres dasteht („ab März, gern bald“ → ab März)
  {
    muster: /\b(moeglichst bald|baldmoeglichst|bald|sofort|schnell|asap|zeitnah)\b/,
    wunsch: (_m, h) => ({ von: h, bis: plusTage(h, 14), label: "möglichst bald" }),
  },
];

/** Verneint („nicht im Mai“, „kein Mai“, „außer im Mai“): dann lieber nichts erkennen als das Gegenteil. „nicht vor …“ ist schon „ab …“. */
const VERNEINT = /\b(nicht|kein|keine|keinen|keinesfalls|keinsfalls|ausser|niemals|nie)\b/;

/** Zeitraum zum Wunsch-Text (heute = Datum in Deutschland); null, wenn der Text keinen erkennbaren Zeitraum nennt oder verneint */
export function wunschZeitraum(text: string | null | undefined, heute: string): Wunsch | null {
  const t = vereinfacht(text ?? "");
  if (!t || VERNEINT.test(t)) return null;
  for (const r of REGELN) {
    const m = t.match(r.muster);
    if (m) return r.wunsch(m, heute);
  }
  return null;
}

const kurz = (d: string) => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.`;

/** „1.3.–31.5.“ (ein Tag: „10.12.“) */
export const wunschText = (w: Pick<Wunsch, "von" | "bis">): string => (w.von === w.bis ? kurz(w.von) : `${kurz(w.von)}–${kurz(w.bis)}`);

/** Liegt der Tag im Wunschzeitraum? */
export const imWunsch = (w: Pick<Wunsch, "von" | "bis"> | null, d: string): boolean => !!w && d >= w.von && d <= w.bis;

/** Gibt es einen Wunschzeitraum und liegt der Tag außerhalb? (Die Tafel blendet solche Tage ab, nur zur Anzeige) */
export const ausserWunsch = (w: Pick<Wunsch, "von" | "bis"> | null | undefined, d: string): boolean => !!w && !imWunsch(w, d);
