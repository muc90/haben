/**
 * Zeilen im Blatt, die zu einer Leistung gehören, aber kein eigener Eintrag sind (kein Griff, kein ×): die Materialzeile, Kopf und
 * Zwischensumme einer Gruppe (Hauptleistung mit Unterleistungen), so wie Haben sie druckt: „2. Steinreinigung“ über den Zeilen 2.1, 2.2 …,
 * danach „Zwischensumme“ mit dem Betrag der Gruppe. Dieselben Zellen wie eine Position, damit die Spalten auch schmal (ohne Menge,
 * Einheit, Preis) stimmen.
 */
import { mengeText } from "../../lib/angebot-blatt.ts";
import { gruppenEnden, hauptJeKalkulation } from "../../lib/angebot-gruppen.ts";
import type { Vorschau, VorschauZeile } from "../../lib/rechner/vorschau.ts";
import type { AngebotStand } from "../../server/angebote/stand.ts";
import { KurzMenge, Zahlen } from "./PositionZahlen.tsx";

/** Nummer im Blatt: oben „3.“, in einer Gruppe „2.1“ wie in Haben; ohne Nummer leer */
export const nummerText = (nr: string | undefined) => (!nr ? "" : nr.includes(".") ? nr : `${nr}.`);

/** Unterposition einer Gruppe („2.1“): normal statt fett, nur der Gruppenkopf ist fett */
export const istUnterNr = (nr: string | undefined) => !!nr && /\.\d/.test(nr);

/**
 * Materialzeile direkt unter ihrer Leistung, wie sie an Haben geht: „Material: <Arten>“ mit eigenem Betrag (ohne § 35a); die Leistung
 * darüber zeigt nur die Arbeit. Sie gehört zur Leistung: ein Klick öffnet deren Rechner, kein Griff und kein × (sie folgt der Leistung).
 */
export function MaterialZeile(props: { z: VorschauZeile; nr: string; klickbar: boolean; offen: boolean; onOeffnen: () => void }) {
  const { z, klickbar } = props;
  const menge = mengeText(z.quantity);
  const klassen = ["ab-pos", "ab-pos-material", istUnterNr(props.nr) ? "ab-pos-unter" : "", klickbar ? "zu-oeffnen" : "", props.offen ? "in-arbeit" : ""]
    .filter(Boolean)
    .join(" ");
  return (
    <tr className={klassen} onClick={klickbar ? props.onOeffnen : undefined} title={klickbar ? "Klicken zum Bearbeiten" : undefined}>
      <td className="ab-pos-nr">{props.nr}</td>
      <td className="ab-pos-beschr">
        <div className="ab-pos-titel">{z.description}</div>
        <KurzMenge menge={menge} einheit={z.unit} preisCent={z.unitPrice} />
      </td>
      <Zahlen menge={menge} einheit={z.unit} preisCent={z.unitPrice} gesamtCent={z.betragCent} />
    </tr>
  );
}

/** Nummer der Gruppe aus der Nummer ihrer ersten Zeile: „2“ aus „2.1“ */
const gruppenNummer = (nr: string) => nr.split(".")[0];

export const GruppenKopf = ({ titel, nr }: { titel: string; nr: string }) => (
  <tr className="ab-gruppe-kopf">
    <td className="ab-pos-nr">{`${gruppenNummer(nr)}.`}</td>
    <td className="ab-pos-beschr">
      <div className="ab-pos-titel">{titel}</div>
    </td>
    <Zahlen menge="" einheit="" preisCent={null} gesamtCent={null} />
  </tr>
);

/**
 * Summe einer Gruppe: „Summe Steinreinigung“ statt „Zwischensumme“, damit klar ist, dass sie nur für die Gruppe gilt; das Wort steht
 * direkt links vor dem Betrag (Wunsch des Inhabers), auch auf schmalem Blatt
 */
export const summeText = (titel: string | undefined) => (titel ? `Summe ${titel}` : "Zwischensumme");
export const Zwischensumme = ({ cent, titel }: { cent: number; titel?: string }) => (
  <tr className="ab-gruppe-summe">
    <td className="ab-pos-nr" />
    <td className="ab-pos-beschr" />
    <Zahlen menge="" einheit="" preisCent={null} gesamtCent={cent} weg={<span className="ab-zs-wort">{summeText(titel)}</span>} />
  </tr>
);

/**
 * Zwischensumme je Gruppe an der Kalkulation, hinter der sie im Blatt steht: dem letzten gezeigten Mitglied der Gruppe in
 * `stand.eintraege` (nach dessen Materialzeile und Rechner). Beim Bearbeiten ist das auch eine leere Unterleistung, die nicht an Haben geht;
 * der Betrag kommt von der Zeile mit `subtotalAfter` aus der Vorschau.
 */
export function zwischensummeJeKalkulation(
  stand: Pick<AngebotStand, "eintraege" | "kalkulationen">,
  v: Vorschau,
  bearbeiten: boolean,
): Map<string, { cent: number; titel?: string }> {
  const gezeigt = stand.eintraege.flatMap((e) => {
    if (e.art !== "leistung") return [];
    const k = stand.kalkulationen.find((x) => x.id === e.kalkulationId);
    // Wie in der Tabelle: ohne Zeile an Haben (leer) nur beim Bearbeiten
    const anHaben = (x: AngebotStand["kalkulationen"][number]) => v.zeilen.some((z) => z.quelle === "leistung" && z.leistungId === x.leistungId);
    return k && (bearbeiten || anHaben(k)) ? [k] : [];
  });
  const haupt = hauptJeKalkulation(gezeigt);
  const summen = new Map<string, { cent: number; titel?: string }>();
  for (const [letzte, kopf] of gruppenEnden(
    gezeigt.map((k) => k.id),
    haupt,
  )) {
    const mitglieder = new Set(gezeigt.filter((k) => k.id === kopf || haupt.get(k.id) === kopf).map((k) => k.leistungId));
    const cent = v.zeilen.find((z) => z.leistungId !== undefined && mitglieder.has(z.leistungId) && z.zwischensummeCent !== undefined)?.zwischensummeCent;
    const titel = v.zeilen.find((z) => z.leistungId !== undefined && mitglieder.has(z.leistungId) && z.heading)?.heading;
    if (cent !== undefined) summen.set(letzte, { cent, titel });
  }
  return summen;
}
