// Karte „Versenden“ auf der Seite „Angebot in Haben“ nach dem abgenommenen Entwurf (docs/entwuerfe/phase-6-annahme.html, „Versenden“):
// links breit die Terminwahl, rechts fest „Das geht raus“ mit „Angebot senden“ als letztem Knopf. Nach dem Versand der Stand
// (VersandStand.tsx); „Erneut senden …“ öffnet das Formular wieder.
import { useEffect, useId, useRef, useState } from "react";
import type { Kundenart, Termin } from "../../lib/annahme.ts";
import { dauerText, plusTage } from "../../lib/plan/datum.ts";
import { tagKurz } from "../../lib/plan/woche.ts";
import { fristHinweis, MAX_VORSCHLAEGE, terminText, vorschlagUmschalten } from "../../lib/termin-auswahl.ts";
import { fehlerText } from "../../lib/anfrage-seite.ts";
import { angebotVersendenFn, freieTermineFn } from "../../server/functions/versand.ts";
import type { MailErgebnis } from "../../server/mail/versand.ts";
import type { VersandSeite } from "../../server/versand/seite.ts";
import type { ZusageErgebnis } from "../../server/versand/zusage.ts";
import { ConfirmDialog } from "../ConfirmDialog.tsx";
import { Icon } from "../Icon.tsx";
import { Segmented } from "../Segmented.tsx";
import { DasGehtRaus } from "./DasGehtRaus.tsx";
import { AnnahmeKarte } from "./AnnahmeKarte.tsx";
import { TerminWahl } from "./TerminWahl.tsx";
import { VersandStand } from "./VersandStand.tsx";
import { ZusageDialog } from "./ZusageDialog.tsx";

export type VersendenProps = {
  s: VersandSeite;
  busy: boolean;
  run: (arbeit: () => Promise<unknown>, erfolg?: string) => Promise<boolean>;
  onGeaendert: () => Promise<unknown>;
};

type Wunsch = "beruecksichtigt" | "nicht_moeglich";
const KUNDENART = [
  { value: "privat", label: "Privatkunde" },
  { value: "firma", label: "Firmenkunde" },
] as const;
const WUNSCH = [
  { value: "beruecksichtigt", label: "berücksichtigt" },
  { value: "nicht_moeglich", label: "nicht möglich" },
] as const;
const KEINER = "Wähle mindestens einen Terminvorschlag oder schicke die Termine erst nach der Annahme.";

/** Wochen blättern: zwei Wochen je Schritt, nicht vor diese Woche und nicht über die 60 Tage hinaus */
function useAusschnitt(s: VersandSeite) {
  const [ausschnitt, setAusschnitt] = useState({ montag: s.montag, tage: s.tage });
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const blaettern = async (wochen: number) => {
    const montag = plusTage(ausschnitt.montag, wochen * 7);
    setLaedt(true);
    setFehler(null);
    try {
      setAusschnitt({ montag, ...(await freieTermineFn({ data: { angebotId: s.angebotId, montag } })) });
    } catch {
      setFehler("Die Wochen lassen sich gerade nicht laden. Versuch es noch einmal.");
    } finally {
      setLaedt(false);
    }
  };
  const zurueck = ausschnitt.montag > s.montagVon ? () => void blaettern(-2) : null;
  const weiter = ausschnitt.montag < s.montagBis && plusTage(ausschnitt.montag, 7) < s.montagBis ? () => void blaettern(2) : null;
  return { ...ausschnitt, laedt, fehler, zurueck, weiter };
}

type FormularProps = VersendenProps & {
  erneut: boolean;
  onFertig: (r: MailErgebnis) => void;
  onAbbrechen: (() => void) | null;
  onZusage: (() => void) | null;
};

/** Nach „Ändern und erneut senden …“ ist der Knopf weg: Der Fokus geht auf die Überschrift des Formulars */
function useTitelFokus(erneut: boolean) {
  const titel = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (erneut) titel.current?.focus();
  }, [erneut]);
  return titel;
}

/** Der Wunsch des Kunden mit der Wahl, ob er berücksichtigt ist, und wofür die Wahl gut ist */
function WunschWahl(p: { text: string; wunsch: Wunsch | null; onWunsch: (w: Wunsch) => void }) {
  return (
    <div className="vs-wunsch">
      <div>
        <span className="vs-label">Wunsch des Kunden</span>
        <p>„{p.text}“</p>
      </div>
      <Segmented label="Wunsch des Kunden" options={WUNSCH} value={p.wunsch} onChange={p.onWunsch} />
      <span className="small muted">
        Nur für dich: steht danach beim Versand, damit du weißt, ob du den Wunsch einhalten konntest. Der Kunde sieht es nicht.
      </span>
    </div>
  );
}

