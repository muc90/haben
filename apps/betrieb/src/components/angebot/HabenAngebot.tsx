import { Fragment, useId, useState } from "react";
import { formatDatum } from "../../lib/datum.ts";
import { arbeitskostenMarke, euroText, type HabenAnsicht, type HabenPosition } from "../../lib/haben-angebot.ts";
import type { HabenSeite } from "../../server/angebote/entwurf.ts";
import { entwurfInHabenFn, festschreibenFn, gueltigBisSetzenFn, neuesAngebotDarausFn } from "../../server/functions/angebote.ts";
import { istUnterNr, nummerText, summeText } from "../angebot-blatt/Begleitzeilen.tsx";
import { ConfirmDialog } from "../ConfirmDialog.tsx";
import { Field } from "../Field.tsx";
import { EntwurfPdf } from "./EntwurfPdf.tsx";

type Props = {
  seite: HabenSeite;
  busy: boolean;
  run: (arbeit: () => Promise<unknown>, erfolg?: string) => Promise<boolean>;
  onGeaendert: () => Promise<unknown>;
  /** Nach „Neues Angebot daraus“: weiter zum Rechner mit dem neuen Entwurf */
  onErsetzt: () => Promise<unknown>;
};

/** Nummer des Gruppenkopfs wie im PDF: „2.“ über 2.1, 2.2; ohne gegliederte Nummer (keine Gruppe in Haben) leer */
const gruppenNr = (p: HabenPosition) => (p.nr.includes(".") ? `${p.nr.split(".")[0]}.` : "");

/** Menge und Einzelpreis nur, wenn es nicht genau eine Pauschale ist */
const mengeZeile = (p: HabenPosition) => (p.mengeText === "1 Psch." ? null : `${p.mengeText} à ${euroText(p.einzelCent)}`);

function Bezeichnung({ p }: { p: HabenPosition }) {
  const menge = mengeZeile(p);
  const marke = arbeitskostenMarke(p);
  return (
    <>
      <span className="haben-bezeichnung">{p.bezeichnung}</span>
      {p.detail ? <span className="haben-detail">{p.detail}</span> : null}
      {menge ? <span className="haben-detail">{menge}</span> : null}
      {marke ? <span className="haben-marke">{marke}</span> : null}
    </>
  );
}

const Betrag = ({ p }: { p: HabenPosition }) => <span className={p.optional ? "betrag-optional" : undefined}>{euroText(p.betragCent)}</span>;

/** Desktop: Tabelle wie in Haben (Pos., Bezeichnung mit Detail darunter, Betrag); optionale Positionen in eigenem Abschnitt */
function PositionenTabelle({ a }: { a: HabenAnsicht }) {
  const optional = a.positionen.filter((p) => p.optional);
  const zeile = (p: HabenPosition) => (
    <Fragment key={p.position}>
      {p.gruppe ? (
        <tr className="haben-gruppe-kopf">
          <td className="num haben-pos">{gruppenNr(p)}</td>
          <td colSpan={2}>
            <span className="haben-bezeichnung">{p.gruppe}</span>
          </td>
        </tr>
      ) : null}
      <tr className={istUnterNr(p.nr) ? "haben-unter" : undefined}>
        <td className="num haben-pos">{nummerText(p.nr)}</td>
        <td>
          <Bezeichnung p={p} />
        </td>
        <td className="num haben-betrag">
          <Betrag p={p} />
        </td>
      </tr>
      {p.zwischensummeCent !== null ? (
        <tr className="haben-zwischensumme">
          <td />
          <td>{summeText(p.zwischensummeTitel ?? undefined)}</td>
          <td className="num haben-betrag">{euroText(p.zwischensummeCent)}</td>
        </tr>
      ) : null}
    </Fragment>
  );
  return (
    <table className="tabelle haben-tabelle">
      <thead>
        <tr>
          <th scope="col" className="num">
            Pos.
          </th>
          <th scope="col">Bezeichnung</th>
          <th scope="col" className="num">
            Betrag {a.brutto ? "inkl. USt" : "netto"}
          </th>
        </tr>
      </thead>
      <tbody>{a.positionen.filter((p) => !p.optional).map(zeile)}</tbody>
      {optional.length > 0 ? (
        <tbody>
          <tr className="haben-abschnitt">
            <th scope="rowgroup" colSpan={3}>
              Optionale Positionen <span className="muted">(nicht in der Summe)</span>
            </th>
          </tr>
          {optional.map(zeile)}
        </tbody>
      ) : null}
    </table>
  );
}

