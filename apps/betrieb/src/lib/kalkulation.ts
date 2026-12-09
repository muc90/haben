import type { LeistungSchluessel } from "./katalog";
import { basispunkteZuProzent, centZuEuro } from "./geld";

/**
 * Rechenkern für Festpreise: rein, ohne Server-Importe (läuft im Browser und auf dem Server).
 * Geld in ganzen Cent, Prozente in Basispunkten, Mengen in Zehnteln. Jeder Zwischenschritt
 * wird kaufmännisch auf ganze Cent gerundet (halbe Cent aufwärts); alles bleibt ganzzahlig.
 */
export type Regeln = {
  leistung: {
    schluessel: LeistungSchluessel;
    eingabeEinheit: "m2" | "modul" | "meter" | "pauschale" | "typen";
    grundpreisCent: number;
    mindestpreisCent: number;
    minutenJe10Einheiten: number;
    ruestzeitMinuten: number;
  };
  typen: {
    schluessel: string;
    name: string;
    einheit: "stueck" | "m2";
    preisCent: number;
    minutenJe10Einheiten: number;
    aktiv: boolean;
  }[];
  zuschlaege: {
    id: string;
    gruppe: string;
    name: string;
    art: "prozent" | "cent_je_einheit" | "cent_fest";
    wert: number;
  }[];
};

export type Eingabe = {
  /** Zehntel; Schlüssel "menge" bzw. Typschlüssel */
  mengen: Record<string, number>;
  /** ohne mengeZehntel = ganze Menge (bzw. ganze Menge des Typs); `typ` begrenzt den Zuschlag auf einen Typ */
  zuschlaege: { id: string; mengeZehntel?: number; typ?: string }[];
};

export type Ergebnis = {
  schritte: { text: string; betragCent: number }[];
  grundCent: number;
  zuschlaegeCent: number;
  vorMindestCent: number;
  endpreisCent: number;
  mindestGegriffen: boolean;
  minuten: number;
  umfangText: string;
  fehler: string[];
};

type Typ = Regeln["typen"][number];
type Zuschlag = Regeln["zuschlaege"][number];

const euro = (cent: number) => `${centZuEuro(cent)} €`;

/** Zehntel × Preis / 10 als ganze Cent, halbe Cent aufwärts (ganzzahlig, ohne Gleitkomma-Division) */
export function malZehntel(zehntel: number, preisCent: number): number {
  return Math.floor((zehntel * preisCent + 5) / 10);
}

/** Cent × Basispunkte / 10000, halbe Cent aufwärts */
export function prozentVon(cent: number, basispunkte: number): number {
  return Math.floor((cent * basispunkte + 5000) / 10000);
}

/** "6,5 m²", "9 Stück"; ganze Zahlen ohne Komma */
export function mengeText(zehntel: number, einheit: string): string {
  const ganz = Math.trunc(zehntel / 10);
  const rest = Math.abs(zehntel % 10);
  const zahl = rest === 0 ? String(ganz) : `${ganz},${rest}`;
  switch (einheit) {
    case "m2":
      return `${zahl} m²`;
    case "stueck":
      return `${zahl} Stück`;
    case "modul":
      return `${zahl} ${zahl === "1" ? "Modul" : "Module"}`;
    case "meter":
      return `${zahl} m`;
    default:
      return `${zahl} ${einheit}`;
  }
}

/** Anfahrt: bis inklusiveKm kostenlos, darüber Pauschale plus Preis je angefangenem Kilometer darüber */
export function anfahrt(regel: { inklusiveKm: number; pauschaleCent: number; centJeKmDarueber: number }, km: number): { betragCent: number; text: string } {
  if (!(km > regel.inklusiveKm)) {
    return { betragCent: 0, text: `Anfahrt bis ${regel.inklusiveKm} km inklusive` };
  }
  const darueber = Math.ceil(km - regel.inklusiveKm);
  const betragCent = regel.pauschaleCent + darueber * regel.centJeKmDarueber;
  return {
    betragCent,
    text: `Anfahrt: Pauschale ${euro(regel.pauschaleCent)} + ${darueber} km à ${euro(regel.centJeKmDarueber)}`,
  };
}

/** Zeile in Anzeige und Umfangstext: "9 × Fenster normal" bzw. "6 m² Glasgeländer" */
function typZeile(typ: Typ, zehntel: number): string {
  return typ.einheit === "stueck" ? `${mengeText(zehntel, "stueck").replace(" Stück", "")} × ${typ.name}` : `${mengeText(zehntel, "m2")} ${typ.name}`;
}

