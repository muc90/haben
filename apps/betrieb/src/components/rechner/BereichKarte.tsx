import { useState } from "react";
import { basispunkteZuProzent } from "../../lib/geld.ts";
import { EBENEN } from "../../lib/katalog.ts";
import { SPALTEN_KOPF, bereichKurz, hoeheText } from "../../lib/rechner/ansicht.ts";
import type { Kachel } from "../../lib/rechner/bausteine.ts";
import type { Hoehen, PositionErgebnis, ZellenSchluessel } from "../../lib/rechner/typen.ts";
import { euroText } from "../../lib/rechner-anzeige.ts";
import { Icon } from "../Icon.tsx";
import type { RechnerAktionen, StandBereich, StandPosition } from "./aktionen.ts";
import { type MenueEintrag, Menue } from "./Menue.tsx";
import { PositionZeile, type ZiehenHilfen } from "./PositionZeile.tsx";
import type { ZuschlagHilfen } from "./ZuschlagZelle.tsx";

export type BereichProps = {
  b: StandBereich;
  /** Positionen dieses Bereichs in ihrer Reihenfolge */
  positionen: StandPosition[];
  /** alle Bereiche in ihrer Reihenfolge (Ziele für „Verschieben nach“) */
  bereiche: StandBereich[];
  mengen: ReadonlyMap<string, number>;
  ergebnisse: ReadonlyMap<string, PositionErgebnis>;
  kacheln: Kachel[];
  hoehen: Hoehen;
  spalten: ZellenSchluessel[];
  zweizeilig: boolean;
  ziel: boolean;
  /** „Vom Kunden: alles steht im Erdgeschoss …“ im ersten Bereich */
  hinweis: boolean;
  onHinweisWeg: () => void;
  onZiel: () => void;
  nurLesen: boolean;
  a: RechnerAktionen;
  z: ZiehenHilfen;
  zh: ZuschlagHilfen;
  /** Handy: „+ Position“ öffnet das Blatt mit den Bausteinen, dieser Bereich ist Ziel */
  onPositionNeu: () => void;
};

function bereichMenue(p: BereichProps, index: number, onUmbenennen: () => void): MenueEintrag[] {
  const { b, a } = p;
  const leer = p.positionen.length === 0;
  const grund = "Erst die Positionen verschieben oder entfernen";
  return [
    { art: "punkt", text: "Umbenennen", onWahl: onUmbenennen },
    ...(b.art === "geschoss"
      ? [
          { art: "trenn" as const },
          { art: "titel" as const, text: "Ebene (Höhe)" },
          ...EBENEN.map((e) => ({
            art: "punkt" as const,
            text: e.kurz,
            rechts: p.hoehen[e.schluessel] > 0 ? `+${basispunkteZuProzent(p.hoehen[e.schluessel])} %` : "ohne",
            gewaehlt: b.ebene === e.schluessel,
            onWahl: () => {
              if (b.ebene !== e.schluessel) a.ebene(b, e.schluessel);
            },
          })),
        ]
      : []),
    { art: "trenn" },
    { art: "punkt", text: "Nach oben", gesperrt: index === 0, onWahl: () => a.bereichReihe(b, -1) },
    { art: "punkt", text: "Nach unten", gesperrt: index === p.bereiche.length - 1, onWahl: () => a.bereichReihe(b, 1) },
    ...(b.art === "geschoss" ? [{ art: "punkt" as const, text: "Geschoss kopieren", gesperrt: leer, onWahl: () => a.bereichKopieren(b) }] : []),
    { art: "trenn" },
    {
      art: "punkt",
      text: "Bereich entfernen",
      label: leer ? undefined : `Bereich entfernen: ${grund}`,
      gefahr: true,
      gesperrt: !leer,
      onWahl: () => a.bereichEntfernen(b),
    },
    ...(leer ? [] : [{ art: "titel" as const, text: grund }]),
  ];
}

/** Name im Kopf zum Umbenennen: Enter oder Verlassen übernimmt, Esc bricht ab */
function NameFeld(props: { name: string; onFertig: (neu: string | null) => void }) {
  return (
    <input
      className="rk-name-feld"
      autoFocus
      defaultValue={props.name}
      aria-label="Name des Bereichs"
      maxLength={120}
      onFocus={(e) => e.target.select()}
      onBlur={(e) => props.onFertig(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== "Escape") return;
        e.preventDefault();
        props.onFertig(e.key === "Enter" ? e.currentTarget.value : null);
      }}
    />
  );
}

