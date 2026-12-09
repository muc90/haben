import { basispunkteZuProzent } from "./geld.ts";
import { EingabeFehler } from "./eingabe-fehler.ts";
import type { HabenArtikel, HabenZeile } from "../server/haben/client.ts";
import type { AngebotStand } from "../server/angebote/stand.ts";

/** Was `angebotZeilen` aus dem Stand braucht; `angebotStand` liefert mehr */
export type ZeilenStand = {
  kalkulationen: (Pick<AngebotStand["kalkulationen"][number], "leistungId" | "leistungName" | "wirksamCent"> & {
    leer?: boolean;
    ergebnis: { umfangText: string };
  })[];
  anfahrt: { km: number; betragCent: number } | null;
  zeilen: Pick<AngebotStand["zeilen"][number], "art" | "bezeichnung" | "detail" | "mengeZehntel" | "einheit" | "preisCent" | "steuersatz" | "arbeitskosten">[];
};

/** Haben-Artikel je Leistung (Schlüssel: ID der Leistung); fehlt oder null = keiner verknüpft */
export type ArtikelJeLeistung = Readonly<Record<string, HabenArtikel | null | undefined>>;

const SAETZE = [1900, 700, 0] as const;
type Satz = (typeof SAETZE)[number];
const istSatz = (wert: number): wert is Satz => (SAETZE as readonly number[]).includes(wert);

/** Für Anfahrt und Zusatzzeilen ohne eigenen Satz */
const REGELSATZ: Satz = 1900;

/** Mengen in Betrieb sind Zehntel, in Haben Tausendstel */
const tausendstel = (zehntel: number) => zehntel * 100;

const absaetze = (...teile: (string | null | undefined)[]) =>
  teile
    .map((t) => t?.trim() ?? "")
    .filter((t) => t !== "")
    .join("\n");

/**
 * Positionen des Angebots für Haben, alle Preise brutto (das Angebot nutzt priceMode „brutto“): je Kalkulation eine Pauschale mit
 * Bezeichnung, Steuersatz und § 35a aus dem Haben-Artikel, dann die Zusatzzeilen, die Anfahrt (Fahrtkosten zählen nach § 35a; letzte
 * Zeile vor der Summe) und zuletzt die optionalen Positionen. Eine leere Leistung (alle Mengen 0) gibt keine Zeile, auch nicht mit Festpreis.
 */
export function angebotZeilen(stand: ZeilenStand, artikelJeLeistung: ArtikelJeLeistung): HabenZeile[] {
  const leistungen = stand.kalkulationen
    .filter((k) => !k.leer)
    .map((k): HabenZeile => {
      const artikel = artikelJeLeistung[k.leistungId];
      if (!artikel) throw new EingabeFehler(`Für ${k.leistungName} ist kein Haben-Artikel gewählt. Bitte in den Einstellungen verknüpfen.`);
      if (!istSatz(artikel.taxRate))
        throw new EingabeFehler(
          `Der Haben-Artikel für ${k.leistungName} hat einen Steuersatz von ${basispunkteZuProzent(artikel.taxRate)} %. Im Angebot gehen nur 19 %, 7 % oder 0 %.`,
        );
      return {
        description: artikel.description.trim() || k.leistungName,
        detail: absaetze(k.ergebnis.umfangText, artikel.detail),
        quantity: 1000,
        unit: "Psch.",
        unitPrice: k.wirksamCent,
        taxRate: artikel.taxRate,
        arbeitskosten: artikel.arbeitskosten,
      };
    });
  const anfahrt: HabenZeile[] =
    stand.anfahrt && stand.anfahrt.betragCent > 0
      ? [
          {
            description: "Anfahrt",
            detail: `${stand.anfahrt.km} km`,
            quantity: 1000,
            unit: "Psch.",
            unitPrice: stand.anfahrt.betragCent,
            taxRate: REGELSATZ,
            arbeitskosten: true,
          },
        ]
      : [];
  const zeile = (z: ZeilenStand["zeilen"][number]): HabenZeile => ({
    description: z.bezeichnung,
    detail: absaetze(z.detail),
    quantity: tausendstel(z.mengeZehntel),
    unit: z.einheit,
    unitPrice: z.preisCent,
    taxRate: z.steuersatz !== null && istSatz(z.steuersatz) ? z.steuersatz : REGELSATZ,
    arbeitskosten: z.arbeitskosten,
    ...(z.art === "optional" ? { kind: "optional" as const } : {}),
  });
  return [
    ...leistungen,
    ...stand.zeilen.filter((z) => z.art === "zusatz").map(zeile),
    ...anfahrt,
    ...stand.zeilen.filter((z) => z.art === "optional").map(zeile),
  ];
}
