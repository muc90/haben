// Karte „Auftrag“ im Reiter Termine einer Anfrage (Entwurf phase-6-annahme.html, „i-auftrag“): Stand als Punkt und Wort (das des Eingangs), Meldungen des
// Kunden mit „Erledigt“, ein offener Widerruf mit „stornieren“ und leise „Erledigt, Auftrag bleibt“, Termin, Vorschläge und Angaben der Annahme, nach dem Storno Grund,
// Haben und die Mail an den Kunden. Keine Hauptaktion: Die eine steht im Kopf der Seite; „Auftrag stornieren …“ ist rot und fragt nach.
import { useId } from "react";
import type { MeldungArt } from "../../lib/annahme.ts";
import { euro, tagMonat, terminText, zeitpunktText } from "../../lib/annahme-anzeige.ts";
import { type AuftragLage, kartenStatus, neueVorschlaegeMoeglich, offeneMeldung, STORNO_GRUND_TEXT } from "../../lib/auftrag-stand.ts";
import { deutscherTag, formatDatum, formatDatumZeit, formatTagMonat } from "../../lib/datum.ts";
import type { EingangStand } from "../../lib/eingang-stand.ts";
import { montagVon } from "../../lib/plan/woche.ts";
import type { AuftragKarteDaten, AuftragMeldung } from "../../server/versand/auftrag-karte.ts";
import { Status } from "../StatusAnzeige.tsx";

export type AuftragKarteProps = {
  k: AuftragKarteDaten;
  /** Der Stand der Arbeit der Seite (`standOhneWiedervorlage`): Statuswort und Ton der Karte kommen daher, wie im Kopf und im Eingang */
  stand: EingangStand;
  busy: boolean;
  onStornieren: () => void;
  onVorschlaege: () => void;
  onErledigt: (meldungId: string) => void;
  /** „Erledigt, Auftrag bleibt“ am offenen Widerruf (die Seite fragt vorher nach) */
  onWiderrufBleibt: (meldungId: string) => void;
};

const WEG = { online: "online", telefon: "am Telefon", email: "per E-Mail", persoenlich: "persönlich" } as const;
const MELDUNG: Record<MeldungArt, string> = {
  termin_passt_nicht: "Termin passt nicht",
  neue_termine: "Keiner der neuen Termine passt",
  sofort_beginnen: "Früher beginnen verlangt",
  widerruf: "Widerruf",
};

/** Was die reinen Regeln (lib/auftrag-stand.ts) von der Karte brauchen */
export const lageVon = (k: AuftragKarteDaten): AuftragLage => ({
  status: k.status,
  storniertAm: k.storniertAm,
  termin: k.termin,
  ausgefallenAm: k.ausgefallenAm,
  gewaehlt: k.gewaehlt,
  vorschlaege: k.vorschlaege,
  meldungen: k.meldungen,
});

const offen = (k: AuftragKarteDaten) => k.meldungen.filter((m) => m.bearbeitetAm === null && m.art !== "widerruf");

/** Der offene Widerruf, wie im Entwurf eine getönte Meldung mit der einen Aktion */
function Widerruf({ k, m, p }: { k: AuftragKarteDaten; m: AuftragMeldung; p: AuftragKarteProps }) {
  const spaet = k.widerrufBis !== null && deutscherTag(m.erstelltAm) > k.widerrufBis;
  const termin = k.termin ? ` Der Termin am ${terminText(k.termin, k.zeiten)} steht noch auf der Plantafel.` : "";
  return (
    <div className="auftrag-meldung dringend">
      <strong>Widerruf eingegangen am {zeitpunktText(m.erstelltAm.toISOString())}</strong>
      <span>
        {m.name ?? k.name} hat den Vertrag online widerrufen.
        {spaet && k.widerrufBis ? ` Das war nach dem letzten Tag der Frist (${tagMonat(k.widerrufBis)}); ob er gilt, entscheidest du.` : ""}
        {termin}
      </span>
      <div className="actions">
        <button type="button" className="btn btn-sm btn-danger" disabled={p.busy} onClick={p.onStornieren} data-schritt-ziel="widerruf">
          Widerruf bestätigen und stornieren …
        </button>
        <button type="button" className="btn btn-sm" disabled={p.busy} onClick={() => p.onWiderrufBleibt(m.id)}>
          Erledigt, Auftrag bleibt …
        </button>
      </div>
      {offen(k).map((o) => (
        <p key={o.id} className="small muted">
          Überholt durch den Widerruf: „{MELDUNG[o.art]}“ vom {formatTagMonat(o.erstelltAm)}
          {o.text ? ` („${o.text}“)` : ""}
        </p>
      ))}
    </div>
  );
}

