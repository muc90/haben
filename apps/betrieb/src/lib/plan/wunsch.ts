// Wunschzeitraum der Anfrage (Spec §11.4): freier Text wie „Frühjahr“, „vor Ostern“, „ab März“, „KW 12“. Rein: erkennt
// gängige deutsche Wendungen relativ zu heute (Europe/Berlin), immer das nächste Vorkommen, das noch nicht vorbei ist; ein
// laufender Zeitraum beginnt heute. Unbekanntes ergibt null (die Karte zeigt dann den Text wie bisher).
import { plusTage } from "./datum.ts";
import { feiertageBayern } from "./feiertage.ts";
import { montagVon } from "./woche.ts";

export type Wunsch = { von: string; bis: string; label: string };

const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
/** Schreibweisen je Monat (nach dem Vereinfachen: klein, Umlaute als ae/oe/ue) */
const MONAT_MUSTER =
  "januar|jan|februar|feb|maerz|marz|mar|april|apr|mai|juni|jun|juli|jul|august|aug|september|sept|sep|oktober|okt|november|nov|dezember|dez";
const MONAT_NR: Record<string, number> = { jan: 1, feb: 2, mae: 3, mar: 3, apr: 4, mai: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, nov: 11, dez: 12 };
const monatAus = (wort: string): number => MONAT_NR[wort.slice(0, 3)] ?? 0;

const zwei = (n: number) => String(n).padStart(2, "0");
const datum = (j: number, m: number, t: number) => `${j}-${zwei(m)}-${zwei(t)}`;
const letzter = (j: number, m: number) => new Date(Date.UTC(j, m, 0)).getUTCDate();
const monatsEnde = (j: number, m: number) => datum(j, m, letzter(j, m));
/** Monat m + n (über Jahresgrenzen) */
const plusMonate = (j: number, m: number, n: number): [number, number] => [j + Math.floor((m - 1 + n) / 12), ((m - 1 + n) % 12) + 1];

function vereinfacht(text: string): string {
  return text.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/\s+/g, " ").trim();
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

type Regel = { muster: RegExp; wunsch: (m: RegExpMatchArray, heute: string) => Wunsch | null };

const JAHRESZEITEN: [RegExp, string, number, number][] = [
  [/\b(fruehjahr|fruehling)\b/, "Frühjahr", 3, 5],
  [/\bsommer\b/, "Sommer", 6, 8],
  [/\bherbst\b/, "Herbst", 9, 11],
  [/\bwinter\b/, "Winter", 12, 2],
];

const DRITTEL: Record<string, [string, number, number | null]> = { anfang: ["Anfang", 1, 10], mitte: ["Mitte", 11, 20], ende: ["Ende", 21, null] };

const REGELN: Regel[] = [
  {
    muster: /\b(moeglichst bald|baldmoeglichst|bald|sofort|schnell|asap|zeitnah)\b/,
    wunsch: (_m, h) => ({ von: h, bis: plusTage(h, 14), label: "möglichst bald" }),
  },
  { muster: /\bvor ostern\b/, wunsch: (_m, h) => naechstes(h, "vor Ostern", (j) => [h, ostern(j, "Karfreitag")]) },
  {
    muster: /\bnach ostern\b/,
    wunsch: (_m, h) =>
      naechstes(h, "nach Ostern", (j) => {
        const von = plusTage(ostern(j, "Ostermontag"), 1);
        return [von, plusTage(von, 6 * 7 - 1)];
      }),
  },
  {
    muster: /\bkw ?(\d{1,2})\b/,
    wunsch: (m, h) => {
      const n = Number(m[1]);
      if (n < 1 || n > 53) return null;
      return naechstes(h, `KW ${n}`, (j) => [kwMontag(j, n), plusTage(kwMontag(j, n), 6)]);
    },
  },
  {
    muster: /\bab (?:dem )?(\d{1,2})\.(\d{1,2})\.(\d{4})?/,
    wunsch: (m, h) => {
      const [t, mo] = [Number(m[1]), Number(m[2])];
      if (mo < 1 || mo > 12 || t < 1 || t > letzter(2000, mo)) return null;
      const label = `ab ${t}.${mo}.`;
      if (m[3]) return { von: datum(Number(m[3]), mo, t), bis: plusTage(datum(Number(m[3]), mo, t), 6 * 7 - 1), label };
      return naechstes(h, label, (j) => [datum(j, mo, t), plusTage(datum(j, mo, t), 6 * 7 - 1)]);
    },
  },
  {
    muster: new RegExp(`\\bbis (?:ende )?(${MONAT_MUSTER})\\b`),
    wunsch: (m, h) => {
      const mo = monatAus(m[1] ?? "");
      return naechstes(h, `bis Ende ${MONATE[mo - 1]}`, (j) => [h, monatsEnde(j, mo)]);
    },
  },
  {
    muster: new RegExp(`\\b(anfang|mitte|ende) (${MONAT_MUSTER})\\b`),
    wunsch: (m, h) => {
      const mo = monatAus(m[2] ?? "");
      const [wort, ab, bis] = DRITTEL[m[1] ?? "anfang"] ?? ["Anfang", 1, 10];
      return naechstes(h, `${wort} ${MONATE[mo - 1]}`, (j) => [datum(j, mo, ab), datum(j, mo, bis ?? letzter(j, mo))]);
    },
  },
  {
    muster: new RegExp(`\\bab (${MONAT_MUSTER})\\b`),
    wunsch: (m, h) => {
      const mo = monatAus(m[1] ?? "");
      return naechstes(h, `ab ${MONATE[mo - 1]}`, (j) => {
        const [j2, m2] = plusMonate(j, mo, 2);
        return [datum(j, mo, 1), monatsEnde(j2, m2)];
      });
    },
  },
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
    muster: new RegExp(`\\b(${MONAT_MUSTER})\\b`),
    wunsch: (m, h) => {
      const mo = monatAus(m[1] ?? "");
      return naechstes(h, MONATE[mo - 1] ?? "", (j) => [datum(j, mo, 1), monatsEnde(j, mo)]);
    },
  },
];

/** Zeitraum zum Wunsch-Text (heute = Datum in Deutschland); null, wenn der Text keinen erkennbaren Zeitraum nennt */
export function wunschZeitraum(text: string | null | undefined, heute: string): Wunsch | null {
  const t = vereinfacht(text ?? "");
  if (!t) return null;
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
