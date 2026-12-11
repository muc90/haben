import { useId, useState } from "react";
import { type KundenInhalt, summeMitOptionen, type VersandZeile } from "../../lib/annahme.ts";
import { euro, umsatzsteuer, ustZusatz } from "../../lib/annahme-anzeige.ts";

type Auswahl = { inhalt: KundenInhalt; optionen: number[]; onOption: (nr: number, an: boolean) => void };

const feste = (inhalt: KundenInhalt) => inhalt.zeilen.filter((z) => !z.optional);
const optionale = (inhalt: KundenInhalt) => inhalt.zeilen.filter((z) => z.optional);

/** „01.02.2027“ */
const datumZahlen = (datum: string) => datum.split("-").reverse().join(".");

function Leistung(props: { zeile: VersandZeile }) {
  return (
    <>
      {props.zeile.text}
      {props.zeile.detail ? <small>{props.zeile.detail}</small> : null}
    </>
  );
}

/** Das Angebot als Blatt (nur am Desktop): feste Zeilen, ankreuzbare Wunsch-Zeilen, Festpreis mit Umsatzsteuer */
function AngebotBlatt(props: Auswahl & { gueltigBis: string; anlage: boolean }) {
  const { inhalt, optionen } = props;
  const ust = umsatzsteuer(inhalt, optionen);
  const wunsch = optionale(inhalt);
  return (
    <>
      <div className="absender">
        <b>Tectovia</b>
        <span className="leise r">Angebot {inhalt.nummer}</span>
      </div>
      <p>{inhalt.name}</p>
      <h3>Angebot {inhalt.nummer}</h3>
      <p className="leise">
        gültig bis {datumZahlen(props.gueltigBis)} · Einsatzort: {inhalt.einsatzort}
      </p>
      <table>
        <thead>
          <tr>
            <th>Pos.</th>
            <th>Leistung</th>
            <th className="r">Betrag</th>
          </tr>
        </thead>
        <tbody>
          {feste(inhalt).map((z) => (
            <tr key={z.nr}>
              <td>{z.nr}</td>
              <td>
                <Leistung zeile={z} />
              </td>
              <td className="r">{euro(z.bruttoCent)}</td>
            </tr>
          ))}
        </tbody>
        {wunsch.length > 0 ? (
          <tbody className="wunsch">
            <tr className="wunsch-kopf">
              <td />
              <td colSpan={2}>Auf Wunsch dazu: einfach ankreuzen</td>
            </tr>
            {wunsch.map((z) => (
              <tr key={z.nr} className={optionen.includes(z.nr) ? "an" : undefined}>
                <td>{z.nr}</td>
                <td>
                  <label className="blatt-wahl">
                    <input type="checkbox" checked={optionen.includes(z.nr)} onChange={(e) => props.onOption(z.nr, e.currentTarget.checked)} />
                    <span>
                      <Leistung zeile={z} />
                    </span>
                  </label>
                </td>
                <td className="r">+ {euro(z.bruttoCent)}</td>
              </tr>
            ))}
          </tbody>
        ) : null}
        <tfoot>
          <tr>
            <td />
            <td>Ihr Festpreis {ustZusatz(inhalt, optionen)}</td>
            <td className="r gross">{euro(summeMitOptionen(inhalt, optionen))}</td>
          </tr>
        </tfoot>
      </table>
      {ust.cent ? (
        <p className="leise">
          Im Betrag enthalten: {euro(ust.cent)} Umsatzsteuer.
          {props.anlage ? " Die genaue Aufstellung der Mengen und Maße finden Sie in der Anlage." : ""}
        </p>
      ) : null}
    </>
  );
}

