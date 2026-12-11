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

/** Stand des Links in einer Zeile: Zustand, dazu Frist bzw. Nutzung */
function standText(l: LinkDetail | null): string {
  if (!l) return "noch keiner";
  const benutzt = l.zuletztBenutztAm ? `zuletzt geöffnet ${formatDatum(l.zuletztBenutztAm)}` : "noch nicht geöffnet";
  switch (l.stand) {
    case "erledigt":
      return `abgeschickt am ${formatDatum(l.erledigtAm ?? l.erstelltAm)}`;
    case "gesperrt":
      return `gesperrt am ${formatDatum(l.gesperrtAm ?? l.erstelltAm)}`;
    case "abgelaufen":
      return `abgelaufen am ${formatDatum(l.gueltigBis)} · ${benutzt}`;
    default:
      return `gültig bis ${formatDatum(l.gueltigBis)} · ${benutzt}`;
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
 * Foto-Link als eine Zeile: „Foto-Link: gültig bis … · neu senden · sperren“. Ohne Link „per E-Mail senden“ bzw. „Link erstellen“;
 * „neu senden“ fragt vorher (der alte Link endet dann), mit der Wahl „per E-Mail“. Der neue Link steht einmalig zum Kopieren darunter,
 * eine fehlgeschlagene letzte Mail ebenfalls. Das Ergebnis der Mail meldet die Seite.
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
  // Die Karte kennt nur die Mails mit dem Foto-Link; die Benachrichtigungen an den Inhaber gehören nicht hierher
  const letzte = mails.find((m) => m.art === "foto_link");
  const aktionen: { text: string; onClick: () => void }[] = link
    ? [
        { text: email ? "neu senden" : "neu erstellen", onClick: () => setFrage("neu") },
        ...(link.stand === "offen" ? [{ text: "sperren", onClick: () => setFrage("sperren") }] : []),
      ]
    : [
        ...(email ? [{ text: "per E-Mail senden", onClick: () => props.onSenden(true) }] : []),
        { text: "Link erstellen", onClick: () => props.onSenden(false) },
      ];

  return (
    <section id="foto-link" className="anfrage-teil anfrage-link" aria-label="Foto-Link">
      <p className="small foto-link-zeile">
        Foto-Link: <span className="muted">{standText(link)}</span>
        {aktionen.map((a) => (
          <span key={a.text}>
            {" · "}
            <button type="button" className="link-knopf" disabled={props.busy} onClick={a.onClick}>
              {a.text}
            </button>
          </span>
        ))}
      </p>
      {props.neu ? <NeuerLinkFeld neu={props.neu} name={props.anfrage.name} /> : null}
      {letzte && !letzte.ok ? <p className="small fehler-text">Letzte Mail {mailText(letzte)}</p> : null}
      <ConfirmDialog
        open={frage === "neu"}
        title="Neuen Foto-Link erstellen?"
        confirmLabel={perMail && email ? "Erstellen und senden" : "Erstellen"}
        onConfirm={() => props.onSenden(perMail && email !== null)}
        onClose={() => setFrage(null)}
      >
        <p>Der bisherige Link funktioniert dann nicht mehr.</p>
        {email ? (
          <label className="checkbox">
            <input type="checkbox" checked={perMail} onChange={(e) => setPerMail(e.target.checked)} />
            <span>
              per E-Mail senden <span className="small muted">an {email}</span>
            </span>
          </label>
        ) : null}
        {perMail && email && !mailEingerichtet ? (
          <p className="small muted">Kein E-Mail-Zugang eingerichtet: Die Mail geht nicht raus, der Link schon.</p>
        ) : null}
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
