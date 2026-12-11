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

type Feld = (typeof FELDER)[number]["feld"];
type Stand = { texte: Record<Feld, string>; geprueft: boolean };

/** Ein geänderter Text ist nicht mehr der, den der Anwalt geprüft hat: Der Haken fällt weg, der Inhaber bestätigt neu */
export const textGeaendert = (s: Stand, feld: Feld, wert: string): Stand => ({ texte: { ...s.texte, [feld]: wert }, geprueft: false });

/**
 * Karte „Rechtstexte“: die Texte, die der Kunde beim Annehmen eines Angebots sieht. Die Überschrift ist die des Bereichs (bereiche.tsx).
 */
export function RechtstexteKarte(props: { rechtstexte: Rechtstexte }) {
  const router = useRouter();
  const { agb, widerruf, datenschutz, geprueft } = props.rechtstexte;
  const [stand, setStand] = useState<Stand>({ texte: { agb, widerruf, datenschutz }, geprueft });
  const [fehler, setFehler] = useState<string | null>(null);
  const [gespeichert, setGespeichert] = useState(false);
  const [busy, setBusy] = useState(false);

  async function speichern(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setGespeichert(false);
    setBusy(true);
    try {
      await rechtstexteSpeichernFn({ data: { ...stand.texte, geprueft: stand.geprueft } });
      setFehler(null);
      await router.invalidate();
      setGespeichert(true);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Das Speichern hat nicht geklappt.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-labelledby="bereich-titel">
      <p className="muted">
        Diese Texte sieht dein Kunde, bevor er ein Angebot annimmt. Solange hier Platzhalter stehen, sind sie nicht vom Anwalt geprüft: Trag die geprüften Texte
        ein, bevor du das erste Angebot verschickst, und setz dann den Haken. Änderst du einen Text, setzt du den Haken neu.
      </p>
      <form className="stack" onSubmit={speichern} aria-label="Rechtstexte">
        {FELDER.map((f) => (
          <label key={f.feld} className="feld">
            {f.name}
            <textarea
              name={f.feld}
              rows={8}
              maxLength={50_000}
              value={stand.texte[f.feld]}
              onChange={(e) => {
                setGespeichert(false);
                setStand(textGeaendert(stand, f.feld, e.target.value));
              }}
            />
          </label>
        ))}
        <label className="feld feld-haken">
          <input
            type="checkbox"
            name="geprueft"
            checked={stand.geprueft}
            onChange={(e) => {
              setGespeichert(false);
              setStand({ ...stand, geprueft: e.target.checked });
            }}
          />
          Vom Anwalt geprüft
        </label>
        {fehler ? <Meldung art="fehler">{fehler}</Meldung> : null}
        {gespeichert ? <Meldung art="ok">Gespeichert.</Meldung> : null}
        <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined}>
          {busy ? "Wird gespeichert …" : "Speichern"}
        </button>
      </form>
    </section>
  );
}
