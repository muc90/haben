import { useEffect, useRef, useState } from "react";
import { dauerText } from "../../lib/angebot-summe.ts";
import type { ArtikelJeLeistung } from "../../lib/angebot-zeilen.ts";
import { basispunkteZuProzent, centZuEuro, euroZuCent } from "../../lib/geld.ts";
import { kmVorschlagAnzeige, kmVorschlagText } from "../../lib/rechner/km-vorschlag.ts";
import { type VorschauZeile, vorschau } from "../../lib/rechner/vorschau.ts";
import { euroText } from "../../lib/rechner-anzeige.ts";
import type { AngebotStand } from "../../server/angebote/stand.ts";
import { kmVorschlagFn, vorschauArtikelFn } from "../../server/functions/angebote.ts";
import { Field } from "../Field.tsx";
import { MitEinheit } from "../einstellungen/felder.tsx";
import { Zusatzzeilen } from "../angebot/Zusatzzeilen.tsx";
import type { RechnerAktionen } from "./aktionen.ts";
import { SpeicherHinweis } from "./Fusszeile.tsx";
import type { useAnfahrtAmStand } from "./use-seite.ts";
import type { RechnerStand } from "./use-rechner-stand.ts";

type Kalk = AngebotStand["kalkulationen"][number];

/** Artikel aus Haben einmal je Seite; Haben nicht erreichbar: die Vorschau zeigt die Namen der Leistungen */
function useVorschauArtikel(): { artikel: ArtikelJeLeistung; verfuegbar: boolean } {
  const [stand, setStand] = useState<{ artikel: ArtikelJeLeistung; verfuegbar: boolean }>({ artikel: {}, verfuegbar: true });
  useEffect(() => {
    let aktiv = true;
    vorschauArtikelFn()
      .then((v) => aktiv && setStand(v))
      .catch(() => aktiv && setStand({ artikel: {}, verfuegbar: false }));
    return () => {
      aktiv = false;
    };
  }, []);
  return stand;
}

/** Fahrstrecke Startort → Einsatzort in km (geschätzt bei Luftlinie), einmal je Seite; null, solange nichts da ist oder der Ort fehlt */
function useKmVorschlag(angebotId: string): { km: number; geschaetzt: boolean } | null {
  const [km, setKm] = useState<{ km: number; geschaetzt: boolean } | null>(null);
  useEffect(() => {
    let aktiv = true;
    kmVorschlagFn({ data: angebotId })
      .then((v) => aktiv && setKm(v))
      .catch(() => aktiv && setKm(null));
    return () => {
      aktiv = false;
    };
  }, [angebotId]);
  return km;
}

/** Entfernung ab Hausham über dem Blatt; der Betrag steht im Blatt als Zeile „Anfahrt“, darunter der Vorschlag aus der Fahrstrecke */
function AnfahrtFeld({ anf, angebotId }: { anf: ReturnType<typeof useAnfahrtAmStand>; angebotId: string }) {
  const vorschlag = useKmVorschlag(angebotId);
  const anzeige = kmVorschlagAnzeige(vorschlag?.km ?? null, anf.km);
  return (
    <div className="rk-anfahrt-zeile">
      <Field label="Anfahrt ab Hausham" error={anf.km === "ungueltig" ? "Bitte eine ganze Zahl von 0 bis 2000 eingeben" : undefined}>
        {(control) => (
          <MitEinheit einheit="km">
            <input {...control} inputMode="numeric" autoComplete="off" value={anf.text} onChange={(e) => anf.aendern(e.target.value)} />
          </MitEinheit>
        )}
      </Field>
      <span className="muted rk-klein">{anf.betrag ? anf.betrag.text : "Ohne Entfernung keine Anfahrt im Angebot."}</span>
      <SpeicherHinweis status={anf.status} />
      {anzeige === "vorschlagen" && vorschlag ? (
        <span className="muted rk-klein rk-km-vorschlag">
          {kmVorschlagText(vorschlag.km, vorschlag.geschaetzt)} ·{" "}
          <button type="button" className="link-knopf" onClick={() => anf.aendern(String(vorschlag.km))}>
            übernehmen
          </button>
        </span>
      ) : anzeige === "gleich" ? (
        <span className="muted rk-klein rk-km-vorschlag">= Vorschlag</span>
      ) : null}
    </div>
  );
}