/** Das Formular: Kundenart, Wunsch, Wochenausschnitt, Auswahl; rechts die Mail */
function VersendenFormular(p: FormularProps) {
  const { s } = p;
  const [art, setArt] = useState<Kundenart>(s.kundenart);
  const [wunsch, setWunsch] = useState<Wunsch | null>(s.versand?.wunsch ?? null);
  const [auswahl, setAuswahl] = useState<Termin[]>(s.versand?.termine ?? []);
  const [spaeter, setSpaeter] = useState(s.versand?.termineSpaeter ?? s.keinFreierTermin);
  const [voll, setVoll] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [frage, setFrage] = useState(false);
  const a = useAusschnitt(s);
  const wahlRef = useRef<HTMLDivElement>(null);
  const titelId = useId();
  const fehlerId = useId();
  const titel = useTitelFokus(p.erneut);

  const waehlen = (t: Termin) => {
    const r = vorschlagUmschalten(auswahl, t);
    setAuswahl(r.auswahl);
    setVoll(r.voll);
    if (r.auswahl.length > 0) setFehler(null);
  };
  const [sendeFehler, setSendeFehler] = useState<string | null>(null);
  const senden = () =>
    void p.run(async () => {
      setSendeFehler(null);
      try {
        const r = await angebotVersendenFn({
          data: { angebotId: s.angebotId, kundenart: art, termine: spaeter ? [] : auswahl, termineSpaeter: spaeter, wunsch: s.wunschText ? wunsch : null },
        });
        await p.onGeaendert();
        // Auch wenn die Mail scheiterte (`ok: false`): Der Versand steht, die Karte zeigt dieses Ergebnis mit „Erneut senden“
        p.onFertig(r);
      } catch (error) {
        // Am Knopf statt oben auf der Seite: Dort sieht man es auch am Handy
        setSendeFehler(fehlerText(error));
      }
    });
  const pruefen = () => {
    if (!spaeter && auswahl.length === 0) {
      setFehler(KEINER);
      wahlRef.current?.querySelector<HTMLButtonElement>("button.tw-frei:not(:disabled)")?.focus();
      return;
    }
    if (p.erneut) setFrage(true);
    else senden();
  };
  const hinweis = spaeter ? null : fristHinweis(auswahl, art, s.heute);
  const bis = a.tage.at(-1)?.datum ?? plusTage(a.montag, 11);

  return (
    <div className="vs-raster">
      <section className="card vs-wahl" aria-labelledby={titelId}>
        <h2 id={titelId} ref={titel} tabIndex={-1}>
          {p.erneut ? "Erneut senden: Terminvorschläge wählen" : "Terminvorschläge wählen"}
        </h2>
        <div className="vs-zeile">
          <span className="vs-label">Kunde ist</span>
          <Segmented label="Kunde ist" options={KUNDENART} value={art} onChange={setArt} />
          <span className="small muted">Privatkunden bekommen die Widerrufsbelehrung. Im Zweifel Privatkunde.</span>
        </div>
        {s.wunschText ? <WunschWahl text={s.wunschText} wunsch={wunsch} onWunsch={setWunsch} /> : null}
        <div ref={wahlRef}>
          <div className="vs-kal-kopf">
            <span className="vs-label">Freie Blöcke für etwa {dauerText(s.dauerMinuten)} plus Anfahrt</span>
            <span className="vs-blaettern">
              {a.zurueck ? (
                <button type="button" className="btn btn-sm btn-icon" aria-label="Frühere Wochen" disabled={a.laedt} onClick={a.zurueck}>
                  <Icon name="chevron-left" size={16} />
                </button>
              ) : (
                <span className="btn-icon" aria-hidden="true" />
              )}
              <span aria-live="polite">
                {tagKurz(a.montag).slice(3)} bis {tagKurz(bis).slice(3)}
              </span>
              {a.weiter ? (
                <button type="button" className="btn btn-sm btn-icon" aria-label="Spätere Wochen" disabled={a.laedt} onClick={a.weiter}>
                  <Icon name="chevron-right" size={16} />
                </button>
              ) : (
                <span className="btn-icon" aria-hidden="true" />
              )}
            </span>
          </div>
          {a.fehler ? <p className="feld-fehler">{a.fehler}</p> : null}
          {s.keinFreierTermin ? (
            <p className="banner banner-warn" role="status">
              In den nächsten 60 Tagen ist kein Block frei. Schicke die Termine erst nach der Annahme, oder gib auf der Plantafel einen Block frei.
            </p>
          ) : null}
          <TerminWahl tage={a.tage} auswahl={auswahl} gesperrt={spaeter} onWahl={waehlen} heute={s.heute} />
        </div>
        <div className="vs-gewaehlt">
          <span className="vs-label">
            Vorgeschlagen ({spaeter ? 0 : auswahl.length} von {MAX_VORSCHLAEGE})
          </span>
          {spaeter ? (
            <span className="small muted">Der Kunde nimmt erst an, die Termine schickst du danach.</span>
          ) : auswahl.length === 0 ? (
            <span className="small muted">Noch keiner. Klick auf einen freien Block.</span>
          ) : (
            <span className="vs-chips">
              {auswahl.map((t, i) => (
                <span key={`${t.datum}-${t.block}`} className="vs-chip">
                  {i + 1} · {terminText(t)}
                  <button type="button" className="btn btn-ghost btn-icon" aria-label={`${terminText(t)} herausnehmen`} onClick={() => waehlen(t)}>
                    <Icon name="close" size={14} />
                  </button>
                </span>
              ))}
            </span>
          )}
        </div>
        {fehler ? (
          <p id={fehlerId} className="feld-fehler" role="alert">
            {fehler}
          </p>
        ) : null}
        {hinweis ? <p className="banner">{hinweis}</p> : null}
        {voll ? (
          <p className="banner banner-warn" role="status">
            Höchstens drei Vorschläge. Nimm erst einen heraus.
          </p>
        ) : null}
        <label className="feld-haken vs-spaeter">
          <input
            type="checkbox"
            checked={spaeter}
            onChange={(e) => {
              setSpaeter(e.target.checked);
              setVoll(false);
              setFehler(null);
            }}
          />
          Termine erst nach der Annahme schicken
        </label>
      </section>
      <DasGehtRaus
        s={s}
        mitTerminen={!spaeter}
        busy={p.busy}
        erneut={p.erneut}
        onAbbrechen={p.onAbbrechen}
        onSenden={pruefen}
        fehlerId={fehler ? fehlerId : undefined}
        sendeFehler={sendeFehler}
        onZusage={p.onZusage}
      />
      <ConfirmDialog open={frage} title="Angebot erneut senden?" confirmLabel="Erneut senden" onConfirm={senden} onClose={() => setFrage(false)}>
        <p>Der Kunde bekommt eine neue Mail mit neuem Link. Der Link aus der früheren Mail gilt danach nicht mehr, und die Vorschläge werden ersetzt.</p>
      </ConfirmDialog>
    </div>
  );
}

