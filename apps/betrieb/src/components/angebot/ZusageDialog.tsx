// Dialog „Kunde hat zugesagt“ nach dem abgenommenen Entwurf (docs/entwuerfe/phase-6-annahme.html, Dialog d-zusage): Weg, Kundenart,
// dazu gewählte Optionen, Termin aus den freien Blöcken oder „Termin später festlegen“, darunter, was der Kunde bekommt, und
// „Zusage eintragen“ als letzter Knopf. Ist das Angebot abgelaufen, heißt der Knopf „Trotzdem zum alten Preis annehmen“.
import { type FormEvent, useId, useState } from "react";
import { FRUEHER_BEGINNEN_KNOPF, type Kundenart, type Termin } from "../../lib/annahme.ts";
import { euro, tagMonat, terminSchluessel, terminText } from "../../lib/annahme-anzeige.ts";
import { fehlerText } from "../../lib/anfrage-seite.ts";
import { useAktion } from "../../lib/use-aktion.ts";
import { plusTage } from "../../lib/plan/datum.ts";
import { ABGELAUFEN_ANFANG, abgelaufenText, vorFristText } from "../../lib/zusage.ts";
import { zusageEintragenFn } from "../../server/functions/versand.ts";
import type { VersandSeite } from "../../server/versand/seite.ts";
import type { ZusageErgebnis, ZusageWeg } from "../../server/versand/zusage.ts";
import { Field } from "../Field.tsx";
import { MeldungBanner } from "../MeldungBanner.tsx";
import { RechtstexteHinweis } from "./DasGehtRaus.tsx";
import { Segmented } from "../Segmented.tsx";
import { FormDialog, useDialogBusy } from "../vorgang/FormDialog.tsx";

type Props = {
  s: VersandSeite;
  onClose: () => void;
  /** Nach dem Eintragen: Seite neu laden; der Dialog schließt danach */
  onFertig: (r: ZusageErgebnis) => Promise<unknown>;
};

const WEGE = [
  { value: "telefon", label: "Telefon" },
  { value: "email", label: "E-Mail" },
  { value: "persoenlich", label: "Persönlich" },
] as const;
const KUNDENART = [
  { value: "privat", label: "Privatkunde" },
  { value: "firma", label: "Firmenkunde" },
] as const;
const SPAETER = "spaeter";

export function ZusageDialog(p: Props & { offen: boolean }) {
  const titelId = useId();
  return (
    <FormDialog offen={p.offen} titelId={titelId} onClose={p.onClose}>
      <ZusageInhalt {...p} titelId={titelId} />
    </FormDialog>
  );
}

/** Wählbare Blöcke: bei Privatkunden erst ab dem ersten Tag nach der Widerrufsfrist (sie haben den früheren Beginn nicht verlangt) */
export const zusageTermine = (s: VersandSeite, art: Kundenart): Termin[] =>
  art === "privat" ? s.zusage.termine.filter((t) => t.datum >= s.fruehester) : s.zusage.termine;

/** Der gewählte Block liegt für einen Privatkunden in der Widerrufsfrist (nach dem Wechsel von „Firmenkunde“) */
const inFrist = (s: VersandSeite, art: Kundenart, t: Termin | null): boolean => art === "privat" && t !== null && t.datum < s.fruehester;

/**
 * Termin aus den freien Blöcken oder „später“, erst die nächsten 4 Wochen (ab heute, bei Privatkunden ab dem ersten Tag nach der
 * Frist), „Weitere Wochen“ zeigt je 4 mehr. Wechselt die Kundenart zu „Privatkunde“, bleibt ein früherer Block gewählt und sichtbar,
 * mit der Meldung, die auch der Server gäbe; eingetragen wird so nicht.
 */
export function TerminFeld(p: { s: VersandSeite; art: Kundenart; termin: string; gewaehlt: Termin | null; busy: boolean; onWahl: (t: string) => void }) {
  const { s } = p;
  const [wochen, setWochen] = useState(4);
  const erlaubt = zusageTermine(s, p.art);
  const bis = plusTage(p.art === "privat" ? s.fruehester : s.heute, wochen * 7);
  const liste = s.zusage.termine.filter((t) => (erlaubt.includes(t) && t.datum < bis) || terminSchluessel(t) === p.termin);
  const fehler = inFrist(s, p.art, p.gewaehlt) ? vorFristText(s.fruehester) : undefined;
  return (
    <div className="zs-gruppe zs-termin">
      <Field label="Termin" hint={terminHinweis(p.art, erlaubt.length, s.fruehester)} error={fehler}>
        {(control) => (
          <select {...control} value={p.gewaehlt ? p.termin : SPAETER} disabled={p.busy} onChange={(e) => p.onWahl(e.target.value)}>
            <option value={SPAETER}>Termin später festlegen</option>
            {liste.map((t) => (
              <option key={terminSchluessel(t)} value={terminSchluessel(t)}>
                {terminText(t, s.zusage.zeiten)}
              </option>
            ))}
          </select>
        )}
      </Field>
      {erlaubt.some((t) => t.datum >= bis) ? (
        <button type="button" className="btn btn-sm zs-mehr" disabled={p.busy} onClick={() => setWochen((w) => w + 4)}>
          Weitere Wochen
        </button>
      ) : null}
    </div>
  );
}

