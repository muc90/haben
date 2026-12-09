import { useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { basispunkteZuProzent, prozentZuBasispunkte } from "../../lib/geld.ts";
import { EBENEN } from "../../lib/katalog.ts";
import type { Hoehen } from "../../server/einstellungen/hoehen.ts";
import { hoeheSpeichernFn } from "../../server/functions/einstellungen.ts";
import { Meldung, MitEinheit } from "./felder.tsx";

/** Felder in der Reihenfolge der Karte: die Ebenen, dann Dach und „von Hand“ */
export const HOEHEN_FELDER: readonly { schluessel: keyof Hoehen; name: string }[] = [
  ...EBENEN.map((e) => ({ schluessel: e.schluessel, name: e.name })),
  { schluessel: "dach", name: "Dach" },
  { schluessel: "hand", name: "Höhe von Hand" },
];

/** Gültig, wenn 0 bis 500 % (die Prüfung des Servers gilt trotzdem) */
function basispunkte(text: string): number | null {
  const wert = prozentZuBasispunkte(text);
  return wert !== null && wert <= 50_000 ? wert : null;
}

/** Karte „Höhe je Ebene“: Aufschlag in Prozent je Ebene; Desktop als Raster, Handy untereinander (wie die Anfahrt) */
export function HoehenKarte(props: { hoehen: Hoehen }) {
  const router = useRouter();
  const [texte, setTexte] = useState(() => Object.fromEntries(HOEHEN_FELDER.map((f) => [f.schluessel, basispunkteZuProzent(props.hoehen[f.schluessel])])));
  const [fehler, setFehler] = useState<string | null>(null);
  const [gespeichert, setGespeichert] = useState(false);

  async function speichern(event: FormEvent) {
    event.preventDefault();
    setGespeichert(false);
    const werte = HOEHEN_FELDER.map((f) => [f.schluessel, basispunkte(texte[f.schluessel] ?? "")] as const);
    if (werte.some(([, w]) => w === null)) return setFehler("Bitte die markierten Felder korrigieren.");
    setFehler(null);
    try {
      for (const [schluessel, prozent] of werte) {
        if (prozent !== null && prozent !== props.hoehen[schluessel]) await hoeheSpeichernFn({ data: { schluessel, prozent } });
      }
      await router.invalidate();
      setGespeichert(true);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Das Speichern hat nicht geklappt.");
    }
  }

  return (
    <section className="card" aria-labelledby="hoehe-titel">
      <h2 id="hoehe-titel">Höhe je Ebene</h2>
      <p className="muted">
        Aufschlag auf den Preis einer Position, je nachdem, in welchem Geschoss sie liegt. „Höhe von Hand“ gilt, wenn du keine Ebene wählst.
      </p>
      <form className="raster-form" onSubmit={speichern} aria-label="Höhe je Ebene">
        {HOEHEN_FELDER.map((f) => {
          const ungueltig = basispunkte(texte[f.schluessel] ?? "") === null;
          return (
            <label key={f.schluessel} className="feld">
              {f.name}
              <MitEinheit einheit="%">
                <input
                  name={f.schluessel}
                  inputMode="decimal"
                  value={texte[f.schluessel] ?? ""}
                  aria-invalid={ungueltig}
                  onChange={(e) => {
                    setGespeichert(false);
                    setTexte({ ...texte, [f.schluessel]: e.target.value });
                  }}
                />
              </MitEinheit>
              {ungueltig ? <small role="alert">Bitte einen Prozentwert von 0 bis 500 eingeben</small> : null}
            </label>
          );
        })}
        <div className="raster-voll">
          {fehler ? <Meldung art="fehler">{fehler}</Meldung> : null}
          {gespeichert ? <Meldung art="ok">Gespeichert.</Meldung> : null}
        </div>
        <button type="submit" className="btn btn-primary raster-voll">
          Speichern
        </button>
      </form>
    </section>
  );
}
