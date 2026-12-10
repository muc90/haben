import { basispunkteZuProzent } from "./geld.ts";
import { EingabeFehler } from "./eingabe-fehler.ts";
import type { HabenArtikel, HabenZeile } from "../server/haben/client.ts";
import type { AngebotStand } from "../server/angebote/stand.ts";

/** Eintrag der Angebotsreihenfolge: eine Leistung (Kalkulation) oder eine freie Zeile; die Anfahrt steht nie darin, sie kommt zuletzt */
export type AngebotEintrag = { art: "leistung"; kalkulationId: string } | { art: "zeile"; zeileId: string };

/** Was `angebotZeilen` aus dem Stand braucht; `angebotStand` liefert mehr */
export type ZeilenStand = {
  /** Leistungen und freie Zeilen in Angebotsreihenfolge */
  eintraege: AngebotEintrag[];
  kalkulationen: (Pick<
    AngebotStand["kalkulationen"][number],
    "id" | "leistungId" | "leistungName" | "wirksamCent" | "menge" | "text" | "materialCent" | "materialArten"
  > & {
    leer?: boolean;
  })[];
  anfahrt: { km: number; betragCent: number } | null;
  zeilen: Pick<
    AngebotStand["zeilen"][number],
    "id" | "art" | "bezeichnung" | "detail" | "mengeZehntel" | "einheit" | "preisCent" | "steuersatz" | "arbeitskosten"
  >[];
};

type Kalk = ZeilenStand["kalkulationen"][number];
type Zeile = ZeilenStand["zeilen"][number];

type Geordnet = { art: "leistung"; k: Kalk } | { art: "zeile"; z: Zeile };

/** Die Einträge mit ihrer Kalkulation oder Zeile; leere Leistungen und unbekannte IDs fallen weg */
export function geordnet(stand: ZeilenStand): Geordnet[] {
  return stand.eintraege.flatMap((e): Geordnet[] => {
    if (e.art === "leistung") {
      const k = stand.kalkulationen.find((x) => x.id === e.kalkulationId);
      return k && !k.leer ? [{ art: "leistung" as const, k }] : [];
    }
    const z = stand.zeilen.find((x) => x.id === e.zeileId);
    return z ? [{ art: "zeile" as const, z }] : [];
  });
}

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

/** „<Bezeichnung>, <Menge> <Einheit>“; ohne Menge (Pauschale) nur die Bezeichnung */
const titelMit = (bezeichnung: string, menge: string | null) => (menge ? `${bezeichnung}, ${menge}` : bezeichnung);

/**
 * Material, das als eigene Zeile an Haben geht: höchstens der wirksame Preis (auch ein Festpreis von Hand darunter), damit die Arbeit nie
 * negativ wird. Ohne Material oder ohne Art mit Material 0.
 */
export function materialZeileCent(k: Pick<Kalk, "wirksamCent" | "materialCent" | "materialArten">): number {
  return k.materialArten.length === 0 ? 0 : Math.max(0, Math.min(k.materialCent, k.wirksamCent));
}

/**
 * Eine Leistung als Haben-Zeilen: ohne Material eine Pauschale zum Festpreis. Mit Material zwei, die zusammen den Festpreis ergeben: die
 * Arbeit (Festpreis − Material, § 35a wie der Artikel; Zuschläge, Höhe und Mindestpreis zählen zur Arbeit) und direkt darunter
 * „Material: <Arten>“ ohne § 35a mit dem Steuersatz der Leistung. Die Materialzeile braucht keinen Haben-Artikel, Haben nimmt die Werte
 * der Zeile.
 */
function leistungZeilen(k: Kalk, artikelJeLeistung: ArtikelJeLeistung): HabenZeile[] {
  const arbeit = leistungZeile(k, artikelJeLeistung);
  const material = materialZeileCent(k);
  if (material === 0) return [arbeit];
  return [
    { ...arbeit, unitPrice: k.wirksamCent - material },
    {
      description: `Material: ${k.materialArten.join(", ")}`,
      detail: "",
      quantity: 1000,
      unit: "Psch.",
      unitPrice: material,
      taxRate: arbeit.taxRate,
      arbeitskosten: false,
    },
  ];
}

function leistungZeile(k: Kalk, artikelJeLeistung: ArtikelJeLeistung): HabenZeile {
  const artikel = artikelJeLeistung[k.leistungId];
  if (!artikel) throw new EingabeFehler(`Für ${k.leistungName} ist kein Haben-Artikel gewählt. Bitte in den Einstellungen verknüpfen.`);
  if (!istSatz(artikel.taxRate))
    throw new EingabeFehler(
      `Der Haben-Artikel für ${k.leistungName} hat einen Steuersatz von ${basispunkteZuProzent(artikel.taxRate)} %. Im Angebot gehen nur 19 %, 7 % oder 0 %.`,
    );
  return {
    description: titelMit(artikel.description.trim() || k.leistungName, k.menge),
    detail: absaetze(k.text ?? artikel.detail),
    quantity: 1000,
    unit: "Psch.",
    unitPrice: k.wirksamCent,
    taxRate: artikel.taxRate,
    arbeitskosten: artikel.arbeitskosten,
  };
}

const freieZeile = (z: Zeile): HabenZeile => ({
  description: z.bezeichnung,
  detail: absaetze(z.detail),
  quantity: tausendstel(z.mengeZehntel),
  unit: z.einheit,
  unitPrice: z.preisCent,
  taxRate: z.steuersatz !== null && istSatz(z.steuersatz) ? z.steuersatz : REGELSATZ,
  arbeitskosten: z.arbeitskosten,
  ...(z.art === "optional" ? { kind: "optional" as const } : {}),
});

/**
 * Positionen des Angebots für Haben, alle Preise brutto (das Angebot nutzt priceMode „brutto“), in der Reihenfolge von `eintraege`: je
 * Kalkulation eine Pauschale mit dem Titel samt Gesamtmenge (Bezeichnung des Haben-Artikels), dem eigenen Text oder sonst dem Detail des
 * Artikels, Steuersatz und § 35a aus dem Artikel, mit Material darunter die Materialzeile (`leistungZeilen`); die freien Zeilen (Zusatz
 * und optional) mit ihren Werten. Die Anfahrt (Fahrtkosten zählen nach § 35a) steht immer zuletzt, auch hinter optionalen. Eine leere
 * Leistung (alle Mengen 0) gibt keine Zeile, auch nicht mit Festpreis.
 */
export function angebotZeilen(stand: ZeilenStand, artikelJeLeistung: ArtikelJeLeistung): HabenZeile[] {
  const zeilen = geordnet(stand).flatMap((e) => (e.art === "leistung" ? leistungZeilen(e.k, artikelJeLeistung) : [freieZeile(e.z)]));
  // Anfahrt 0 € gibt keine Zeile
  if (!stand.anfahrt || stand.anfahrt.betragCent <= 0) return zeilen;
  return [
    ...zeilen,
    {
      description: "Anfahrt",
      detail: `${stand.anfahrt.km} km`,
      quantity: 1000,
      unit: "Psch.",
      unitPrice: stand.anfahrt.betragCent,
      taxRate: REGELSATZ,
      arbeitskosten: true,
    },
  ];
}
