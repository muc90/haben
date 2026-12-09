import { useId, useState } from "react";
import { fehlerText } from "../../lib/anfrage-seite.ts";
import { centZuEuro, euroZuCent } from "../../lib/geld.ts";
import { malZehntel } from "../../lib/kalkulation.ts";
import { euroText } from "../../lib/rechner-anzeige.ts";
import { zeileLoeschenFn, zeileSpeichernFn } from "../../server/functions/angebote.ts";
import { Auswahl } from "../Auswahl.tsx";
import { Field } from "../Field.tsx";
import { Icon } from "../Icon.tsx";
import { ZeilenMenue } from "../ZeilenMenue.tsx";
import { MitEinheit } from "../einstellungen/felder.tsx";

export type Zeile = {
  id: string;
  art: string;
  bezeichnung: string;
  mengeZehntel: number;
  einheit: string;
  preisCent: number;
  steuersatz: number | null;
  arbeitskosten: boolean;
};

type Entwurf = { id?: string; art: "zusatz" | "optional"; bezeichnung: string; preis: string; steuersatz: string; arbeitskosten: boolean };

const STEUERSAETZE = [
  ["1900", "19 %"],
  ["700", "7 %"],
  ["0", "0 %"],
] as const;

/** Bezeichnung, Preis (€ inkl. USt), Steuersatz, Arbeitskosten; Prüfung beim Speichern, Fehler am Feld */
function ZeilenFormular(props: { entwurf: Entwurf; busy: boolean; onSpeichern: (e: Entwurf) => void; onAbbrechen: () => void }) {
  const [e, setE] = useState(props.entwurf);
  const [geprueft, setGeprueft] = useState(false);
  const fehlerName = geprueft && e.bezeichnung.trim() === "" ? "Bitte eine Bezeichnung eingeben" : undefined;
  const fehlerPreis = geprueft && euroZuCent(e.preis) === null ? "Bitte einen Betrag wie 45,00 eingeben" : undefined;
  return (
    <form
      className="zuschlag-formular zeilen-formular"
      onSubmit={(ev) => {
        ev.preventDefault();
        setGeprueft(true);
        if (e.bezeichnung.trim() !== "" && euroZuCent(e.preis) !== null) props.onSpeichern(e);
      }}
    >
      <p className="small muted">{e.art === "optional" ? "Optionale Position: steht im Angebot, zählt nicht zur Summe." : "Zusatzzeile: zählt zur Summe."}</p>
      <Field label="Bezeichnung" error={fehlerName}>
        {(control) => <input {...control} autoFocus value={e.bezeichnung} maxLength={200} onChange={(x) => setE({ ...e, bezeichnung: x.target.value })} />}
      </Field>
      <div className="feld-gitter">
        <Field label="Preis (€ inkl. USt)" error={fehlerPreis}>
          {(control) => (
            <MitEinheit einheit="€">
              <input {...control} inputMode="decimal" autoComplete="off" value={e.preis} onChange={(x) => setE({ ...e, preis: x.target.value })} />
            </MitEinheit>
          )}
        </Field>
        <Auswahl label="Steuersatz" value={e.steuersatz} optionen={STEUERSAETZE} onChange={(steuersatz) => setE({ ...e, steuersatz })} />
      </div>
      <label className="feld feld-haken">
        <input type="checkbox" checked={e.arbeitskosten} onChange={(x) => setE({ ...e, arbeitskosten: x.target.checked })} />
        Arbeitskosten (Steuerermäßigung für Handwerkerleistungen)
      </label>
      <div className="actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={props.busy}>
          Speichern
        </button>
        <button type="button" className="btn btn-sm" onClick={props.onAbbrechen}>
          Abbrechen
        </button>
      </div>
    </form>
  );
}

function ZeileAnzeige(props: { z: Zeile; nurLesen: boolean; onAendern: () => void; onLoeschen: () => void }) {
  const { z } = props;
  const optional = z.art === "optional";
  const betrag = malZehntel(z.mengeZehntel, z.preisCent);
  return (
    <li className="zuschlag-zeile zusatz-zeile">
      <span className="zuschlag-name">
        {z.bezeichnung}
        <span className="small muted zusatz-fakten">
          USt {(z.steuersatz ?? 1900) / 100} %{z.arbeitskosten ? " · Arbeitskosten" : ""}
          {optional ? " · nicht in der Angebotssumme" : ""}
        </span>
      </span>
      <span className={optional ? "num zuschlag-wert betrag-optional" : "num zuschlag-wert"}>{euroText(betrag)}</span>
      {props.nurLesen ? null : (
        <ZeilenMenue
          label={`Aktionen für ${z.bezeichnung}`}
          punkte={[
            { text: "Ändern", onWahl: props.onAendern },
            { text: "Entfernen", onWahl: props.onLoeschen, danger: true },
          ]}
        />
      )}
    </li>
  );
}

