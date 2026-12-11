import { useEffect, useId, useRef, useState } from "react";
import type { Kundenart, KundenInhalt } from "../../lib/annahme.ts";

type Art = "agb" | "widerruf" | "datenschutz";
const TITEL: Record<Art, { link: string; titel: string }> = {
  agb: { link: "AGB", titel: "Allgemeine Geschäftsbedingungen" },
  widerruf: { link: "Widerrufsbelehrung", titel: "Widerrufsbelehrung" },
  datenschutz: { link: "Datenschutz", titel: "Datenschutzhinweise" },
};
export const ENTWURF = "Entwurf, noch nicht rechtlich geprüft";

/** Absätze an Leerzeilen; nur als Text, nie als HTML */
export const absaetze = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map((a) => a.trim())
    .filter(Boolean);

/** Ein Lesefenster: Kopf mit „Schließen“ bleibt stehen, der Text scrollt; am Handy ein Blatt von unten mit „Schließen“ am Fuß */
function Lesefenster(props: { art: Art; text: string; geprueft: boolean; offen: boolean; onZu: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titelId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (props.offen && !d.open) d.showModal();
    if (!props.offen && d.open) d.close();
  }, [props.offen]);
  return (
    <dialog
      ref={ref}
      className="lesen"
      aria-labelledby={titelId}
      onClose={props.onZu}
      onClick={(e) => {
        if (e.target === e.currentTarget) props.onZu();
      }}
    >
      <div className="lesen-kopf">
        <h2 id={titelId}>{TITEL[props.art].titel}</h2>
        <button type="button" className="btn btn-leise btn-klein" onClick={props.onZu}>
          Schließen
        </button>
      </div>
      <div className="lesen-text">
        {props.geprueft ? null : (
          <p>
            <span className="rechts-entwurf">{ENTWURF}</span>
          </p>
        )}
        {absaetze(props.text).map((a, i) => (
          <p key={i}>{a}</p>
        ))}
      </div>
      <div className="lesen-fuss">
        <button type="button" className="btn btn-breit btn-klein" onClick={props.onZu}>
          Schließen
        </button>
      </div>
    </dialog>
  );
}

/** Die Zeile „AGB · Widerrufsbelehrung · Datenschutz“ (je 44 px hoch) mit den Texten vom Versand; Firmenkunden ohne Widerruf */
export function Rechtstexte(props: { texte: KundenInhalt["rechtstexte"]; art: Kundenart }) {
  const [offen, setOffen] = useState<Art | null>(null);
  const arten: Art[] = props.art === "privat" ? ["agb", "widerruf", "datenschutz"] : ["agb", "datenschutz"];
  return (
    <>
      <div className="rechtslinks" role="group" aria-label="Es gelten">
        {arten.map((art) => (
          <button key={art} type="button" className="textlink" onClick={() => setOffen(art)}>
            {TITEL[art].link}
          </button>
        ))}
      </div>
      {arten.map((art) => (
        <Lesefenster key={art} art={art} text={props.texte[art]} geprueft={props.texte.geprueft} offen={offen === art} onZu={() => setOffen(null)} />
      ))}
    </>
  );
}
