import { useEffect, useId, useState } from "react";
import type { HabenAnsicht } from "../../lib/haben-angebot.ts";
import type { HabenSeite } from "../../server/angebote/entwurf.ts";

/** Desktop ab 900 px (wie haben-angebot.css); erst nach dem Laden bekannt, auf dem Server und am Handy immer false */
function useDesktop(): boolean {
  const [ja, setJa] = useState(false);
  useEffect(() => {
    const m = matchMedia("(min-width: 900px)");
    setJa(m.matches);
    const neu = () => setJa(m.matches);
    m.addEventListener("change", neu);
    return () => m.removeEventListener("change", neu);
  }, []);
  return ja;
}

/**
 * Das echte PDF des Entwurfs aus Haben (Fork-Endpunkt, „ENTWURF“ statt Nummer), nur wenn Haben denselben Stand hat wie Betrieb.
 * Der Stand aus Haben steht in der Adresse: Nach „Entwurf aktualisieren“ oder „gültig bis“ lädt der Rahmen das neue PDF. Am Desktop
 * eingebettet; am Handy nur der Knopf, denn mobile Browser zeigen ein eingebettetes PDF nicht oder nur mit der ersten Seite.
 */
export function EntwurfPdf({ seite, a }: { seite: HabenSeite; a: HabenAnsicht }) {
  const titelId = useId();
  // Den Rahmen nur am Desktop einsetzen: Jeder Abruf lässt Haben das PDF neu setzen, am Handy wäre das umsonst
  const desktop = useDesktop();
  const href = `/dateien/angebote/${seite.angebotId}/vorschau?stand=${encodeURIComponent(a.aktualisiertAm)}`;
  return (
    <section className="card haben-pdf" aria-labelledby={titelId}>
      <h2 id={titelId}>PDF des Entwurfs</h2>
      {seite.geaendert ? (
        <p className="muted haben-erst">Erst Entwurf aktualisieren. Danach siehst du hier das PDF, wie Haben es beim Festschreiben erzeugt.</p>
      ) : (
        <>
          <p className="small muted haben-erst">So erzeugt Haben das Angebot beim Festschreiben, mit „ENTWURF“ statt der Nummer.</p>
          <a className="btn haben-pdf-knopf" href={href} target="_blank" rel="noopener noreferrer">
            In neuem Tab öffnen
          </a>
          {desktop ? (
            <div className="haben-pdf-flaeche">
              <iframe key={href} src={href} title="PDF des Entwurfs" className="haben-pdf-rahmen" />
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
