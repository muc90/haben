// Karte „Versand“ nach dem Versenden (Entwurf: „Verschickt, wartet auf Kunde“): wann an wen, Kundenart, Vorschläge, gültig bis,
// Anhänge (die abgelegten Dateien) und der Stand. Ist die Mail nicht angekommen, steht der Grund da und „Erneut senden“ schickt sie
// mit denselben Angaben. Abgelaufen, angenommen, ersetzt oder storniert: kein erneutes Senden. Offen oder abgelaufen: „Kunde hat
// zugesagt …“ für eine Zusage von Hand.
import { useId, useState } from "react";
import type { VersandStand as Stand } from "../../lib/annahme.ts";
import { formatDatum, formatDatumZeit } from "../../lib/datum.ts";
import type { StatusAnzeige } from "../../lib/eingang-stand.ts";
import { terminText } from "../../lib/termin-auswahl.ts";
import { fehlerText } from "../../lib/anfrage-seite.ts";
import { angebotVersendenFn } from "../../server/functions/versand.ts";
import type { MailErgebnis } from "../../server/mail/versand.ts";
import { Status } from "../StatusAnzeige.tsx";
import { Anhaenge, SendeFehler } from "./DasGehtRaus.tsx";
import type { VersendenProps } from "./VersendenKarte.tsx";

const STAND: Record<Stand, StatusAnzeige> = {
  offen: { wort: "Verschickt, wartet auf Kunde", ton: "info" },
  abgelaufen: { wort: "Abgelaufen", ton: "warn", stufe: "notice" },
  angenommen: { wort: "Angenommen", ton: "ok" },
  ersetzt: { wort: "Ersetzt", ton: "neutral" },
  storniert: { wort: "Storniert", ton: "danger" },
};

const MAIL_FEHLT: StatusAnzeige = { wort: "Mail nicht angekommen", ton: "warn", stufe: "urgent" };

type Props = VersendenProps & {
  /** Was das Senden auf dieser Seite gerade zurückgab; sonst gilt der letzte Versuch aus dem Protokoll */
  ergebnis: MailErgebnis | null;
  onErgebnis: (r: MailErgebnis) => void;
  onErneut: () => void;
  /** Öffnet „Kunde hat zugesagt“; null, wenn eine Zusage von Hand gerade nicht geht */
  onZusage: (() => void) | null;
};

