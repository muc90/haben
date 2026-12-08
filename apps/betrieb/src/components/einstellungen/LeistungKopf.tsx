import { EinfacherVerweis, type VerweisKomponente } from "../verweis.tsx";

/**
 * Kopf der Leistungsseite (DESIGN.md, Seitenkopf): Zurück, Titel mit Status, Hauptaktion „Speichern“ rechts.
 * Der Knopf gehört über `form` zum Formular der Grundangaben, das weiter unten steht.
 */
export function LeistungKopf(props: { name: string; aktiv: boolean; formId: string; busy?: boolean; verweis?: VerweisKomponente }) {
  const Verweis = props.verweis ?? EinfacherVerweis;
  return (
    <header className="page-head">
      <div className="kopf-titel">
        <Verweis to="/einstellungen?bereich=leistungen" className="zurueck">
          ‹ Einstellungen
        </Verweis>
        <div className="title-with-status">
          <h1>{props.name}</h1>
          <span className={props.aktiv ? "status status-ok" : "status"}>
            <span className="status-label">{props.aktiv ? "aktiv" : "ausgeschaltet"}</span>
          </span>
        </div>
      </div>
      <div className="actions">
        <button type="submit" form={props.formId} className="btn btn-primary" disabled={props.busy}>
          Speichern
        </button>
      </div>
    </header>
  );
}
