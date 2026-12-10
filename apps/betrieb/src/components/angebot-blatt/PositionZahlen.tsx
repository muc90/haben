/** Zahlen einer Position im Blatt: die Spalten rechts und ihre Kurzform in der Beschreibung (Handy) */
import type { ReactNode } from "react";
import { euroText } from "../../lib/rechner-anzeige.ts";

/** Spalten rechts: Menge, Einheit, Preis, Gesamt; optionale Beträge in Klammern (zählen nicht zur Summe) */
export function Zahlen(props: { menge: string; einheit: string; preisCent: number | null; gesamtCent: number | null; optional?: boolean; weg?: ReactNode }) {
  const gesamt = props.gesamtCent === null ? "" : euroText(props.gesamtCent);
  return (
    <>
      <td className="num ab-c-menge">{props.menge}</td>
      <td className="ab-c-einh">{props.einheit}</td>
      <td className="num ab-c-ep">{props.preisCent === null ? "" : euroText(props.preisCent)}</td>
      <td className="num ab-c-ges">
        {props.optional ? <span className="ab-gedaempft">({gesamt})</span> : gesamt}
        {props.weg}
      </td>
    </>
  );
}

/** Menge, Einheit und Preis in der Beschreibung, wenn das Blatt für die Spalten zu schmal ist (Handy, schmales Fenster) */
export const KurzMenge = (props: { menge: string; einheit: string; preisCent: number | null }) =>
  props.menge ? (
    <span className="ab-kurz-menge">
      {props.menge} {props.einheit}
      {props.preisCent === null ? "" : ` × ${euroText(props.preisCent)}`}
    </span>
  ) : null;