/** Handy: Positionen als Liste, Betrag rechts */
function PositionenListe({ a }: { a: HabenAnsicht }) {
  const eintrag = (p: HabenPosition) => (
    <Fragment key={p.position}>
      {p.gruppe ? (
        <li className="haben-gruppe-kopf">
          <span className="haben-bezeichnung">{[gruppenNr(p), p.gruppe].filter(Boolean).join(" ")}</span>
        </li>
      ) : null}
      <li className={istUnterNr(p.nr) ? "haben-eintrag haben-unter" : "haben-eintrag"}>
        <span className="haben-eintrag-pos num">{nummerText(p.nr)}</span>
        <span className="haben-eintrag-text">
          <Bezeichnung p={p} />
        </span>
        <span className="num">
          <Betrag p={p} />
        </span>
      </li>
      {p.zwischensummeCent !== null ? (
        <li className="haben-zwischensumme">
          <span>{summeText(p.zwischensummeTitel ?? undefined)}</span>
          <span className="num">{euroText(p.zwischensummeCent)}</span>
        </li>
      ) : null}
    </Fragment>
  );
  const optional = a.positionen.filter((p) => p.optional);
  return (
    <>
      <ul className="liste haben-liste">{a.positionen.filter((p) => !p.optional).map(eintrag)}</ul>
      {optional.length > 0 ? (
        <>
          <h3 className="haben-unterkopf">
            Optionale Positionen <span className="muted">(nicht in der Summe)</span>
          </h3>
          <ul className="liste haben-liste">{optional.map(eintrag)}</ul>
        </>
      ) : null}
    </>
  );
}

