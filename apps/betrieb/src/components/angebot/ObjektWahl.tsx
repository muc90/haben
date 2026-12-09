import { useState } from "react";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import type { KundeSeite } from "../../server/angebote/kunde.ts";
import { objektAnlegenFn, objektWaehlenFn } from "../../server/functions/angebote.ts";
import { einsatzAdresse } from "../../lib/objekt-adresse.ts";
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

/** Neuer Einsatzort: standardmäßig die Anschrift des Kunden, „Einsatzort weicht ab“ öffnet die Felder; Hinweise aus der Anfrage */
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
  const [abweichend, setAbweichend] = useState(!start.strasse || !start.plz || !start.ort);
  const [d, setD] = useState({ bezeichnung: "", ...start, hinweise: a.hinweise ?? "" });
  const [geprueft, setGeprueft] = useState(false);
  const setze = (feld: keyof typeof d) => (e: { target: { value: string } }) => setD({ ...d, [feld]: e.target.value });
  const fehlt = (wert: string, text: string) => (geprueft && wert.trim() === "" ? text : undefined);
  const adresse = einsatzAdresse(abweichend, d, start);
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
      <label className="feld feld-haken">
        <input type="checkbox" checked={abweichend} disabled={!start.strasse || !start.plz || !start.ort} onChange={(e) => setAbweichend(e.target.checked)} />
        Einsatzort weicht von der Anschrift des Kunden ab
      </label>
      {abweichend ? (
        <>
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
        </>
      ) : (
        <p className="small">{`${start.strasse}, ${start.plz} ${start.ort}`}</p>
      )}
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

/** Karte „Einsatzort“: vorhandene Einsatzorte des Kunden wählen oder einen neuen anlegen */
export function ObjektWahl(props: Props) {
  const { seite, run, onGeaendert } = props;
  const [neu, setNeu] = useState(false);
  const waehlen = (objektId: string | null) =>
    void run(async () => {
      await objektWaehlenFn({ data: { angebotId: seite.angebot.id, objektId } });
      await onGeaendert();
    });
  const o = seite.objekt;
  return (
    <section className="card" aria-labelledby="objekt-titel">
      <h2 id="objekt-titel">Einsatzort</h2>
      {!seite.angebot.habenKontaktId ? (
        <p className="muted">Wähle zuerst den Kunden. Dann kannst du seinen Einsatzort festlegen.</p>
      ) : o ? (
        <>
          <div className="kunde-gewaehlt">
            {o.bezeichnung ? <p className="kunde-name">{o.bezeichnung}</p> : null}
            <p className={o.bezeichnung ? "small" : "kunde-name"}>{`${o.strasse}, ${o.plz} ${o.ort}`}</p>
            {o.hinweise ? <p className="small muted kunde-hinweise">{o.hinweise}</p> : null}
          </div>
          {props.nurLesen ? null : (
            <div className="actions">
              <button type="button" className="btn" disabled={props.busy} onClick={() => waehlen(null)}>
                Anderen Einsatzort wählen
              </button>
            </div>
          )}
        </>
      ) : props.nurLesen ? (
        <p className="muted">Zu diesem Angebot wurde kein Einsatzort gewählt.</p>
      ) : (
        <>
          {seite.objekte.length > 0 ? (
            <>
              <h3>Einsatzorte dieses Kunden</h3>
              <ul className="kunde-liste">
                {seite.objekte.map((x) => (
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
          {neu || seite.objekte.length === 0 ? (
            <>
              <h3>Neu anlegen</h3>
              <NeuFormular
                anfrage={props.anfrage}
                seite={seite}
                busy={props.busy}
                onAnlegen={(daten) =>
                  void run(async () => {
                    await objektAnlegenFn({ data: { angebotId: seite.angebot.id, daten } });
                    await onGeaendert();
                  })
                }
              />
            </>
          ) : (
            <div className="actions">
              <button type="button" className="btn" onClick={() => setNeu(true)}>
                Neu anlegen
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
