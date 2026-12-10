import { basispunkteZuProzent, centZuEuro } from "../geld";
import { HOECHSTPREIS_CENT, malZehntel, prozentVon, type Regeln } from "../kalkulation";
import type { Bereich, Hoehen, LeistungErgebnis, Position, PositionErgebnis, Zelle, ZellenSchluessel, ZuschlagGruppe, ZuschlagRef } from "./typen";
import { artText, umfangText } from "./umfang";

const GRUPPEN: ZuschlagGruppe[] = ["verschmutzung", "erschwernis", "erstreinigung"];
const euro = (cent: number) => `${centZuEuro(cent)} €`;

/** Höhe des Bereichs in Basispunkten: Geschoss nach Ebene, Dach eigene Höhe, Außenflächen und Wintergarten 0 */
export function hoeheVon(bereich: Bereich, hoehen: Hoehen): number {
  if (bereich.art === "dach") return hoehen.dach;
  if (bereich.art === "geschoss" && bereich.ebene) return hoehen[bereich.ebene];
  return 0;
}

/** Listenpreis und Material in Cent und Minuten je 10 Einheiten der Art; null, wenn es die Art nicht (mehr) gibt oder sie ausgeblendet ist */
function artDaten(regeln: Regeln, art: string): { listeCent: number; materialCent: number; minuten: number; name: string } | null {
  const typ = regeln.typen.find((t) => t.schluessel === art);
  return typ?.aktiv ? { listeCent: typ.preisCent, materialCent: typ.materialCent, minuten: typ.minutenJe10Einheiten, name: typ.name } : null;
}

/**
 * Material einer Leistung: je Position Menge × Material der Art, kaufmännisch auf Cent, summiert. Es zählt nur die Grundmenge; Zuschläge,
 * Höhe und Mindestpreis erhöhen das Material nicht, sie sind Arbeit (§ 35a). Positionen mit unbekannter oder ausgeblendeter Art zählen
 * nicht (sie werden auch nicht gerechnet). Den Deckel auf den Festpreis setzt, wer den Festpreis kennt: `rechnenLeistung` auf den
 * Endpreis, `angebotZeilen` auf den wirksamen Preis samt Festpreis von Hand.
 */
export function materialVon(regeln: Regeln, positionen: Pick<Position, "art" | "mengeZehntel">[]): number {
  return positionen.reduce((s, p) => s + malZehntel(p.mengeZehntel, artDaten(regeln, p.art)?.materialCent ?? 0), 0);
}

/** Namen der Arten mit Material und Menge, in der Reihenfolge der Einstellungen; für „Material: <Arten>“ */
export function materialArten(regeln: Regeln, positionen: Pick<Position, "art" | "mengeZehntel">[]): string[] {
  return regeln.typen.filter((t) => t.aktiv && t.materialCent > 0 && positionen.some((p) => p.art === t.schluessel && p.mengeZehntel > 0)).map((t) => t.name);
}

/** Zuschlag der Leistung nach Gruppe und Name; Einträge der abgelösten Gruppe „hoehe“ treffen nie, da `ref.gruppe` nur die drei Gruppen kennt */
function zuschlagFinden(regeln: Regeln, ref: ZuschlagRef) {
  return regeln.zuschlaege.find((z) => z.gruppe === ref.gruppe && z.name === ref.name);
}

function hoeheZelle(p: Position, bereich: Bereich, hoehen: Hoehen, grundCent: number, schritte: PositionErgebnis["schritte"]): Zelle {
  const bereichsHoehe = hoeheVon(bereich, hoehen);
  const bereichAus = p.aus.includes("hoehe");
  if (bereichsHoehe > 0 && !bereichAus) {
    const betragCent = prozentVon(grundCent, bereichsHoehe);
    schritte.push({ text: `Höhe ${bereich.name}: +${basispunkteZuProzent(bereichsHoehe)} %`, betragCent });
    if (p.hoeheHand) schritte.push({ text: `Höhe von Hand – schon über ${bereich.name} enthalten`, betragCent: 0 });
    return { zustand: "bereich", prozent: bereichsHoehe, betragCent };
  }
  if (p.hoeheHand) {
    const betragCent = prozentVon(grundCent, hoehen.hand);
    schritte.push({ text: `Höhe von Hand: +${basispunkteZuProzent(hoehen.hand)} %`, betragCent });
    return { zustand: "eigen", prozent: hoehen.hand, betragCent };
  }
  if (bereichsHoehe > 0) return { zustand: "aus", prozent: bereichsHoehe, betragCent: 0 };
  return { zustand: "leer", betragCent: 0 };
}