/** Marken im Kopf: Höhe, Bereichszuschläge (mit ×) und bei scharfer Marke der Knopf „+ … für ganzes EG“ */
function KopfMarken(p: BereichProps) {
  const { b, a } = p;
  const hoehe = hoeheText(b, p.hoehen);
  const scharf = p.nurLesen ? null : p.zh.scharf;
  // Scharfe Marke: Knopf „+ … für ganzes EG“ (gedrückt, wenn der Bereich sie schon hat); „Höhe von Hand“ nicht, wo die Höhe schon gilt
  const anh =
    scharf && !(scharf.ref === null && hoehe)
      ? {
          da: scharf.ref !== null && b.zuschlaege.some((z) => z.gruppe === scharf.ref?.gruppe && z.name === scharf.ref.name),
          text: `${scharf.name} für ganzes ${bereichKurz(b)}`,
        }
      : null;
  return (
    <span className="rk-kopf-marken">
      {hoehe ? (
        <span className="rk-marke rk-marke-hoehe" title={`${hoehe}, aus den Einstellungen${b.art === "geschoss" ? ", Ebene im ⋯-Menü" : ""}`}>
          <span className="rk-marke-text">{hoehe}</span>
        </span>
      ) : null}
      {b.zuschlaege
        .filter((z) => !(scharf?.ref?.gruppe === z.gruppe && scharf.ref.name === z.name))
        .map((z) => {
          const wert = p.zh.marken.find((m) => m.ref?.gruppe === z.gruppe && m.ref.name === z.name)?.wert;
          const text = wert && wert !== "je Leistung" ? `${z.name} ${wert}` : z.name;
          return (
            <span key={z.gruppe} className="rk-marke" title={`${text} fürs ganze ${b.name}`}>
              <span className="rk-marke-text">{text}</span>
              {p.nurLesen ? null : (
                <button type="button" aria-label={`${z.name} vom Bereich ${b.name} entfernen`} onClick={() => a.bereichZuschlagWeg(b, z)}>
                  <Icon name="close" size={12} />
                </button>
              )}
            </span>
          );
        })}
      {anh ? (
        <button type="button" className="rk-anh" data-k={`banh-${b.id}`} aria-pressed={anh.da} onClick={() => p.zh.anBereich(b, `banh-${b.id}`)}>
          {anh.da ? <Icon name="check" size={12} /> : "+ "}
          {anh.text}
        </button>
      ) : null}
    </span>
  );
}

