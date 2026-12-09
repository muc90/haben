import { useState } from "react";
import type { KundeSeite } from "../../server/angebote/kunde.ts";
import type { HabenKontakt } from "../../server/haben/client.ts";
import { kundeAnlegenFn, kundeLoesenFn, kundeSuchenFn, kundeWaehlenFn } from "../../server/functions/angebote.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import { Field } from "../Field.tsx";

type Aktion = (arbeit: () => Promise<unknown>) => Promise<boolean>;
type Props = { anfrage: AnfrageDetail; seite: KundeSeite; nurLesen: boolean; busy: boolean; run: Aktion; onGeaendert: () => Promise<unknown> };

const adresse = (k: { strasse: string; plz: string; ort: string }) => [k.strasse, `${k.plz} ${k.ort}`.trim()].filter(Boolean).join(", ");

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

/** Gewählter Kunde: Name, Kundennummer, Anschrift, Link nach Haben */
function Gewaehlt(props: { k: HabenKontakt | null; nurLesen: boolean; busy: boolean; onAendern: () => void }) {
  const { k } = props;
  return (
    <>
      {k ? (
        <div className="kunde-gewaehlt">
          <p className="kunde-name">{k.name}</p>
          <p className="small muted">{k.kundennummer ? `Kundennr. ${k.kundennummer}` : "Noch ohne Kundennummer"}</p>
          <p className="small">{adresse(k) || "Keine Anschrift hinterlegt"}</p>
        </div>
      ) : (
        <p className="muted">Der Kunde ist gewählt. Seine Daten kommen aus Haben, sobald Haben antwortet.</p>
      )}
      <div className="actions">
        {k?.url ? (
          <a className="btn" href={k.url} target="_blank" rel="noopener noreferrer">
            In Haben ansehen
          </a>
        ) : null}
        {props.nurLesen ? null : (
          <button type="button" className="btn" disabled={props.busy} onClick={props.onAendern}>
            Anderen Kunden wählen
          </button>
        )}
      </div>
    </>
  );
}

/** Suche und Neu anlegen, solange noch kein Kunde gewählt ist */
function Auswahl(props: Props) {
  const { anfrage, seite, busy, run, onGeaendert } = props;
  const [suche, setSuche] = useState("");
  const [gesucht, setGesucht] = useState<HabenKontakt[] | null>(null);
  const [neu, setNeu] = useState(seite.vorschlaege.length === 0);
  const treffer = gesucht ?? seite.vorschlaege;
  const wahl = (habenKontaktId: string) =>
    void run(async () => {
      await kundeWaehlenFn({ data: { angebotId: seite.angebot.id, habenKontaktId } });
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
      <h3>{gesucht ? "Treffer" : "Passend zur Anfrage"}</h3>
      {treffer.length === 0 ? (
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
                await kundeAnlegenFn({ data: { angebotId: seite.angebot.id, daten } });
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

/** Karte „Kunde in Haben“ */
export function KundeWahl(props: Props) {
  const { seite } = props;
  return (
    <section className="card" aria-labelledby="kunde-titel">
      <h2 id="kunde-titel">Kunde in Haben</h2>
      {seite.angebot.habenKontaktId ? (
        <Gewaehlt
          k={seite.kontakt}
          nurLesen={props.nurLesen}
          busy={props.busy}
          onAendern={() =>
            void props.run(async () => {
              await kundeLoesenFn({ data: seite.angebot.id });
              await props.onGeaendert();
            })
          }
        />
      ) : props.nurLesen ? (
        <p className="muted">Zu diesem Angebot wurde kein Kunde gewählt.</p>
      ) : (
        <Auswahl {...props} />
      )}
    </section>
  );
}