function Summen({ a }: { a: HabenAnsicht }) {
  return (
    <div className="haben-summen">
      <dl className="summe-zeilen">
        <div>
          <dt>Summe netto</dt>
          <dd className="num">{euroText(a.nettoCent)}</dd>
        </div>
        <div>
          <dt>Umsatzsteuer</dt>
          <dd className="num">{euroText(a.ustCent)}</dd>
        </div>
        <div className="summe-gesamt">
          <dt>Gesamt</dt>
          <dd className="num">{euroText(a.bruttoCent)}</dd>
        </div>
        {a.optionalCent > 0 ? (
          <div className="summe-klein">
            <dt>Optional zusätzlich</dt>
            <dd className="num betrag-optional">{euroText(a.optionalCent)}</dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}

/** Karte rechts (am Handy unten): Nummer oder „Entwurf“, gültig bis, „Festschreiben“, danach „PDF ansehen“ und „Neues Angebot daraus“ */
function AngebotKarte(props: Props & { a: HabenAnsicht }) {
  const { a, seite } = props;
  const titelId = useId();
  const [datum, setDatum] = useState(a.gueltigBis);
  const aenderbar = seite.status === "entwurf" && a.entwurf;
  // Auch wenn Haben schon festgeschrieben hat und Betrieb es noch nicht weiß: Festschreiben übernimmt dann Nummer und Datum.
  // Ist Betrieb neuer als der Entwurf hier, erst aktualisieren: Festgeschrieben wird nur, was der Inhaber so gesehen hat.
  const festschreibbar = seite.status === "entwurf" && !seite.geaendert;
  const erstAktualisieren = seite.status === "entwurf" && seite.geaendert;
  const festgeschrieben = seite.status === "festgeschrieben";
  const [frage, setFrage] = useState<"fest" | "neu" | null>(null);
  return (
    <section className="card haben-karte" aria-labelledby={titelId}>
      <h2 id={titelId}>{a.nummer ? `Angebot ${a.nummer}` : "Entwurf"}</h2>
      <dl className="summe-zeilen">
        <div>
          <dt className="muted">Angebotsdatum</dt>
          <dd>{formatDatum(a.datum)}</dd>
        </div>
        {aenderbar ? null : (
          <div>
            <dt className="muted">Gültig bis</dt>
            <dd>{formatDatum(a.gueltigBis)}</dd>
          </div>
        )}
      </dl>
      {aenderbar ? (
        <form
          className="haben-gueltig"
          onSubmit={(e) => {
            e.preventDefault();
            void props.run(async () => {
              await gueltigBisSetzenFn({ data: { angebotId: seite.angebotId, datum } });
              await props.onGeaendert();
            }, "Gültig bis ist geändert.");
          }}
        >
          <Field label="Gültig bis">{(c) => <input {...c} type="date" value={datum} required onChange={(e) => setDatum(e.target.value)} />}</Field>
          {datum !== a.gueltigBis ? (
            <button type="submit" className="btn" disabled={props.busy}>
              Übernehmen
            </button>
          ) : null}
        </form>
      ) : null}
      {erstAktualisieren ? <p className="small muted haben-erst">Erst Entwurf aktualisieren, dann festschreiben.</p> : null}
      <div className="actions haben-knoepfe">
        {aenderbar ? (
          <button
            type="button"
            className={seite.geaendert ? "btn btn-primary" : "btn"}
            disabled={props.busy}
            onClick={() =>
              void props.run(async () => {
                await entwurfInHabenFn({ data: seite.angebotId });
                await props.onGeaendert();
              }, "Der Entwurf in Haben ist aktualisiert.")
            }
          >
            Entwurf aktualisieren
          </button>
        ) : null}
        {festschreibbar ? (
          <button type="button" className="btn btn-primary" disabled={props.busy} onClick={() => setFrage("fest")}>
            Festschreiben
          </button>
        ) : null}
        {festgeschrieben ? (
          // Kein Hauptknopf: Der nächste Schritt ist „Angebot senden“ in der Karte „Versenden“ darüber
          <a className="btn" href={`/dateien/angebote/${seite.angebotId}/pdf`} target="_blank" rel="noopener noreferrer">
            PDF ansehen
          </a>
        ) : null}
        <a className="btn" href={a.url} target="_blank" rel="noopener noreferrer">
          In Haben ansehen
        </a>
        {festgeschrieben ? (
          <button type="button" className="btn" disabled={props.busy} onClick={() => setFrage("neu")}>
            Neues Angebot daraus
          </button>
        ) : null}
      </div>
      <ConfirmDialog
        open={frage === "fest"}
        title="Angebot festschreiben?"
        confirmLabel="Festschreiben"
        onConfirm={() =>
          void props.run(async () => {
            await festschreibenFn({ data: seite.angebotId });
            await props.onGeaendert();
          }, "Das Angebot ist festgeschrieben.")
        }
        onClose={() => setFrage(null)}
      >
        <p>Danach kann das Angebot nicht mehr geändert werden. Es bekommt eine Nummer in Haben.</p>
        {seite.hinweise.length > 0 ? (
          <>
            <p>Bitte prüfe vorher:</p>
            <ul className="haben-hinweise">
              {seite.hinweise.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </>
        ) : null}
      </ConfirmDialog>
      <ConfirmDialog
        open={frage === "neu"}
        title="Neues Angebot aus diesem Angebot anlegen?"
        confirmLabel="Neues Angebot anlegen"
        onConfirm={() =>
          void props.run(async () => {
            await neuesAngebotDarausFn({ data: seite.angebotId });
            await props.onErsetzt();
          }, "Der neue Entwurf ist angelegt.")
        }
        onClose={() => setFrage(null)}
      >
        <p>
          Du bekommst eine Kopie mit allen Mengen, Preisen und Zeilen als neuen Entwurf. Dieses Angebot gilt in Betrieb danach als ersetzt. In Haben bleibt es
          unverändert.
        </p>
      </ConfirmDialog>
    </section>
  );
}

/** Der Entwurf, wie Haben ihn liefert: links Texte, Positionen und Summen, rechts die Karte (am Handy darunter) */
export function HabenAngebot(props: Props & { a: HabenAnsicht }) {
  const { a } = props;
  return (
    <div className="haben-raster">
      <section className="haben-inhalt" aria-label="Positionen">
        {a.einleitung ? <p className="haben-text">{a.einleitung}</p> : null}
        <div className="haben-nur-desktop">
          <PositionenTabelle a={a} />
        </div>
        <div className="haben-nur-handy">
          <PositionenListe a={a} />
        </div>
        <Summen a={a} />
        {a.schluss ? <p className="haben-text">{a.schluss}</p> : null}
        {props.seite.status === "entwurf" && a.entwurf ? <EntwurfPdf seite={props.seite} a={a} /> : null}
      </section>
      <AngebotKarte {...props} />
    </div>
  );
}
