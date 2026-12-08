import { centZuEuro } from "../../lib/geld.ts";
import type { LeistungMitArtikel } from "../../server/einstellungen/leistungen.ts";

export type TabellenLeistung = Pick<
  LeistungMitArtikel,
  "id" | "schluessel" | "name" | "aktiv" | "artikel" | "habenArtikelId" | "mindestpreisCent" | "minutenJe10Einheiten" | "erinnerungMonate"
>;

function artikelName(l: TabellenLeistung): string {
  if (l.artikel === "nicht_erreichbar") return "Nicht abrufbar";
  if (l.artikel) return `${l.artikel.description} (${l.artikel.number})`;
  return l.habenArtikelId ? "Fehlt in Haben" : "–";
}

/** „4,50 €/m²“, „–“ ohne Artikel, sonst der Grund, warum der Preis fehlt */
export function grundpreisText(l: TabellenLeistung, grund?: string): string {
  if (l.artikel === "nicht_erreichbar") return grund ?? "Haben nicht erreichbar";
  if (l.artikel) return `${centZuEuro(l.artikel.unitPrice)} €/${l.artikel.unit}`;
  return "–";
}

/** Leistungen als Tabelle; unter 900 px stehen die Zeilen gestapelt (Name oben, Angaben darunter, CSS `.tabelle`) */
export function LeistungenTabelle(props: { leistungen: TabellenLeistung[]; grund?: string }) {
  return (
    <table className="tabelle">
      <thead>
        <tr>
          <th scope="col">Leistung</th>
          <th scope="col">Artikel in Haben</th>
          <th scope="col" className="num">
            Grundpreis
          </th>
          <th scope="col" className="num">
            Mindestpreis
          </th>
          <th scope="col" className="num">
            Zeit je 10 Einheiten
          </th>
          <th scope="col" className="num">
            Erinnerung
          </th>
          <th scope="col">
            <span className="visually-hidden">Bearbeiten</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {props.leistungen.map((l) => (
          <tr key={l.id}>
            <th scope="row" className="tabelle-name">
              <a href={`/einstellungen/leistungen/${l.schluessel}`}>{l.name}</a>
              {l.aktiv ? "" : " (aus)"}
            </th>
            <td data-label="Artikel in Haben">{artikelName(l)}</td>
            <td data-label="Grundpreis" className="num">
              {grundpreisText(l, props.grund)}
            </td>
            <td data-label="Mindestpreis" className="num">
              {centZuEuro(l.mindestpreisCent)} €
            </td>
            <td data-label="Zeit je 10 Einheiten" className="num">
              {l.minutenJe10Einheiten} Min.
            </td>
            <td data-label="Erinnerung" className="num">
              {l.erinnerungMonate === null ? "–" : `${l.erinnerungMonate} Monate`}
            </td>
            <td className="tabelle-ende">
              <a href={`/einstellungen/leistungen/${l.schluessel}`} aria-label={`${l.name} bearbeiten`}>
                Bearbeiten ›
              </a>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
