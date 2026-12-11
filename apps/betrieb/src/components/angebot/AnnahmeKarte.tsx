// Karte „Annahme“ auf der Seite „Angebot in Haben“, sobald der Kunde angenommen hat (online oder von Hand eingetragen): wer, wann, auf
// welchem Weg, Termin oder „Termin folgt“, ob Haben Bescheid weiß und wo die Bestätigung steht. Kam sie nicht per Mail an (keine
// Adresse, oder der Lauf hat aufgegeben): „Bestätigung drucken“, „Übergeben“ und, wenn es eine Adresse gibt, „Bestätigung erneut senden“.
import { useEffect, useId, useRef } from "react";
import type { BlockZeiten } from "../../lib/annahme.ts";
import { terminText } from "../../lib/annahme-anzeige.ts";
import { formatDatumZeit } from "../../lib/datum.ts";
import type { StatusAnzeige } from "../../lib/eingang-stand.ts";
import { useAktion } from "../../lib/use-aktion.ts";
import { bestaetigungErneutFn, bestaetigungZugestelltFn } from "../../server/functions/versand.ts";
import type { AnnahmeAnzeige } from "../../server/versand/seite-annahme.ts";
import { MeldungBanner } from "../MeldungBanner.tsx";
import { Status } from "../StatusAnzeige.tsx";

const WEG: Record<AnnahmeAnzeige["weg"], string> = { online: "online", telefon: "am Telefon", email: "per E-Mail", persoenlich: "persönlich" };
const ANGENOMMEN: StatusAnzeige = { wort: "Angenommen", ton: "ok" };
const FEHLT: StatusAnzeige = { wort: "Bestätigung fehlt", ton: "warn", stufe: "notice" };

type Props = {
  a: AnnahmeAnzeige;
  zeiten: BlockZeiten;
  onGeaendert: () => Promise<unknown>;
  /** Gerade eben von Hand eingetragen: Die Karte nimmt den Fokus (der Knopf, der den Dialog öffnete, ist weg) und sagt, was geschah */
  frisch: { bestaetigung: "verschickt" | "offen" } | null;
};

function bestaetigungText(a: AnnahmeAnzeige): string {
  const b = a.bestaetigung;
  if (b.stand === "zugestellt")
    return b.an ? `verschickt am ${formatDatumZeit(b.am ?? a.angenommenAm)} an ${b.an}` : `übergeben am ${formatDatumZeit(b.am ?? a.angenommenAm)}`;
  if (b.stand === "unterwegs" && !a.verarbeitet) return "folgt, sobald der Auftrag angelegt ist";
  if (b.stand === "unterwegs") return `noch nicht angekommen${b.fehler ? ` (${b.fehler})` : ""}; Betrieb versucht es weiter`;
  return "noch nicht zugestellt";
}

/** Der Satz über den Knöpfen, wenn die Bestätigung beim Inhaber liegt */
function fehltText(a: AnnahmeAnzeige): string {
  if (a.bestaetigung.stand === "ohne_adresse")
    return "Bestätigung noch nicht zugestellt. Der Kunde hat keine E-Mail-Adresse: Drucke die Bestätigung aus, übergib sie und trage dann „Übergeben“ ein.";
  const grund = a.bestaetigung.fehler ? ` Zuletzt: ${a.bestaetigung.fehler}.` : "";
  return `Bestätigung noch nicht zugestellt. Betrieb hat es 24 Stunden lang versucht und aufgehört.${grund} Sende sie erneut, oder drucke sie aus und übergib sie.`;
}

export function AnnahmeKarte(p: Props) {
  const { a } = p;
  const titelId = useId();
  const titel = useRef<HTMLHeadingElement>(null);
  const { busy, meldung, setMeldung, run } = useAktion();
  const fehlt = a.bestaetigung.stand === "ohne_adresse" || a.bestaetigung.stand === "aufgegeben";
  useEffect(() => {
    if (p.frisch) titel.current?.focus();
  }, [p.frisch]);

  const uebergeben = () =>
    void run(async () => {
      await bestaetigungZugestelltFn({ data: a.id });
      await p.onGeaendert();
    });
  const erneut = () =>
    void run(async () => {
      const r = await bestaetigungErneutFn({ data: a.id });
      await p.onGeaendert();
      setMeldung(r.ok ? { ton: "ok", text: "Die Bestätigung ist verschickt." } : { ton: "danger", text: `Die Bestätigung kam wieder nicht an: ${r.grund}` });
    });
  const nachweis = `/dateien/annahme/${a.id}/nachweis`;
  return (
    <section className="card vs-stand" aria-labelledby={titelId}>
      <div className="vorgang-karte-kopf">
        <h2 id={titelId} ref={titel} tabIndex={-1}>
          Annahme
        </h2>
        <Status status={fehlt ? FEHLT : ANGENOMMEN} />
      </div>
      {p.frisch ? (
        <p className="banner banner-ok" role="status">
          Die Zusage ist eingetragen und der Auftrag angelegt.
          {p.frisch.bestaetigung === "verschickt" ? " Die Bestätigung ist verschickt." : ""}
        </p>
      ) : null}
      <dl className="vs-fakten">
        <dt>Von</dt>
        <dd>{a.name}</dd>
        <dt>Angenommen</dt>
        <dd>
          {formatDatumZeit(a.angenommenAm)}, {WEG[a.weg]}
        </dd>
        <dt>Termin</dt>
        <dd>{a.termin ? `${terminText(a.termin, p.zeiten)}${a.verarbeitet ? " · auf der Plantafel" : ""}` : "Termin folgt"}</dd>
        <dt>Haben</dt>
        <dd>
          <Status status={a.habenGemeldet ? { wort: "Haben informiert", ton: "ok" } : { wort: "Haben noch nicht informiert", ton: "warn" }} />
        </dd>
        <dt>Bestätigung</dt>
        <dd>{bestaetigungText(a)}</dd>
        {a.verarbeitet ? (
          <>
            <dt>Nachweis</dt>
            <dd>
              <a href={nachweis} target="_blank" rel="noopener noreferrer">
                Nachweis (PDF)
              </a>
            </dd>
          </>
        ) : null}
      </dl>
      {fehlt ? (
        <p className={`banner ${a.bestaetigung.stand === "aufgegeben" ? "banner-danger" : "banner-warn"}`} role="status">
          {fehltText(a)}
        </p>
      ) : null}
      <MeldungBanner meldung={meldung} />
      {fehlt ? (
        <div className="actions vs-knoepfe">
          <a className="btn" href={nachweis} target="_blank" rel="noopener noreferrer">
            Bestätigung drucken
          </a>
          <button type="button" className={a.bestaetigung.stand === "ohne_adresse" ? "btn btn-primary" : "btn"} disabled={busy} onClick={uebergeben}>
            Übergeben
          </button>
          {a.bestaetigung.stand === "aufgegeben" ? (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={erneut}>
              {busy ? "Wird gesendet …" : "Bestätigung erneut senden"}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
