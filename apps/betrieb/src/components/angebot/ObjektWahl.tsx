import { useState } from "react";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import type { KundeSeite } from "../../server/angebote/kunde.ts";
import { objektAnlegenFn, objektWaehlenFn } from "../../server/functions/angebote.ts";
import { gleicheAnschrift, objektHinweise, rechnungsAnschrift } from "../../lib/objekt-adresse.ts";
import { Field } from "../Field.tsx";

type Objekt = KundeSeite["objekte"][number];
type Props = {
  anfrage: AnfrageDetail;
  seite: KundeSeite;
  nurLesen: boolean;
  busy: boolean;
  run: (arbeit: () => Promise<unknown>) => Promise<boolean>;
  onGeaendert: () => Promise<unknown>;
};

const kurz = (o: Objekt) => [o.bezeichnung, `${o.strasse}, ${o.plz} ${o.ort}`].filter(Boolean).join(" · ");

/** Eigener Einsatzort: Felder mit der Anschrift des Kunden vorbelegt, Hinweise aus der Anfrage */
function NeuFormular(props: {
  anfrage: AnfrageDetail;
  seite: KundeSeite;
  busy: boolean;
  onAnlegen: (d: { bezeichnung: string; strasse: string; plz: string; ort: string; hinweise: string }) => void;
}) {
  const { anfrage: a, seite } = props;
  // Die Anschrift kommt aus Haben; fehlt dort etwas, aus der Anfrage
  const k = seite.kontakt;
  const start = { strasse: k?.strasse || a.strasse || "", plz: k?.plz || a.plz || "", ort: k?.ort || a.ort };
  const [d, setD] = useState({ bezeichnung: "", ...start, hinweise: a.hinweise ?? "" });
  const [geprueft, setGeprueft] = useState(false);
  const setze = (feld: keyof typeof d) => (e: { target: { value: string } }) => setD({ ...d, [feld]: e.target.value });
  const fehlt = (wert: string, text: string) => (geprueft && wert.trim() === "" ? text : undefined);
  const adresse = { strasse: d.strasse, plz: d.plz, ort: d.ort };
  const ok = adresse.strasse.trim() && adresse.plz.trim() && adresse.ort.trim();
  return (
    <form
      className="kunde-formular"
      onSubmit={(e) => {
        e.preventDefault();
        setGeprueft(true);
        if (ok) props.onAnlegen({ ...d, ...adresse });
      }}
    >
      <Field label="Straße und Hausnummer" error={fehlt(d.strasse, "Bitte die Straße eingeben")}>
        {(c) => <input {...c} value={d.strasse} maxLength={200} autoComplete="off" onChange={setze("strasse")} />}
      </Field>
      <div className="feld-gitter kunde-plz-ort">
        <Field label="PLZ" error={fehlt(d.plz, "Bitte die PLZ eingeben")}>
          {(c) => <input {...c} value={d.plz} maxLength={10} inputMode="numeric" autoComplete="off" onChange={setze("plz")} />}
        </Field>
        <Field label="Ort" error={fehlt(d.ort, "Bitte den Ort eingeben")}>
          {(c) => <input {...c} value={d.ort} maxLength={100} autoComplete="off" onChange={setze("ort")} />}
        </Field>
      </div>
      <Field label="Bezeichnung (optional)" hint="Zum Beispiel „Wintergarten Südseite“">
        {(c) => <input {...c} value={d.bezeichnung} maxLength={100} autoComplete="off" onChange={setze("bezeichnung")} />}
      </Field>
      <Field label="Hinweise (optional)" hint="Tor, Hund, Wasser, Parken">
        {(c) => <textarea {...c} value={d.hinweise} maxLength={1000} onChange={setze("hinweise")} />}
      </Field>
      <div className="actions">
        <button type="submit" className="btn btn-primary" disabled={props.busy}>
          Einsatzort anlegen
        </button>
      </div>
    </form>
  );
}

