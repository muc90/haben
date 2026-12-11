// Teile von „Ihr Auftrag“, die auch unter „Neuer Termin“ stehen: die Unterlagen (Angebot, Aufstellung, Nachweis, Rechtstexte), der
// Widerruf und sein Dialog. Der Widerruf eines Privatkunden ist nie versteckt, solange der Auftrag nicht storniert ist: in der Frist
// mit Knopf, danach leise mit dem Datum des letzten Tages; ob er dann noch gilt, entscheidet der Inhaber.
import { useId } from "react";
import { type AnnahmeKunde, summeMitOptionen } from "../../lib/annahme.ts";
import { angebotAdresse } from "../../lib/annahme-api.ts";
import { datumLang, euro, leistungText, zeitpunktText } from "../../lib/annahme-anzeige.ts";
import { Frage } from "./Kontakt.tsx";
import { ENTWURF, Rechtstexte } from "./Rechtstexte.tsx";
import type { AuftragZustand } from "./useAuftrag.ts";
import { WiderrufDialog } from "./WiderrufDialog.tsx";

/** „Ihre Unterlagen“: was beauftragt ist, die PDFs (der Nachweis, sobald er abgelegt ist) und die Rechtstexte vom Versand */
export function Unterlagen(props: { z: AuftragZustand; annahme: AnnahmeKunde; token: string }) {
  const { z, annahme, token } = props;
  const { inhalt } = z.stand;
  const titelId = useId();
  const gesamt = summeMitOptionen(inhalt, annahme.optionen);
  const dazu = inhalt.zeilen.filter((t) => t.optional && annahme.optionen.includes(t.nr)).map((t) => t.text);
  return (
    <section className="abschnitt auftrag-unterlagen" aria-labelledby={titelId}>
      <h2 id={titelId}>Ihre Unterlagen</h2>
      <p className="meta">
        {leistungText(inhalt)}
        {dazu.length > 0 ? ` mit ${dazu.join(", ")}` : ""}, Festpreis {euro(gesamt)}
      </p>
      <div className="zeile">
        <a href={angebotAdresse(token, "pdf")} target="_blank" rel="noopener noreferrer">
          Angebot {inhalt.nummer} (PDF)
        </a>
        <span className="betrag">{euro(gesamt)}</span>
      </div>
      {z.stand.anlage ? (
        <div className="zeile">
          <a href={angebotAdresse(token, "anlage")} target="_blank" rel="noopener noreferrer">
            Aufstellung der Mengen (PDF)
          </a>
        </div>
      ) : null}
      {z.stand.nachweis ? (
        <div className="zeile">
          <a href={angebotAdresse(token, "nachweis")} target="_blank" rel="noopener noreferrer">
            Nachweis Ihrer Annahme (PDF)
          </a>
        </div>
      ) : null}
      <Rechtstexte texte={inhalt.rechtstexte} art={z.stand.art} />
    </section>
  );
}

/** „Vertrag widerrufen“, nur für Privatkunden: in der Frist mit Knopf, danach leise; nach dem Widerruf die Auskunft über den Eingang */
export function Widerruf(props: { z: AuftragZustand }) {
  const { z } = props;
  const { auftrag } = z;
  const titelId = useId();
  const bis = auftrag.widerrufBis;
  if (z.stand.art !== "privat" || !bis) return null;
  const inFrist = z.stand.heute <= bis;
  return (
    <section className="abschnitt auftrag-widerruf" aria-labelledby={titelId}>
      <h2 id={titelId}>Vertrag widerrufen</h2>
      {auftrag.widerruf ? (
        <div className="hinweis" role="status">
          <p>Ihr Widerruf ist eingegangen am {zeitpunktText(auftrag.widerruf)}.</p>
          <p className="klein">Der Eingang wird Ihnen bestätigt.</p>
        </div>
      ) : (
        <>
          {z.stand.inhalt.rechtstexte.geprueft ? null : (
            <p>
              <span className="rechts-entwurf">{ENTWURF}</span>
            </p>
          )}
          {inFrist ? (
            <>
              <p className="meta">Sie können diesen Vertrag bis zum {datumLang(bis)} ohne Angabe von Gründen widerrufen.</p>
              <button type="button" className="btn btn-leise btn-klein" onClick={() => z.oeffnen("widerruf")}>
                Vertrag widerrufen
              </button>
            </>
          ) : (
            <p className="meta">
              Die Frist von 14 Tagen endete am {datumLang(bis)}.{" "}
              <button type="button" className="textlink" onClick={() => z.oeffnen("widerruf")}>
                Trotzdem Widerruf erklären
              </button>
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** Der Dialog zum Widerruf; für Privatkunden, solange noch keiner eingegangen ist */
export function WiderrufFenster(props: { z: AuftragZustand; annahme: AnnahmeKunde }) {
  const { z, annahme } = props;
  const { rechtstexte, nummer } = z.stand.inhalt;
  if (z.stand.art !== "privat" || z.auftrag.widerruf || !z.auftrag.widerrufBis) return null;
  return (
    <WiderrufDialog
      offen={z.dialog === "widerruf"}
      nummer={nummer}
      angenommenAm={annahme.angenommenAm}
      name={annahme.name}
      widerruf={{ text: rechtstexte.widerruf, geprueft: rechtstexte.geprueft }}
      sendet={z.sendet}
      fehler={z.fehler}
      onZu={z.zu}
      onSenden={(name) => void z.melden({ art: "widerruf", name })}
    />
  );
}

/** Rechte Spalte (am Handy unten): Unterlagen, Widerruf, Frage */
export function AuftragSeitenteil(props: { z: AuftragZustand; annahme: AnnahmeKunde; token: string }) {
  return (
    <div className="auftrag-seite">
      <Unterlagen {...props} />
      <Widerruf z={props.z} />
      <Frage telefon={props.z.stand.telefon} />
    </div>
  );
}
