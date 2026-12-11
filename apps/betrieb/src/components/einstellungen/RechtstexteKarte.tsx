import { useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import type { Rechtstexte } from "../../server/einstellungen/rechtstexte.ts";
import { rechtstexteSpeichernFn } from "../../server/functions/einstellungen.ts";
import { Meldung } from "./felder.tsx";

const FELDER = [
  { feld: "agb", name: "Allgemeine Geschäftsbedingungen (AGB)" },
  { feld: "widerruf", name: "Widerrufsbelehrung" },
  { feld: "datenschutz", name: "Datenschutzerklärung" },
] as const;

/** Karte „Rechtstexte“: die Texte, die der Kunde beim Annehmen eines Angebots sieht */
export function RechtstexteKarte(props: { rechtstexte: Rechtstexte }) {
  const router = useRouter();
  const [texte, setTexte] = useState({ agb: props.rechtstexte.agb, widerruf: props.rechtstexte.widerruf, datenschutz: props.rechtstexte.datenschutz });
  const [geprueft, setGeprueft] = useState(props.rechtstexte.geprueft);
  const [fehler, setFehler] = useState<string | null>(null);
  const [gespeichert, setGespeichert] = useState(false);

  async function speichern(event: FormEvent) {
    event.preventDefault();
    setGespeichert(false);
    try {
      await rechtstexteSpeichernFn({ data: { ...texte, geprueft } });
      setFehler(null);
      await router.invalidate();
      setGespeichert(true);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Das Speichern hat nicht geklappt.");
    }
  }

  return (
    <section className="card" aria-labelledby="rechtstexte-titel">
      <h2 id="rechtstexte-titel">Rechtstexte</h2>
      <p className="muted">
        Diese Texte sieht dein Kunde, bevor er ein Angebot annimmt. Solange hier Platzhalter stehen, sind sie nicht vom Anwalt geprüft: Trag die geprüften Texte
        ein, bevor du das erste Angebot verschickst, und setz dann den Haken.
      </p>
      <form className="stack" onSubmit={speichern} aria-label="Rechtstexte">
        {FELDER.map((f) => (
          <label key={f.feld} className="feld">
            {f.name}
            <textarea
              name={f.feld}
              rows={8}
              maxLength={50_000}
              value={texte[f.feld]}
              onChange={(e) => {
                setGespeichert(false);
                setTexte({ ...texte, [f.feld]: e.target.value });
              }}
            />
          </label>
        ))}
        <label className="feld feld-haken">
          <input
            type="checkbox"
            name="geprueft"
            checked={geprueft}
            onChange={(e) => {
              setGespeichert(false);
              setGeprueft(e.target.checked);
            }}
          />
          Vom Anwalt geprüft
        </label>
        {fehler ? <Meldung art="fehler">{fehler}</Meldung> : null}
        {gespeichert ? <Meldung art="ok">Gespeichert.</Meldung> : null}
        <button type="submit" className="btn btn-primary">
          Speichern
        </button>
      </form>
    </section>
  );
}
