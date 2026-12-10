/**
 * Zeilen im Blatt, die zu einer Leistung gehören, aber kein eigener Eintrag sind (kein Griff, kein ×): die Materialzeile, Kopf und
 * Zwischensumme einer Gruppe (Hauptleistung mit Unterleistungen), so wie Haben sie druckt: „2. Steinreinigung“ über den Zeilen 2.1, 2.2 …,
 * danach „Zwischensumme“ mit dem Betrag der Gruppe. Dieselben Zellen wie eine Position, damit die Spalten auch schmal (ohne Menge,
 * Einheit, Preis) stimmen.
 */
import { mengeText } from "../../lib/angebot-blatt.ts";
import type { VorschauZeile } from "../../lib/rechner/vorschau.ts";
import { KurzMenge, Zahlen } from "./PositionZahlen.tsx";

/** Nummer im Blatt: oben „3.“, in einer Gruppe „2.1“ wie in Haben; ohne Nummer leer */
export const nummerText = (nr: string | undefined) => (!nr ? "" : nr.includes(".") ? nr : `${nr}.`);

/**
 * Materialzeile direkt unter ihrer Leistung, wie sie an Haben geht: „Material: <Arten>“ mit eigenem Betrag (ohne § 35a); die Leistung
 * darüber zeigt nur die Arbeit. Sie gehört zur Leistung: ein Klick öffnet deren Rechner, kein Griff und kein × (sie folgt der Leistung).
 */
export function MaterialZeile(props: { z: VorschauZeile; nr: string; klickbar: boolean; offen: boolean; onOeffnen: () => void }) {
  const { z, klickbar } = props;
  const menge = mengeText(z.quantity);
  const klassen = ["ab-pos", "ab-pos-material", klickbar ? "zu-oeffnen" : "", props.offen ? "in-arbeit" : ""].filter(Boolean).join(" ");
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

export const Zwischensumme = ({ cent }: { cent: number }) => (
  <tr className="ab-gruppe-summe">
    <td className="ab-pos-nr" />
    <td className="ab-pos-beschr">Zwischensumme</td>
    <Zahlen menge="" einheit="" preisCent={null} gesamtCent={cent} />
  </tr>
);