/**
 * Weitere Zeilen und optionale Positionen: Liste mit „⋯“ in der Reihenfolge des Angebots (erst die Zeilen, die zählen, dann die optionalen),
 * darunter das Formular; gespeichert wird mit „Speichern“. Im Rechner steht der Teil ohne eigene Karte über der Vorschau (`eingebettet`).
 */
export function Zusatzzeilen(props: {
  angebotId: string;
  zeilen: Zeile[];
  nurLesen: boolean;
  eingebettet?: boolean;
  onZeilen: (z: Zeile[]) => void;
  onFehler: (t: string | null) => void;
}) {
  const [entwurf, setEntwurf] = useState<Entwurf | null>(null);
  const [busy, setBusy] = useState(false);
  const titelId = useId();
  // Wie in Haben und in der Vorschau: Zusatz vor optional (sonst in der gespeicherten Reihenfolge)
  const zeilen = [...props.zeilen.filter((z) => z.art !== "optional"), ...props.zeilen.filter((z) => z.art === "optional")];
  if (props.nurLesen && zeilen.length === 0) return null;

  async function speichern(e: Entwurf) {
    setBusy(true);
    const zeile = {
      art: e.art,
      bezeichnung: e.bezeichnung.trim(),
      mengeZehntel: 10,
      einheit: "Psch.",
      preisCent: euroZuCent(e.preis) ?? 0,
      steuersatz: Number(e.steuersatz) as 1900 | 700 | 0,
      arbeitskosten: e.arbeitskosten,
    };
    try {
      const { id } = await zeileSpeichernFn({ data: { angebotId: props.angebotId, zeile: { ...zeile, ...(e.id ? { id: e.id } : {}) } } });
      props.onZeilen(e.id ? zeilen.map((z) => (z.id === id ? { ...z, ...zeile } : z)) : [...zeilen, { id, ...zeile }]);
      props.onFehler(null);
      setEntwurf(null);
    } catch (error) {
      props.onFehler(fehlerText(error));
    } finally {
      setBusy(false);
    }
  }

  async function loeschen(id: string) {
    try {
      await zeileLoeschenFn({ data: id });
      props.onZeilen(zeilen.filter((z) => z.id !== id));
      props.onFehler(null);
    } catch (error) {
      props.onFehler(fehlerText(error));
    }
  }

  const neu = (art: Entwurf["art"]) => setEntwurf({ art, bezeichnung: "", preis: "", steuersatz: "1900", arbeitskosten: art === "zusatz" });
  return (
    <section className={props.eingebettet ? "rk-zeilen" : "card"} aria-labelledby={titelId}>
      {props.eingebettet ? <h3 id={titelId}>Weitere Zeilen</h3> : <h2 id={titelId}>Zusatzzeilen und optionale Positionen</h2>}
      {zeilen.length === 0 && !entwurf ? <p className="muted rk-klein">Etwa Material, Entsorgung oder eine optionale Rahmenreinigung.</p> : null}
      {zeilen.length > 0 ? (
        <ul className="zuschlag-liste">
          {zeilen.map((z) => (
            <ZeileAnzeige
              key={z.id}
              z={z}
              nurLesen={props.nurLesen}
              onLoeschen={() => void loeschen(z.id)}
              onAendern={() =>
                setEntwurf({
                  id: z.id,
                  art: z.art === "optional" ? "optional" : "zusatz",
                  bezeichnung: z.bezeichnung,
                  preis: centZuEuro(z.preisCent),
                  steuersatz: String(z.steuersatz ?? 1900),
                  arbeitskosten: z.arbeitskosten,
                })
              }
            />
          ))}
        </ul>
      ) : null}
      {entwurf ? (
        <ZeilenFormular
          key={entwurf.id ?? entwurf.art}
          entwurf={entwurf}
          busy={busy}
          onSpeichern={(e) => void speichern(e)}
          onAbbrechen={() => setEntwurf(null)}
        />
      ) : null}
      {props.nurLesen || entwurf ? null : (
        <div className="actions">
          <button type="button" className="btn btn-sm" onClick={() => neu("zusatz")}>
            <Icon name="plus" size={16} />
            Weitere Zeile
          </button>
          <button type="button" className="btn btn-sm" onClick={() => neu("optional")}>
            <Icon name="plus" size={16} />
            Optionale Position
          </button>
        </div>
      )}
    </section>
  );
}
