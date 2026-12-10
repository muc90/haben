/**
 * Angebotsvorschau beim Rechnen (Spec 6.5): dieselben Zeilen, die Haben bekommt (`angebotZeilen`, nicht nachgebaut), dazu die Summen aus
 * `summeRechnen`. Rein, läuft im Browser. Fehlt ein Artikel aus Haben (nicht verknüpft, Haben nicht erreichbar, noch nicht geladen), steht
 * der Name der Leistung da und die Zeile trägt einen Hinweis; die Summe ändert das nicht, denn die Preise kommen aus Betrieb.
 */
import type { HabenArtikel, HabenZeile } from "../../server/haben/client.ts";
import { type SummenZeile, type UstZeile, summeRechnen } from "../angebot-summe.ts";
import { positionsNummern } from "../angebot-gruppen.ts";
import { type ArtikelJeLeistung, type ZeilenStand, angebotZeilen, geordnet, hatMaterialZeile } from "../angebot-zeilen.ts";
import { EingabeFehler } from "../eingabe-fehler.ts";
import { malZehntel } from "../kalkulation.ts";

export type VorschauZeile = HabenZeile & {
  /** „material“: die Materialzeile direkt unter ihrer Leistung (Arbeit und Material getrennt für § 35a) */
  quelle: "leistung" | "material" | "zusatz" | "anfahrt" | "optional";
  /** Nur bei Leistungen und ihrer Materialzeile: für den Festpreis von Hand */
  leistungId?: string;
  /** Nur bei freien Zeilen (Zusatz, optional): ihre ID */
  zeileId?: string;
  /** Positionsnummer wie in Haben: „1“, in einer Gruppe „2.1“ (die Gruppe selbst ist „2“, `heading` steht an ihrer ersten Zeile) */
  nr: string;
  /** Nur an der letzten Zeile einer Gruppe (`subtotalAfter`): die Zwischensumme der Gruppe, wie Haben sie druckt */
  zwischensummeCent?: number;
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

type Herkunft = Pick<VorschauZeile, "quelle" | "leistungId" | "zeileId">;

/** Herkunft jeder Zeile in der Reihenfolge von `angebotZeilen`: die Einträge (ohne leere Leistungen, mit Materialzeile), dann die Anfahrt */
function quellen(stand: ZeilenStand): Herkunft[] {
  const anfahrt = stand.anfahrt && stand.anfahrt.betragCent > 0 ? 1 : 0;
  return [
    ...geordnet(stand).flatMap((e): Herkunft[] => {
      if (e.art === "zeile") return [{ quelle: e.z.art === "optional" ? "optional" : "zusatz", zeileId: e.z.id }];
      const leistung = { quelle: "leistung" as const, leistungId: e.k.leistungId };
      return hatMaterialZeile(e.k) ? [leistung, { quelle: "material", leistungId: e.k.leistungId }] : [leistung];
    }),
    ...Array.from({ length: anfahrt }, () => ({ quelle: "anfahrt" as const })),
  ];
}

/** Zwischensumme je Zeile wie Haben (`lineSubtotals`, gegliedert): ab der Überschrift summiert, an der Zeile mit `subtotalAfter` ausgegeben */
function zwischensummen(zeilen: Pick<VorschauZeile, "heading" | "subtotalAfter" | "betragCent" | "quelle">[]): (number | undefined)[] {
  let summe = 0;
  return zeilen.map((z) => {
    if (z.heading?.trim()) summe = 0;
    if (z.quelle !== "optional") summe += z.betragCent;
    if (!z.subtotalAfter) return undefined;
    const ergebnis = summe;
    summe = 0;
    return ergebnis;
  });
}

/** Zeilen und Summen der Vorschau; `verfuegbar` = false, wenn Haben die Artikel gerade nicht liefern konnte */
export function vorschau(stand: ZeilenStand, artikel: ArtikelJeLeistung, verfuegbar = true): Vorschau {
  const kalks = stand.kalkulationen.filter((k) => !k.leer);
  const { nutzbar, hinweise } = artikelFuer(kalks, artikel, verfuegbar);
  const herkunft = quellen(stand);
  const haben = angebotZeilen(stand, nutzbar);
  const nummern = positionsNummern(haben);
  const ohneSumme = haben.map((z, i): VorschauZeile => {
    const q = herkunft[i] ?? { quelle: "zusatz" as const };
    // Der Hinweis zum Artikel steht an der Leistung, nicht an ihrer Materialzeile
    const hinweis = q.quelle === "leistung" && q.leistungId ? hinweise.get(q.leistungId) : undefined;
    return { ...z, ...q, nr: nummern[i] ?? String(i + 1), betragCent: malZehntel(z.quantity / 100, z.unitPrice), ...(hinweis ? { hinweis } : {}) };
  });
  const summen = zwischensummen(ohneSumme);
  const zeilen = ohneSumme.map((z, i) => {
    const zwischensummeCent = summen[i];
    return zwischensummeCent === undefined ? z : { ...z, zwischensummeCent };
  });
  // Summen mit dem Satz jeder Zeile (aus dem Artikel, wo bekannt); Menge in Haben in Tausendsteln, hier in Zehnteln
  const fuerSumme: SummenZeile[] = zeilen.map((z) => ({
    art: z.quelle === "optional" ? "optional" : "zusatz",
    mengeZehntel: z.quantity / 100,
    preisCent: z.unitPrice,
    steuersatz: z.taxRate,
  }));
  const { gesamtCent, ust, optionalCent } = summeRechnen({ leistungenCent: [], anfahrtCent: 0, zeilen: fuerSumme });
  return { zeilen, gesamtCent, ust, optionalCent };
}
