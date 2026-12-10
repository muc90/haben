import { useState } from "react";
import { basispunkteZuProzent } from "../../lib/geld.ts";
import { EBENEN_WAHL, SPALTEN_KOPF, bereichKurz, ebeneWahlVon, hoeheText } from "../../lib/rechner/ansicht.ts";
import type { Kachel } from "../../lib/rechner/bausteine.ts";
import { hoeheVon } from "../../lib/rechner/rechnen.ts";
import type { Hoehen, PositionErgebnis, ZellenSchluessel } from "../../lib/rechner/typen.ts";
import { euroText } from "../../lib/rechner-anzeige.ts";
import { TextFeld } from "../angebot-blatt/TextFeld.tsx";
import { Icon } from "../Icon.tsx";
import type { RechnerAktionen, StandBereich, StandPosition } from "./aktionen.ts";
import { type MenueEintrag, Menue } from "./Menue.tsx";
import { PositionZeile, type ZiehenHilfen } from "./PositionZeile.tsx";
import type { ZuschlagHilfen } from "./ZuschlagZelle.tsx";

export type BereichProps = {
  b: StandBereich;
  /** Positionen dieses Bereichs in ihrer Reihenfolge */
  positionen: StandPosition[];
  /** alle Bereiche der Leistung in ihrer Reihenfolge (Ziele für „Verschieben nach“) */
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
};

const GRUND = "Erst die Positionen entfernen";

/** Auswahl „Ebene (Höhe)“ als Chips (Entwurf `m-ebenen`); die Höhe steht im Namen und im title */
function ebenenChips(p: BereichProps): MenueEintrag {
  const { b, a } = p;
  const wahl = ebeneWahlVon(b);
  return {
    art: "chips",
    label: "Ebene (Höhe)",
    punkte: EBENEN_WAHL.map((e) => {
      const bp = hoeheVon({ ...b, art: e.art, ebene: e.ebene }, p.hoehen);
      return {
        art: "punkt" as const,
        text: e.kurz,
        rechts: bp > 0 ? `Höhe +${basispunkteZuProzent(bp)} %` : "ohne Höhe",
        gewaehlt: wahl === e.schluessel,
        onWahl: () => {
          if (wahl !== e.schluessel) a.ebene(b, e.schluessel);
        },
      };
    }),
  };
}