/** Was der Kunde nach dem Eintragen bekommt; ohne Adresse der Hinweis, dass der Inhaber die Bestätigung übergibt */
function Folge({ s, art }: { s: VersandSeite; art: Kundenart }) {
  const wer = `${s.zusage.name} (${art === "privat" ? "Privatkunde" : "Firmenkunde"})`;
  if (!s.zusage.an)
    return <p className="banner banner-warn">{s.zusage.name} hat keine E-Mail-Adresse. Nach dem Eintragen druckst du die Bestätigung aus und übergibst sie.</p>;
  const was = art === "privat" ? "Angebot, Nachweis, Widerrufsbelehrung und dem Link zu „Ihr Auftrag“" : "Angebot und Nachweis";
  return (
    <p className="banner">
      {wer} bekommt eine Bestätigung per E-Mail an {s.zusage.an} mit {was}.
    </p>
  );
}

function terminHinweis(art: Kundenart, anzahl: number, fruehester: string): string | undefined {
  const keiner = anzahl === 0 ? "In den nächsten 60 Tagen ist kein passender Block frei. " : "";
  const frist =
    art === "privat"
      ? `Privatkunde: frühestens am ${tagMonat(fruehester)} Früher geht es, sobald der Kunde in der Bestätigung „${FRUEHER_BEGINNEN_KNOPF}“ drückt.`
      : "";
  return `${keiner}${frist}` || undefined;
}

/** Ohne gewählten Weg (keiner ist vorgewählt): was fehlt, sonst null */
export const wegFehlt = (weg: ZusageWeg | null): string | null => (weg ? null : "Wähle, wie der Kunde zugesagt hat.");

/** Inhalt ohne Browserteil, so auch ohne DOM renderbar (Test) */
export function ZusageInhalt(p: Props & { titelId?: string }) {
  const { s } = p;
  const [weg, setWeg] = useState<ZusageWeg | null>(null);
  const [wegFehler, setWegFehler] = useState<string | null>(null);
  const wegFehlerId = useId();
  const [art, setArt] = useState<Kundenart>(s.kundenart);
  const [optionen, setOptionen] = useState<number[]>([]);
  const [termin, setTermin] = useState(SPAETER);
  // Der Satz zum Ablauf: von der Seite, oder vom Server, wenn das Angebot abgelaufen ist, seit die Seite geladen wurde
  const [abgelaufen, setAbgelaufen] = useState(s.abgelaufen ? abgelaufenText(s.gueltigBis) : null);
  const { busy, meldung, run } = useAktion();
  useDialogBusy(busy);
  const gewaehlt = s.zusage.termine.find((t) => terminSchluessel(t) === termin) ?? null;

  const umschalten = (nr: number) => setOptionen((o) => (o.includes(nr) ? o.filter((x) => x !== nr) : [...o, nr]));
  function absenden(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fehlt = wegFehlt(weg);
    setWegFehler(fehlt);
    if (fehlt || !weg) return;
    // Die Meldung steht schon am Feld
    if (inFrist(s, art, gewaehlt)) return;
    void run(async () => {
      try {
        const data = { angebotId: s.angebotId, weg, kundenart: art, optionen, termin: gewaehlt, trotzAbgelaufen: abgelaufen ? true : undefined };
        await p.onFertig(await zusageEintragenFn({ data }));
      } catch (error) {
        // Inzwischen abgelaufen (die Seite war älter): Der Satz steht oben, der Knopf bietet jetzt den alten Preis an
        const text = fehlerText(error);
        if (!text.startsWith(ABGELAUFEN_ANFANG)) throw error;
        setAbgelaufen(text);
      }
    });
  }

  return (
    <>
      <h2 id={p.titelId}>Kunde hat zugesagt</h2>
      <form onSubmit={absenden} noValidate className="vorgang-dialog-form">
        <div className="confirm-dialog-body zs-rumpf">
          {abgelaufen ? (
            <p className="banner banner-warn">
              {abgelaufen} Nimmst du die Zusage trotzdem an, gilt der alte Preis. Sonst schließe den Dialog und lege unten mit „Neues Angebot daraus“ ein neues
              an.
            </p>
          ) : null}
          <div className="zs-gruppe">
            <span className="vs-label">Wie hat der Kunde zugesagt?</span>
            <Segmented
              label="Wie hat der Kunde zugesagt?"
              options={WEGE}
              value={weg}
              onChange={(w) => {
                setWeg(w);
                setWegFehler(null);
              }}
              disabled={busy}
              describedBy={wegFehler ? wegFehlerId : undefined}
            />
            {wegFehler ? (
              <p id={wegFehlerId} className="field-error" role="alert">
                {wegFehler}
              </p>
            ) : null}
          </div>
          <div className="zs-gruppe">
            <span className="vs-label">Kunde ist</span>
            <Segmented label="Kunde ist" options={KUNDENART} value={art} onChange={setArt} disabled={busy} />
          </div>
          {s.zusage.optionen.length > 0 ? (
            <fieldset className="fieldset-plain zs-gruppe">
              <legend className="vs-label">Dazu gewählt</legend>
              {s.zusage.optionen.map((o) => (
                <label key={o.nr} className="feld-haken zs-haken">
                  <input type="checkbox" checked={optionen.includes(o.nr)} disabled={busy} onChange={() => umschalten(o.nr)} />
                  {o.text} (+ {euro(o.bruttoCent)})
                </label>
              ))}
            </fieldset>
          ) : null}
          <TerminFeld s={s} art={art} termin={termin} gewaehlt={gewaehlt} busy={busy} onWahl={setTermin} />
          <Folge s={s} art={art} />
          <RechtstexteHinweis geprueft={s.rechtstexteGeprueft} />
          <MeldungBanner meldung={meldung} />
        </div>
        <div className="confirm-dialog-actions">
          <button type="button" className="btn" onClick={p.onClose} disabled={busy}>
            Abbrechen
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Wird eingetragen …" : abgelaufen ? "Trotzdem zum alten Preis annehmen" : "Zusage eintragen"}
          </button>
        </div>
      </form>
    </>
  );
}
