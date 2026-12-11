import { useId } from "react";
import { type AngebotSeitenStand, type AnnahmeKunde, FRUEHER_BEGINNEN_KNOPF, frueherMoeglich, fruehesterTermin, summeMitOptionen } from "../../lib/annahme.ts";
import { angebotAdresse } from "../../lib/annahme-api.ts";
import { ankunftSatz, datumLang, euro, leistungText, terminLang, zeitpunktText } from "../../lib/annahme-anzeige.ts";
import { deutscherTag } from "../../lib/datum.ts";
import { KundeRahmen } from "../KundeRahmen.tsx";
import { FrueherBeginnen } from "./FrueherBeginnen.tsx";
import { Frage } from "./Kontakt.tsx";
import { NeueTermine } from "./NeueTermine.tsx";
import { ENTWURF, Rechtstexte } from "./Rechtstexte.tsx";
import { TerminPasstNicht } from "./TerminPasstNicht.tsx";
import { type AuftragZustand, useAuftrag } from "./useAuftrag.ts";
import { WiderrufDialog } from "./WiderrufDialog.tsx";

const WEG: Record<NonNullable<AnnahmeKunde["weg"]>, string> = { online: "", telefon: " telefonisch", email: " per E-Mail", persoenlich: " persönlich" };
const tagVon = (iso: string) => deutscherTag(new Date(iso));

/** Hinweis „Lieber früher?“ mit dem Knopf, oder die Auskunft, dass die Bitte eingegangen ist; nur Privatkunden ohne „Sofort beginnen“ */
function Frueher(props: { z: AuftragZustand; annahme: AnnahmeKunde }) {
  const { z, annahme } = props;
  const { auftrag } = z;
  if (auftrag.widerruf || z.stand.art !== "privat" || annahme.sofortBeginnen !== false) return null;
  if (auftrag.frueherVerlangt) {
    return (
      <div className="hinweis" role="status">
        <p>Ihre Bitte, früher zu beginnen, ist am {zeitpunktText(auftrag.frueherVerlangt)} eingegangen.</p>
      </div>
    );
  }
  if (!frueherMoeglich({ art: z.stand.art, sofortBeginnen: annahme.sofortBeginnen, auftrag, heute: z.stand.heute })) return null;
  return (
    <div className="hinweis">
      <p>
        <strong>Lieber früher?</strong> Wegen Ihres Widerrufsrechts beginnen wir frühestens am {datumLang(fruehesterTermin(tagVon(annahme.angenommenAm)))}. Wenn
        Sie es wünschen, kommen wir auch davor.
      </p>
      <p>
        <button type="button" className="btn btn-leise btn-klein" onClick={() => z.oeffnen("frueher")}>
          {FRUEHER_BEGINNEN_KNOPF}
        </button>
      </p>
    </div>
  );
}

/** „Ihr Termin“: groß mit Zeitspanne und Ort, oder „Termin folgt“; dazu „früher“ und der leise Link „passt nicht“ */
function TerminKarte(props: { z: AuftragZustand; annahme: AnnahmeKunde }) {
  const { z, annahme } = props;
  const { auftrag } = z;
  const { inhalt } = z.stand;
  const titelId = useId();
  const termin = auftrag.gewaehlt ?? annahme.termin;
  const ort = inhalt.einsatzort && inhalt.einsatzort !== "wie Anschrift" ? inhalt.einsatzort : null;
  return (
    <section className="karte auftrag-termin" aria-labelledby={titelId}>
      <h2 id={titelId} className="karte-titel">
        Ihr Termin
      </h2>
      {z.vergeben ? (
        <div className="hinweis warn" role="alert">
          {z.vergeben}
        </div>
      ) : null}
      <p className="termin-gross">{termin ? terminLang(termin) : "Termin folgt"}</p>
      <p className="meta">
        {[termin ? ankunftSatz(termin.block, inhalt.zeiten) : "Ich schicke Ihnen Terminvorschläge per E-Mail.", ort].filter(Boolean).join(" · ")}
      </p>
      {auftrag.gewaehlt ? <p className="klein">Die Bestätigung bekommen Sie per E-Mail.</p> : null}
      {termin && !auftrag.gewaehlt && !auftrag.widerruf ? <p className="klein">Ändert sich der Termin, bekommen Sie von mir eine E-Mail.</p> : null}
      <Frueher z={z} annahme={annahme} />
      {termin && !auftrag.widerruf ? (
        auftrag.terminPasstNicht ? (
          <p className="meta passt-nicht" role="status">
            Sie haben uns am {zeitpunktText(auftrag.terminPasstNicht)} geschrieben, dass der Termin nicht passt. Wir melden uns bei Ihnen.
          </p>
        ) : (
          <p className="meta passt-nicht">
            Kommt Ihnen später etwas dazwischen?{" "}
            <button type="button" className="textlink" onClick={() => z.oeffnen("passt")}>
              Bescheid geben, dass der Termin nicht passt
            </button>
          </p>
        )
      ) : null}
    </section>
  );
}

