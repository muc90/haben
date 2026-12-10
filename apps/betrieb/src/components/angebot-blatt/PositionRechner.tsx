/**
 * Rechner in der offenen Position (Entwurf phase-6-kalkulation-als-angebot.html, `rechnerHtml`): die Spaltenköpfe einmal oben, darunter
 * die Bereiche der Leistung dieser Position, im Fuß „+ Bereich“ mit Vorschlägen, „Summe … · Festpreis …“ und „Fertig“.
 */
import { type CSSProperties, useState } from "react";
import type { LeistungSchluessel } from "../../lib/katalog.ts";
import { bereichVorschlaege, rechnerRaster, zuschlagSpalten } from "../../lib/rechner/ansicht.ts";
import { euroText } from "../../lib/rechner-anzeige.ts";
import type { AngebotStand } from "../../server/angebote/stand.ts";
import { type RechnerAktionen, alleKacheln } from "../rechner/aktionen.ts";
import { BereichKarte, SpaltenKopf } from "../rechner/BereichKarte.tsx";
import type { ZiehenHilfen } from "../rechner/PositionZeile.tsx";
import { useBreite } from "../rechner/use-seite.ts";
import type { RechnerStand } from "../rechner/use-rechner-stand.ts";
import { Festpreis, LeistungHinweise } from "./Festpreis.tsx";
import type { ZuschlagHilfen } from "../rechner/ZuschlagZelle.tsx";

type Kalk = AngebotStand["kalkulationen"][number];

/** „+ Bereich“: ein Feld für den Namen und Vorschläge als Chips; Enter oder ein Chip legt an, Esc schließt */
function BereichNeu(props: { vorschlaege: string[]; onNeu: (name: string) => void }) {
  const [offen, setOffen] = useState(false);
  const [name, setName] = useState("");
  const zu = () => {
    setOffen(false);
    setName("");
  };
  const anlegen = (n: string) => {
    if (n.trim() === "") return;
    props.onNeu(n);
    zu();
  };
  if (!offen) {
    return (
      <button type="button" className="link-knopf" data-k="bereich-neu" onClick={() => setOffen(true)}>
        + Bereich
      </button>
    );
  }
  return (
    <div className="ab-bereich-neu" role="group" aria-label="Neuer Bereich">
      <input
        className="rk-feld ab-neu-feld"
        autoFocus
        autoComplete="off"
        value={name}
        maxLength={120}
        placeholder={`Name, z. B. ${props.vorschlaege[0] ?? "Hof"}`}
        aria-label="Name des neuen Bereichs"
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            anlegen(name);
          } else if (e.key === "Escape") {
            e.preventDefault();
            zu();
            requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-k="bereich-neu"]')?.focus());
          }
        }}
      />
      {props.vorschlaege.map((n) => (
        <button key={n} type="button" className="ab-chip" onClick={() => anlegen(n)}>
          {n}
        </button>
      ))}
      <button type="button" className="link-knopf ab-gedaempft" onClick={zu}>
        schließen
      </button>
    </div>
  );
}

/**
 * Nur die Bereiche der Leistung dieser Kalkulation. `ziel` ist der Bereich, in den die Bausteine gehen; ein Klick auf einen Bereich
 * (oder „n Positionen“) wählt ihn. Passt die Art nicht neben die Zahlen, steht sie darüber (`rechnerRaster`, gemessen an der Breite).
 */
export function PositionRechner(props: {
  r: RechnerStand;
  a: RechnerAktionen;
  kalkulation: Kalk;
  ziel: string | null;
  onZiel: (bereichId: string) => void;
  onFertig: () => void;
  z: ZiehenHilfen;
  zh: ZuschlagHilfen;
  /** „Vom Kunden: alles steht im Erdgeschoss …“ im ersten Bereich */
  hinweis: boolean;
  onHinweisWeg: () => void;
}) {
  const { r, a, kalkulation: k, z, zh } = props;
  const { stand } = r;
  const [huelle, breite] = useBreite<HTMLDivElement>();
  const leistung = k.leistungSchluessel as LeistungSchluessel;
  const bereiche = stand.bereiche.filter((b) => b.leistung === leistung).sort((x, y) => x.reihenfolge - y.reihenfolge);
  const positionen = stand.positionen.filter((p) => p.leistung === leistung);
  const spalten = zuschlagSpalten(stand.bereiche, stand.positionen, stand.hoehen, leistung);
  const raster = rechnerRaster(spalten.length, breite);
  const kacheln = alleKacheln(stand);
  const summe = positionen.reduce((s, p) => s + (r.ergebnisse.get(p.id)?.betragCent ?? 0), 0);
  // Startbereich aus den aktuellen Einstellungen (Bausteine), sonst aus dem Schnappschuss der Regeln
  const startArt = stand.bausteine.find((g) => g.leistung === leistung)?.startArt ?? k.regeln.leistung.startArt;
  const klassen = ["ab-rechner", "rk-bereiche", raster.zweizeilig ? "ab-zweizeilig" : ""].filter(Boolean).join(" ");
  return (
    <div ref={huelle} className={klassen} style={{ "--pos-spalten": raster.vorlage } as CSSProperties} role="group" aria-label={`Rechner ${k.leistungName}`}>
      {bereiche.length > 0 ? <SpaltenKopf spalten={spalten} zweizeilig={raster.zweizeilig} /> : null}
      {bereiche.map((b, i) => (
        <BereichKarte
          key={b.id}
          b={b}
          index={i}
          positionen={positionen.filter((p) => p.bereichId === b.id).sort((x, y) => x.reihenfolge - y.reihenfolge)}
          bereiche={bereiche}
          mengen={r.mengen}
          ergebnisse={r.ergebnisse}
          kacheln={kacheln}
          hoehen={stand.hoehen}
          spalten={spalten}
          zweizeilig={raster.zweizeilig}
          ziel={b.id === props.ziel}
          hinweis={props.hinweis && i === 0}
          onHinweisWeg={props.onHinweisWeg}
          onZiel={() => {
            props.onZiel(b.id);
            r.ansagen(`Ziel für Bausteine: ${b.name}`);
          }}
          nurLesen={false}
          a={a}
          z={z}
          zh={zh}
        />
      ))}
      {bereiche.length === 0 ? <p className="rk-leer">Noch kein Bereich. Leg unten mit „+ Bereich“ einen an.</p> : null}
      <LeistungHinweise k={k} name={k.leistungName} nurLesen={false} a={a} />
      <div className="ab-rechner-fuss">
        <BereichNeu
          vorschlaege={bereichVorschlaege(
            leistung,
            startArt,
            bereiche.map((b) => b.name),
          )}
          onNeu={(name) => a.bereichNeu(k.leistungId, name)}
        />
        <span className="ab-rechner-summe">
          Summe {euroText(summe)} · Festpreis <Festpreis k={k} name={k.leistungName} cent={k.wirksamCent} a={a} />
          <button type="button" className="btn btn-sm ab-fertig" data-k={`fertig-${k.id}`} onClick={props.onFertig}>
            Fertig
          </button>
        </span>
      </div>
    </div>
  );
}
