import { type DragEvent, useRef, useState } from "react";
import { centZuEuro, euroZuCent } from "../../lib/geld.ts";
import { bereichKurz, einheitKurz } from "../../lib/rechner/ansicht.ts";
import type { Kachel } from "../../lib/rechner/bausteine.ts";
import type { PositionErgebnis, ZellenSchluessel } from "../../lib/rechner/typen.ts";
import { euroText, zehntelLesen, zehntelText } from "../../lib/rechner-anzeige.ts";
import { Icon } from "../Icon.tsx";
import type { RechnerAktionen, StandBereich, StandPosition } from "./aktionen.ts";
import { ArtWahl } from "./ArtWahl.tsx";
import { MengeStepper } from "./MengeStepper.tsx";
import { type MenueEintrag, Menue } from "./Menue.tsx";
import { type ZuschlagHilfen, ZuschlagZelle } from "./ZuschlagZelle.tsx";

export type ZiehenHilfen = {
  ziehbar: boolean;
  markiert: string | null;
  onGriffStart: (e: DragEvent<HTMLElement>, p: StandPosition) => void;
  onUeber: (e: DragEvent<HTMLElement>, bereichId: string, positionId: string | null, kopf?: boolean) => void;
  onAblegen: (e: DragEvent<HTMLElement>, bereichId: string, positionId: string | null, kopf?: boolean) => void;
  onEnde: () => void;
};

type Props = {
  p: StandPosition;
  menge: number;
  ergebnis: PositionErgebnis | undefined;
  kachel: Kachel | undefined;
  arten: Kachel[];
  bereich: StandBereich;
  bereiche: StandBereich[];
  spalten: ZellenSchluessel[];
  stelle: { erste: boolean; letzte: boolean };
  nurLesen: boolean;
  a: RechnerAktionen;
  z: ZiehenHilfen;
  zh: ZuschlagHilfen;
};