/** „Vertrag widerrufen“: nur Privatkunden; innerhalb der Frist mit Knopf, nach dem Widerruf die Auskunft über den Eingang */
function Widerruf(props: { z: AuftragZustand }) {
  const { z } = props;
  const { auftrag } = z;
  const titelId = useId();
  const bis = auftrag.widerrufBis;
  if (z.stand.art !== "privat" || !bis || (!auftrag.widerruf && z.stand.heute > bis)) return null;
  return (
    <section className="abschnitt auftrag-widerruf" aria-labelledby={titelId}>
      <h2 id={titelId}>Vertrag widerrufen</h2>
      {auftrag.widerruf ? (
        <div className="hinweis" role="status">
          <p>Ihr Widerruf ist eingegangen am {zeitpunktText(auftrag.widerruf)}.</p>
          <p className="klein">Die Eingangsbestätigung bekommen Sie per E-Mail.</p>
        </div>
      ) : (
        <>
          {z.stand.inhalt.rechtstexte.geprueft ? null : (
            <p>
              <span className="rechts-entwurf">{ENTWURF}</span>
            </p>
          )}
          <p className="meta">Sie können diesen Vertrag bis zum {datumLang(bis)} ohne Angabe von Gründen widerrufen.</p>
          <button type="button" className="btn btn-leise btn-klein" onClick={() => z.oeffnen("widerruf")}>
            Vertrag widerrufen
          </button>
        </>
      )}
    </section>
  );
}

/** Die Dialoge, nur die, deren Knopf die Seite gerade zeigt */
function Dialoge(props: { z: AuftragZustand; annahme: AnnahmeKunde }) {
  const { z, annahme } = props;
  const { auftrag, stand } = z;
  const { rechtstexte, nummer } = stand.inhalt;
  const termin = auftrag.gewaehlt ?? annahme.termin;
  const widerrufbar = stand.art === "privat" && !auftrag.widerruf && auftrag.widerrufBis !== null && stand.heute <= auftrag.widerrufBis;
  const frueher = frueherMoeglich({ art: stand.art, sofortBeginnen: annahme.sofortBeginnen, auftrag, heute: stand.heute });
  const gemeinsam = { sendet: z.sendet, fehler: z.fehler, onZu: z.zu };
  return (
    <>
      {termin && !auftrag.widerruf && !auftrag.terminPasstNicht ? (
        <TerminPasstNicht
          {...gemeinsam}
          offen={z.dialog === "passt"}
          art="termin_passt_nicht"
          onSenden={(text) => void z.melden({ art: "termin_passt_nicht", text })}
        />
      ) : null}
      {widerrufbar ? (
        <WiderrufDialog
          {...gemeinsam}
          offen={z.dialog === "widerruf"}
          nummer={nummer}
          angenommenAm={annahme.angenommenAm}
          name={annahme.name}
          widerruf={{ text: rechtstexte.widerruf, geprueft: rechtstexte.geprueft }}
          onSenden={(name) => void z.melden({ art: "widerruf", name })}
        />
      ) : null}
      {frueher ? (
        <FrueherBeginnen
          {...gemeinsam}
          offen={z.dialog === "frueher"}
          name={annahme.name}
          geprueft={rechtstexte.geprueft}
          onSenden={(name) => void z.melden({ art: "sofort_beginnen", name, bestaetigt: true })}
        />
      ) : null}
    </>
  );
}

/**
 * „Ihr Auftrag“ nach der Annahme (abgenommener Entwurf, k-auftrag/k-telefon): Dank, der Termin groß mit der Zeitspanne des Blocks
 * und dem Ort (keine Ankunftszeit, keine Dauer), „früher beginnen“ für Privatkunden ohne „Sofort“, der leise Link „passt nicht“, die
 * Unterlagen und der Widerruf. Mit neuen Vorschlägen des Betriebs zeigt dieselbe Adresse „Neuer Termin“. `gerade`: eben angenommen;
 * die Bestätigung wird dann angesagt.
 */
export function AuftragSeite(props: { token: string; stand: AngebotSeitenStand; gerade?: boolean }) {
  const { token } = props;
  const z = useAuftrag(token, props.stand);
  const unterlagenId = useId();
  const { inhalt, annahme } = z.stand;
  if (!annahme) return null;
  const { auftrag } = z;
  if (auftrag.neueTermine.length > 0 && !auftrag.gewaehlt && !auftrag.widerruf) return <NeueTermine z={z} />;
  const gesamt = summeMitOptionen(inhalt, annahme.optionen);
  const dazu = inhalt.zeilen.filter((t) => t.optional && annahme.optionen.includes(t.nr)).map((t) => t.text);
  return (
    <KundeRahmen titel="Ihr Auftrag" klasse="annahme auftrag">
      <div className="auftrag-raster">
        <p className="lead auftrag-dank" role={props.gerade ? "status" : undefined}>
          Vielen Dank, {annahme.name}. Sie haben das Angebot {inhalt.nummer} am {datumLang(tagVon(annahme.angenommenAm))}
          {WEG[annahme.weg ?? "online"]} angenommen.
        </p>
        <TerminKarte z={z} annahme={annahme} />
        <div className="auftrag-seite">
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
            {z.stand.anlage ? (
              <div className="zeile">
                <a href={angebotAdresse(token, "anlage")} target="_blank" rel="noopener noreferrer">
                  Aufstellung der Mengen (PDF)
                </a>
              </div>
            ) : null}
            <Rechtstexte texte={inhalt.rechtstexte} art={z.stand.art} />
          </section>
          <Widerruf z={z} />
          <Frage telefon={z.stand.telefon} />
        </div>
      </div>
      <Dialoge z={z} annahme={annahme} />
    </KundeRahmen>
  );
}