/**
 * Vor dem Versand das Formular, danach der Stand; „Erneut senden …“ öffnet das Formular mit den bisherigen Angaben. „Kunde hat
 * zugesagt …“ öffnet den Dialog der Zusage von Hand; nach einer Annahme steht über dem Versand die Karte „Annahme“.
 */
export function VersendenKarte(p: VersendenProps) {
  const [neu, setNeu] = useState(false);
  // Das Ergebnis des letzten Sendens auf dieser Seite, so wie der Server es meldete
  const [ergebnis, setErgebnis] = useState<MailErgebnis | null>(null);
  const [zusage, setZusage] = useState(false);
  const [frisch, setFrisch] = useState<ZusageErgebnis | null>(null);
  const { s } = p;
  const fertig = (r: MailErgebnis) => {
    setErgebnis(r);
    setNeu(false);
  };
  const zugesagt = async (r: ZusageErgebnis) => {
    await p.onGeaendert();
    setFrisch(r);
    setNeu(false);
    setZusage(false);
  };
  // Ohne Schnappschuss aus Haben geht keine Zusage: Das Angebot lässt sich so nicht verschicken, oder Haben antwortet nicht
  const onZusage = s.angebotFehler || s.habenFehler ? null : () => setZusage(true);
  const annahme = s.versand?.annahme;
  const inhalt =
    s.versand && !neu ? (
      <>
        {annahme ? <AnnahmeKarte a={annahme} angebotId={s.angebotId} zeiten={s.zusage.zeiten} onGeaendert={p.onGeaendert} frisch={frisch} /> : null}
        <VersandStand {...p} ergebnis={ergebnis} onErgebnis={setErgebnis} onErneut={() => setNeu(true)} onZusage={onZusage} />
      </>
    ) : (
      <VersendenFormular {...p} erneut={Boolean(s.versand)} onFertig={fertig} onAbbrechen={s.versand ? () => setNeu(false) : null} onZusage={onZusage} />
    );
  return (
    <>
      {inhalt}
      <ZusageDialog s={s} offen={zusage} onClose={() => setZusage(false)} onFertig={zugesagt} />
    </>
  );
}
