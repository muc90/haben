// „Neue Terminvorschläge schicken …“: derselbe Wochenausschnitt wie beim Versenden (TerminWahl), bis zu drei freie Blöcke ab dem ersten
// erlaubten Tag. Prüft auf dem Server noch einmal (versand/neue-vorschlaege.ts); ein Fehler steht im Dialog, der dann offen bleibt.
import { type FormEvent, useEffect, useId, useState } from "react";
import type { Termin } from "../../lib/annahme.ts";
import { tagMonat, terminText } from "../../lib/annahme-anzeige.ts";
import { offeneMeldung } from "../../lib/auftrag-stand.ts";
import { formatTagMonat } from "../../lib/datum.ts";
import { plusTage } from "../../lib/plan/datum.ts";
import { montagVon, tagKurz } from "../../lib/plan/woche.ts";
import { MAX_VORSCHLAEGE, vorschlagUmschalten } from "../../lib/termin-auswahl.ts";
import { useAktion } from "../../lib/use-aktion.ts";
import { freieTermineFn } from "../../server/functions/versand.ts";
import type { AuftragKarteDaten } from "../../server/versand/auftrag-karte.ts";
import type { AusschnittTag } from "../../server/versand/vorschlaege.ts";
import { TerminWahl } from "../angebot/TerminWahl.tsx";
import { Icon } from "../Icon.tsx";
import { MeldungBanner } from "../MeldungBanner.tsx";
import { FormDialog, useDialogBusy } from "../vorgang/FormDialog.tsx";

type Props = {
  k: AuftragKarteDaten;
  /** Heute in Berlin, vom Server */
  heute: string;
  /** Schickt die Vorschläge; wirft bei einem Fehler, der dann im Dialog steht */
  schicken: (termine: Termin[]) => Promise<void>;
  onClose: () => void;
};

export function VorschlaegeDialog(props: Props & { offen: boolean }) {
  const titelId = useId();
  return (
    <FormDialog offen={props.offen} titelId={titelId} onClose={props.onClose}>
      <VorschlaegeInhalt {...props} titelId={titelId} />
    </FormDialog>
  );
}

/** Zwei Wochen ab `montag`, blätterbar bis 60 Tage voraus */
function useWochen(angebotId: string, start: string, bisMontag: string) {
  const [montag, setMontag] = useState(start);
  const [tage, setTage] = useState<AusschnittTag[] | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  useEffect(() => {
    let aktuell = true;
    setTage(null);
    freieTermineFn({ data: { angebotId, montag } })
      .then((r) => aktuell && setTage(r.tage))
      .catch(() => aktuell && setFehler("Die Wochen lassen sich gerade nicht laden. Versuch es noch einmal."));
    return () => {
      aktuell = false;
    };
  }, [angebotId, montag]);
  const zurueck = montag > start ? () => setMontag(plusTage(montag, -14)) : null;
  const weiter = plusTage(montag, 14) <= bisMontag ? () => setMontag(plusTage(montag, 14)) : null;
  return { montag, tage, fehler, zurueck, weiter };
}

/** Was der Kunde geschrieben hat („Termin passt nicht“ mit Text), damit die Vorschläge dazu passen */
function KundeSchrieb({ k }: { k: AuftragKarteDaten }) {
  const m = k.meldungen.filter((x) => x.bearbeitetAm === null && x.text && (x.art === "termin_passt_nicht" || x.art === "neue_termine")).at(-1);
  if (!m?.text) return null;
  return (
    <div>
      <span className="vs-label">
        {k.name} schrieb am {formatTagMonat(m.erstelltAm)}
      </span>
      <p className="vorgang-zitat">{m.text}</p>
    </div>
  );
}