/** Kopf des Bereichs: Zuklappen, Name (Klick = Ziel, nur die Marke „Ziel“), Anzahl, Höhe und Bereichszuschläge als Marken, Summe, ⋯ */
function Kopf(p: BereichProps & { index: number; zu: boolean; onZu: () => void }) {
  const { b, a } = p;
  const [umbenennen, setUmbenennen] = useState(false);
  const summe = p.positionen.reduce((s, x) => s + (p.ergebnisse.get(x.id)?.betragCent ?? 0), 0);
  const anzahl = p.positionen.length === 1 ? "1 Position" : `${p.positionen.length} Positionen`;
  return (
    <div
      className={p.z.markiert === `b:${b.id}` ? "rk-kopf drop-hier" : "rk-kopf"}
      onDragOver={(e) => p.z.onUeber(e, b.id, null, true)}
      onDrop={(e) => p.z.onAblegen(e, b.id, null, true)}
      onClick={(e) => {
        // Freie Fläche des Kopfs: mit scharfer Marke anhängen, sonst wählt sie das Ziel wie ein Klick auf den Namen
        if (p.nurLesen || (e.target as HTMLElement).closest("button, input, a")) return;
        if (p.zh.scharf) p.zh.anBereich(b);
        else p.onZiel();
      }}
    >
      <button
        type="button"
        className="rk-kopf-zu"
        aria-expanded={!p.zu}
        aria-controls={`rumpf-${b.id}`}
        aria-label={`${b.name} ${p.zu ? "aufklappen" : "zuklappen"}`}
        onClick={p.onZu}
      >
        <Icon name="chevron-down" size={16} />
      </button>
      {umbenennen ? (
        <NameFeld
          name={b.name}
          onFertig={(neu) => {
            setUmbenennen(false);
            if (neu !== null && neu.trim() !== b.name) a.umbenennen(b, neu);
            else requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-k="ziel-${b.id}"]`)?.focus());
          }}
        />
      ) : (
        <h3 className="rk-kopf-titel">
          <button
            type="button"
            className="rk-kopf-name"
            data-k={`ziel-${b.id}`}
            aria-pressed={p.nurLesen ? undefined : p.ziel}
            title={p.nurLesen ? undefined : "Als Ziel für Bausteine wählen"}
            onClick={p.nurLesen ? undefined : p.onZiel}
          >
            <span className="rk-kopf-text">{b.name}</span>
            <span className="rk-anzahl">{anzahl}</span>
            {p.ziel && !p.nurLesen ? <span className="ziel-marke">Ziel</span> : null}
          </button>
        </h3>
      )}
      <KopfMarken {...p} />
      <div className="rk-kopf-rechts">
        <span className="rk-kopf-summe num">{euroText(summe)}</span>
        {p.nurLesen ? null : (
          <Menue
            label={`Aktionen für ${b.name}`}
            knopfKlasse="btn btn-ghost rk-mehr"
            knopfProps={{ "data-k": `bmehr-${b.id}` }}
            knopf={<Icon name="more" size={16} />}
            eintraege={() => bereichMenue(p, p.index, () => setUmbenennen(true))}
          />
        )}
      </div>
    </div>
  );
}

/** Ein Bereich als gerahmte Gruppe: Kopf auf --accent-soft, darunter Spaltenkopf und Positionen; Ziehen legt hier ab */
export function BereichKarte(p: BereichProps & { index: number }) {
  const { b, z } = p;
  const [zu, setZu] = useState(false);
  return (
    <section
      className={zu ? "rk-bereich zu" : "rk-bereich"}
      aria-label={b.name}
      onDragOver={(e) => z.onUeber(e, b.id, null)}
      onDrop={(e) => z.onAblegen(e, b.id, null)}
    >
      <Kopf {...p} zu={zu} onZu={() => setZu(!zu)} />
      <div className="rk-rumpf" id={`rumpf-${b.id}`} hidden={zu}>
        {p.hinweis ? (
          <div className="rk-hinweis" role="note">
            <span>
              <b>Vom Kunden:</b> alles steht im Erdgeschoss. Bitte auf die Geschosse verteilen – {z.ziehbar ? "am Griff ziehen oder " : ""}⋯ › Verschieben nach.
            </span>
            <button type="button" className="btn btn-sm" onClick={p.onHinweisWeg}>
              Passt so
            </button>
          </div>
        ) : null}
        {p.positionen.length > 0 ? (
          <>
            <div className="rk-spalten" aria-hidden="true">
              <span />
              {p.zweizeilig ? null : <span>Art</span>}
              <span>Menge</span>
              {p.spalten.map((s) => (
                <span key={s} className="rk-sp-z" title={SPALTEN_KOPF[s].name}>
                  {SPALTEN_KOPF[s].kurz}
                </span>
              ))}
              <span className="rk-sp-r">Preis</span>
              <span className="rk-sp-r">Betrag</span>
              <span />
            </div>
            <ul className="rk-pos-liste">
              {p.positionen.map((x, i) => {
                const kachel = p.kacheln.find((k) => k.leistung === x.leistung && k.art === x.art);
                return (
                  <PositionZeile
                    key={x.id}
                    p={x}
                    menge={p.mengen.get(x.id) ?? x.mengeZehntel}
                    ergebnis={p.ergebnisse.get(x.id)}
                    kachel={kachel}
                    arten={p.kacheln.filter((k) => k.leistung === x.leistung)}
                    bereich={b}
                    bereiche={p.bereiche}
                    spalten={p.spalten}
                    stelle={{ erste: i === 0, letzte: i === p.positionen.length - 1 }}
                    nurLesen={p.nurLesen}
                    a={p.a}
                    z={z}
                    zh={p.zh}
                  />
                );
              })}
            </ul>
          </>
        ) : (
          <p className="rk-leer">
            Noch nichts in {b.name}.{" "}
            {p.nurLesen ? "" : z.ziehbar ? "Zieh Bausteine oder Positionen hierher." : "Wähle den Bereich als Ziel und klicke einen Baustein an."}
          </p>
        )}
        {p.nurLesen ? null : (
          <button type="button" className="btn btn-dashed btn-sm rk-pos-neu" data-k={`posneu-${b.id}`} onClick={p.onPositionNeu}>
            <Icon name="plus" size={16} /> Position
          </button>
        )}
      </div>
    </section>
  );
}
