import type { LeistungMitArtikel } from "../../server/einstellungen/leistungen.ts";
import { Auswahl } from "../Auswahl.tsx";
import { EinfacherVerweis, type VerweisKomponente } from "../verweis.tsx";
import { leistungsBaum } from "./stammdaten.ts";

const artenZahl = (n: number) => `${n} ${n === 1 ? "Art" : "Arten"}`;

/**
 * Liste der Leistungen links wie die Ordner bei Plancraft: oben „Alle Leistungen“, dann jede Leistung mit der Zahl ihrer Arten,
 * Unterleistungen eingerückt unter ihrer Hauptleistung, ausgeblendete grau; unten „+ Leistung“. Am Handy steht statt der Liste eine
 * Auswahl (CSS zeigt eine der beiden).
 */
export function LeistungenListe(props: {
  leistungen: LeistungMitArtikel[];
  aktiv: string | undefined;
  onNeu: () => void;
  onWahl: (schluessel: string | undefined) => void;
  verweis?: VerweisKomponente;
}) {
  const Verweis = props.verweis ?? EinfacherVerweis;
  const baum = leistungsBaum(props.leistungen);
  const alleArten = props.leistungen.reduce((n, l) => n + l.typen.length, 0);
  return (
    <>
      <nav className="sd-liste" aria-label="Leistungen">
        <ul>
          <li>
            <Verweis to="/stammdaten" aria-current={props.aktiv === undefined ? "page" : undefined}>
              <span className="sd-liste-name">Alle Leistungen</span>
              <span className="sd-zahl">{artenZahl(alleArten)}</span>
            </Verweis>
          </li>
          {baum.map(({ leistung: l, unter }) => (
            <li key={l.id} className={unter ? "sd-unter" : undefined}>
              <Verweis
                to={`/stammdaten?leistung=${l.schluessel}`}
                className={l.aktiv ? undefined : "sd-aus"}
                aria-current={props.aktiv === l.schluessel ? "page" : undefined}
              >
                <span className="sd-liste-name">
                  {l.name}
                  {l.aktiv ? null : <span className="visually-hidden">, ausgeblendet</span>}
                </span>
                <span className="sd-zahl">{artenZahl(l.typen.length)}</span>
              </Verweis>
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-ghost sd-neu" onClick={props.onNeu}>
          + Leistung
        </button>
      </nav>
      <div className="sd-wahl">
        <Auswahl
          label="Leistung"
          value={props.aktiv ?? ""}
          onChange={(wert) => props.onWahl(wert === "" ? undefined : wert)}
          optionen={[
            ["", "Alle Leistungen"],
            ...baum.map(({ leistung: l, unter }) => [l.schluessel, `${unter ? "– " : ""}${l.name}${l.aktiv ? "" : " (ausgeblendet)"}`] as const),
          ]}
        />
        <button type="button" className="btn" onClick={props.onNeu}>
          + Leistung
        </button>
      </div>
    </>
  );
}
