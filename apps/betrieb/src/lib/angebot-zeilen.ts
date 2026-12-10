import { basispunkteZuProzent } from "./geld.ts";
import { EingabeFehler } from "./eingabe-fehler.ts";
import type { HabenArtikel, HabenZeile } from "../server/haben/client.ts";
import type { AngebotStand } from "../server/angebote/stand.ts";
import { gruppiert, hauptJeKalkulation } from "./angebot-gruppen.ts";

/** Eintrag der Angebotsreihenfolge: eine Leistung (Kalkulation) oder eine freie Zeile; die Anfahrt steht nie darin, sie kommt zuletzt */
export type AngebotEintrag = { art: "leistung"; kalkulationId: string } | { art: "zeile"; zeileId: string };

/** Was `angebotZeilen` aus dem Stand braucht; `angebotStand` liefert mehr */
export type ZeilenStand = {
  /** Leistungen und freie Zeilen in Angebotsreihenfolge */
  eintraege: AngebotEintrag[];
  kalkulationen: (Pick<
    AngebotStand["kalkulationen"][number],
    "id" | "leistungId" | "leistungName" | "wirksamCent" | "menge" | "text" | "materialCent" | "materialArten" | "hauptLeistungId" | "gruppenName"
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

/**
 * Stelle einer Leistung in ihrer Gruppe (Hauptleistung mit mindestens einer Unterleistung, die an Haben geht): „kopf“ = die Hauptleistung,
 * „ende“ = die letzte Unterleistung, dazwischen „mitte“
 */
export type GruppenRolle = "kopf" | "mitte" | "ende";

type Geordnet = { art: "leistung"; k: Kalk; gruppe?: GruppenRolle } | { art: "zeile"; z: Zeile };

const kalkulationIdVon = (e: Geordnet) => (e.art === "leistung" ? e.k.id : null);

/**
 * Die Einträge mit ihrer Kalkulation oder Zeile; leere Leistungen und unbekannte IDs fallen weg. Unterleistungen stehen direkt hinter ihrer
 * Hauptleistung (der Server ordnet schon so, hier noch einmal, damit Haben nie eine zerrissene Gruppe bekommt). Eine Gruppe gibt es nur,
 * wenn Hauptleistung und Unterleistung beide Zeilen haben; eine Unterleistung ohne ihre Hauptleistung steht für sich.
 */
export function geordnet(stand: ZeilenStand): Geordnet[] {
  const roh = stand.eintraege.flatMap((e): Geordnet[] => {
    if (e.art === "leistung") {
      const k = stand.kalkulationen.find((x) => x.id === e.kalkulationId);
      return k && !k.leer ? [{ art: "leistung" as const, k }] : [];
    }
    const z = stand.zeilen.find((x) => x.id === e.zeileId);
    return z ? [{ art: "zeile" as const, z }] : [];
  });
  const haupt = hauptJeKalkulation(roh.flatMap((e) => (e.art === "leistung" ? [e.k] : [])));
  const kopf = new Set(haupt.values());
  const liste = gruppiert(roh, kalkulationIdVon, haupt);
  return liste.map((e, i): Geordnet => {
    if (e.art !== "leistung") return e;
    if (kopf.has(e.k.id)) return { ...e, gruppe: "kopf" };
    if (!haupt.has(e.k.id)) return e;
    const naechste = liste[i + 1];
    return { ...e, gruppe: naechste?.art === "leistung" && haupt.get(naechste.k.id) === haupt.get(e.k.id) ? "mitte" : "ende" };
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
 * Material, das an Haben geht: höchstens der wirksame Preis (auch ein Festpreis von Hand darunter), damit die Arbeit nie negativ wird.
 * Ohne Material oder ohne Art mit Material 0.
 */
export function materialZeileCent(k: Pick<Kalk, "wirksamCent" | "materialCent" | "materialArten">): number {
  return k.materialArten.length === 0 ? 0 : Math.max(0, Math.min(k.materialCent, k.wirksamCent));
}

/** Bekommt die Leistung eine eigene Materialzeile? Nur wenn neben dem Material Arbeit bleibt; sonst geht sie als eine Zeile ohne § 35a */
export function hatMaterialZeile(k: Pick<Kalk, "wirksamCent" | "materialCent" | "materialArten">): boolean {
  const material = materialZeileCent(k);
  return material > 0 && material < k.wirksamCent;
}

/**
 * Eine Leistung als Haben-Zeilen: ohne Material eine Pauschale zum Festpreis. Mit Material zwei, die zusammen den Festpreis ergeben: die
 * Arbeit (Festpreis − Material, § 35a wie der Artikel; Zuschläge, Höhe und Mindestpreis zählen zur Arbeit) und direkt darunter
 * „Material: <Arten>“ ohne § 35a mit dem Steuersatz der Leistung. Die Materialzeile braucht keinen Haben-Artikel, Haben nimmt die Werte
 * der Zeile. Ist alles Material (Material ≥ Festpreis), bliebe eine Arbeit von 0,00 €: dann eine Zeile mit dem Titel der Leistung zum
 * Festpreis, ohne § 35a, denn es steckt keine Arbeit darin.
 *
 * In einer Gruppe trägt die erste Zeile der Hauptleistung die Überschrift (Name der Hauptleistung) und heißt selbst nach ihrem
 * Gruppennamen („Reinigung, 95 m²“); die letzte Zeile der letzten Unterleistung (auch ihre Materialzeile) trägt die Zwischensumme, damit
 * Haben die Gruppe dort schließt und das Folgende wieder oben zählt.
 */
function leistungZeilen(k: Kalk, artikelJeLeistung: ArtikelJeLeistung, gruppe?: GruppenRolle): HabenZeile[] {
  const zeilen = ohneGruppe(k, artikelJeLeistung);
  const [erste, ...rest] = zeilen;
  if (!erste) return zeilen;
  const mitKopf: HabenZeile[] = gruppe === "kopf" ? [{ ...erste, heading: k.leistungName, description: titelMit(k.gruppenName, k.menge) }, ...rest] : zeilen;
  if (gruppe !== "ende") return mitKopf;
  return mitKopf.map((z, i) => (i === mitKopf.length - 1 ? { ...z, subtotalAfter: true } : z));
}

function ohneGruppe(k: Kalk, artikelJeLeistung: ArtikelJeLeistung): HabenZeile[] {
  const arbeit = leistungZeile(k, artikelJeLeistung);
  const material = materialZeileCent(k);
  if (material === 0) return [arbeit];
  if (!hatMaterialZeile(k)) return [{ ...arbeit, arbeitskosten: false }];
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
 * Artikels, Steuersatz und § 35a aus dem Artikel, mit Material darunter die Materialzeile, Unterleistungen als Gruppe unter ihrer
 * Hauptleistung (`leistungZeilen`); die freien Zeilen (Zusatz und optional) mit ihren Werten. Die Anfahrt (Fahrtkosten zählen nach § 35a) steht immer zuletzt, auch hinter optionalen. Eine leere
 * Leistung (alle Mengen 0) gibt keine Zeile, auch nicht mit Festpreis.
 */
export function angebotZeilen(stand: ZeilenStand, artikelJeLeistung: ArtikelJeLeistung): HabenZeile[] {
  const zeilen = geordnet(stand).flatMap((e) => (e.art === "leistung" ? leistungZeilen(e.k, artikelJeLeistung, e.gruppe) : [freieZeile(e.z)]));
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
