import { useRef, useState } from "react";
import { whatsappAdresse, whatsappText } from "../../lib/anfrage-seite.ts";
import { formatDatum, formatDatumZeit } from "../../lib/datum.ts";
import { copyText } from "../../lib/zwischenablage.ts";
import type { AnfrageDetail, LinkDetail, MailZeile } from "../../server/anfragen/detail.ts";
import { ConfirmDialog } from "../ConfirmDialog.tsx";
import { Field } from "../Field.tsx";

/** Der eben erstellte Link; nur jetzt bekannt, der Server speichert nur den Hash */
export type NeuerLink = { adresse: string; gueltigBis: Date };

const KOPIERT = {
  ok: "Link kopiert.",
  vonHand: "Der Browser lässt nicht in die Zwischenablage schreiben. Der Link ist markiert; kopiere ihn von Hand.",
} as const;

/** Stand des Links in Worten, wie die Zeilen der Tokens in Haben: Zustand, dann Fristen und Nutzung */
function standZeilen(l: LinkDetail | null): { label: string; wert: string }[] {
  if (!l) return [{ label: "Stand", wert: "Noch kein Foto-Link" }];
  const benutzt = { label: "Zuletzt benutzt", wert: l.zuletztBenutztAm ? formatDatumZeit(l.zuletztBenutztAm) : "noch nicht geöffnet" };
  switch (l.stand) {
    case "erledigt":
      return [{ label: "Abgeschickt am", wert: formatDatumZeit(l.erledigtAm ?? l.erstelltAm) }, benutzt];
    case "gesperrt":
      return [{ label: "Gesperrt am", wert: formatDatumZeit(l.gesperrtAm ?? l.erstelltAm) }, benutzt];
    case "abgelaufen":
      return [{ label: "Abgelaufen am", wert: formatDatum(l.gueltigBis) }, benutzt];
    default:
      return [{ label: "Gültig bis", wert: formatDatum(l.gueltigBis) }, benutzt];
  }
}

const mailText = (m: MailZeile) => `${formatDatumZeit(m.erstelltAm)} an ${m.an}: ${m.ok ? "gesendet" : `nicht gesendet (${m.fehler ?? "unbekannt"})`}`;

/** Der neue Link einmalig zum Kopieren, am Handy auch zum Teilen per WhatsApp (ohne Telefonnummer) */
function NeuerLinkFeld({ neu, name }: { neu: NeuerLink; name: string }) {
  const feld = useRef<HTMLInputElement>(null);
  const [kopiert, setKopiert] = useState<keyof typeof KOPIERT | null>(null);

  async function kopieren() {
    const ok = await copyText(neu.adresse);
    setKopiert(ok ? "ok" : "vonHand");
    if (!ok) {
      feld.current?.select();
      feld.current?.focus();
    }
  }

  async function teilen() {
    const text = whatsappText(name, neu.adresse);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ text });
        return;
      } catch (e) {
        // Abgebrochen: nichts weiter; sonst über wa.me
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    window.open(whatsappAdresse(text), "_blank", "noopener");
  }

  return (
    <div className="stack neuer-link">
      <Field label="Neuer Foto-Link" hint={<>Wird nur jetzt angezeigt, gültig bis {formatDatum(neu.gueltigBis)}. Ein neuer Link ersetzt ihn.</>}>
        {(control) => (
          <input
            {...control}
            ref={feld}
            readOnly
            className="mono"
            value={neu.adresse}
            onFocus={(e) => e.currentTarget.select()}
            onClick={(e) => e.currentTarget.select()}
          />
        )}
      </Field>
      <div className="actions">
        <button type="button" className="btn" onClick={() => void kopieren()}>
          {kopiert === "ok" ? "Kopiert" : "Link kopieren"}
        </button>
        <button type="button" className="btn nur-handy" onClick={() => void teilen()}>
          Per WhatsApp teilen
        </button>
      </div>
      <span role="status" className={kopiert === "vonHand" ? "small" : "visually-hidden"}>
        {kopiert ? KOPIERT[kopiert] : ""}
      </span>
    </div>
  );
}

/**
 * Foto-Link: Stand, Senden bzw. neu Erstellen (mit Rückfrage, wenn es schon einen gibt), Sperren (mit Rückfrage), der neue Link
 * einmalig zum Kopieren und die letzten Mails. Das Ergebnis der Mail meldet die Seite.
 */
export function FotoLinkKarte(props: {
  anfrage: Pick<AnfrageDetail, "name" | "email" | "link" | "mails"> & { mailEingerichtet: boolean };
  neu: NeuerLink | null;
  busy: boolean;
  onSenden: (perMail: boolean) => void;
  onSperren: () => void;
}) {
  const { link, email, mails, mailEingerichtet } = props.anfrage;
  const [perMail, setPerMail] = useState(email !== null);
  const [frage, setFrage] = useState<"neu" | "sperren" | null>(null);
  const knopf = link ? "Neuen Foto-Link erstellen" : perMail ? "Foto-Link senden" : "Foto-Link erstellen";

  return (
    <section className="card anfrage-link" aria-labelledby="link-titel">
      <h2 id="link-titel">Foto-Link</h2>
      <dl className="fakten fakten-zeilen">
        {standZeilen(link).map((z) => (
          <div key={z.label}>
            <dt>{z.label}</dt>
            <dd>{z.wert}</dd>
          </div>
        ))}
      </dl>
      {props.neu ? <NeuerLinkFeld neu={props.neu} name={props.anfrage.name} /> : null}
      <label className="checkbox">
        <input type="checkbox" checked={perMail && email !== null} disabled={email === null || props.busy} onChange={(e) => setPerMail(e.target.checked)} />
        <span>
          per E-Mail senden
          {email ? <span className="small muted"> an {email}</span> : <span className="small muted"> (keine E-Mail-Adresse)</span>}
        </span>
      </label>
      {perMail && email && !mailEingerichtet ? <p className="small muted">Kein E-Mail-Zugang eingerichtet: Die Mail geht nicht raus, der Link schon.</p> : null}
      <div className="actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={props.busy}
          onClick={() => (link ? setFrage("neu") : props.onSenden(perMail && email !== null))}
        >
          {knopf}
        </button>
        {link?.stand === "offen" ? (
          <button type="button" className="btn" disabled={props.busy} onClick={() => setFrage("sperren")}>
            Sperren
          </button>
        ) : null}
      </div>
      {mails.length > 0 ? (
        <div className="link-mails">
          <h3>Mails</h3>
          <ul>
            {mails.map((m) => (
              <li key={`${new Date(m.erstelltAm).toISOString()}-${m.an}`} className={m.ok ? "small muted" : "small fehler-text"}>
                {mailText(m)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <ConfirmDialog
        open={frage === "neu"}
        title="Neuen Foto-Link erstellen?"
        confirmLabel={perMail && email ? "Erstellen und senden" : "Erstellen"}
        onConfirm={() => props.onSenden(perMail && email !== null)}
        onClose={() => setFrage(null)}
      >
        <p>Der bisherige Link funktioniert dann nicht mehr.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={frage === "sperren"}
        title="Foto-Link sperren?"
        confirmLabel="Sperren"
        danger
        onConfirm={props.onSperren}
        onClose={() => setFrage(null)}
      >
        <p>Der Kunde kann den Link danach nicht mehr öffnen. Einen neuen Link kannst du jederzeit erstellen.</p>
      </ConfirmDialog>
    </section>
  );
}
