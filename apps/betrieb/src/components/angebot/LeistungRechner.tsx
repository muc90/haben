import { useId, useState } from "react";
import { centZuEuro, euroZuCent } from "../../lib/geld.ts";
import type { Eingabe, Ergebnis } from "../../lib/kalkulation.ts";
import { anzeige, euroText } from "../../lib/rechner-anzeige.ts";
import { Field } from "../Field.tsx";
import { MitEinheit } from "../einstellungen/felder.tsx";
import { MengeFeld } from "./MengeFeld.tsx";
import type { Posten, SpeicherStatus } from "./use-rechner.ts";
import { ZuschlagWahl } from "./ZuschlagWahl.tsx";

const MENGE_NAME = { m2: ["Fläche", "m²"], modul: ["Module", "Module"], meter: ["Länge", "m"] } as const;

/** Leiser Hinweis neben dem Titel wie auf der Foto-Seite; die Ansage für Screenreader kommt aus der Live-Region der Seite */
function Status({ status }: { status?: SpeicherStatus }) {
  // Leer steht der Platz trotzdem da, damit der Kopf am Handy nicht springt
  if (!status) return <span className="rechner-status" />;
  if (status.art === "fehler") return <span className="rechner-status rechner-status-fehler">{status.meldung}</span>;
  return (
    <span className="rechner-status" aria-hidden="true">
      {status.art === "speichert" ? "wird gespeichert …" : "✓ gespeichert"}
    </span>
  );
}