/** Festpreis einer Leistung: Klick öffnet das Feld „von Hand“, Enter oder Verlassen übernimmt, Esc bricht ab */
function Festpreis(props: { k: Kalk; name: string; cent: number; a: RechnerAktionen }) {
  const { k } = props;
  const [feld, setFeld] = useState<string | null>(null);
  const offen = useRef(false);
  const schliessen = (uebernehmen: boolean, text: string) => {
    if (!offen.current) return;
    offen.current = false;
    setFeld(null);
    const cent = euroZuCent(text);
    if (uebernehmen && cent !== null && cent !== props.cent) props.a.festpreis(k.leistungId, props.name, cent === k.endpreisCent ? null : cent);
    else requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-k="fp-${k.leistungId}"]`)?.focus());
  };
  if (feld !== null) {
    return (
      <input
        className="rk-ep-feld rk-fp-feld"
        inputMode="decimal"
        autoFocus
        value={feld}
        aria-label={`Festpreis von Hand für ${props.name}, gerechnet ${euroText(k.endpreisCent)}`}
        onChange={(e) => setFeld(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={(e) => schliessen(true, e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== "Escape") return;
          e.preventDefault();
          schliessen(e.key === "Enter", e.currentTarget.value);
        }}
      />
    );
  }
  const hand = k.ueberschriebenCent !== null;
  return (
    <button
      type="button"
      className={hand ? "rk-ep rk-fp hand" : "rk-ep rk-fp"}
      data-k={`fp-${k.leistungId}`}
      title="Klick: Festpreis von Hand"
      aria-label={`Festpreis ${euroText(props.cent)}${hand ? " von Hand" : ""} für ${props.name}, von Hand ändern`}
      onClick={() => {
        offen.current = true;
        setFeld(centZuEuro(props.cent));
      }}
    >
      {euroText(props.cent)}
    </button>
  );
}

/** Unter einer Leistung: Mindestpreis, Festpreis von Hand (veraltet, wenn die Rechnung seitdem etwas anderes ergibt) */
function LeistungHinweise(props: { k: Kalk; name: string; nurLesen: boolean; a: RechnerAktionen }) {
  const { k } = props;
  const hand = k.ueberschriebenCent !== null;
  return (
    <>
      {!hand && k.ergebnis.mindestGegriffen ? (
        <p className="rk-blatt-info">
          Mindestpreis {euroText(k.endpreisCent)} angewendet, gerechnet {euroText(k.ergebnis.vorMindestCent)}
        </p>
      ) : null}
      {hand ? (
        <div className="rk-blatt-info rk-blatt-hand">
          <span id={`fp-hinweis-${k.leistungId}`}>
            {k.ueberschriebenVeraltet && k.ueberschriebenVonCent !== null
              ? `Von Hand gesetzt, als die Rechnung ${euroText(k.ueberschriebenVonCent)} ergab; jetzt ${euroText(k.endpreisCent)}`
              : `Von Hand: ${euroText(k.ueberschriebenCent ?? 0)} statt ${euroText(k.endpreisCent)}`}
          </span>
          {props.nurLesen ? null : (
            <button
              type="button"
              className="btn btn-sm"
              aria-describedby={`fp-hinweis-${k.leistungId}`}
              onClick={() => props.a.festpreis(k.leistungId, props.name, null)}
            >
              Rechenergebnis übernehmen
            </button>
          )}
        </div>
      ) : null}
    </>
  );
}

function BlattZeile(props: { z: VorschauZeile; k: Kalk | undefined; nurLesen: boolean; a: RechnerAktionen }) {
  const { z, k } = props;
  const optional = z.quelle === "optional";
  return (
    <li className={optional ? "rk-blatt-zeile optional" : "rk-blatt-zeile"}>
      <div className="rk-blatt-text">
        <b>{z.description}</b>
        {z.detail ? <p className="rk-blatt-detail">{z.detail}</p> : null}
        {z.hinweis ? <p className="rk-blatt-warn">{z.hinweis}</p> : null}
      </div>
      <div className="rk-blatt-betrag">
        {k && !props.nurLesen ? (
          <Festpreis k={k} name={k.leistungName} cent={z.betragCent} a={props.a} />
        ) : (
          <span className="num">{euroText(z.betragCent)}</span>
        )}
        {optional ? <span className="rk-blatt-nicht">nicht in der Angebotssumme</span> : null}
      </div>
      {k ? <LeistungHinweise k={k} name={k.leistungName} nurLesen={props.nurLesen} a={props.a} /> : null}
    </li>
  );
}

/**
 * Angebotsvorschau am Ende der mittleren Spalte (Spec 6.5): oben die Eingaben (Anfahrt, weitere Zeilen), darunter das Blatt mit den
 * Zeilen, die Haben bekommt (`vorschau` nutzt `angebotZeilen`), Summe inkl. USt und USt je Satz; die Zeit steht außerhalb des Blatts.
 * Der Festpreis jeder Leistung lässt sich von Hand setzen.
 */
export function Vorschau(props: { r: RechnerStand; anf: ReturnType<typeof useAnfahrtAmStand>; nurLesen: boolean; a: RechnerAktionen }) {
  const { r, nurLesen, a } = props;
  const { stand } = r;
  const art = useVorschauArtikel();
  const v = vorschau(stand, art.artikel, art.verfuegbar);
  return (
    <section className="card rk-vorschau" aria-labelledby="rk-vorschau-titel">
      <h2 id="rk-vorschau-titel">Angebot</h2>
      {nurLesen ? null : (
        <div className="rk-vorschau-eingaben">
          <AnfahrtFeld anf={props.anf} angebotId={stand.angebot.id} />
          <Zusatzzeilen
            angebotId={stand.angebot.id}
            zeilen={stand.zeilen}
            nurLesen={nurLesen}
            eingebettet
            onZeilen={() => void r.ausfuehren(async () => undefined)}
            onFehler={(text) => r.melden("zeilen", text)}
          />
        </div>
      )}
      <article className="rk-blatt" aria-label="Vorschau des Angebots">
        <p className="rk-blatt-marke">Vorschau – das verbindliche Angebot erstellt Haben</p>
        {v.zeilen.length === 0 ? <p className="muted">Noch keine Position mit Menge.</p> : null}
        <ol className="rk-blatt-zeilen">
          {v.zeilen.map((z, i) => (
            <BlattZeile
              key={`${z.quelle}-${z.leistungId ?? i}`}
              z={z}
              k={stand.kalkulationen.find((k) => k.leistungId === z.leistungId)}
              nurLesen={nurLesen}
              a={a}
            />
          ))}
        </ol>
        <dl className="rk-blatt-summe">
          <div className="rk-blatt-gesamt">
            <dt>Gesamt inkl. USt</dt>
            <dd className="num">{euroText(v.gesamtCent)}</dd>
          </div>
          {v.ust.map((u) => (
            <div key={u.steuersatz} className="muted">
              <dt>darin {basispunkteZuProzent(u.steuersatz)} % USt</dt>
              <dd className="num">{euroText(u.ustCent)}</dd>
            </div>
          ))}
        </dl>
        {v.optionalCent > 0 ? <p className="muted rk-klein">Optionale Positionen zählen nicht mit.</p> : null}
      </article>
      {stand.minutenGesamt > 0 ? <p className="muted rk-klein">Zeit vor Ort: {dauerText(stand.minutenGesamt)}</p> : null}
    </section>
  );
}
