// Doppelte Anfrage in eine bestehende überführen (Entwurf phase-6-eingang.html, dialog#zusammen). Gebaut wie ConfirmDialog: ein
// modaler <dialog> am body, Esc und „Abbrechen“ schließen, der Fokus geht danach zurück; am Handy ein Blatt von unten.
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { KANAL_TEXT } from "../../lib/anfrage.ts";
import { fehlerText } from "../../lib/anfrage-seite.ts";
import { eingangsDatum } from "../../lib/datum.ts";
import type { EingangZeile } from "../../server/anfragen/eingang.ts";
import type { Kandidat } from "../../server/anfragen/zusammenfuehren.ts";
import { zusammenfuehrenKandidatenFn } from "../../server/functions/anfragen.ts";
import { Icon } from "../Icon.tsx";

const GRUND = { telefon: "gleiche Telefonnummer", email: "gleiche E-Mail" } as const;
const VERZOEGERUNG_MS = 200;

const kanaeleText = (kanaele: string[]) => kanaele.map((k) => KANAL_TEXT[k] ?? k).join(", ");

/** Was der Dialog von der Quelle zeigt; im Eingang eine Zeile, auf der Seite der Anfrage deren Kopf */
export type ZusammenfuehrenQuelle = Pick<EingangZeile, "id" | "name" | "kanaele" | "eingangAm">;

export type ZusammenfuehrenProps = {
  /** Die Anfrage, die in einer anderen aufgehen soll; null: geschlossen */
  quelle: ZusammenfuehrenQuelle | null;
  /** Vorgeschlagenes Ziel (gleiche Nummer), vorgewählt, wenn es unter den Kandidaten steht */
  vorschlagId: string | null;
  jetzt?: Date;
  /** Die gewählte Zeile in der Liste hervorheben, solange der Dialog offen ist */
  onZiel: (zielId: string | null) => void;
  /** Der Dialog schließt vorher; das Ergebnis meldet die Seite */
  onBestaetigen: (ziel: { id: string; name: string }) => void;
  onClose: () => void;
};

export function ZusammenfuehrenDialog(props: ZusammenfuehrenProps) {
  if (!props.quelle || typeof document === "undefined") return null;
  return createPortal(<OffenerDialog {...props} quelle={props.quelle} />, document.body);
}

/** Kandidaten zur Suche, um 200 ms verzögert; eine ältere Antwort überschreibt keine neuere */
function useKandidaten(quelleId: string, suche: string) {
  const [kandidaten, setKandidaten] = useState<Kandidat[] | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  useEffect(() => {
    let gilt = true;
    const timer = setTimeout(
      () => {
        zusammenfuehrenKandidatenFn({ data: { quelleId, suche: suche.trim().slice(0, 100) } })
          .then((k) => {
            if (!gilt) return;
            setKandidaten(k);
            setFehler(null);
          })
          .catch((e: unknown) => {
            if (gilt) setFehler(fehlerText(e, "Die anderen Anfragen ließen sich nicht laden."));
          });
      },
      // Beim Öffnen gleich, beim Tippen erst nach der Pause
      suche === "" ? 0 : VERZOEGERUNG_MS,
    );
    return () => {
      gilt = false;
      clearTimeout(timer);
    };
  }, [quelleId, suche]);
  return { kandidaten, fehler };
}

function OffenerDialog(props: ZusammenfuehrenProps & { quelle: ZusammenfuehrenQuelle }) {
  const { quelle, onZiel } = props;
  const titelId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const feld = useRef<HTMLInputElement>(null);
  const [suche, setSuche] = useState("");
  const [wahl, setWahl] = useState<string | null>(null);
  const { kandidaten, fehler } = useKandidaten(quelle.id, suche);

  useEffect(() => {
    const ausloeser = document.activeElement;
    dialog.current?.showModal();
    feld.current?.focus();
    return () => {
      if (ausloeser instanceof HTMLElement && ausloeser.isConnected) ausloeser.focus();
    };
  }, []);

  // Wahl halten, solange sie unter den Treffern steht; sonst der Vorschlag oder der erste Treffer
  const liste = kandidaten ?? [];
  const gewaehlt = liste.find((k) => k.id === wahl) ?? liste.find((k) => k.id === props.vorschlagId) ?? liste[0] ?? null;
  useEffect(() => {
    onZiel(gewaehlt?.id ?? null);
  }, [gewaehlt?.id, onZiel]);
  useEffect(() => () => onZiel(null), [onZiel]);

  const jetzt = props.jetzt ?? new Date();
  return (
    <dialog ref={dialog} className="confirm-dialog zus-dialog" aria-labelledby={titelId} onClose={props.onClose}>
      <h2 id={titelId}>Mit bestehender Anfrage zusammenführen</h2>
      <div className="confirm-dialog-body">
        <p>
          Nachricht von <b>{quelle.name}</b> ({kanaeleText(quelle.kanaele)}, {eingangsDatum(quelle.eingangAm, jetzt)}) gehört zu:
        </p>
        <label className="suche suche-breit">
          <Icon name="search" size={16} />
          <span className="visually-hidden">Andere Anfrage suchen</span>
          <input
            ref={feld}
            type="search"
            value={suche}
            placeholder="Suchen: Name, Ort, Telefon, E-Mail"
            autoComplete="off"
            maxLength={100}
            onChange={(e) => setSuche(e.target.value)}
          />
        </label>
        <div className="kandidaten" role="radiogroup" aria-label="Ziel" aria-busy={kandidaten === null && !fehler}>
          {fehler ? <p className="fehler-text">{fehler}</p> : null}
          {kandidaten && liste.length === 0 ? <p className="muted">Keine offene Anfrage passt.</p> : null}
          {liste.map((k) => (
            <label key={k.id} className="wahl">
              <input type="radio" name="ziel" value={k.id} checked={gewaehlt?.id === k.id} onChange={() => setWahl(k.id)} />
              <span>
                <b>
                  {k.name}, {k.ort}
                </b>{" "}
                · {kanaeleText(k.kanaele)}, Eingang {eingangsDatum(k.eingangAm, jetzt)}
                <br />
                <span className="muted">{k.statusWort}</span>
                {k.grund ? (
                  <>
                    {" · "}
                    <span className="grund">{GRUND[k.grund]}</span>
                  </>
                ) : null}
              </span>
            </label>
          ))}
        </div>
        <p className="muted">
          Nachricht und Fotos kommen zur gewählten Anfrage, ihr Kanal nennt beide Wege und sie ist wieder ungelesen. Die andere Anfrage verschwindet; im Verlauf
          steht, dass sie zusammengeführt wurde.
        </p>
      </div>
      <div className="confirm-dialog-actions">
        <button type="button" className="btn" onClick={() => dialog.current?.close()}>
          Abbrechen
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!gewaehlt}
          onClick={(event) => {
            if (event.detail > 1 || !gewaehlt) return;
            dialog.current?.close();
            props.onBestaetigen({ id: gewaehlt.id, name: gewaehlt.name });
          }}
        >
          Zusammenführen
        </button>
      </div>
    </dialog>
  );
}
