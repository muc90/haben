import { centZuEuro } from "../../lib/geld.ts";
import type { ArtMitNutzung, LeistungMitArtikel } from "../../server/einstellungen/leistungen.ts";
import { EinfacherVerweis, type VerweisKomponente } from "../verweis.tsx";
import { ZeilenMenue } from "../ZeilenMenue.tsx";
import { einheitText } from "./stammdaten.ts";

export type ArtenGruppe = { leistung: LeistungMitArtikel; arten: ArtMitNutzung[] };

const euro = (cent: number) => `${centZuEuro(cent)} €`;

/** Adresse des Drawers einer Art: die Leistung bleibt gewählt (in „Alle Leistungen“ keine) */
export function artAdresse(art: Pick<ArtMitNutzung, "id">, leistungSchluessel: string | undefined): string {
  return leistungSchluessel ? `/stammdaten?leistung=${leistungSchluessel}&art=${art.id}` : `/stammdaten?art=${art.id}`;
}

function ArtZeile(props: {
  art: ArtMitNutzung;
  erste: boolean;
  letzte: boolean;
  adresse: string;
  Verweis: VerweisKomponente;
  onOeffnen: () => void;
  onVerschieben: (richtung: -1 | 1) => void;
}) {
  const { art: a, Verweis } = props;
  return (
    <tr className={a.aktiv ? "sd-zeile" : "sd-zeile sd-aus"}>
      <th scope="row" className="tabelle-name">
        <Verweis
          to={props.adresse}
          className="sd-zeile-link"
          onClick={(e) => {
            // Mit Strg, ⌘ oder Umschalt öffnet der Link wie gewohnt; sonst öffnet die Seite den Drawer (ein Schritt im Verlauf)
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
            e.preventDefault();
            props.onOeffnen();
          }}
        >
          {a.name}
        </Verweis>
        {a.aktiv ? null : <small className="muted"> ausgeblendet</small>}
      </th>
      <td data-label="Einheit">{einheitText(a.einheit)}</td>
      <td data-label="Preis" className="num">
        {euro(a.preisCent)}
      </td>
      <td data-label="Material" className="num">
        {euro(a.materialCent)}
      </td>
      <td data-label="Arbeit" className="num">
        {euro(a.preisCent - a.materialCent)}
      </td>
      <td data-label="Minuten je 10" className="num">
        {a.minutenJe10Einheiten} Min.
      </td>
      <td className="tabelle-ende sd-menue">
        <ZeilenMenue
          label={`Aktionen für ${a.name}`}
          punkte={[
            { text: "Bearbeiten", onWahl: props.onOeffnen },
            { text: "Nach oben", onWahl: () => props.onVerschieben(-1), gesperrt: props.erste },
            { text: "Nach unten", onWahl: () => props.onVerschieben(1), gesperrt: props.letzte },
          ]}
        />
      </td>
    </tr>
  );
}

/**
 * Arten als Tabelle: Name, Einheit, Preis, Material, Arbeit (Preis − Material), Minuten je 10. Ein Klick auf die Zeile öffnet den
 * Drawer (der Name ist der Link, er deckt die Zeile ab). In „Alle Leistungen“ steht über den Arten jeder Leistung ihr Name.
 */
export function ArtenTabelle(props: {
  gruppen: ArtenGruppe[];
  mitUeberschrift: boolean;
  /** Schlüssel der gewählten Leistung für die Adresse; in „Alle Leistungen“ undefined */
  leistungSchluessel: string | undefined;
  onOeffnen: (art: ArtMitNutzung) => void;
  onVerschieben: (art: ArtMitNutzung, richtung: -1 | 1) => void;
  verweis?: VerweisKomponente;
}) {
  const Verweis = props.verweis ?? EinfacherVerweis;
  if (props.gruppen.every((g) => g.arten.length === 0)) return <p className="muted sd-leer">Keine Art gefunden.</p>;
  return (
    <table className="tabelle sd-arten">
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th scope="col">Einheit</th>
          <th scope="col" className="num">
            Preis
          </th>
          <th scope="col" className="num">
            Material
          </th>
          <th scope="col" className="num">
            Arbeit
          </th>
          <th scope="col" className="num">
            Minuten je 10
          </th>
          <th scope="col">
            <span className="visually-hidden">Aktionen</span>
          </th>
        </tr>
      </thead>
      {props.gruppen
        .filter((g) => g.arten.length > 0)
        .map(({ leistung, arten }) => (
          <tbody key={leistung.id}>
            {props.mitUeberschrift ? (
              <tr className="sd-gruppe">
                <th scope="rowgroup" colSpan={7}>
                  {leistung.name}
                </th>
              </tr>
            ) : null}
            {arten.map((art) => (
              <ArtZeile
                key={art.id}
                art={art}
                erste={leistung.typen[0]?.id === art.id}
                letzte={leistung.typen.at(-1)?.id === art.id}
                adresse={artAdresse(art, props.leistungSchluessel)}
                Verweis={Verweis}
                onOeffnen={() => props.onOeffnen(art)}
                onVerschieben={(richtung) => props.onVerschieben(art, richtung)}
              />
            ))}
          </tbody>
        ))}
    </table>
  );
}
