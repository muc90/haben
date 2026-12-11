import { useId } from "react";
import { type AngebotSeitenStand, summeMitOptionen } from "../../lib/annahme.ts";
import { angebotAdresse } from "../../lib/annahme-api.ts";
import { ankunftSatz, datumLang, euro, leistungText, terminLang } from "../../lib/annahme-anzeige.ts";
import { deutscherTag } from "../../lib/datum.ts";
import { KundeRahmen } from "../KundeRahmen.tsx";
import { Frage } from "./Kontakt.tsx";

/**
 * „Ihr Auftrag“ nach der Annahme (und bei jedem späteren Aufruf des Links): Bestätigung, der Termin groß mit der Zeitspanne des
 * Blocks und dem Ort, oder „Termin folgt“, dazu die PDFs. „Termin passt nicht“ und der Widerruf kommen in Task 7 dazu.
 * `gerade`: eben angenommen; die Bestätigung wird dann angesagt.
 */
export function AuftragSeite(props: { token: string; stand: AngebotSeitenStand; gerade?: boolean }) {
  const { token, stand } = props;
  const { inhalt, annahme } = stand;
  const titelId = useId();
  const unterlagenId = useId();
  if (!annahme) return null;
  const { termin } = annahme;
  const gesamt = summeMitOptionen(inhalt, annahme.optionen);
  const dazu = inhalt.zeilen.filter((z) => z.optional && annahme.optionen.includes(z.nr)).map((z) => z.text);
  const ort = inhalt.einsatzort && inhalt.einsatzort !== "wie Anschrift" ? inhalt.einsatzort : null;
  return (
    <KundeRahmen titel="Ihr Auftrag" klasse="annahme auftrag">
      <div className="auftrag-raster">
        <p className="lead auftrag-dank" role={props.gerade ? "status" : undefined}>
          Vielen Dank, {annahme.name}. Sie haben das Angebot {inhalt.nummer} am {datumLang(deutscherTag(new Date(annahme.angenommenAm)))} angenommen.
        </p>
        <section className="karte auftrag-termin" aria-labelledby={titelId}>
          <h2 id={titelId} className="karte-titel">
            Ihr Termin
          </h2>
          {termin ? (
            <>
              <p className="termin-gross">{terminLang(termin)}</p>
              <p className="meta">{[ankunftSatz(termin.block, inhalt.zeiten), ort].filter(Boolean).join(" · ")}</p>
            </>
          ) : (
            <>
              <p className="termin-gross">Termin folgt</p>
              <p className="meta">{["Ich schicke Ihnen Terminvorschläge per E-Mail.", ort].filter(Boolean).join(" · ")}</p>
            </>
          )}
        </section>
        <section className="abschnitt auftrag-unterlagen" aria-labelledby={unterlagenId}>
          <h2 id={unterlagenId}>Ihre Unterlagen</h2>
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
          {stand.anlage ? (
            <div className="zeile">
              <a href={angebotAdresse(token, "anlage")} target="_blank" rel="noopener noreferrer">
                Aufstellung der Mengen (PDF)
              </a>
            </div>
          ) : null}
          <Frage telefon={stand.telefon} />
        </section>
      </div>
    </KundeRahmen>
  );
}
