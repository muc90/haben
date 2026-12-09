import { einheitText, mengeText } from "../../lib/anfrage-seite.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";

/**
 * „Angaben des Kunden“: je Leistung eine Tabelle Typ, Menge, Einheit (nur ausgefüllte Mengen), darunter „Zugang und Hinweise“.
 * Die Tabelle hat drei kurze Spalten und bleibt auch am Handy eine Tabelle.
 */
export function Angaben({ angaben, hinweise }: Pick<AnfrageDetail, "angaben" | "hinweise">) {
  return (
    <section className="card anfrage-angaben" aria-labelledby="angaben-titel">
      <h2 id="angaben-titel">Angaben des Kunden</h2>
      {angaben.length === 0 && !hinweise ? <p className="muted">Noch keine Angaben.</p> : null}
      {angaben.map((gruppe) => (
        <div key={gruppe.schritt} className="angaben-gruppe">
          <h3 id={`angaben-${gruppe.schritt}`}>{gruppe.titel}</h3>
          <table className="mengen" aria-labelledby={`angaben-${gruppe.schritt}`}>
            <thead>
              <tr>
                <th scope="col">Typ</th>
                <th scope="col" className="num">
                  Menge
                </th>
                <th scope="col">Einheit</th>
              </tr>
            </thead>
            <tbody>
              {gruppe.zeilen.map((z) => (
                <tr key={z.schluessel}>
                  <td>{z.name}</td>
                  <td className="num">{mengeText(z.menge)}</td>
                  <td>{einheitText(z.einheit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