/** Ein Widerruf, den der Inhaber ohne Storno erledigt hat: der Auftrag läuft weiter, die Karte sagt es leise */
function WiderrufErledigt({ k }: { k: AuftragKarteDaten }) {
  const w = k.meldungen.filter((m) => m.art === "widerruf" && m.bearbeitetAm !== null).at(-1);
  return w ? <p className="small muted">Widerruf vom {formatDatum(w.erstelltAm)} erledigt, Auftrag besteht weiter.</p> : null;
}

/** Offene Meldungen des Kunden, je mit „Erledigt“; auch im Reiter Termine, solange der Auftrag noch nicht angelegt ist */
export function MeldungZeilen(p: { meldungen: AuftragMeldung[]; busy: boolean; onErledigt: (meldungId: string) => void }) {
  return p.meldungen.map((m) => (
    <div key={m.id} className="auftrag-meldung">
      <div className="auftrag-meldung-kopf">
        <span>
          <strong>{MELDUNG[m.art]}</strong>
          <span className="muted"> · am {zeitpunktText(m.erstelltAm.toISOString())}</span>
        </span>
        <button type="button" className="btn btn-sm" disabled={p.busy} onClick={() => p.onErledigt(m.id)}>
          Erledigt
        </button>
      </div>
      {m.text ? <p className="vorgang-zitat">{m.text}</p> : null}
    </div>
  ));
}

const Meldungen = ({ k, p }: { k: AuftragKarteDaten; p: AuftragKarteProps }) => <MeldungZeilen meldungen={offen(k)} busy={p.busy} onErledigt={p.onErledigt} />;

/** Nach dem Storno: Haben und die Mail an den Kunden, was davon noch beim Inhaber liegt */
function NachStorno({ k }: { k: AuftragKarteDaten }) {
  const m = k.stornoMail;
  return (
    <>
      {k.habenGemeldet ? null : k.habenFehler?.art === "abgelehnt" ? (
        <p className="banner banner-danger" role="status">
          Haben lehnt die Änderung ab: {k.habenFehler.text}. Stelle es in Haben von Hand richtig.
        </p>
      ) : (
        <p className="banner banner-warn" role="status">
          Haben noch nicht informiert. Betrieb meldet die Absage, sobald Haben erreichbar ist.
        </p>
      )}
      {m && !m.ok ? (
        <p className="banner banner-warn" role="status">
          Die Mail an {m.an} kam nicht an: {m.fehler ?? "unbekannt"}. Sag dem Kunden selbst, dass der Auftrag storniert ist.
        </p>
      ) : null}
      {!m && k.kundeMail ? (
        <p className="banner banner-warn" role="status">
          Zum Storno ging keine Mail an den Kunden. Sag ihm selbst, dass der Auftrag storniert ist.
        </p>
      ) : null}
      {!m && !k.kundeMail ? (
        <p className="banner banner-warn" role="status">
          Der Kunde hat keine E-Mail-Adresse. Sag ihm selbst, dass der Auftrag storniert ist.
        </p>
      ) : null}
    </>
  );
}

function TerminZeile({ k }: { k: AuftragKarteDaten }) {
  if (k.status === "storniert") return <>entfällt</>;
  if (!k.termin) return <>{k.ausgefallenAm ? `Termin folgt (der ${tagMonat(k.ausgefallenAm)} fiel aus)` : "Termin folgt"}</>;
  return (
    <>
      {terminText(k.termin, k.zeiten)} · <a href={`/plan?woche=${montagVon(k.termin.datum)}`}>Plantafel</a>
    </>
  );
}

/** Je gewählter Option eine Zeile „Dazu gewählt: … (+ 37,50 €)“; auch auf der Karte „Annahme“ */
export function OptionenZeilen({ optionen }: { optionen: AuftragKarteDaten["optionen"] }) {
  return optionen.map((o) => (
    <dd key={o.nr} className="vs-option">
      Dazu gewählt: {o.text} (+ {euro(o.bruttoCent)})
    </dd>
  ));
}