export function VersandStand(p: Props) {
  const { s } = p;
  const v = s.versand;
  const titelId = useId();
  const [sendeFehler, setSendeFehler] = useState<string | null>(null);
  if (!v) return null;
  const an = v.mail?.an ?? s.email ?? "";
  // Was das Senden eben zurückgab, gilt vor dem Protokoll: Es setzte den Versand neu, ältere Mails zählen nicht mehr
  const mail = p.ergebnis ? (p.ergebnis.ok ? { ok: true, fehler: null, an } : { ok: false, fehler: p.ergebnis.grund, an }) : v.mail;
  const gescheitert = p.ergebnis ? !p.ergebnis.ok : v.mailGescheitert;
  // Eine Mail kam an, ein späterer Versuch scheiterte: nicht gescheitert, aber gesagt
  const wiederholtGescheitert = !gescheitert && mail !== null && !mail.ok && v.angekommenAn !== null;
  const offen = v.stand === "offen";
  // Auch abgelaufen: Der Kunde kann am Telefon noch zum alten Preis zusagen (der Dialog fragt danach)
  const zusage = (offen || v.stand === "abgelaufen") && p.onZusage;
  // So wie das Angebot in Haben steht (oder ohne Arbeitszeit), lässt es sich nicht verschicken: dann kein „Erneut senden“
  const senden = !s.angebotFehler;
  const nochmal = () =>
    void p.run(async () => {
      setSendeFehler(null);
      try {
        const r = await angebotVersendenFn({
          data: { angebotId: s.angebotId, kundenart: v.kundenart, termine: v.termine, termineSpaeter: v.termineSpaeter, wunsch: v.wunsch },
        });
        await p.onGeaendert();
        p.onErgebnis(r);
      } catch (error) {
        setSendeFehler(fehlerText(error));
      }
    });
  // Nach der Annahme verbraucht Schritt 1 des Laufs die Vorschläge des Angebots; was danach dasteht, ist neu vorgeschlagen. In der
  // Minute davor stehen noch die alten: dann keine Zeile.
  const angenommen = v.stand === "angenommen";
  const vorschlaege = angenommen
    ? v.termine.length > 0 && v.annahme?.verarbeitet
      ? `Neu: ${v.termine.map(terminText).join(" · ")}`
      : null
    : v.termineSpaeter
      ? "Termine erst nach der Annahme"
      : v.termine.length > 0
        ? v.termine.map(terminText).join(" · ")
        : "Keiner mehr frei. Schick neue Vorschläge mit „Erneut senden …“.";
  return (
    <section className="card vs-stand" aria-labelledby={titelId}>
      <div className="vorgang-karte-kopf">
        <h2 id={titelId}>Versand</h2>
        <Status status={gescheitert && offen ? MAIL_FEHLT : STAND[v.stand]} />
      </div>
      {gescheitert ? (
        <p className="banner banner-danger" role="alert">
          {mail
            ? `Die Mail an ${mail.an} ist nicht angekommen: ${mail.fehler ?? "unbekannter Fehler"}.`
            : "Die Mail mit dem Angebot ging nicht hinaus, es ist kein Versuch protokolliert."}{" "}
          Der Kunde hat das Angebot noch nicht.
        </p>
      ) : wiederholtGescheitert ? (
        <p className="banner banner-warn" role="status">
          Das erneute Senden an {mail?.an} ist gescheitert ({mail?.fehler ?? "unbekannter Fehler"}), die erste Mail an {v.angekommenAn} kam an.
        </p>
      ) : p.ergebnis?.ok ? (
        <p className="banner banner-ok" role="status">
          Das Angebot ist an {mail?.an} verschickt.
        </p>
      ) : null}
      <dl className="vs-fakten">
        {/* Ohne Mail im Protokoll: angelegt bei einer Zusage von Hand, sonst noch unterwegs oder gescheitert */}
        <dt>{gescheitert ? "Versucht" : mail || !v.annahme ? "Verschickt" : "Angelegt"}</dt>
        <dd>
          {formatDatumZeit(v.verschicktAm)}
          {v.angekommenAn && !gescheitert ? ` an ${v.angekommenAn}` : mail || gescheitert ? "" : v.annahme ? ", ohne Mail" : ", die Mail ist unterwegs"}
        </dd>
        <dt>Kunde</dt>
        <dd>{v.kundenart === "firma" ? "Firmenkunde" : "Privatkunde"}</dd>
        {vorschlaege ? (
          <>
            <dt>Vorschläge</dt>
            <dd>{vorschlaege}</dd>
          </>
        ) : null}
        {v.wunsch ? (
          <>
            <dt>Wunsch</dt>
            <dd>{v.wunsch === "beruecksichtigt" ? "berücksichtigt" : "nicht möglich"}</dd>
          </>
        ) : null}
        <dt>Gültig bis</dt>
        <dd>{formatDatum(v.gueltigBis)}</dd>
        <dt>Anhänge</dt>
        <dd>
          <Anhaenge namen={s.vorschau.anhaenge} basis={`/dateien/versand/${v.id}`} />
        </dd>
      </dl>
      {v.stand === "abgelaufen" ? (
        <p className="small muted">
          Das Angebot ist abgelaufen. Ein neues legst du unten mit „Neues Angebot daraus“ an. Sagt der Kunde trotzdem zum alten Preis zu, trage es mit „Kunde
          hat zugesagt …“ ein.
        </p>
      ) : null}
      {offen && !gescheitert && senden ? (
        <p className="small muted">„Erneut senden …“ schickt eine neue Mail mit neuem Link und fragt vorher nach. Der alte Link gilt danach nicht mehr.</p>
      ) : null}
      {(offen || v.stand === "abgelaufen") && !p.onZusage ? (
        <p className="small muted">
          {offen && !senden ? "Erneut senden und eine Zusage von Hand gehen" : "Eine Zusage von Hand geht"} gerade nicht: {s.angebotFehler ?? s.habenFehler}
        </p>
      ) : offen && !senden ? (
        <p className="small muted">Erneut senden geht gerade nicht: {s.angebotFehler}</p>
      ) : null}
      {offen ? <SendeFehler text={sendeFehler} /> : null}
      {offen || zusage ? (
        <div className="actions vs-knoepfe">
          {offen && senden ? (
            <button type="button" className="btn" disabled={p.busy} onClick={p.onErneut}>
              {gescheitert ? "Ändern und erneut senden …" : "Erneut senden …"}
            </button>
          ) : null}
          {zusage ? (
            // Hauptaktion, solange das Angebot offen ist und keine gescheiterte Mail wartet (Entwurf: „Verschickt, wartet auf Kunde“)
            <button type="button" className={offen && !gescheitert ? "btn btn-primary" : "btn"} disabled={p.busy} onClick={zusage}>
              Kunde hat zugesagt …
            </button>
          ) : null}
          {gescheitert && s.email && senden ? (
            <button type="button" className="btn btn-primary" disabled={p.busy} onClick={nochmal}>
              {p.busy ? "Wird gesendet …" : "Erneut senden"}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
