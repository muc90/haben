import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { centZuEuro, euroZuCent } from "../../lib/geld.ts";
import { FENSTERTYPEN } from "../../lib/katalog.ts";
import type { LeistungTyp } from "../../server/einstellungen/leistungen.ts";
import { typSpeichernFn } from "../../server/functions/einstellungen.ts";
import { Meldung, MitEinheit } from "./felder.tsx";

export const EINHEIT_TEXT = { stueck: "Stück", m2: "m²", meter: "m", pauschale: "pauschal" } as const;

/** Hinweis zum Typ aus dem Katalog („z. B. Bad oder Keller“), falls es einen gibt */
const hinweisZu = (schluessel: string) => FENSTERTYPEN.find((t) => t.schluessel === schluessel)?.hinweis;

/** Eingabe der Minuten: ganze Zahl ab 0, sonst null */
const minutenZu = (text: string): number | null => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : null);

type Speichern = (typ: LeistungTyp, werte: { preisCent: number; minutenJe10Einheiten: number; aktiv: boolean }) => Promise<boolean>;

/**
 * Zeile eines Typs. Gespeichert wird beim Verlassen eines Feldes (nur bei Änderung) und beim Umschalten von „aktiv“.
 * Auf dem Handy steht die Zeile als Karte (CSS `.tabelle`, die Feldnamen kommen aus `data-label`).
 */
function TypZeile(props: { typ: LeistungTyp; speichern: Speichern }) {
  const { typ } = props;
  const [preis, setPreis] = useState(centZuEuro(typ.preisCent));
  const [minuten, setMinuten] = useState(String(typ.minutenJe10Einheiten));
  const preisCent = euroZuCent(preis);
  const minutenWert = minutenZu(minuten);
  const einheit = EINHEIT_TEXT[typ.einheit as keyof typeof EINHEIT_TEXT] ?? typ.einheit;
  const hinweis = hinweisZu(typ.schluessel);

  async function beimVerlassen() {
    if (preisCent === null || minutenWert === null) return;
    if (preisCent === typ.preisCent && minutenWert === typ.minutenJe10Einheiten) return;
    await props.speichern(typ, { preisCent, minutenJe10Einheiten: minutenWert, aktiv: typ.aktiv });
  }

  return (
    <tr>
      <th scope="row" className="tabelle-name">
        {typ.name}
        {hinweis ? <small className="muted typ-hinweis"> {hinweis}</small> : null}
      </th>
      <td data-label="Einheit">{einheit}</td>
      <td data-label="Preis" className="typ-feld">
        <div className="feld">
          <MitEinheit einheit={`€ je ${einheit}`}>
            <input
              inputMode="decimal"
              aria-label={`Preis für ${typ.name} in Euro je ${einheit}`}
              aria-invalid={preisCent === null}
              value={preis}
              onChange={(e) => setPreis(e.target.value)}
              onBlur={beimVerlassen}
            />
          </MitEinheit>
          {preisCent === null ? (
            <small className="feld-fehler" role="alert">
              Bitte einen Betrag wie 4,50 eingeben
            </small>
          ) : null}
        </div>
      </td>
      <td data-label="Minuten je 10" className="typ-feld">
        <div className="feld">
          <MitEinheit einheit="Min.">
            <input
              inputMode="numeric"
              aria-label={`Minuten je 10 ${einheit} für ${typ.name}`}
              aria-invalid={minutenWert === null}
              value={minuten}
              onChange={(e) => setMinuten(e.target.value)}
              onBlur={beimVerlassen}
            />
          </MitEinheit>
          {minutenWert === null ? (
            <small className="feld-fehler" role="alert">
              Bitte eine ganze Zahl ab 0 eingeben
            </small>
          ) : null}
        </div>
      </td>
      <td data-label="Aktiv" className="typ-aktiv">
        <input
          type="checkbox"
          aria-label={`${typ.name} aktiv`}
          checked={typ.aktiv}
          onChange={(e) => {
            if (preisCent === null || minutenWert === null) return;
            void props.speichern(typ, { preisCent, minutenJe10Einheiten: minutenWert, aktiv: e.target.checked });
          }}
        />
      </td>
    </tr>
  );
}

/** Karte „Preise je Typ“: Preis je Stück oder m² und Zeitschätzung je Typ. Das Ergebnis steht als Status auf der Karte, kein Toast. */
export function TypenKarte(props: { typen: LeistungTyp[] }) {
  const router = useRouter();
  const [fehler, setFehler] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const speichern: Speichern = async (typ, eingabe) => {
    setFehler(null);
    setStatus(null);
    try {
      await typSpeichernFn({ data: { id: typ.id, eingabe } });
      await router.invalidate();
      setStatus(`${typ.name} gespeichert.`);
      return true;
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Das Speichern hat nicht geklappt.");
      return false;
    }
  };

  return (
    <section className="card raster-voll-breit" aria-labelledby="typen-titel">
      <h2 id="typen-titel">Preise je Typ</h2>
      <p className="muted typen-text">Jede Änderung wird gespeichert, sobald du das Feld verlässt. Die Typen sind fest vorgegeben.</p>
      {fehler ? <Meldung art="fehler">{fehler}</Meldung> : null}
      {status ? <Meldung art="ok">{status}</Meldung> : null}
      <table className="tabelle typen-tabelle">
        <thead>
          <tr>
            <th scope="col">Typ</th>
            <th scope="col">Einheit</th>
            <th scope="col">Preis</th>
            <th scope="col">Minuten je 10</th>
            <th scope="col">Aktiv</th>
          </tr>
        </thead>
        <tbody>
          {props.typen.map((typ) => (
            <TypZeile key={typ.id} typ={typ} speichern={speichern} />
          ))}
        </tbody>
      </table>
    </section>
  );
}