/** Die Angaben der Annahme und des Termins */
function Fakten({ k }: { k: AuftragKarteDaten }) {
  return (
    <dl className="vs-fakten">
      <dt>Angenommen</dt>
      <dd>
        {formatDatumZeit(k.angenommenAm)}, {WEG[k.weg]}
        {k.nachweis ? (
          <>
            {" · "}
            <a href={`/dateien/annahme/${k.annahmeId}/nachweis`} target="_blank" rel="noopener noreferrer">
              Nachweis (PDF)
            </a>
          </>
        ) : null}
      </dd>
      <dt>Angebot</dt>
      <dd>
        {k.nummer} · {euro(k.summeCent)}
        {k.optionen.length > 0 ? " inkl. gewählter Optionen" : ""}
      </dd>
      <OptionenZeilen optionen={k.optionen} />
      {k.kundenart === "privat" ? (
        <>
          <dt>Beginn</dt>
          <dd>{k.sofortBeginnen ? "Sofort beginnen verlangt" : k.fruehestens ? `frühestens ab ${tagMonat(k.fruehestens)}` : "nach der Widerrufsfrist"}</dd>
        </>
      ) : null}
      <dt>Termin</dt>
      <dd>
        <TerminZeile k={k} />
      </dd>
      {k.gewaehlt ? (
        <>
          <dt>Gewählt</dt>
          <dd>{terminText(k.gewaehlt, k.zeiten)}, wird gleich eingetragen</dd>
        </>
      ) : null}
      {k.vorschlaege.length > 0 && k.status !== "storniert" ? (
        <>
          <dt>Vorschläge</dt>
          <dd>
            {k.vorschlaege.map((t) => terminText(t, k.zeiten)).join(" · ")}
            {offeneMeldung(k, "widerruf") ? " (für den Kunden ausgeblendet, Widerruf offen)" : ""}
          </dd>
        </>
      ) : null}
      {k.storniertAm && k.stornoGrund ? (
        <>
          <dt>Storniert</dt>
          <dd>
            {formatDatumZeit(k.storniertAm)} · {STORNO_GRUND_TEXT[k.stornoGrund]}
          </dd>
        </>
      ) : null}
      <dt>E-Mail</dt>
      <dd>{k.kundeMail ?? "keine Adresse"}</dd>
    </dl>
  );
}

/** Die Karte; die Dialoge (Storno, neue Vorschläge) öffnet die Seite über die Rückrufe */
export function AuftragKarte(p: AuftragKarteProps) {
  const { k } = p;
  const titelId = useId();
  const lage = lageVon(k);
  const widerruf = offeneMeldung(lage, "widerruf") ? k.meldungen.find((m) => m.art === "widerruf" && m.bearbeitetAm === null) : undefined;
  const laeuft = k.status === "offen" || k.status === "eingeplant";
  const detail = k.storniertAm ? `am ${formatTagMonat(k.storniertAm)}` : k.termin && laeuft ? terminText(k.termin, k.zeiten) : undefined;
  return (
    <section className="card vorgang-auftrag" aria-labelledby={titelId}>
      <div className="vorgang-karte-kopf">
        <h2 id={titelId}>Auftrag</h2>
        <Status status={kartenStatus(p.stand)} detail={detail} />
      </div>
      {k.status === "storniert" ? <NachStorno k={k} /> : null}
      {widerruf && laeuft ? <Widerruf k={k} m={widerruf} p={p} /> : <Meldungen k={k} p={p} />}
      {!widerruf && laeuft ? <WiderrufErledigt k={k} /> : null}
      <Fakten k={k} />
      {laeuft && !widerruf ? (
        <div className="actions">
          <button type="button" className="btn btn-danger" disabled={p.busy} onClick={p.onStornieren}>
            Auftrag stornieren …
          </button>
          {neueVorschlaegeMoeglich(lage) ? (
            <button type="button" className="btn" disabled={p.busy} onClick={p.onVorschlaege} data-schritt-ziel="vorschlaege">
              Neue Terminvorschläge schicken …
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
