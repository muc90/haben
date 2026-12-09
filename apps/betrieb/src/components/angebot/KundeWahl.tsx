import { useState } from "react";
import type { KundeSeite } from "../../server/angebote/kunde.ts";
import type { HabenKontakt } from "../../server/haben/client.ts";
import { kundeAnlegenFn, kundeLoesenFn, kundeSuchenFn, kundeWaehlenFn } from "../../server/functions/angebote.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import { Field } from "../Field.tsx";

type Aktion = (arbeit: () => Promise<unknown>) => Promise<boolean>;
type Props = { anfrage: AnfrageDetail; seite: KundeSeite; nurLesen: boolean; busy: boolean; run: Aktion; onGeaendert: () => Promise<unknown> };

/** Ein Treffer aus Haben: Name, Ort und Kundennummer, „Diesen wählen“ */
function Treffer(props: { k: HabenKontakt; busy: boolean; onWahl: () => void }) {
  const { k } = props;
  return (
    <li className="kunde-treffer">
      <span className="kunde-treffer-text">
        <span className="kunde-name">{k.name}</span>
        <span className="small muted">{[k.ort, k.kundennummer ? `Kundennr. ${k.kundennummer}` : null].filter(Boolean).join(" · ")}</span>
      </span>
      <button type="button" className="btn btn-sm" disabled={props.busy} aria-label={`${k.name} wählen`} onClick={props.onWahl}>
        Diesen wählen
      </button>
    </li>
  );
}

/** Formular „Neu anlegen“, mit den Daten der Anfrage vorbelegt; Pflicht sind Name, Straße, PLZ und Ort */
function NeuFormular(props: {
  anfrage: AnfrageDetail;
  busy: boolean;
  onAnlegen: (d: { name: string; strasse: string; plz: string; ort: string; email: string; telefon: string }) => void;
}) {
  const { anfrage: a } = props;
  const [d, setD] = useState({ name: a.name, strasse: a.strasse ?? "", plz: a.plz ?? "", ort: a.ort, email: a.email ?? "", telefon: a.telefon ?? "" });
  const [geprueft, setGeprueft] = useState(false);
  const fehlt = (wert: string, text: string) => (geprueft && wert.trim() === "" ? text : undefined);
  const setze = (feld: keyof typeof d) => (e: { target: { value: string } }) => setD({ ...d, [feld]: e.target.value });
  const vollstaendig = d.name.trim() && d.strasse.trim() && d.plz.trim() && d.ort.trim();
  return (
    <form
      className="kunde-formular"
      onSubmit={(e) => {
        e.preventDefault();
        setGeprueft(true);
        if (vollstaendig) props.onAnlegen(d);
      }}
    >
      <Field label="Name" error={fehlt(d.name, "Bitte einen Namen eingeben")}>
        {(c) => <input {...c} value={d.name} maxLength={200} autoComplete="off" onChange={setze("name")} />}
      </Field>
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
      <div className="feld-gitter">
        <Field label="E-Mail (optional)">
          {(c) => <input {...c} type="email" value={d.email} maxLength={1000} autoComplete="off" onChange={setze("email")} />}
        </Field>
        <Field label="Telefon (optional)">
          {(c) => <input {...c} type="tel" value={d.telefon} maxLength={60} autoComplete="off" onChange={setze("telefon")} />}
        </Field>
      </div>
      <div className="actions">
        <button type="submit" className="btn btn-primary" disabled={props.busy}>
          Kunde in Haben anlegen
        </button>
      </div>
    </form>
  );
}