function Hinweis({ k }: { k: AuftragKarteDaten }) {
  const weg = k.termin && (offeneMeldung(k, "termin_passt_nicht") || offeneMeldung(k, "neue_termine"));
  return (
    <p>
      Wähle bis zu drei freie Blöcke (frühestens am {tagMonat(k.vorschlaegeAb)}).
      {weg && k.termin ? ` Der bisherige Termin (${terminText(k.termin, k.zeiten)}) geht dabei zurück nach „Noch einzuplanen“.` : ""}
      {k.vorschlaege.length > 0 ? " Die bisherigen Vorschläge gelten dann nicht mehr." : ""}
      {k.kundeMail
        ? ` ${k.name} bekommt eine E-Mail mit dem Link zu „Ihr Auftrag“ und wählt dort.`
        : " Der Kunde hat keine E-Mail-Adresse: Sag ihm die Termine selbst. Wählt er einen, plane ihn auf der Plantafel ein."}
    </p>
  );
}

/** Inhalt ohne Browserteil (Test) */
export function VorschlaegeInhalt(props: Props & { titelId?: string }) {
  const { k } = props;
  const w = useWochen(k.angebotId, montagVon(k.vorschlaegeAb), montagVon(plusTage(props.heute, 60)));
  const [auswahl, setAuswahl] = useState<Termin[]>([]);
  const [voll, setVoll] = useState(false);
  const [fehlt, setFehlt] = useState(false);
  const { busy, meldung, run } = useAktion();
  useDialogBusy(busy);
  const waehlen = (t: Termin) => {
    const r = vorschlagUmschalten(auswahl, t);
    setAuswahl(r.auswahl);
    setVoll(r.voll);
    setFehlt(false);
  };
  function absenden(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (auswahl.length === 0) return setFehlt(true);
    void run(() => props.schicken(auswahl)).then((ok) => ok && props.onClose());
  }
  const bis = w.tage?.at(-1)?.datum ?? plusTage(w.montag, 11);
  return (
    <>
      <h2 id={props.titelId}>Neue Terminvorschläge für {k.name}</h2>
      <form onSubmit={absenden} noValidate className="vorgang-dialog-form">
        <div className="confirm-dialog-body auftrag-vorschlaege">
          <KundeSchrieb k={k} />
          <Hinweis k={k} />
          <div className="vs-kal-kopf">
            <span className="vs-label">Freie Blöcke</span>
            <span className="vs-blaettern">
              {w.zurueck ? (
                <button type="button" className="btn btn-sm btn-icon" aria-label="Frühere Wochen" onClick={w.zurueck}>
                  <Icon name="chevron-left" size={16} />
                </button>
              ) : (
                <span className="btn-icon" aria-hidden="true" />
              )}
              <span aria-live="polite">
                {tagKurz(w.montag).slice(3)} bis {tagKurz(bis).slice(3)}
              </span>
              {w.weiter ? (
                <button type="button" className="btn btn-sm btn-icon" aria-label="Spätere Wochen" onClick={w.weiter}>
                  <Icon name="chevron-right" size={16} />
                </button>
              ) : (
                <span className="btn-icon" aria-hidden="true" />
              )}
            </span>
          </div>
          {w.fehler ? <p className="feld-fehler">{w.fehler}</p> : null}
          {w.tage ? (
            <TerminWahl
              tage={w.tage}
              auswahl={auswahl}
              gesperrt={false}
              onWahl={waehlen}
              heute={props.heute}
              ab={{ datum: k.vorschlaegeAb, grund: "vor dem ersten erlaubten Tag" }}
            />
          ) : (
            <p className="small muted">Wochen werden geladen …</p>
          )}
          <p className="small" aria-live="polite">
            Vorgeschlagen ({auswahl.length} von {MAX_VORSCHLAEGE}):{" "}
            {auswahl.length > 0 ? auswahl.map((t) => terminText(t, k.zeiten)).join(" · ") : "noch keiner"}
          </p>
          {voll ? <p className="small muted">Höchstens drei Vorschläge. Nimm erst einen heraus.</p> : null}
          {fehlt ? <p className="feld-fehler">Wähle mindestens einen freien Block.</p> : null}
          <MeldungBanner meldung={meldung} />
        </div>
        <div className="confirm-dialog-actions">
          <button type="button" className="btn" onClick={props.onClose} disabled={busy}>
            Abbrechen
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Wird geschickt …" : "Vorschläge schicken"}
          </button>
        </div>
      </form>
    </>
  );
}
