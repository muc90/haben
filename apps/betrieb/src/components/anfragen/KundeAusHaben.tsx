import { type KeyboardEvent, useState } from "react";
import { fehlerText } from "../../lib/anfrage-seite.ts";
import type { HabenKontakt } from "../../server/haben/client.ts";
import { kundeSuchenFn } from "../../server/functions/angebote.ts";
import { Field } from "../Field.tsx";
import { kundeText } from "./KundeHinweis.tsx";

/**
 * Beim manuellen Anlegen einer Anfrage: bestehenden Kunden in Haben suchen und wählen. Die Kontaktfelder füllt das Formular dann
 * aus Haben; die ID geht als verstecktes Feld mit und wird an der Anfrage vorgemerkt. In Haben entsteht nichts. Steht in einem
 * Formular, darum ohne eigenes `<form>`: Enter im Suchfeld sucht, statt die Anfrage anzulegen.
 */
export function KundeAusHaben(props: { kunde: HabenKontakt | null; onWahl: (k: HabenKontakt | null) => void }) {
  const [offen, setOffen] = useState(false);
  const [suche, setSuche] = useState("");
  const [treffer, setTreffer] = useState<HabenKontakt[] | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laedt, setLaedt] = useState(false);

  async function suchen() {
    if (suche.trim() === "" || laedt) return;
    setLaedt(true);
    setFehler(null);
    try {
      setTreffer(await kundeSuchenFn({ data: suche }));
    } catch (e) {
      setFehler(fehlerText(e, "Die Suche in Haben hat nicht geklappt."));
    } finally {
      setLaedt(false);
    }
  }
  const taste = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    void suchen();
  };
  const wahl = (k: HabenKontakt | null) => {
    props.onWahl(k);
    setOffen(false);
    setTreffer(null);
  };

  return (
    <div className="kunde-aus-haben">
      <input type="hidden" name="habenKontaktId" value={props.kunde?.id ?? ""} />
      <p className="small">
        {props.kunde ? (
          <>
            Kunde <b>{kundeText(props.kunde)}</b> aus Haben ·{" "}
          </>
        ) : null}
        <button type="button" className="link-knopf" aria-expanded={offen} onClick={() => setOffen(!offen)}>
          {props.kunde ? "ändern" : "Bestehenden Kunden aus Haben wählen"}
        </button>
        {props.kunde ? (
          <>
            {" · "}
            <button type="button" className="link-knopf" onClick={() => wahl(null)}>
              lösen
            </button>
          </>
        ) : null}
      </p>
      {offen ? (
        <div className="kunde-aus-haben-suche">
          <div className="kunde-suche">
            <Field label="Kunde in Haben suchen" hint="Name, E-Mail oder Kundennummer">
              {(c) => (
                <input {...c} type="search" value={suche} maxLength={200} autoComplete="off" onChange={(e) => setSuche(e.target.value)} onKeyDown={taste} />
              )}
            </Field>
            <button type="button" className="btn" disabled={laedt || suche.trim() === ""} onClick={() => void suchen()}>
              Suchen
            </button>
          </div>
          {fehler ? <p className="small fehler-text">{fehler}</p> : null}
          {treffer && treffer.length === 0 ? <p className="small muted">Haben kennt keinen Kunden dazu.</p> : null}
          {treffer && treffer.length > 0 ? (
            <ul className="kunde-liste">
              {treffer.map((k) => (
                <li key={k.id} className="kunde-treffer">
                  <span className="kunde-treffer-text">
                    <span className="kunde-name">{kundeText(k)}</span>
                    <span className="small muted">{[k.ort, k.email].filter(Boolean).join(" · ")}</span>
                  </span>
                  <button type="button" className="btn btn-sm" aria-label={`${k.name} wählen`} onClick={() => wahl(k)}>
                    Wählen
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
