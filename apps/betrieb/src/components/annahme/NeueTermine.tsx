import { useId, useState } from "react";
import type { AnnahmeKunde, Termin } from "../../lib/annahme.ts";
import { blockText, gleicherTermin, tagLang, terminSchluessel, zeitpunktText } from "../../lib/annahme-anzeige.ts";
import { KundeRahmen } from "../KundeRahmen.tsx";
import { AuftragSeitenteil, WiderrufFenster } from "./AuftragTeile.tsx";
import { TerminPasstNicht } from "./TerminPasstNicht.tsx";
import type { AuftragZustand } from "./useAuftrag.ts";

/**
 * „Neuer Termin“ (Entwurf k-neue-termine): Der Betrieb hat nach der Annahme neue Termine vorgeschlagen. Der Kunde wählt einen
 * („Termin bestätigen“) oder sagt „Keiner passt“; danach heißt die Seite „Ihr Auftrag“ und sagt, dass ich mich melde. Darunter Unterlagen und Widerruf wie auf
 * „Ihr Auftrag“.
 */
export function NeueTermine(props: { z: AuftragZustand; annahme: AnnahmeKunde; token: string }) {
  const { z } = props;
  const { inhalt } = z.stand;
  const [wahl, setWahl] = useState<Termin | null>(null);
  const [fehlt, setFehlt] = useState(false);
  const gruppe = useId();
  const keiner = z.auftrag.keinerPasst;
  const bestaetigen = () => {
    if (!wahl) return setFehlt(true);
    void z.waehlen(wahl);
  };
  return (
    <KundeRahmen titel={keiner ? "Ihr Auftrag" : "Neuer Termin"} klasse="annahme auftrag-neu">
      <p className="lead">
        {keiner
          ? `${inhalt.anrede}, zu Ihrem Auftrag zum Angebot ${inhalt.nummer} suche ich neue Termine.`
          : `${inhalt.anrede}, bitte wählen Sie einen neuen Termin für Ihren Auftrag zum Angebot ${inhalt.nummer}.`}
      </p>
      {z.vergeben ? (
        <div className="hinweis warn" role="alert">
          {z.vergeben}
        </div>
      ) : null}
      {keiner ? (
        <div className="hinweis" role="status">
          Sie haben mir am {zeitpunktText(keiner)} geschrieben, dass keiner der Termine passt. Ich melde mich bei Ihnen.
        </div>
      ) : (
        <>
          <p id={gruppe} className="meta">
            Diese Termine kann ich Ihnen anbieten, solange sie frei sind:
          </p>
          <div className="wahlen" role="radiogroup" aria-labelledby={gruppe}>
            {z.auftrag.neueTermine.map((t) => (
              <label key={terminSchluessel(t)} className="wahl">
                <input
                  type="radio"
                  name="neuer-termin"
                  value={terminSchluessel(t)}
                  checked={wahl !== null && gleicherTermin(wahl, t)}
                  onChange={() => {
                    setWahl(t);
                    setFehlt(false);
                  }}
                />
                <span>
                  {tagLang(t.datum)}
                  <small>{blockText(t.block, inhalt.zeiten)}</small>
                </span>
              </label>
            ))}
          </div>
          {fehlt || (z.fehler && z.dialog === null) ? (
            <p className="fehler" role="alert">
              {fehlt ? "Bitte wählen Sie einen Termin." : z.fehler}
            </p>
          ) : null}
          <div className="knoepfe neu-knoepfe">
            <button type="button" className="btn" disabled={z.sendet} onClick={bestaetigen}>
              {z.sendet && z.dialog === null ? "Wird gesendet …" : "Termin bestätigen"}
            </button>
            <button type="button" className="btn btn-leise" onClick={() => z.oeffnen("keiner")}>
              Keiner passt
            </button>
          </div>
          <TerminPasstNicht
            offen={z.dialog === "keiner"}
            art="neue_termine"
            sendet={z.sendet}
            fehler={z.fehler}
            onZu={z.zu}
            onSenden={(text) => void z.melden({ art: "neue_termine", text })}
          />
        </>
      )}
      <AuftragSeitenteil z={z} annahme={props.annahme} token={props.token} />
      <WiderrufFenster z={z} annahme={props.annahme} />
    </KundeRahmen>
  );
}
