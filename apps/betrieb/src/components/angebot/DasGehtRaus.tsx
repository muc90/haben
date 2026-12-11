// Rechte Spalte der Karte „Versenden“: was der Kunde bekommt (An, Betreff, Mailtext nur zum Lesen, Anhänge) und „Angebot senden“
// als letzter Knopf, davor „Kunde hat zugesagt …“. Ohne E-Mail-Adresse oder wenn Haben nicht antwortet, fehlt „Angebot senden“, und
// ein Satz sagt, warum.
import { useEffect, useId, useRef } from "react";
import type { VersandSeite } from "../../server/versand/seite.ts";

type Props = {
  s: VersandSeite;
  /** Mit Vorschlägen (sonst „Termine erst nach der Annahme“) */
  mitTerminen: boolean;
  busy: boolean;
  erneut: boolean;
  onAbbrechen: (() => void) | null;
  onSenden: () => void;
  /** Fehler der Auswahl links, auf den der Knopf zeigt */
  fehlerId?: string;
  /** Warum das Senden scheiterte; steht direkt über dem Knopf */
  sendeFehler?: string | null;
  /** Öffnet „Kunde hat zugesagt“; null, wenn eine Zusage von Hand nicht geht (Angebot so nicht zu verschicken, Haben antwortet nicht) */
  onZusage?: (() => void) | null;
};

/** Fehler beim Senden direkt über den Knöpfen; rollt am Handy dorthin, wenn er erscheint */
export function SendeFehler({ text }: { text: string | null | undefined }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (text) ref.current?.scrollIntoView({ block: "nearest" });
  }, [text]);
  if (!text) return null;
  return (
    <p ref={ref} className="banner banner-danger" role="alert">
      {text}
    </p>
  );
}

/**
 * Die Anhänge zum Ansehen: vor dem Senden die PDFs, die mitgehen (`/dateien/angebote/<id>`), danach die abgelegten Dateien des Versands,
 * also genau das, was der Kunde bekam (`/dateien/versand/<id>`)
 */
export function Anhaenge({ namen, basis }: { namen: string[]; basis: string }) {
  const [angebot, anlage] = namen;
  return (
    <>
      <a href={`${basis}/pdf`} target="_blank" rel="noopener noreferrer">
        {angebot}
      </a>
      <br />
      <a href={`${basis}/anlage`} target="_blank" rel="noopener noreferrer">
        {anlage}
      </a>
    </>
  );
}

/**
 * Solange die Rechtstexte nicht als geprüft markiert sind, sieht der Kunde Platzhalter (bzw. Entwürfe): ein Hinweis mit dem Weg zu den
 * Einstellungen. Senden und Zusage bleiben möglich; das entscheidet der Inhaber.
 */
export function RechtstexteHinweis({ geprueft }: { geprueft: boolean }) {
  if (geprueft) return null;
  return (
    <p className="banner banner-warn" role="status">
      Die Rechtstexte sind noch nicht geprüft; dein Kunde sieht Platzhalter. <a href="/einstellungen?bereich=rechtstexte">Einstellungen › Rechtstexte</a>
    </p>
  );
}

export function DasGehtRaus(p: Props) {
  const { s } = p;
  const titelId = useId();
  const an = s.email ?? (s.habenFehler ? "unbekannt, Haben antwortet nicht" : "keine E-Mail-Adresse in Haben");
  return (
    <aside className="vs-raus">
      <section className="card" aria-labelledby={titelId}>
        <h2 id={titelId}>Das geht raus</h2>
        <dl className="vs-fakten">
          <dt>An</dt>
          <dd className={s.email ? undefined : "muted"}>{an}</dd>
          <dt>Betreff</dt>
          <dd>{s.vorschau.betreff}</dd>
        </dl>
        <p className="vs-mailtext">{p.mitTerminen ? s.vorschau.mitTerminen : s.vorschau.ohneTermine}</p>
        <dl className="vs-fakten">
          <dt>Anhänge</dt>
          <dd>
            <Anhaenge namen={s.vorschau.anhaenge} basis={`/dateien/angebote/${s.angebotId}`} />
          </dd>
        </dl>
        {s.angebotFehler ? (
          <p className="banner banner-danger" role="alert">
            {s.angebotFehler}
          </p>
        ) : s.habenFehler ? (
          <p className="banner banner-danger" role="alert">
            {s.habenFehler} Senden geht erst wieder, wenn Haben antwortet. Lade die Seite dann neu.
          </p>
        ) : !s.email ? (
          <p className="banner banner-warn" role="status">
            Der Kunde hat keine E-Mail-Adresse. Trage die Zusage von Hand ein, oder trage die Adresse in Haben nach und lade die Seite neu.
          </p>
        ) : null}
        <RechtstexteHinweis geprueft={s.rechtstexteGeprueft} />
        <SendeFehler text={p.sendeFehler} />
        <div className="actions vs-knoepfe">
          {p.onAbbrechen ? (
            <button type="button" className="btn" disabled={p.busy} onClick={p.onAbbrechen}>
              Abbrechen
            </button>
          ) : null}
          {p.onZusage ? (
            // Ohne Adresse gibt es kein Senden: Dann ist die Zusage von Hand die Hauptaktion
            <button type="button" className={s.email ? "btn" : "btn btn-primary"} disabled={p.busy} onClick={p.onZusage}>
              Kunde hat zugesagt …
            </button>
          ) : null}
          {s.email && !s.angebotFehler ? (
            <button type="button" className="btn btn-primary" disabled={p.busy} aria-describedby={p.fehlerId} onClick={p.onSenden}>
              {p.busy ? "Wird gesendet …" : p.erneut ? "Erneut senden" : "Angebot senden"}
            </button>
          ) : null}
        </div>
      </section>
    </aside>
  );
}
