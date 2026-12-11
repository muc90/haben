import { useId, useState } from "react";
import { NAME_FEHLT } from "../../lib/annahme.ts";
import { datumLang } from "../../lib/annahme-anzeige.ts";
import { deutscherTag } from "../../lib/datum.ts";
import { DialogFehler, DialogKnoepfe, KundeDialog } from "./KundeDialog.tsx";
import { absaetze, ENTWURF } from "./Rechtstexte.tsx";

/** Vor- und Nachname, vorbelegt; Fehler am Feld */
export function NameFeld(props: { wert: string; fehler: string | null; onWert: (w: string) => void }) {
  const id = useId();
  const fehlerId = useId();
  return (
    <>
      <label className="feld-klein" htmlFor={id}>
        Vor- und Nachname
      </label>
      <input
        type="text"
        id={id}
        autoComplete="name"
        autoCapitalize="words"
        spellCheck={false}
        maxLength={200}
        value={props.wert}
        aria-invalid={props.fehler ? true : undefined}
        aria-describedby={props.fehler ? fehlerId : undefined}
        onChange={(e) => props.onWert(e.currentTarget.value)}
      />
      <DialogFehler text={props.fehler} id={fehlerId} />
    </>
  );
}

/**
 * Widerruf (Entwurf d-widerruf): die Erklärung mit Angebot und Datum der Annahme, der volle Name, der Hinweis auf die Bestätigung und
 * die Widerrufsbelehrung aus dem Schnappschuss des Versands, mit der Marke „Entwurf“, solange sie nicht geprüft ist.
 */
export function WiderrufDialog(props: {
  offen: boolean;
  nummer: string;
  angenommenAm: string;
  name: string;
  widerruf: { text: string; geprueft: boolean };
  sendet: boolean;
  fehler: string | null;
  onZu: () => void;
  onSenden: (name: string) => void;
}) {
  const [name, setName] = useState(props.name);
  const [fehlt, setFehlt] = useState(false);
  const senden = () => {
    if (!name.trim()) return setFehlt(true);
    props.onSenden(name.trim());
  };
  return (
    <KundeDialog
      offen={props.offen}
      titel="Vertrag widerrufen"
      onZu={props.onZu}
      onSenden={senden}
      knoepfe={<DialogKnoepfe text="Widerruf absenden" sendet={props.sendet} onAbbrechen={props.onZu} />}
    >
      <p>
        Hiermit widerrufe ich den Vertrag über das Angebot {props.nummer} vom {datumLang(deutscherTag(new Date(props.angenommenAm)))}.
      </p>
      <NameFeld
        wert={name}
        fehler={fehlt ? NAME_FEHLT : null}
        onWert={(w) => {
          setName(w);
          setFehlt(false);
        }}
      />
      <p className="meta">Sie erhalten sofort eine Bestätigung per E-Mail, dass Ihr Widerruf eingegangen ist.</p>
      <DialogFehler text={props.fehler} />
      {props.widerruf.text.trim() ? (
        <details className="belehrung">
          <summary>Widerrufsbelehrung lesen</summary>
          {props.widerruf.geprueft ? null : (
            <p>
              <span className="rechts-entwurf">{ENTWURF}</span>
            </p>
          )}
          {absaetze(props.widerruf.text).map((a, i) => (
            <p key={i}>{a}</p>
          ))}
        </details>
      ) : null}
    </KundeDialog>
  );
}