const FLAECHE_NAME: Partial<Record<LeistungSchluessel, string>> = { wintergarten: "Glasfläche", dachrinne: "Dachrinne" };

/** `minuten` roh in Minuten × 100 (Zehntel × Minuten je 10 Einheiten), gerundet wird erst zum Schluss */
type Posten = { typ?: Typ; zehntel: number; grundCent: number; minuten: number };

/** Mengen und Grundbeträge je Posten; bei Pauschale und Einzelmenge ein einziger Posten */
function grundPosten(regeln: Regeln, eingabe: Eingabe, fehler: string[]): { posten: Posten[]; schritte: Ergebnis["schritte"] } {
  const { leistung } = regeln;
  const schritte: Ergebnis["schritte"] = [];
  const posten: Posten[] = [];
  if (leistung.eingabeEinheit === "typen") {
    for (const schluessel of Object.keys(eingabe.mengen)) {
      if ((eingabe.mengen[schluessel] ?? 0) > 0 && !regeln.typen.some((t) => t.schluessel === schluessel)) {
        fehler.push(`Typ „${schluessel}“ gibt es nicht`);
      }
    }
    for (const typ of regeln.typen) {
      const zehntel = eingabe.mengen[typ.schluessel] ?? 0;
      if (zehntel <= 0) continue;
      if (!typ.aktiv) {
        fehler.push(`${typ.name} gibt es nicht mehr, die Menge wurde nicht gerechnet`);
        continue;
      }
      const grundCent = malZehntel(zehntel, typ.preisCent);
      posten.push({ typ, zehntel, grundCent, minuten: zehntel * typ.minutenJe10Einheiten });
      const text = typ.einheit === "stueck" ? `${typZeile(typ, zehntel)} à ${euro(typ.preisCent)}` : `${typZeile(typ, zehntel)} à ${euro(typ.preisCent)} je m²`;
      schritte.push({ text, betragCent: grundCent });
    }
    return { posten, schritte };
  }
  if (leistung.eingabeEinheit === "pauschale") {
    schritte.push({ text: "Pauschale", betragCent: leistung.grundpreisCent });
    posten.push({ zehntel: 10, grundCent: leistung.grundpreisCent, minuten: 10 * leistung.minutenJe10Einheiten });
    return { posten, schritte };
  }
  const zehntel = Math.max(0, eingabe.mengen.menge ?? 0);
  const grundCent = malZehntel(zehntel, leistung.grundpreisCent);
  if (zehntel > 0) {
    schritte.push({ text: `${mengeText(zehntel, leistung.eingabeEinheit)} à ${euro(leistung.grundpreisCent)}`, betragCent: grundCent });
  }
  posten.push({ zehntel, grundCent, minuten: zehntel * leistung.minutenJe10Einheiten });
  return { posten, schritte };
}

function umfang(regeln: Regeln, posten: Posten[]): string {
  const { leistung } = regeln;
  if (leistung.eingabeEinheit === "typen") return posten.map((p) => typZeile(p.typ as Typ, p.zehntel)).join(", ");
  if (leistung.eingabeEinheit === "pauschale") return "";
  const zehntel = posten[0]?.zehntel ?? 0;
  if (zehntel <= 0) return "";
  const name = FLAECHE_NAME[leistung.schluessel] ?? (leistung.eingabeEinheit === "m2" ? "Fläche" : "");
  return `ca. ${mengeText(zehntel, leistung.eingabeEinheit)}${name ? ` ${name}` : ""}`;
}

type Betroffen = { zehntel: number; basisCent: number; beschreibung: string } | { fehler: string };

