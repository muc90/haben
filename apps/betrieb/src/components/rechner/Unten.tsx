import type { ReactNode } from "react";
import { dauerText } from "../../lib/angebot-summe.ts";
import { euroText } from "../../lib/rechner-anzeige.ts";
import { Field } from "../Field.tsx";
import { MitEinheit } from "../einstellungen/felder.tsx";
import type { SpeicherStatus } from "./use-rechner-stand.ts";

/** „wird gespeichert …“, „✓ gespeichert“ oder der Fehler, wie in Phase 4 */
export function SpeicherHinweis({ status }: { status?: SpeicherStatus }) {
  if (!status) return null;
  const fehler = status.art === "fehler";
  return (
    <span className={fehler ? "rechner-status rechner-status-fehler" : "rechner-status"} aria-hidden={!fehler}>
      {fehler ? status.meldung : status.art === "speichert" ? "wird gespeichert …" : "✓ gespeichert"}
    </span>
  );
}

/**
 * Anfahrt (km ab Hausham) unter dem Rechner. Vorläufig als eigene Karte; in der Angebotsvorschau (Task 7) steht das Feld über dem Blatt.
 */
export function AnfahrtKarte(props: {
  text: string;
  betrag: { betragCent: number; text: string } | null;
  ungueltig: boolean;
  status?: SpeicherStatus;
  nurLesen: boolean;
  onText: (t: string) => void;
}) {
  return (
    <section className="card rk-anfahrt" aria-labelledby="rk-anfahrt-titel">
      <header className="rechner-kopf">
        <h2 id="rk-anfahrt-titel">Anfahrt</h2>
        <SpeicherHinweis status={props.status} />
      </header>
      <div className="rk-anfahrt-zeile">
        {props.nurLesen ? null : (
          <Field label="Entfernung ab Hausham in km" error={props.ungueltig ? "Bitte eine ganze Zahl von 0 bis 2000 eingeben" : undefined}>
            {(control) => (
              <MitEinheit einheit="km">
                <input {...control} inputMode="numeric" autoComplete="off" value={props.text} onChange={(e) => props.onText(e.target.value)} />
              </MitEinheit>
            )}
          </Field>
        )}
        {props.betrag ? (
          <p className="rk-anfahrt-ergebnis">
            <span className="muted">{props.betrag.text}</span>
            <span className="num">{euroText(props.betrag.betragCent)}</span>
          </p>
        ) : (
          <p className="muted rk-klein">Ohne Entfernung keine Anfahrt im Angebot.</p>
        )}
      </div>
    </section>
  );
}

/** Schmale Leiste am Fuß der mittleren Spalte: Gesamt, Zeit, „Weiter zu Kunde und Angebot“ */
export function Leiste(props: { gesamtCent: number; minuten: number; weiter?: ReactNode }) {
  return (
    <section className="rk-leiste" aria-label="Summe">
      <div>
        <span className="rk-leiste-betrag num">
          <span className="visually-hidden">Gesamt inkl. USt </span>
          {euroText(props.gesamtCent)}
        </span>
        <span className="muted rk-klein">{dauerText(props.minuten)}</span>
      </div>
      {props.weiter}
    </section>
  );
}
