import { useRef, useState } from "react";
import { centZuEuro, euroZuCent } from "../../lib/geld.ts";
import { euroText } from "../../lib/rechner-anzeige.ts";
import type { AngebotStand } from "../../server/angebote/stand.ts";
import type { RechnerAktionen } from "../rechner/aktionen.ts";

type Kalk = AngebotStand["kalkulationen"][number];

/** Festpreis einer Leistung: Klick öffnet das Feld „von Hand“, Enter oder Verlassen übernimmt, Esc bricht ab */
export function Festpreis(props: { k: Kalk; name: string; cent: number; a: RechnerAktionen }) {
  const { k } = props;
  const [feld, setFeld] = useState<string | null>(null);
  const offen = useRef(false);
  const schliessen = (uebernehmen: boolean, text: string) => {
    if (!offen.current) return;
    offen.current = false;
    setFeld(null);
    const cent = euroZuCent(text);
    if (uebernehmen && cent !== null && cent !== props.cent) props.a.festpreis(k.leistungId, props.name, cent === k.endpreisCent ? null : cent);
    else requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-k="fp-${k.leistungId}"]`)?.focus());
  };
  if (feld !== null) {
    return (
      <input
        className="rk-ep-feld rk-fp-feld"
        inputMode="decimal"
        autoFocus
        value={feld}
        aria-label={`Festpreis von Hand für ${props.name}, gerechnet ${euroText(k.endpreisCent)}`}
        onChange={(e) => setFeld(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={(e) => schliessen(true, e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== "Escape") return;
          e.preventDefault();
          schliessen(e.key === "Enter", e.currentTarget.value);
        }}
      />
    );
  }
  const hand = k.ueberschriebenCent !== null;
  return (
    <button
      type="button"
      className={hand ? "rk-ep rk-fp hand" : "rk-ep rk-fp"}
      data-k={`fp-${k.leistungId}`}
      title="Klick: Festpreis von Hand"
      aria-label={`Festpreis ${euroText(props.cent)}${hand ? " von Hand" : ""} für ${props.name}, von Hand ändern`}
      onClick={() => {
        offen.current = true;
        setFeld(centZuEuro(props.cent));
      }}
    >
      {euroText(props.cent)}
    </button>
  );
}

/** Unter einer Leistung: Mindestpreis, Festpreis von Hand (veraltet, wenn die Rechnung seitdem etwas anderes ergibt) */
export function LeistungHinweise(props: { k: Kalk; name: string; nurLesen: boolean; a: RechnerAktionen }) {
  const { k } = props;
  const hand = k.ueberschriebenCent !== null;
  return (
    <>
      {!hand && k.ergebnis.mindestGegriffen ? (
        <p className="rk-blatt-info">
          Mindestpreis {euroText(k.endpreisCent)} angewendet, gerechnet {euroText(k.ergebnis.vorMindestCent)}
        </p>
      ) : null}
      {hand ? (
        <div className="rk-blatt-info rk-blatt-hand">
          <span id={`fp-hinweis-${k.leistungId}`}>
            {k.ueberschriebenVeraltet && k.ueberschriebenVonCent !== null
              ? `Von Hand gesetzt, als die Rechnung ${euroText(k.ueberschriebenVonCent)} ergab; jetzt ${euroText(k.endpreisCent)}`
              : `Von Hand: ${euroText(k.ueberschriebenCent ?? 0)} statt ${euroText(k.endpreisCent)}`}
          </span>
          {props.nurLesen ? null : (
            <button
              type="button"
              className="btn btn-sm"
              aria-describedby={`fp-hinweis-${k.leistungId}`}
              onClick={() => props.a.festpreis(k.leistungId, props.name, null)}
            >
              Rechenergebnis übernehmen
            </button>
          )}
        </div>
      ) : null}
    </>
  );
}