/** Betroffene Menge und Grundbetrag eines Zuschlags; Fehlertext, wenn er sich nicht anwenden lässt */
function betroffen(regeln: Regeln, posten: Posten[], gesamtCent: number, e: Eingabe["zuschlaege"][number]): Betroffen {
  const { eingabeEinheit } = regeln.leistung;
  if (e.mengeZehntel !== undefined && !(Number.isInteger(e.mengeZehntel) && e.mengeZehntel >= 0)) {
    return { fehler: "Teilmenge ist ungültig (muss eine ganze Zahl in Zehnteln ab 0 sein)" };
  }
  const gesamt = posten.reduce((summe, p) => summe + p.zehntel, 0);
  if (e.typ !== undefined) {
    if (eingabeEinheit !== "typen") return { fehler: "Der Zuschlag bezieht sich auf einen Typ, diese Leistung hat keine Typen" };
    const typ = regeln.typen.find((t) => t.schluessel === e.typ);
    if (!typ?.aktiv) return { fehler: `Der Typ „${e.typ}“ für den Zuschlag gibt es nicht mehr` };
    const p = posten.find((x) => x.typ === typ);
    const vorhanden = p?.zehntel ?? 0;
    const zehntel = e.mengeZehntel ?? vorhanden;
    if (zehntel > vorhanden) return { fehler: "Teilmenge größer als Gesamtmenge" };
    return { zehntel, basisCent: malZehntel(zehntel, typ.preisCent), beschreibung: typZeile(typ, zehntel) };
  }
  const zehntel = e.mengeZehntel ?? gesamt;
  if (zehntel > gesamt) return { fehler: "Teilmenge größer als Gesamtmenge" };
  if (eingabeEinheit === "pauschale") return { zehntel, basisCent: gesamtCent, beschreibung: "" };
  // Durchschnittspreis nach Menge gewichtet: Anteil der betroffenen Menge am Grundbetrag
  const basisCent = zehntel === gesamt || gesamt === 0 ? gesamtCent : Math.floor((gesamtCent * zehntel * 2 + gesamt) / (gesamt * 2));
  const beschreibung = eingabeEinheit === "typen" ? `${mengeText(zehntel, "").trim()} von ${mengeText(gesamt, "").trim()}` : mengeText(zehntel, eingabeEinheit);
  return { zehntel, basisCent, beschreibung: zehntel === gesamt ? "" : beschreibung };
}

function zuschlagBetrag(
  z: Zuschlag,
  b: Exclude<Betroffen, { fehler: string }>,
  einheit: Regeln["leistung"]["eingabeEinheit"],
): { text: string; betragCent: number } {
  const auf = b.beschreibung ? ` auf ${b.beschreibung}` : "";
  if (z.art === "prozent") {
    return { text: `${z.name}: +${basispunkteZuProzent(z.wert)} %${auf}`, betragCent: prozentVon(b.basisCent, z.wert) };
  }
  if (z.art === "cent_je_einheit") {
    const menge = einheit === "pauschale" ? "1×" : b.beschreibung || "ganze Menge";
    return { text: `${z.name}: ${menge} à ${euro(z.wert)}`, betragCent: malZehntel(b.zehntel, z.wert) };
  }
  return { text: `${z.name}: einmalig`, betragCent: z.wert };
}

/** Höchster Endpreis je Leistung in Cent (wie das Überschreiben von Hand) */
export const HOECHSTPREIS_CENT = 10_000_000;

export function rechnen(regeln: Regeln, eingabe: Eingabe): Ergebnis {
  const fehler: string[] = [];
  const { leistung } = regeln;
  const { posten, schritte } = grundPosten(regeln, eingabe, fehler);
  const grundCent = posten.reduce((s, p) => s + p.grundCent, 0);
  const gesamtMenge = posten.reduce((s, p) => s + p.zehntel, 0);

  let zuschlaegeCent = 0;
  for (const e of eingabe.zuschlaege) {
    const z = regeln.zuschlaege.find((x) => x.id === e.id);
    if (!z) {
      fehler.push("Zuschlag gibt es nicht mehr");
      continue;
    }
    if (z.art === "cent_fest") {
      zuschlaegeCent += z.wert;
      schritte.push({ text: `${z.name}: einmalig`, betragCent: z.wert });
      continue;
    }
    const b = betroffen(regeln, posten, grundCent, e);
    if ("fehler" in b) {
      fehler.push(`${z.name}: ${b.fehler}`);
      continue;
    }
    if (gesamtMenge === 0 && e.mengeZehntel === undefined) continue;
    const s = zuschlagBetrag(z, b, leistung.eingabeEinheit);
    zuschlaegeCent += s.betragCent;
    schritte.push(s);
  }

  const vorMindestCent = grundCent + zuschlaegeCent;
  const mindestGegriffen = vorMindestCent < leistung.mindestpreisCent;
  const endpreisCent = mindestGegriffen ? leistung.mindestpreisCent : vorMindestCent;
  if (mindestGegriffen) schritte.push({ text: "Mindestpreis angewendet", betragCent: leistung.mindestpreisCent });
  // Die Spalte endpreis_cent ist int4; dieselbe Grenze wie für einen von Hand gesetzten Preis
  if (endpreisCent > HOECHSTPREIS_CENT) fehler.push("Der Preis ist zu hoch (höchstens 100.000 € je Leistung)");

  const minuten = leistung.ruestzeitMinuten + Math.round(posten.reduce((s, p) => s + p.minuten, 0) / 100);
  return { schritte, grundCent, zuschlaegeCent, vorMindestCent, endpreisCent, mindestGegriffen, minuten, umfangText: umfang(regeln, posten), fehler };
}