/**
 * Zeile „Einsatzort: wie Rechnungsadresse · ändern“ (Spec 8), erst wenn der Kunde gewählt ist. Ohne gewählten Einsatzort gilt die
 * Rechnungsanschrift; „Weiter zum Angebot“ legt ihn dann an. „ändern“ klappt die Einsatzorte des Kunden und „Neu anlegen“ auf.
 */
export function ObjektWahl(props: Props) {
  const { seite, anfrage, run, onGeaendert } = props;
  const [offen, setOffen] = useState(false);
  if (!seite.angebot.habenKontaktId) return null;
  const rechnung = rechnungsAnschrift(seite.kontakt, anfrage);
  const o = seite.objekt;
  const text = o ? (gleicheAnschrift(o, rechnung) ? "wie Rechnungsadresse" : kurz(o)) : rechnung.vollstaendig ? "wie Rechnungsadresse" : null;
  const fertig = async (arbeit: () => Promise<unknown>) => {
    await arbeit();
    setOffen(false);
    await onGeaendert();
  };
  const waehlen = (objektId: string) => void run(() => fertig(() => objektWaehlenFn({ data: { angebotId: seite.angebot.id, objektId } })));
  const wieRechnung = () =>
    void run(() =>
      fertig(() =>
        objektAnlegenFn({
          data: {
            angebotId: seite.angebot.id,
            daten: { strasse: rechnung.strasse, plz: rechnung.plz, ort: rechnung.ort, hinweise: objektHinweise(anfrage.hinweise) },
          },
        }),
      ),
    );
  const aufgeklappt = !props.nurLesen && (offen || text === null);
  return (
    <section className="dlg-zeile" aria-labelledby="objekt-titel">
      <p>
        <b id="objekt-titel">Einsatzort:</b> {text ?? <span className="muted">Die Anschrift des Kunden ist unvollständig, bitte festlegen</span>}
        {text !== null && !props.nurLesen ? (
          <>
            {" · "}
            <button type="button" className="link-knopf" aria-expanded={offen} onClick={() => setOffen(!offen)}>
              {offen ? "nicht ändern" : "ändern"}
            </button>
          </>
        ) : null}
      </p>
      {o?.hinweise ? <p className="small muted kunde-hinweise">{o.hinweise}</p> : null}
      {aufgeklappt ? (
        <div className="dlg-aufgeklappt">
          {o && rechnung.vollstaendig && !gleicheAnschrift(o, rechnung) ? (
            <div className="actions">
              <button type="button" className="btn btn-sm" disabled={props.busy} onClick={wieRechnung}>
                Wie Rechnungsadresse
              </button>
            </div>
          ) : null}
          {seite.objekte.filter((x) => x.id !== o?.id).length > 0 ? (
            <>
              <h3>Einsatzorte dieses Kunden</h3>
              <ul className="kunde-liste">
                {seite.objekte
                  .filter((x) => x.id !== o?.id)
                  .map((x) => (
                    <li key={x.id} className="kunde-treffer">
                      <span className="kunde-treffer-text">
                        <span className="kunde-name">{kurz(x)}</span>
                        {x.hinweise ? <span className="small muted">{x.hinweise}</span> : null}
                      </span>
                      <button type="button" className="btn btn-sm" disabled={props.busy} aria-label={`${kurz(x)} wählen`} onClick={() => waehlen(x.id)}>
                        Diesen wählen
                      </button>
                    </li>
                  ))}
              </ul>
            </>
          ) : null}
          <h3>Eigene Adresse</h3>
          <NeuFormular
            anfrage={anfrage}
            seite={seite}
            busy={props.busy}
            onAnlegen={(daten) => void run(() => fertig(() => objektAnlegenFn({ data: { angebotId: seite.angebot.id, daten } })))}
          />
        </div>
      ) : null}
    </section>
  );
}
