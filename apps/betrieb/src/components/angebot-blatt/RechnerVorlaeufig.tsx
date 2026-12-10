/**
 * Vorläufiger Rechner in der offenen Position, bis Task 7 ihn durch `PositionRechner` ersetzt: die Bereichskarten des bisherigen
 * Rechners, nur mit den Bereichen der Leistung dieser Position, darunter Festpreis (von Hand änderbar) und „Fertig“.
 */
import type { CSSProperties } from "react";
import { istZweizeilig, spaltenVorlage, zuschlagSpalten } from "../../lib/rechner/ansicht.ts";
import type { AngebotStand } from "../../server/angebote/stand.ts";
import { type RechnerAktionen, alleKacheln } from "../rechner/aktionen.ts";
import { BereichKarte } from "../rechner/BereichKarte.tsx";
import type { ZiehenHilfen } from "../rechner/PositionZeile.tsx";
import { useBreite } from "../rechner/use-seite.ts";
import type { RechnerStand } from "../rechner/use-rechner-stand.ts";
import { Festpreis, LeistungHinweise } from "../rechner/Vorschau.tsx";
import type { ZuschlagHilfen } from "../rechner/ZuschlagZelle.tsx";

type Kalk = AngebotStand["kalkulationen"][number];

export function RechnerVorlaeufig(props: {
  r: RechnerStand;
  k: Kalk;
  a: RechnerAktionen;
  z: ZiehenHilfen;
  zh: ZuschlagHilfen;
  zielId: string | null;
  setZiel: (id: string) => void;
  hinweis: boolean;
  onHinweisWeg: () => void;
  onPositionNeu: (bereichId: string) => void;
  onFertig: () => void;
}) {
  const { r, k, a, z, zh } = props;
  const [karte, breite] = useBreite<HTMLDivElement>();
  const bereiche = r.stand.bereiche.filter((b) => b.leistung === k.leistungSchluessel).sort((x, y) => x.reihenfolge - y.reihenfolge);
  const positionen = r.stand.positionen.filter((p) => bereiche.some((b) => b.id === p.bereichId));
  const spalten = zuschlagSpalten(bereiche, positionen, r.stand.hoehen, zh.scharf?.gruppe ?? null);
  const zweizeilig = breite > 0 && istZweizeilig(breite, spalten.length);
  const raster = { "--pos-spalten": spaltenVorlage(spalten.length, zweizeilig) } as CSSProperties;
  const klassen = ["rk-bereiche", "ab-bereiche", zweizeilig ? "zweizeilig" : "", zh.scharf ? "ist-scharf" : ""].filter(Boolean).join(" ");
  return (
    <div ref={karte} className="ab-rechner" aria-label={`Rechner ${k.leistungName}`}>
      {bereiche.length === 0 ? (
        <p className="ab-gedaempft">Noch kein Bereich für diese Leistung.</p>
      ) : (
        <div className={klassen} style={raster}>
          {bereiche.map((b, i) => (
            <BereichKarte
              key={b.id}
              b={b}
              index={i}
              positionen={positionen.filter((p) => p.bereichId === b.id).sort((x, y) => x.reihenfolge - y.reihenfolge)}
              bereiche={bereiche}
              mengen={r.mengen}
              ergebnisse={r.ergebnisse}
              kacheln={alleKacheln(r.stand)}
              hoehen={r.stand.hoehen}
              spalten={spalten}
              zweizeilig={zweizeilig}
              ziel={b.id === props.zielId}
              hinweis={props.hinweis && i === 0}
              onHinweisWeg={props.onHinweisWeg}
              onZiel={() => {
                props.setZiel(b.id);
                r.ansagen(`Ziel für Bausteine: ${b.name}`);
              }}
              onPositionNeu={() => props.onPositionNeu(b.id)}
              nurLesen={false}
              a={a}
              z={z}
              zh={zh}
            />
          ))}
        </div>
      )}
      <LeistungHinweise k={k} name={k.leistungName} nurLesen={false} a={a} />
      <div className="ab-rechner-fuss">
        <span className="ab-gedaempft">Festpreis</span>
        <Festpreis k={k} name={k.leistungName} cent={k.wirksamCent} a={a} />
        <button type="button" className="btn btn-sm" data-k={`fertig-${k.id}`} onClick={props.onFertig}>
          Fertig
        </button>
      </div>
    </div>
  );
}