/** Zwischenschritte der Rechnung als kleine Liste, darunter, was sich nicht rechnen ließ */
export function Schritte({ ergebnis }: { ergebnis: Ergebnis }) {
  return (
    <>
      {ergebnis.schritte.length > 0 ? (
        <ul className="rechen-schritte">
          {ergebnis.schritte.map((s, i) => (
            // Schritte haben keine ID; die Reihenfolge ist fest
            <li key={i}>
              <span>{s.text}</span>
              <span className="num">{euroText(s.betragCent)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">Noch keine Menge.</p>
      )}
      {ergebnis.fehler.map((f) => (
        <p key={f} className="feld-fehler" role="alert">
          {f}
        </p>
      ))}
    </>
  );
}

function Mengen(props: { posten: Posten; onEingabe: (e: Eingabe) => void }) {
  const { regeln, name } = props.posten.leistung;
  const { eingabe } = props.posten;
  const setzen = (schluessel: string, z: number | undefined) => {
    const mengen = { ...eingabe.mengen };
    if (z === undefined) delete mengen[schluessel];
    else mengen[schluessel] = z;
    props.onEingabe({ ...eingabe, mengen });
  };
  const einheit = regeln.leistung.eingabeEinheit;
  if (einheit === "pauschale") return <p className="muted">Pauschale ohne Menge.</p>;
  if (einheit !== "typen") {
    const [label, kurz] = MENGE_NAME[einheit];
    return (
      <div className="rechner-mengen">
        <MengeFeld label={label} einheit={kurz} zehntel={eingabe.mengen.menge} onChange={(z) => setzen("menge", z)} />
      </div>
    );
  }
  // Abgeschaltete Typen nur, wenn sie noch eine Menge haben: Dann lässt sie sich leeren
  const typen = regeln.typen.filter((t) => t.aktiv || (eingabe.mengen[t.schluessel] ?? 0) > 0);
  return (
    <fieldset className="rechner-mengen fieldset-plain">
      <legend className="visually-hidden">Mengen {name}</legend>
      {typen.map((t) => (
        <MengeFeld
          key={t.schluessel}
          label={t.name}
          einheit={t.einheit === "m2" ? "m²" : "Stück"}
          zehntel={eingabe.mengen[t.schluessel]}
          hint={t.aktiv ? undefined : "gibt es nicht mehr"}
          onChange={(z) => setzen(t.schluessel, z)}
        />
      ))}
    </fieldset>
  );
}

/** Endpreis, vorbelegt mit dem Rechenergebnis; von Hand geändert erscheint „von Hand: … statt …“ mit „Rechenergebnis übernehmen“ */
function Endpreis(props: { posten: Posten; onUeberschreiben: (cent: number | null, sofort?: boolean) => void }) {
  const { posten } = props;
  const a = anzeige({ ...posten, regeln: posten.leistung.regeln });
  const [text, setText] = useState<string | null>(null);
  const ungueltig = text !== null && euroZuCent(text) === null;
  const hinweisId = useId();
  const server = posten.server;
  const veraltet = server?.ueberschriebenVeraltet && posten.ueberschreiben === undefined && !posten.geaendert;
  return (
    <div className="rechner-endpreis">
      <Field label="Endpreis (€ inkl. USt)" error={ungueltig ? "Bitte einen Betrag wie 176,40 eingeben" : undefined}>
        {(control) => (
          <MitEinheit einheit="€">
            <input
              {...control}
              inputMode="decimal"
              autoComplete="off"
              value={text ?? centZuEuro(a.wirksamCent)}
              onChange={(e) => {
                setText(e.target.value);
                const cent = euroZuCent(e.target.value);
                if (cent !== null) props.onUeberschreiben(cent === a.rechenCent ? null : cent);
              }}
              onBlur={() => {
                if (!ungueltig) setText(null);
              }}
            />
          </MitEinheit>
        )}
      </Field>
      {a.ueberschriebenCent !== null ? (
        <div className="rechner-hand">
          <p id={hinweisId}>
            {veraltet && server?.ueberschriebenVonCent != null
              ? `Von Hand gesetzt, als die Rechnung ${euroText(server.ueberschriebenVonCent)} ergab; jetzt ${euroText(a.rechenCent)}`
              : `von Hand: ${euroText(a.ueberschriebenCent)} statt ${euroText(a.rechenCent)}`}
          </p>
          <button
            type="button"
            className="btn btn-sm"
            aria-describedby={hinweisId}
            onClick={() => {
              setText(null);
              props.onUeberschreiben(null, true);
            }}
          >
            Rechenergebnis übernehmen
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Eine Leistung als Karte: Mengen, Zuschläge, Zwischenschritte und Endpreis */
export function LeistungRechner(props: {
  posten: Posten;
  onEingabe: (e: Eingabe) => void;
  onUeberschreiben: (cent: number | null, sofort?: boolean) => void;
  onEntfernen: () => void;
}) {
  const { posten } = props;
  const titelId = useId();
  const [teilOffen, setTeilOffen] = useState(() => new Set<string>());
  const a = anzeige({ ...posten, regeln: posten.leistung.regeln });
  return (
    <section className="card rechner-leistung" aria-labelledby={titelId}>
      <header className="rechner-kopf">
        <h2 id={titelId}>{posten.leistung.name}</h2>
        <Status status={posten.status} />
        <button type="button" className="btn btn-ghost btn-sm rechner-entfernen" onClick={props.onEntfernen}>
          Entfernen<span className="visually-hidden"> ({posten.leistung.name})</span>
        </button>
      </header>
      {posten.hinweise?.map((h) => (
        <p key={h} className="banner" role="status">
          {h}
        </p>
      ))}
      <Mengen posten={posten} onEingabe={props.onEingabe} />
      <ZuschlagWahl
        regeln={posten.leistung.regeln}
        eingabe={posten.eingabe}
        onChange={(zuschlaege) => props.onEingabe({ ...posten.eingabe, zuschlaege })}
        teilOffen={teilOffen}
        onTeilOffen={(id) => setTeilOffen((alt) => new Set(alt).add(id))}
      />
      <Schritte ergebnis={a.ergebnis} />
      <Endpreis posten={posten} onUeberschreiben={props.onUeberschreiben} />
    </section>
  );
}

/** Festgeschriebenes Angebot: dieselbe Karte ohne Felder, mit dem gespeicherten Ergebnis */
export function LeistungAnsicht({ posten }: { posten: Posten }) {
  const titelId = useId();
  const a = anzeige({ ...posten, regeln: posten.leistung.regeln });
  return (
    <section className="card rechner-leistung" aria-labelledby={titelId}>
      <header className="rechner-kopf">
        <h2 id={titelId}>{posten.leistung.name}</h2>
      </header>
      {a.ergebnis.umfangText ? <p className="muted">{a.ergebnis.umfangText}</p> : null}
      <Schritte ergebnis={a.ergebnis} />
      <dl className="rechner-ansicht-preis">
        <dt>Endpreis inkl. USt</dt>
        <dd className="num">{euroText(a.wirksamCent)}</dd>
      </dl>
      {a.ueberschriebenCent !== null ? (
        <p className="muted small">
          von Hand: {euroText(a.ueberschriebenCent)} statt {euroText(a.rechenCent)}
        </p>
      ) : null}
    </section>
  );
}