/** Suche, Vorschläge und Neu anlegen; beim Ändern ersetzt die Wahl den bisherigen Kunden */
function Auswahl(props: Props & { onFertig: () => void }) {
  const { anfrage, seite, busy, run, onGeaendert } = props;
  const [suche, setSuche] = useState("");
  const [gesucht, setGesucht] = useState<HabenKontakt[] | null>(null);
  const [neu, setNeu] = useState(!seite.angebot.habenKontaktId && seite.vorschlaege.length === 0);
  const treffer = gesucht ?? seite.vorschlaege;
  const wahl = (habenKontaktId: string) =>
    void run(async () => {
      await kundeWaehlenFn({ data: { angebotId: seite.angebot.id, habenKontaktId } });
      props.onFertig();
      await onGeaendert();
    });
  return (
    <>
      <form
        className="kunde-suche"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => setGesucht(await kundeSuchenFn({ data: suche })));
        }}
      >
        <Field label="Kunde in Haben suchen" hint="Name, E-Mail oder Kundennummer">
          {(c) => <input {...c} type="search" value={suche} maxLength={200} autoComplete="off" onChange={(e) => setSuche(e.target.value)} />}
        </Field>
        <button type="submit" className="btn" disabled={busy || suche.trim() === ""}>
          Suchen
        </button>
      </form>
      {gesucht || !seite.angebot.habenKontaktId ? <h3>{gesucht ? "Treffer" : "Passend zur Anfrage"}</h3> : null}
      {treffer.length === 0 && !gesucht && seite.angebot.habenKontaktId ? null : treffer.length === 0 ? (
        <p className="muted">{gesucht ? "Haben kennt keinen Kunden dazu." : "Zu E-Mail und Name der Anfrage hat Haben keinen Kunden."}</p>
      ) : (
        <ul className="kunde-liste">
          {treffer.map((k) => (
            <Treffer key={k.id} k={k} busy={busy} onWahl={() => wahl(k.id)} />
          ))}
        </ul>
      )}
      {neu ? (
        <>
          <h3>Neu anlegen</h3>
          <NeuFormular
            anfrage={anfrage}
            busy={busy}
            onAnlegen={(daten) =>
              void run(async () => {
                // Ein schon gewählter Kunde würde sonst als „schon angelegt“ zurückkommen (Schutz vor Doppelklick)
                if (seite.angebot.habenKontaktId) await kundeLoesenFn({ data: seite.angebot.id });
                await kundeAnlegenFn({ data: { angebotId: seite.angebot.id, daten } });
                props.onFertig();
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
  );
}

/**
 * Zeile „Kunde: Maria Huber (K-1042) aus Haben · ändern“ (Spec 8). „ändern“ klappt Suche, Vorschläge und „Neu anlegen“ auf; ohne
 * gewählten Kunden ist das gleich offen. Festgeschrieben: nur die Zeile.
 */
export function KundeWahl(props: Props) {
  const { seite } = props;
  const gewaehlt = seite.angebot.habenKontaktId !== null;
  const [offen, setOffen] = useState(false);
  const k = seite.kontakt;
  const name = k ? (k.kundennummer ? `${k.name} (${k.kundennummer})` : k.name) : null;
  return (
    <section className="dlg-zeile" aria-labelledby="kunde-titel">
      <p>
        <b id="kunde-titel">Kunde:</b>{" "}
        {gewaehlt ? (
          name ? (
            <>
              {name} aus Haben
              {k?.url ? (
                <>
                  {" · "}
                  <a href={k.url} target="_blank" rel="noopener noreferrer">
                    in Haben ansehen
                  </a>
                </>
              ) : null}
            </>
          ) : (
            <span className="muted">gewählt, die Daten kommen aus Haben, sobald es antwortet</span>
          )
        ) : (
          <span className="muted">noch nicht gewählt</span>
        )}
        {gewaehlt && !props.nurLesen ? (
          <>
            {" · "}
            <button type="button" className="link-knopf" aria-expanded={offen} onClick={() => setOffen(!offen)}>
              {offen ? "nicht ändern" : "ändern"}
            </button>
          </>
        ) : null}
      </p>
      {!props.nurLesen && (!gewaehlt || offen) ? (
        <div className="dlg-aufgeklappt">
          <Auswahl {...props} onFertig={() => setOffen(false)} />
        </div>
      ) : null}
      {props.nurLesen && !gewaehlt ? <p className="muted">Zu diesem Angebot wurde kein Kunde gewählt.</p> : null}
    </section>
  );
}
