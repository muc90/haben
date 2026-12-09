import { einheitText, mengeText } from "../../lib/anfrage-seite.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";

/**
 * „Angaben des Kunden“ als kompaktes Raster: je Leistung eine Zeile Überschrift, darunter Typ links und Menge rechts (nur ausgefüllte
 * Mengen), am Ende „Zugang und Hinweise“. Stück stehen ohne Einheit, m² und m mit.
 */
export function Angaben({ angaben, hinweise }: Pick<AnfrageDetail, "angaben" | "hinweise">) {
  return (
    <section className="anfrage-teil anfrage-angaben" aria-labelledby="angaben-titel">
      <h2 id="angaben-titel">Angaben des Kunden</h2>
      {angaben.length === 0 && !hinweise ? <p className="muted">Noch keine Angaben.</p> : null}
      {angaben.map((gruppe) => (
        <div key={gruppe.schritt} className="angaben-gruppe">
          {angaben.length > 1 ? <h3 id={`angaben-${gruppe.schritt}`}>{gruppe.titel}</h3> : null}
          <ul className="angaben-raster" aria-labelledby={angaben.length > 1 ? `angaben-${gruppe.schritt}` : "angaben-titel"}>
            {gruppe.zeilen.map((z) => (
              <li key={z.schluessel}>
                <span>{z.name}</span>
                <span className="num">{z.einheit === "stueck" ? mengeText(z.menge) : `${mengeText(z.menge)} ${einheitText(z.einheit)}`}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {hinweise ? (
        <div className="angaben-gruppe">
          <h3>Zugang und Hinweise</h3>
          <p className="vorformatiert">{hinweise}</p>
        </div>
      ) : null}
    </section>
  );
}
