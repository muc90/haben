import type { ReactNode } from "react";
import { EinfacherVerweis, type VerweisKomponente } from "../verweis.tsx";

export const BEREICHE = [
  { id: "verbindung", name: "Verbindung", text: "Haben-Verbindung, Status", titel: "Verbindung zu Haben" },
  { id: "leistungen", name: "Leistungen", text: "Jetzt in den Stammdaten", titel: "Leistungen" },
  { id: "hoehe", name: "Höhe", text: "Aufschlag je Ebene", titel: "Höhe" },
  { id: "planung", name: "Planung", text: "Blöcke, Pausen, Puffer", titel: "Planung" },
  { id: "anfahrt", name: "Anfahrt", text: "Startort, Kilometer, Pauschale", titel: "Anfahrt" },
  { id: "rechtstexte", name: "Rechtstexte", text: "AGB, Widerruf, Datenschutz", titel: "Rechtstexte" },
  { id: "konto", name: "Konto", text: "E-Mail, Passkeys", titel: "Konto" },
] as const;
export type BereichId = (typeof BEREICHE)[number]["id"];
/** Ohne `?bereich` zeigt der Desktop die Höhe: „Leistungen“ verweist nur noch auf die Stammdaten */
export const STANDARD_BEREICH: BereichId = "hoehe";

/** Aus dem Suchparameter `?bereich=…`; Unbekanntes gilt als nicht gesetzt */
export function bereichAus(wert: unknown): BereichId | undefined {
  return BEREICHE.find((b) => b.id === wert)?.id;
}

/**
 * Einstellungen nach DESIGN.md: Am Desktop (ab 900 px) stehen die Bereiche links neben dem Inhalt; darunter ist die Liste eine eigene Seite
 * (ohne `?bereich`) und ein Bereich öffnet mit „‹ Einstellungen“ als Zurück. Beides regelt die CSS über `data-ansicht`.
 */
export function Bereiche(props: { bereich: BereichId | undefined; children?: ReactNode; verweis?: VerweisKomponente }) {
  const Verweis = props.verweis ?? EinfacherVerweis;
  const aktiv = props.bereich ?? STANDARD_BEREICH;
  const titel = BEREICHE.find((b) => b.id === aktiv)?.titel;
  return (
    <div className="einst" data-ansicht={props.bereich ? "bereich" : "liste"}>
      <nav aria-label="Bereiche der Einstellungen" className="einst-liste">
        <ul>
          {BEREICHE.map((b) => (
            <li key={b.id}>
              <Verweis to={`/einstellungen?bereich=${b.id}`} aria-current={b.id === aktiv ? "page" : undefined}>
                <span className="einst-name">{b.name}</span>
                <span className="einst-text">{b.text}</span>
              </Verweis>
            </li>
          ))}
        </ul>
      </nav>
      <section className="einst-inhalt" aria-labelledby="bereich-titel">
        <Verweis to="/einstellungen" className="einst-zurueck">
          ‹ Einstellungen
        </Verweis>
        <h2 id="bereich-titel">{titel}</h2>
        {props.children}
      </section>
    </div>
  );
}