function gruppenZelle(regeln: Regeln, p: Position, bereich: Bereich, gruppe: ZuschlagGruppe, grundCent: number, schritte: PositionErgebnis["schritte"]): Zelle {
  const eigen = p.zuschlaege.find((z) => z.gruppe === gruppe);
  const vomBereich = bereich.zuschlaege.find((z) => z.gruppe === gruppe);
  const ref = eigen ?? (p.aus.includes(gruppe) ? undefined : vomBereich);
  if (!ref) {
    const z = vomBereich && zuschlagFinden(regeln, vomBereich);
    return z?.art === "prozent" ? { zustand: "aus", prozent: z.wert, betragCent: 0 } : { zustand: vomBereich ? "aus" : "leer", betragCent: 0 };
  }
  const zustand = eigen ? "eigen" : "bereich";
  const z = zuschlagFinden(regeln, ref);
  if (!z) return { zustand: "nicht_moeglich", betragCent: 0 };
  if (z.art === "prozent") {
    const betragCent = prozentVon(grundCent, z.wert);
    schritte.push({ text: `${z.name}: +${basispunkteZuProzent(z.wert)} %`, betragCent });
    return { zustand, prozent: z.wert, betragCent };
  }
  if (z.art === "cent_je_einheit") {
    const betragCent = malZehntel(p.mengeZehntel, z.wert);
    schritte.push({ text: `${z.name}: ${euro(z.wert)} je Einheit`, betragCent });
    return { zustand, betragCent };
  }
  schritte.push({ text: `${z.name}: einmalig`, betragCent: z.wert });
  return { zustand, betragCent: z.wert };
}

/** Eine Position rechnen; Fehlertext statt Ergebnis, wenn sie sich nicht rechnen lässt */
function rechnenPosition(
  regeln: Regeln,
  bereich: Bereich | undefined,
  p: Position,
  hoehen: Hoehen,
): { ergebnis: PositionErgebnis; minuten: number } | { fehler: string } {
  const daten = artDaten(regeln, p.art);
  if (!daten) return { fehler: `Die Art „${p.art}“ gibt es nicht mehr, die Position wurde nicht gerechnet` };
  if (!bereich) return { fehler: `${daten.name}: Der Bereich fehlt, die Position wurde nicht gerechnet` };
  if (!Number.isInteger(p.mengeZehntel) || p.mengeZehntel < 0) return { fehler: `${daten.name}: Die Menge ist ungültig (ganze Zahl in Zehnteln ab 0)` };
  const einzelCent = p.handPreisCent ?? daten.listeCent;
  const grundCent = malZehntel(p.mengeZehntel, einzelCent);
  const schritte: PositionErgebnis["schritte"] = [
    { text: `${artText(regeln, p.art, p.mengeZehntel) ?? daten.name} à ${euro(einzelCent)}`, betragCent: grundCent },
  ];
  const zellen = { hoehe: hoeheZelle(p, bereich, hoehen, grundCent, schritte) } as Record<ZellenSchluessel, Zelle>;
  for (const gruppe of GRUPPEN) zellen[gruppe] = gruppenZelle(regeln, p, bereich, gruppe, grundCent, schritte);
  const betragCent = grundCent + Object.values(zellen).reduce((s, z) => s + z.betragCent, 0);
  if (betragCent > HOECHSTPREIS_CENT) return { fehler: `${daten.name}: Der Preis ist zu hoch (höchstens 100.000 € je Leistung)` };
  return { ergebnis: { positionId: p.id, grundCent, betragCent, schritte, zellen }, minuten: p.mengeZehntel * daten.minuten };
}

/** Festpreis einer Leistung aus allen ihren Positionen über alle Bereiche: Summe, mindestens der Mindestpreis */
export function rechnenLeistung(regeln: Regeln, bereiche: Bereich[], positionen: Position[], hoehen: Hoehen): LeistungErgebnis {
  const { leistung } = regeln;
  const eigene = positionen.filter((p) => p.leistung === leistung.schluessel);
  const fehler: string[] = [];
  const ergebnisse: PositionErgebnis[] = [];
  let minutenRoh = 0;
  for (const p of eigene) {
    const r = rechnenPosition(
      regeln,
      bereiche.find((b) => b.id === p.bereichId),
      p,
      hoehen,
    );
    if ("fehler" in r) {
      fehler.push(r.fehler);
      continue;
    }
    ergebnisse.push(r.ergebnis);
    minutenRoh += r.minuten;
  }
  const summeCent = ergebnisse.reduce((s, e) => s + e.betragCent, 0);
  // Ohne Position (oder nur mit Menge 0) entsteht weder Mindestpreis noch Rüstzeit
  const belegt = eigene.some((p) => p.mengeZehntel > 0 && ergebnisse.some((e) => e.positionId === p.id));
  const mindestGegriffen = belegt && summeCent < leistung.mindestpreisCent;
  const endpreisCent = mindestGegriffen ? leistung.mindestpreisCent : summeCent;
  if (endpreisCent > HOECHSTPREIS_CENT) fehler.push("Der Preis ist zu hoch (höchstens 100.000 € je Leistung)");
  const gerechnet = eigene.filter((p) => ergebnisse.some((e) => e.positionId === p.id));
  return {
    leistung: leistung.schluessel,
    summeCent,
    endpreisCent,
    materialCent: Math.min(materialVon(regeln, gerechnet), endpreisCent),
    mindestGegriffen,
    minuten: belegt ? leistung.ruestzeitMinuten + Math.round(minutenRoh / 100) : 0,
    umfangText: umfangText(bereiche, gerechnet, regeln),
    positionen: ergebnisse,
    fehler,
  };
}
