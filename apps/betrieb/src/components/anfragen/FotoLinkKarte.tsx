import { useRef, useState } from "react";
import { FOTO_LINK_ABGESAGT } from "../../lib/anfrage.ts";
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

/** Satz über dem Foto-Link, solange keine Fotos da sind (Reiter „Fotos“) */
function leerSatz(l: LinkDetail | null): string {
  if (!l) return "Noch keine Fotos. Mit einem Foto-Link schickt dir der Kunde Fotos und Angaben selbst.";
  const benutzt = l.zuletztBenutztAm ? `zuletzt geöffnet am ${formatDatum(l.zuletztBenutztAm)}` : "noch nicht geöffnet";
  switch (l.stand) {
    case "erledigt":
      return `Noch keine Fotos. Der Kunde hat am ${formatDatum(l.erledigtAm ?? l.erstelltAm)} ohne Fotos abgeschickt.`;
    case "gesperrt":
      return `Noch keine Fotos. Der Foto-Link ist seit ${formatDatum(l.gesperrtAm ?? l.erstelltAm)} gesperrt.`;
    case "abgelaufen":
      return `Noch keine Fotos. Der Foto-Link vom ${formatDatum(l.erstelltAm)} ist am ${formatDatum(l.gueltigBis)} abgelaufen, ${benutzt}.`;
    default:
      return `Noch keine Fotos. Der Foto-Link ging am ${formatDatum(l.erstelltAm)} raus und gilt bis ${formatDatum(l.gueltigBis)}, ${benutzt}.`;
  }
}

type LinkAktion = { text: string; onClick: () => void };
type Ausloeser = { neu: () => void; senden: (perMail: boolean) => void; sperren: () => void };

/**
 * Aktionen zum Link. In der Zeile klein („neu senden · sperren“); ohne Fotos als Knöpfe, der wichtigste („Foto-Link noch einmal
 * senden“) zuletzt und schlicht: Der Hauptknopf steht im Kopf.
 */
function linkAktionen(link: LinkDetail | null, email: boolean, alsKnoepfe: boolean, x: Ausloeser): LinkAktion[] {
  if (link) {
    const sperren = link.stand === "offen" ? [{ text: alsKnoepfe ? "Sperren" : "sperren", onClick: x.sperren }] : [];
    if (!alsKnoepfe) return [{ text: email ? "neu senden" : "neu erstellen", onClick: x.neu }, ...sperren];
    return [...sperren, { text: email ? "Foto-Link noch einmal senden" : "Foto-Link neu erstellen", onClick: x.neu }];
  }
  const erstellen = {
    text: alsKnoepfe && email ? "Nur Link erstellen" : alsKnoepfe ? "Foto-Link erstellen" : "Link erstellen",
    onClick: () => x.senden(false),
  };
  const perMail = { text: alsKnoepfe ? "Foto-Link senden" : "per E-Mail senden", onClick: () => x.senden(true) };
  if (!email) return [erstellen];
  return alsKnoepfe ? [erstellen, perMail] : [perMail, erstellen];
}

/** Stand des Links: ohne Fotos ein Satz mit Knöpfen darunter, sonst eine Zeile mit kleinen Aktionen */
function LinkKopf(props: { link: LinkDetail | null; ohneFotos: boolean; aktionen: LinkAktion[]; busy: boolean; gesperrt: boolean }) {
  if (props.ohneFotos) {
    return (
      <>
        <h2>Fotos</h2>
        <p className="vorgang-leer">{props.gesperrt ? "Noch keine Fotos." : leerSatz(props.link)}</p>
        {props.aktionen.length > 0 ? (
          <div className="actions">
            {props.aktionen.map((a) => (
              <button key={a.text} type="button" className="btn" disabled={props.busy} onClick={a.onClick}>
                {a.text}
              </button>
            ))}
          </div>
        ) : null}
      </>
    );
  }
  return (
    <p className="small foto-link-zeile">
      Foto-Link: <span className="muted">{standText(props.link)}</span>
      {props.aktionen.map((a) => (
        <span key={a.text}>
          {" · "}
          <button type="button" className="link-knopf" disabled={props.busy} onClick={a.onClick}>
            {a.text}
          </button>
        </span>
      ))}
    </p>
  );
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
 * Warum es keinen Foto-Link (mehr) gibt: Die Anfrage ist abgesagt (der Server lehnt ihn ab), oder es gibt einen Auftrag, auch einen
 * stornierten: Die Fotos dienen dem Angebot. Die vorhandenen Fotos bleiben sichtbar. null: Der Link geht.
 */
function ohneLinkGrund(a: Pick<AnfrageDetail, "status" | "eingang">): string | null {
  if (a.status === "abgesagt") return FOTO_LINK_ABGESAGT;
  const t = a.eingang.auftrag;
  if (!t) return null;
  return t.status === "storniert"
    ? "Der Auftrag ist storniert; einen Foto-Link braucht es dafür nicht mehr."
    : "Der Kunde hat angenommen; einen Foto-Link braucht es nicht mehr.";
}

/**
 * Foto-Link als eine Zeile: „Foto-Link: gültig bis … · neu senden · sperren“. Ohne Fotos (`ohneFotos`, Reiter „Fotos“) stattdessen
 * ein Satz zum Link und die Aktionen als Knöpfe. Ohne Link „per E-Mail senden“ bzw. „Link erstellen“;
 * „neu senden“ fragt vorher (der alte Link endet dann), mit der Wahl „per E-Mail“. Der neue Link steht einmalig zum Kopieren darunter,
 * eine fehlgeschlagene letzte Mail ebenfalls. Das Ergebnis der Mail meldet die Seite. Einer abgesagten Anfrage bietet die Karte keinen
 * Link an (der Server lehnt ihn ab), sondern sagt, dass „Wieder öffnen“ ihn freigibt.
 */
export function FotoLinkKarte(props: {
  anfrage: Pick<AnfrageDetail, "name" | "email" | "link" | "mails" | "status" | "eingang"> & { mailEingerichtet: boolean };
  neu: NeuerLink | null;
  busy: boolean;
  onSenden: (perMail: boolean) => void;
  onSperren: () => void;
  ohneFotos?: boolean;
}) {
  const { link, email, mails, mailEingerichtet } = props.anfrage;
  const [perMail, setPerMail] = useState(email !== null);
  const [frage, setFrage] = useState<"neu" | "sperren" | null>(null);
  // Die Karte kennt nur die Mails mit dem Foto-Link; die Benachrichtigungen an den Inhaber gehören nicht hierher
  const letzte = mails.find((m) => m.art === "foto_link");
  const ohneFotos = props.ohneFotos === true;
  // Abgesagt oder mit Auftrag: kein neuer Link und nichts zu sperren, nur der Satz, warum
  const grund = ohneLinkGrund(props.anfrage);
  const ausloeser = { neu: () => setFrage("neu"), senden: props.onSenden, sperren: () => setFrage("sperren") };
  const aktionen = grund ? [] : linkAktionen(link, email !== null, ohneFotos, ausloeser);

  return (
    <section id="foto-link" className="anfrage-teil anfrage-link" aria-label="Foto-Link">
      <LinkKopf link={link} ohneFotos={ohneFotos} aktionen={aktionen} busy={props.busy} gesperrt={grund !== null} />
      {grund ? <p className="small muted">{grund}</p> : null}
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
