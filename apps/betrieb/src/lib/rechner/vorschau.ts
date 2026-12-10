/**
 * Angebotsvorschau beim Rechnen (Spec 6.5): dieselben Zeilen, die Haben bekommt (`angebotZeilen`, nicht nachgebaut), dazu die Summen aus
 * `summeRechnen`. Rein, läuft im Browser. Fehlt ein Artikel aus Haben (nicht verknüpft, Haben nicht erreichbar, noch nicht geladen), steht
 * der Name der Leistung da und die Zeile trägt einen Hinweis; die Summe ändert das nicht, denn die Preise kommen aus Betrieb.
 */
import type { HabenArtikel, HabenZeile } from "../../server/haben/client.ts";
import { type SummenZeile, type UstZeile, summeRechnen } from "../angebot-summe.ts";
import { type ArtikelJeLeistung, type ZeilenStand, angebotZeilen, geordnet, materialZeileCent } from "../angebot-zeilen.ts";
import { EingabeFehler } from "../eingabe-fehler.ts";
import { malZehntel } from "../kalkulation.ts";

export type VorschauZeile = HabenZeile & {
  /** „material“: die Materialzeile direkt unter ihrer Leistung (Arbeit und Material getrennt für § 35a) */
  quelle: "leistung" | "material" | "zusatz" | "anfahrt" | "optional";
  /** Nur bei Leistungen und ihrer Materialzeile: für den Festpreis von Hand */
  leistungId?: string;
  /** Betrag der Zeile, wie Haben ihn rechnet (Menge × Preis, auf Cent) */
  betragCent: number;
  /** Text aus Haben fehlt oder passt nicht */
  hinweis?: string;
};

export type Vorschau = { zeilen: VorschauZeile[]; gesamtCent: number; ust: UstZeile[]; optionalCent: number };

export const NICHT_VERFUEGBAR = "Text aus Haben gerade nicht verfügbar";

/**
 * Platzhalter, solange der Artikel fehlt: Name der Leistung, 19 %, ohne eigenen Text. Als Arbeitskosten (§ 35a) zählt er nur vorläufig,
 * wenn Haben nicht erreichbar ist; ist Haben erreichbar und die Leistung nur nicht verknüpft, nicht.
 */
const ersatz = (name: string, arbeitskosten: boolean): HabenArtikel => ({
  id: "",
  number: "",
  description: name,
  detail: "",
  unit: "Psch.",
  unitPrice: 0,
  taxRate: 1900,
  priceIncludesTax: true,
  arbeitskosten,
});

type Kalk = ZeilenStand["kalkulationen"][number];

/** Artikel je Leistung, mit dem `angebotZeilen` rechnen kann, und je Leistung der Hinweis, wenn der echte Artikel nicht taugt */
function artikelFuer(kalks: Kalk[], artikel: ArtikelJeLeistung, verfuegbar: boolean) {
  const nutzbar: Record<string, HabenArtikel> = {};
  const hinweise = new Map<string, string>();
  for (const k of kalks) {
    const a = artikel[k.leistungId];
    if (a === undefined) {
      nutzbar[k.leistungId] = ersatz(k.leistungName, !verfuegbar);
      if (!verfuegbar) hinweise.set(k.leistungId, NICHT_VERFUEGBAR);
      continue;
    }
    try {
      // Dieselbe Prüfung wie beim Anlegen in Haben (fehlender Artikel, Steuersatz), mit ihrer Meldung
      angebotZeilen({ eintraege: [{ art: "leistung", kalkulationId: k.id }], kalkulationen: [k], anfahrt: null, zeilen: [] }, { [k.leistungId]: a });
      nutzbar[k.leistungId] = a as HabenArtikel;
    } catch (error) {
      if (!(error instanceof EingabeFehler)) throw error;
      // Nicht verknüpft: keine Arbeitskosten; ein Artikel mit falschem Satz behält sein Kennzeichen
      nutzbar[k.leistungId] = ersatz(k.leistungName, a?.arbeitskosten ?? false);
      hinweise.set(k.leistungId, error.message);
    }
  }
  return { nutzbar, hinweise };
}

/** Herkunft jeder Zeile in der Reihenfolge von `angebotZeilen`: die Einträge (ohne leere Leistungen, mit Materialzeile), dann die Anfahrt */
function quellen(stand: ZeilenStand): Pick<VorschauZeile, "quelle" | "leistungId">[] {
  const anfahrt = stand.anfahrt && stand.anfahrt.betragCent > 0 ? 1 : 0;
  return [
    ...geordnet(stand).flatMap((e): Pick<VorschauZeile, "quelle" | "leistungId">[] => {
      if (e.art === "zeile") return [{ quelle: e.z.art === "optional" ? "optional" : "zusatz" }];
      const leistung = { quelle: "leistung" as const, leistungId: e.k.leistungId };
      return materialZeileCent(e.k) > 0 ? [leistung, { quelle: "material", leistungId: e.k.leistungId }] : [leistung];
    }),
    ...Array.from({ length: anfahrt }, () => ({ quelle: "anfahrt" as const })),
  ];
}

/** Zeilen und Summen der Vorschau; `verfuegbar` = false, wenn Haben die Artikel gerade nicht liefern konnte */
export function vorschau(stand: ZeilenStand, artikel: ArtikelJeLeistung, verfuegbar = true): Vorschau {
  const kalks = stand.kalkulationen.filter((k) => !k.leer);
  const { nutzbar, hinweise } = artikelFuer(kalks, artikel, verfuegbar);
  const herkunft = quellen(stand);
  const zeilen = angebotZeilen(stand, nutzbar).map((z, i): VorschauZeile => {
    const q = herkunft[i] ?? { quelle: "zusatz" as const };
    // Der Hinweis zum Artikel steht an der Leistung, nicht an ihrer Materialzeile
    const hinweis = q.quelle === "leistung" && q.leistungId ? hinweise.get(q.leistungId) : undefined;
    return { ...z, ...q, betragCent: malZehntel(z.quantity / 100, z.unitPrice), ...(hinweis ? { hinweis } : {}) };
  });
  // Summen mit dem Satz jeder Zeile (aus dem Artikel, wo bekannt); Menge in Haben in Tausendsteln, hier in Zehnteln
  const summen: SummenZeile[] = zeilen.map((z) => ({
    art: z.quelle === "optional" ? "optional" : "zusatz",
    mengeZehntel: z.quantity / 100,
    preisCent: z.unitPrice,
    steuersatz: z.taxRate,
  }));
  const { gesamtCent, ust, optionalCent } = summeRechnen({ leistungenCent: [], anfahrtCent: 0, zeilen: summen });
  return { zeilen, gesamtCent, ust, optionalCent };
}