/** ⋮ eines Bereichs (Entwurf `menueHtml`): Umbenennen, Ebene (Höhe), Nach oben, Nach unten, Kopieren, Bereich entfernen (nur leer) */
export function bereichMenue(p: BereichProps, index: number, onUmbenennen: () => void): MenueEintrag[] {
  const { b, a } = p;
  const leer = p.positionen.length === 0;
  return [
    { art: "punkt", text: "Umbenennen", onWahl: onUmbenennen },
    { art: "trenn" },
    { art: "titel", text: "Ebene (Höhe)" },
    ebenenChips(p),
    { art: "trenn" },
    { art: "punkt", text: "Nach oben", gesperrt: index === 0, onWahl: () => a.bereichReihe(b, -1) },
    { art: "punkt", text: "Nach unten", gesperrt: index === p.bereiche.length - 1, onWahl: () => a.bereichReihe(b, 1) },
    { art: "punkt", text: "Kopieren", gesperrt: leer, onWahl: () => a.bereichKopieren(b) },
    { art: "trenn" },
    {
      art: "punkt",
      text: "Bereich entfernen",
      label: leer ? undefined : `Bereich entfernen: ${GRUND}`,
      gefahr: true,
      gesperrt: !leer,
      onWahl: () => a.bereichEntfernen(b),
    },
    ...(leer ? [] : [{ art: "titel" as const, text: GRUND }]),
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
  if (!hoehe && b.zuschlaege.length === 0 && !anh) return null;
  return (
    <span className="rk-kopf-marken">
      {hoehe ? (
        <span className="rk-marke rk-marke-hoehe" title={`${hoehe}, aus den Einstellungen, Ebene im ⋮-Menü`}>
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

/** Name: Klick öffnet das Umbenennen; nach Esc oder ohne Änderung kommt der Fokus auf den Namen zurück */
function KopfName(p: BereichProps & { umbenennen: boolean; setUmbenennen: (an: boolean) => void }) {
  const { b, a } = p;
  if (p.umbenennen) {
    return (
      <NameFeld
        name={b.name}
        onFertig={(neu) => {
          p.setUmbenennen(false);
          if (neu !== null && neu.trim() !== "" && neu.trim() !== b.name) a.umbenennen(b, neu);
          else requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-k="bname-${b.id}"]`)?.focus());
        }}
      />
    );
  }
  return (
    <h3 className="rk-kopf-titel">
      {p.nurLesen ? (
        <span className="rk-kopf-text">{b.name}</span>
      ) : (
        <button type="button" className="rk-kopf-name" data-k={`bname-${b.id}`} title="Klicken zum Umbenennen" onClick={() => p.setUmbenennen(true)}>
          <span className="rk-kopf-text">{b.name}</span>
        </button>
      )}
    </h3>
  );
}

/**
 * Kopf des Bereichs (grau, ohne Rahmen): Zuklappen, Name (Klick = Umbenennen), „n Positionen“ mit der Marke „Ziel“ (Klick = Ziel der
 * Bausteine), Höhe und Bereichszuschläge, „Notiz für die Anlage“ (gespeichert beim Verlassen), Summe und ⋮
 */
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
        // Freie Fläche des Kopfs mit scharfer Marke: anhängen (ohne scharfe Marke wählt der Bereich das Ziel)
        if (!p.nurLesen && p.zh.scharf && !(e.target as HTMLElement).closest("button, input, a")) p.zh.anBereich(b);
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
      <KopfName {...p} umbenennen={umbenennen} setUmbenennen={setUmbenennen} />
      {p.nurLesen ? (
        <span className="rk-anzahl">{anzahl}</span>
      ) : (
        <button type="button" className="rk-ziel-knopf" data-k={`ziel-${b.id}`} aria-pressed={p.ziel} title="Als Ziel für Bausteine wählen" onClick={p.onZiel}>
          <span className="rk-anzahl">{anzahl}</span>
          {p.ziel ? <span className="ziel-marke">Ziel</span> : null}
        </button>
      )}
      <KopfMarken {...p} />
      {p.nurLesen ? (
        b.notiz ? (
          <span className="rk-notiz-text">{b.notiz}</span>
        ) : null
      ) : (
        <TextFeld wert={b.notiz ?? ""} label={`Notiz zu ${b.name}`} placeholder="Notiz für die Anlage" klasse="rk-notiz" onSpeichern={(t) => a.notiz(b, t)} />
      )}
      <div className="rk-kopf-rechts">
        <span className="rk-kopf-summe num">{euroText(summe)}</span>
        {p.nurLesen ? null : (
          <Menue
            label={`Aktionen für ${b.name}`}
            knopfKlasse="btn btn-ghost rk-mehr"
            knopfProps={{ "data-k": `bmehr-${b.id}` }}
            knopf={<Icon name="more-vertical" size={16} />}
            eintraege={() => bereichMenue(p, p.index, () => setUmbenennen(true))}
          />
        )}
      </div>
    </div>
  );
}

/** Spaltenköpfe einmal über allen Bereichen: Art, Menge, Zuschlagsspalten mit Kürzel (voller Name im title), Preis, Betrag */
export function SpaltenKopf(props: { spalten: ZellenSchluessel[]; zweizeilig: boolean }) {
  return (
    <div className="rk-spalten" aria-hidden="true">
      <span />
      {props.zweizeilig ? null : <span>Art</span>}
      <span>Menge</span>
      {props.spalten.map((s) => (
        <span key={s} className="rk-sp-z rk-kurz" title={SPALTEN_KOPF[s].name}>
          {SPALTEN_KOPF[s].kurz}
        </span>
      ))}
      <span className="rk-sp-r">Preis</span>
      <span className="rk-sp-r">Betrag</span>
      <span />
    </div>
  );
}

/**
 * Ein Bereich ohne Rahmen: grauer Kopf, darunter die Positionen mit feinen Linien; Ziehen legt hier ab. Ein Klick auf eine freie Stelle
 * des Bereichs macht ihn zum Ziel der Bausteine. Positionen kommen über die Bausteine (kein „+ Position“).
 */
export function BereichKarte(p: BereichProps & { index: number }) {
  const { b, z } = p;
  const [zu, setZu] = useState(false);
  return (
    <section
      className={zu ? "rk-bereich zu" : "rk-bereich"}
      aria-label={b.name}
      onDragOver={(e) => z.onUeber(e, b.id, null)}
      onDrop={(e) => z.onAblegen(e, b.id, null)}
      onClick={(e) => {
        if (p.nurLesen || p.ziel || p.zh.scharf || (e.target as HTMLElement).closest("button, input, select, textarea, a, label, [role='menu']")) return;
        p.onZiel();
      }}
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
          <ul className="rk-pos-liste">
            {p.positionen.map((x, i) => (
              <PositionZeile
                key={x.id}
                p={x}
                menge={p.mengen.get(x.id) ?? x.mengeZehntel}
                ergebnis={p.ergebnisse.get(x.id)}
                kachel={p.kacheln.find((k) => k.leistung === x.leistung && k.art === x.art)}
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
            ))}
          </ul>
        ) : (
          <p className="rk-leer">{p.nurLesen ? `Noch nichts in ${b.name}.` : "Leer. Kachel rechts antippen oder hierher ziehen."}</p>
        )}
      </div>
    </section>
  );
}
