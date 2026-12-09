import { type ReactNode, useId } from "react";
import { basispunkteZuProzent } from "../../lib/geld.ts";
import { dauerText, type UstZeile } from "../../lib/angebot-summe.ts";
import { euroText } from "../../lib/rechner-anzeige.ts";
import { Field } from "../Field.tsx";
import { MitEinheit } from "../einstellungen/felder.tsx";
import type { SpeicherStatus } from "./use-rechner.ts";

export type SummeDaten = {
  posten: { name: string; cent: number }[];
  anfahrtCent: number;
  zusatz: { name: string; cent: number }[];
  gesamtCent: number;
  ust: UstZeile[];
  optionalCent: number;
  minuten: number;
};

/** „Entfernung ab Hausham in km“, von Hand; darunter der Betrag oder „inklusive“ */
export function AnfahrtKarte(props: {
  text: string;
  betrag: { betragCent: number; text: string } | null;
  ungueltig: boolean;
  status?: SpeicherStatus;
  nurLesen: boolean;
  onText: (t: string) => void;
}) {
  const titelId = useId();
  return (
    <section className="card" aria-labelledby={titelId}>
      <header className="rechner-kopf">
        <h2 id={titelId}>Anfahrt</h2>
        {props.status ? (
          <span
            className={props.status.art === "fehler" ? "rechner-status rechner-status-fehler" : "rechner-status"}
            aria-hidden={props.status.art !== "fehler"}
          >
            {props.status.art === "fehler" ? props.status.meldung : props.status.art === "speichert" ? "wird gespeichert …" : "✓ gespeichert"}
          </span>
        ) : null}
      </header>
      {props.nurLesen ? null : (
        <div className="anfahrt-feld">
          <Field label="Entfernung ab Hausham in km" error={props.ungueltig ? "Bitte eine ganze Zahl von 0 bis 2000 eingeben" : undefined}>
            {(control) => (
              <MitEinheit einheit="km">
                <input {...control} inputMode="numeric" autoComplete="off" value={props.text} onChange={(e) => props.onText(e.target.value)} />
              </MitEinheit>
            )}
          </Field>
        </div>
      )}
      {props.betrag ? (
        <p className="anfahrt-ergebnis">
          <span>{props.betrag.betragCent === 0 ? `${props.betrag.text.replace(/ inklusive$/, "")}: inklusive` : props.betrag.text}</span>
          {props.betrag.betragCent > 0 ? <span className="num">{euroText(props.betrag.betragCent)}</span> : null}
        </p>
      ) : (
        <p className="muted small">Ohne Entfernung keine Anfahrt im Angebot.</p>
      )}
    </section>
  );
}

/** Summe: Leistungen, Anfahrt und Zusatzzeilen, Gesamt inkl. USt, darin USt, die Zeitschätzung; optionale Positionen getrennt */
export function SummeKarte({ s }: { s: SummeDaten }) {
  const titelId = useId();
  return (
    <section className="card summe-karte" aria-labelledby={titelId}>
      <h2 id={titelId}>Summe</h2>
      <dl className="summe-zeilen">
        {s.posten.map((p) => (
          <div key={p.name}>
            <dt>{p.name}</dt>
            <dd className="num">{euroText(p.cent)}</dd>
          </div>
        ))}
        {s.anfahrtCent > 0 ? (
          <div>
            <dt>Anfahrt</dt>
            <dd className="num">{euroText(s.anfahrtCent)}</dd>
          </div>
        ) : null}
        {s.zusatz.map((z, i) => (
          <div key={i}>
            <dt>{z.name}</dt>
            <dd className="num">{euroText(z.cent)}</dd>
          </div>
        ))}
        <div className="summe-gesamt">
          <dt>Gesamt inkl. USt</dt>
          <dd className="num">{euroText(s.gesamtCent)}</dd>
        </div>
        {s.ust.map((u) => (
          <div key={u.steuersatz} className="summe-klein">
            <dt>darin USt {basispunkteZuProzent(u.steuersatz)} %</dt>
            <dd className="num">{euroText(u.ustCent)}</dd>
          </div>
        ))}
        {s.minuten > 0 ? (
          <div className="summe-klein">
            <dt>Zeitschätzung</dt>
            <dd>{dauerText(s.minuten)}</dd>
          </div>
        ) : null}
      </dl>
      {s.optionalCent > 0 ? (
        <p className="summe-optional">
          <span>Optionale Positionen</span>
          <span className="num betrag-optional">{euroText(s.optionalCent)}</span>
          <span className="small muted summe-optional-hinweis">nicht in der Angebotssumme</span>
        </p>
      ) : null}
    </section>
  );
}

/** Handy: Die Summe klebt unten als Leiste mit Betrag und dem Knopf „Weiter“ (sobald es den nächsten Schritt gibt) */
export function SummenLeiste(props: { gesamtCent: number; weiter?: ReactNode }) {
  return (
    <section className="summen-leiste" aria-label="Summe">
      <p>
        <span className="small muted">Gesamt inkl. USt</span>
        <span className="summen-leiste-betrag num">{euroText(props.gesamtCent)}</span>
      </p>
      {props.weiter}
    </section>
  );
}