/** Die Aufstellung der Mengen wie im PDF; ältere Versände ohne sie im Schnappschuss verweisen auf das PDF */
function AnlageBlatt(props: { inhalt: KundenInhalt; pdf: string }) {
  const leistungen = props.inhalt.anlage;
  return (
    <>
      <div className="absender">
        <b>Tectovia</b>
        <span className="leise r">Anlage zum Angebot {props.inhalt.nummer}</span>
      </div>
      <h3>Aufstellung der Mengen</h3>
      {!leistungen || leistungen.length === 0 ? (
        <p>
          Die Aufstellung der Mengen und Maße liegt als PDF bei:{" "}
          <a href={props.pdf} target="_blank" rel="noopener noreferrer">
            Aufstellung der Mengen öffnen
          </a>
        </p>
      ) : (
        leistungen.map((l) => (
          <table key={l.titel}>
            <thead>
              <tr>
                <th>{l.titel}</th>
                <th>Maß</th>
                <th className="r">Menge</th>
              </tr>
            </thead>
            <tbody>
              {l.bereiche.flatMap((b, bi) =>
                b.positionen.map((p, pi) => (
                  <tr key={`${bi}-${pi}`}>
                    <td>
                      {[b.ebene, b.name, p.text].filter(Boolean).join(" · ")}
                      {pi === 0 && b.notiz ? <small>{b.notiz}</small> : null}
                    </td>
                    <td className="leise">{p.mass ?? ""}</td>
                    <td className="r">{p.menge}</td>
                  </tr>
                )),
              )}
            </tbody>
            <tfoot>
              <tr>
                <td>Gesamt</td>
                <td />
                <td className="r">{l.gesamt}</td>
              </tr>
            </tfoot>
          </table>
        ))
      )}
    </>
  );
}

/** Desktop: links das Angebot als Blatt mit den Reitern „Angebot“ / „Aufstellung der Mengen“ und dem Original als PDF */
export function Blatt(props: Auswahl & { gueltigBis: string; anlage: boolean; pdf: string; anlagePdf: string }) {
  const [reiter, setReiter] = useState<"angebot" | "anlage">("angebot");
  const id = useId();
  const tab = (art: "angebot" | "anlage", text: string) => (
    <button
      type="button"
      role="tab"
      id={`${id}-${art}`}
      aria-selected={reiter === art}
      aria-controls={`${id}-blatt`}
      tabIndex={reiter === art ? 0 : -1}
      onClick={() => setReiter(art)}
    >
      {text}
    </button>
  );
  return (
    <aside className="blatt-spalte" aria-label="Ihr Angebot als Dokument">
      <div className="blatt-kopf">
        <div className="reiter" role="tablist" aria-label="Dokument">
          {tab("angebot", "Angebot")}
          {props.anlage ? tab("anlage", "Aufstellung der Mengen") : null}
        </div>
        <a className="pdf-link" href={reiter === "angebot" ? props.pdf : props.anlagePdf} target="_blank" rel="noopener noreferrer">
          Original als PDF
        </a>
      </div>
      <article className="blatt" id={`${id}-blatt`} role="tabpanel" aria-labelledby={`${id}-${reiter}`}>
        {reiter === "angebot" ? <AngebotBlatt {...props} /> : <AnlageBlatt inhalt={props.inhalt} pdf={props.anlagePdf} />}
      </article>
    </aside>
  );
}

/** Handy: die Leistungen als Liste, Wunsch-Zeilen zum Ankreuzen, darunter der Festpreis */
export function PositionenKarte(props: Auswahl) {
  const { inhalt, optionen } = props;
  const wunsch = optionale(inhalt);
  return (
    <div className="karte nur-handy">
      <h2>Leistungen</h2>
      {feste(inhalt).map((z) => (
        <div key={z.nr} className="zeile">
          <span>
            <Leistung zeile={z} />
          </span>
          <span className="betrag">{euro(z.bruttoCent)}</span>
        </div>
      ))}
      {wunsch.length > 0 ? <p className="wunsch-titel">Auf Wunsch dazu: einfach ankreuzen</p> : null}
      {wunsch.map((z) => (
        <label key={z.nr} className="haken-zeile">
          <input type="checkbox" checked={optionen.includes(z.nr)} onChange={(e) => props.onOption(z.nr, e.currentTarget.checked)} />
          <span>
            <Leistung zeile={z} />
          </span>
          <span className="betrag">+ {euro(z.bruttoCent)}</span>
        </label>
      ))}
      <div className="summe">
        <span>Ihr Festpreis {ustZusatz(inhalt, optionen)}</span>
        <span className="betrag">{euro(summeMitOptionen(inhalt, optionen))}</span>
      </div>
    </div>
  );
}
