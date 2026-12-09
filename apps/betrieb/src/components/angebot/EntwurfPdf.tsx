import { useId } from "react";
import type { HabenAnsicht } from "../../lib/haben-angebot.ts";
import type { HabenSeite } from "../../server/angebote/entwurf.ts";

/**
 * Das echte PDF des Entwurfs aus Haben (Fork-Endpunkt, „ENTWURF“ statt Nummer), nur wenn Haben denselben Stand hat wie Betrieb.
 * Der Stand aus Haben steht in der Adresse: Nach „Entwurf aktualisieren“ oder „gültig bis“ lädt der Rahmen das neue PDF. Am Desktop
 * eingebettet; am Handy nur der Knopf, denn mobile Browser zeigen ein eingebettetes PDF nicht oder nur mit der ersten Seite.
 */
export function EntwurfPdf({ seite, a }: { seite: HabenSeite; a: HabenAnsicht }) {
  const titelId = useId();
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
          <div className="haben-nur-desktop haben-pdf-flaeche">
            <iframe key={href} src={href} title="PDF des Entwurfs" className="haben-pdf-rahmen" loading="lazy" />
          </div>
        </>
      )}
    </section>
  );
}