/** Einzelpreis: Klick öffnet das Feld „von Hand“; Enter übernimmt, Esc bricht ab; der Listenpreis selbst hebt den Preis von Hand auf */
function Einzelpreis(props: { p: StandPosition; name: string; listeCent: number | undefined; nurLesen: boolean; a: RechnerAktionen }) {
  const { p, listeCent } = props;
  const [feld, setFeld] = useState<string | null>(null);
  // Enter und Esc schließen das Feld; das Blur danach darf nicht noch einmal übernehmen
  const offen = useRef(false);
  const preis = p.handPreisCent ?? listeCent;
  const hand = p.handPreisCent !== null;
  if (props.nurLesen) return <span className="rk-ep">{preis === undefined ? "–" : euroText(preis)}</span>;
  const fertig = (uebernehmen: boolean, text: string, zurueck = false) => {
    if (!offen.current) return;
    offen.current = false;
    setFeld(null);
    const cent = euroZuCent(text);
    if (uebernehmen && cent !== null && cent !== preis) props.a.handPreis(p, cent === listeCent ? null : cent);
    else if (zurueck) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-k="ep-${p.id}"]`)?.focus());
  };
  if (feld !== null) {
    return (
      <input
        className="rk-ep-feld"
        inputMode="decimal"
        autoFocus
        value={feld}
        aria-label={`Einzelpreis von Hand für ${props.name}${listeCent !== undefined ? `, Liste ${euroText(listeCent)}` : ""}`}
        onChange={(e) => setFeld(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={(e) => fertig(true, e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "Escape") {
            e.preventDefault();
            fertig(e.key === "Enter", e.currentTarget.value, true);
          }
        }}
      />
    );
  }
  return (
    <button
      type="button"
      className={hand ? "rk-ep hand" : "rk-ep"}
      data-k={`ep-${p.id}`}
      aria-label={`${hand ? "Einzelpreis von Hand" : "Einzelpreis"} ${preis === undefined ? "unbekannt" : euroText(preis)}${hand && listeCent !== undefined ? `, Liste ${euroText(listeCent)}` : ""}, von Hand ändern`}
      title={hand && listeCent !== undefined ? `Von Hand, Liste ${euroText(listeCent)}` : "Klick: Preis von Hand"}
      onClick={() => {
        offen.current = true;
        setFeld(preis === undefined ? "" : centZuEuro(preis));
      }}
    >
      {hand ? <Icon name="pencil" size={12} /> : null}
      {preis === undefined ? "–" : euroText(preis)}
    </button>
  );
}

/** „Teil verschieben …“: wie viele, wohin */
function Teilen(props: { p: StandPosition; menge: number; bereiche: StandBereich[]; a: RechnerAktionen; onZu: () => void }) {
  const [text, setText] = useState(zehntelText(Math.floor(props.menge / 20) * 10 || 10));
  const [ziel, setZiel] = useState(props.bereiche[0]?.id ?? "");
  const z = zehntelLesen(text);
  const gueltig = typeof z === "number" && z > 0 && z <= props.menge;
  return (
    <div className="rk-teilen" role="group" aria-label="Teil verschieben">
      <label>
        Wie viele?{" "}
        <input
          className="rk-feld rk-teilen-menge"
          inputMode="decimal"
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-invalid={!gueltig || undefined}
        />
      </label>
      <span>von {zehntelText(props.menge)} nach</span>
      {/* biome-ignore lint/plugin: kompakte Zeile „Teil verschieben“ wie im Entwurf, der Name steht im aria-label */}
      <select className="rk-feld" aria-label="Ziel" value={ziel} onChange={(e) => setZiel(e.target.value)}>
        {props.bereiche.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
      <button type="button" className="btn btn-sm" onClick={props.onZu}>
        Abbrechen
      </button>
      <button
        type="button"
        className="btn btn-sm btn-primary"
        disabled={!gueltig || !ziel}
        onClick={() => {
          if (typeof z !== "number") return;
          props.onZu();
          props.a.verschieben(props.p, { bereichId: ziel, mengeZehntel: z });
        }}
      >
        Verschieben
      </button>
    </div>
  );
}

/** „Verschieben nach“ mit den anderen Bereichen und „Teil verschieben …“ (ab Menge über 1); mit nur einem Bereich nichts */
export function verschiebePunkte(
  p: StandPosition,
  andere: StandBereich[],
  menge: number,
  a: RechnerAktionen,
  fokus: string,
  onTeilen: () => void,
): MenueEintrag[] {
  if (andere.length === 0) return [];
  return [
    { art: "titel", text: "Verschieben nach" },
    ...andere.map((b) => ({ art: "punkt" as const, text: b.name, onWahl: () => a.verschieben(p, { bereichId: b.id }, fokus) })),
    ...(menge > 10 ? [{ art: "punkt" as const, text: "Teil verschieben …", onWahl: onTeilen }] : []),
  ];
}

/** Zwei Gruppen mit Trennlinie dazwischen, ohne Linie, wenn eine leer ist */
const mitTrenner = (a: MenueEintrag[], b: MenueEintrag[]): MenueEintrag[] => (a.length > 0 && b.length > 0 ? [...a, { art: "trenn" }, ...b] : [...a, ...b]);

/** Griff: Ziehen oder Menü mit „Nach oben“, „Nach unten“ und „Verschieben nach …“ (der Weg ohne Ziehen, WCAG 2.5.7) */
function Griff(props: {
  p: StandPosition;
  name: string;
  stelle: { erste: boolean; letzte: boolean };
  verschieben: MenueEintrag[];
  a: RechnerAktionen;
  z: ZiehenHilfen;
}) {
  const { p, a, z } = props;
  return (
    <Menue
      label={`${props.name} verschieben`}
      knopfKlasse="rk-griff"
      wrapKlasse="rk-griff-wrap"
      links
      knopfProps={{
        "data-k": `griff-${p.id}`,
        title: z.ziehbar ? "Ziehen oder klicken zum Verschieben" : "Klicken zum Verschieben",
        draggable: z.ziehbar,
        onDragStart: (e) => z.onGriffStart(e, p),
        onDragEnd: z.onEnde,
      }}
      knopf={<Icon name="grip" size={14} />}
      eintraege={() =>
        mitTrenner(
          [
            { art: "punkt", text: "Nach oben", gesperrt: props.stelle.erste, onWahl: () => a.reihe(p, -1) },
            { art: "punkt", text: "Nach unten", gesperrt: props.stelle.letzte, onWahl: () => a.reihe(p, 1) },
          ],
          props.verschieben,
        )
      }
    />
  );
}

function Rechenweg(props: { ergebnis: PositionErgebnis; betrag: number }) {
  return (
    <ol className="rk-rechenweg">
      {props.ergebnis.schritte.map((s, i) => (
        <li key={i}>
          <span>{s.text}</span>
          <span className="num">{euroText(s.betragCent)}</span>
        </li>
      ))}
      <li>
        <span>Betrag</span>
        <span className="num">{euroText(props.betrag)}</span>
      </li>
    </ol>
  );
}

/** ⋯ einer Position nach „Verschieben nach“: kopieren, Einzelpreis von Hand, Listenpreis nutzen, entfernen */
function mehrPunkte(p: StandPosition, kachel: Kachel | undefined, a: RechnerAktionen): MenueEintrag[] {
  return [
    { art: "punkt", text: "Position kopieren", onWahl: () => a.kopieren(p) },
    { art: "punkt", text: "Einzelpreis von Hand", onWahl: () => document.querySelector<HTMLElement>(`[data-k="ep-${p.id}"]`)?.click() },
    ...(p.handPreisCent !== null && kachel
      ? [{ art: "punkt" as const, text: `Listenpreis ${euroText(kachel.preisCent)} nutzen`, onWahl: () => a.handPreis(p, null) }]
      : []),
    { art: "punkt", text: "Position entfernen", gefahr: true, onWahl: () => a.entfernen(p) },
  ];
}

/**
 * Eine Position in einer Zeile: Griff · Art (darunter das Maß) · Menge · Zuschlagsspalten · Einzelpreis · Betrag · ⋯; darunter Rechenweg
 * bzw. „Teil verschieben“. Am Handy zweizeilig, die Zuschläge als Schalter unter dem Namen. Ist eine Marke scharf, hängt ein Klick auf die Zeile sie an.
 */
export function PositionZeile(props: Props) {
  const { p, a, z, zh, kachel } = props;
  const [rechenweg, setRechenweg] = useState(false);
  const [teilen, setTeilen] = useState(false);
  const name = kachel?.name ?? p.art;
  const wo = bereichKurz(props.bereich);
  const andere = props.bereiche.filter((b) => b.id !== p.bereichId);
  const betrag = props.ergebnis?.betragCent ?? 0;

  const verschieben = (fokus: string) => verschiebePunkte(p, andere, props.menge, a, fokus, () => setTeilen(true));

  return (
    <li
      className={z.markiert === `p:${p.id}` ? "rk-pos drop-hier" : "rk-pos"}
      data-pos={p.id}
      onClick={(e) => {
        // Freie Fläche der Zeile: mit scharfer Marke anhängen (Knöpfe und Felder behalten ihre eigene Aufgabe)
        if (zh.scharf && !props.nurLesen && !(e.target as HTMLElement).closest("button, input, select, a, label")) zh.anPosition(p, props.bereich);
      }}
      onDragOver={(e) => z.onUeber(e, p.bereichId, p.id)}
      onDrop={(e) => z.onAblegen(e, p.bereichId, p.id)}
    >
      {props.nurLesen ? (
        <span className="rk-griff-platz" />
      ) : (
        <Griff p={p} name={name} stelle={props.stelle} verschieben={verschieben(`griff-${p.id}`)} a={a} z={z} />
      )}
      <ArtWahl
        name={name}
        wo={wo}
        art={p.art}
        arten={props.arten}
        mass={props.menge === p.mengeZehntel ? p.mass : null}
        k={`art-${p.id}`}
        nurLesen={props.nurLesen}
        onArt={(art) => a.art(p, art)}
      />
      {props.nurLesen ? (
        <span className="rk-menge-text num">
          {zehntelText(props.menge)} {einheitKurz(kachel?.einheit ?? "")}
        </span>
      ) : (
        <MengeStepper
          zehntel={props.menge}
          mass={props.menge === p.mengeZehntel ? p.mass : null}
          einheit={kachel?.einheit ?? ""}
          name={`${name} in ${wo}`}
          k={`menge-${p.id}`}
          onZehntel={(x) => a.menge(p, x)}
          onMass={(x, mass) => a.mass(p, x, mass)}
        />
      )}
      {props.spalten.map((s) => (
        <ZuschlagZelle key={s} p={p} b={props.bereich} name={name} spalte={s} zelle={props.ergebnis?.zellen[s]} nurLesen={props.nurLesen} zh={zh} />
      ))}
      <div className="rk-ep-zelle">
        <Einzelpreis p={p} name={name} listeCent={kachel?.preisCent} nurLesen={props.nurLesen} a={a} />
      </div>
      <button
        type="button"
        className="rk-betrag"
        data-k={`rw-${p.id}`}
        aria-expanded={rechenweg}
        aria-label={`${euroText(betrag)}, Rechenweg für ${name}`}
        title="Rechenweg zeigen"
        onClick={() => setRechenweg(!rechenweg)}
      >
        {euroText(betrag)}
      </button>
      {props.nurLesen ? (
        <span className="rk-mehr-wrap" />
      ) : (
        <Menue
          label={`Aktionen für ${name}`}
          knopfKlasse="btn btn-ghost rk-mehr"
          wrapKlasse="rk-mehr-wrap"
          knopfProps={{ "data-k": `mehr-${p.id}` }}
          knopf={<Icon name="more" size={16} />}
          eintraege={() => mitTrenner(verschieben(`mehr-${p.id}`), mehrPunkte(p, kachel, a))}
        />
      )}
      <div className="rk-pillen">
        {props.spalten.map((s) => (
          <ZuschlagZelle key={s} p={p} b={props.bereich} name={name} spalte={s} zelle={props.ergebnis?.zellen[s]} nurLesen={props.nurLesen} zh={zh} pille />
        ))}
      </div>
      {rechenweg && props.ergebnis ? <Rechenweg ergebnis={props.ergebnis} betrag={betrag} /> : null}
      {teilen ? (
        <Teilen
          p={p}
          menge={props.menge}
          bereiche={andere}
          a={a}
          onZu={() => {
            setTeilen(false);
            requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-k="griff-${p.id}"]`)?.focus());
          }}
        />
      ) : null}
    </li>
  );
}
