import { type DragEvent, useState } from "react";
import {
  type BausteinAbschnitt,
  type BausteinGruppe,
  type Kachel,
  bausteinAbschnitte,
  bausteineFiltern,
  kachelPreis,
  passtSuche,
} from "../../lib/rechner/bausteine.ts";
import { FREIE_POSITION } from "../angebot-blatt/use-eintraege.ts";
import { Icon } from "../Icon.tsx";

export type BausteinProps = {
  gruppen: BausteinGruppe[];
  /** IDs der Leistungen im Angebot (✓ an der Gruppe) */
  imAngebot: ReadonlySet<string>;
  /** Leistung des Ziel-Bereichs: deren Gruppe ist offen, bis eine andere angeklickt wird */
  zielLeistung: string | null;
  ziehbar: boolean;
  /** Vorsilbe der Fokus-Schlüssel (Spalte und Blatt am Handy haben dieselben Kacheln) */
  vor?: string;
  onAntippen: (k: Kachel) => void;
  /** Wohin Antippen die Kachel bringt (Name des Bereichs oder der neuen Leistung), für die Ansage am Knopf */
  zielFuer: (k: Kachel) => string;
  onFavorit: (k: Kachel) => void;
  onFreiePosition: () => void;
  onZiehStart?: (e: DragEvent<HTMLElement>, k: Kachel) => void;
  onZiehEnde?: () => void;
};

/** Fest unter „Sonstiges“: „Freie Position“ und der gesperrte Platzhalter „Aufmaß übernehmen“ */
const SONSTIGES = [
  { name: "Freie Position", text: "Text und Preis frei", frei: true },
  { name: "Aufmaß übernehmen", text: "folgt: Aufmaß-Seite", frei: false },
] as const;

/** Kopfzeile einer Gruppe: Pfeil, Name, ✓ (im Angebot) und die Zahl der Bausteine */
function GruppenKopf(props: { name: string; offen: boolean; drin: boolean; zahl: number; k: string; onKlick: () => void }) {
  return (
    <button type="button" className="bs-kopf" aria-expanded={props.offen} data-k={props.k} onClick={props.onKlick}>
      <span className="bs-pfeil" aria-hidden="true">
        ›
      </span>
      <span className="bs-titel">{props.name}</span>
      {props.drin ? (
        <span className="bs-drin" title="Im Angebot" role="img" aria-label="im Angebot">
          ✓
        </span>
      ) : null}
      <span className="bs-zahl">{props.zahl}</span>
    </button>
  );
}

function KachelKnopf({ k, p, vor }: { k: Kachel; p: BausteinProps; vor: string }) {
  return (
    <li className="bs-baustein">
      <button
        type="button"
        className="bs-kachel"
        data-k={`${vor}baustein-${k.schluessel}`}
        draggable={p.ziehbar}
        aria-label={`${k.name}, ${kachelPreis(k, "je")}: zu ${p.zielFuer(k)} hinzufügen`}
        onClick={() => p.onAntippen(k)}
        onDragStart={(e) => p.onZiehStart?.(e, k)}
        onDragEnd={p.onZiehEnde}
      >
        <span className="bs-name">{k.name}</span>
        <span className="bs-preis">{kachelPreis(k)}</span>
      </button>
      <button
        type="button"
        className="rk-stern"
        data-k={`${vor}stern-${k.schluessel}`}
        aria-pressed={k.favorit}
        aria-label={`${k.name} als Favorit`}
        onClick={() => p.onFavorit(k)}
      >
        <Icon name="star" size={14} />
      </button>
    </li>
  );
}

function Sonstiges(props: { p: BausteinProps; suche: string; offen: boolean; onKlick: () => void }) {
  const { p } = props;
  const vor = p.vor ?? "";
  const kacheln = SONSTIGES.filter((s) => passtSuche(s.name, props.suche));
  if (kacheln.length === 0) return null;
  return (
    <section className={props.offen ? "bs-gruppe offen" : "bs-gruppe"}>
      <GruppenKopf name="Sonstiges" offen={props.offen} drin={false} zahl={kacheln.length} k={`${vor}gruppe-sonst`} onKlick={props.onKlick} />
      {props.offen ? (
        <ul className="bs-raster">
          {kacheln.map((s) =>
            s.frei ? (
              <li key={s.name} className="bs-baustein">
                <button
                  type="button"
                  className="bs-kachel"
                  data-k={`${vor}frei-neu`}
                  draggable={p.ziehbar}
                  onClick={p.onFreiePosition}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "copy";
                    e.dataTransfer.setData(FREIE_POSITION, "1");
                  }}
                >
                  <span className="bs-name">{s.name}</span>
                  <span className="bs-preis">{s.text}</span>
                </button>
              </li>
            ) : (
              <li key={s.name} className="bs-baustein">
                <button type="button" className="bs-kachel platzhalter" aria-disabled="true" title="Kommt mit der Aufmaß-Seite für die Besichtigung">
                  <span className="bs-name">{s.name}</span>
                  <span className="bs-preis">{s.text}</span>
                </button>
              </li>
            ),
          )}
        </ul>
      ) : null}
    </section>
  );
}

const kachelRaster = (kacheln: Kachel[], p: BausteinProps, vor: string) => (
  <ul className="bs-raster">
    {kacheln.map((k) => (
      <KachelKnopf key={k.schluessel} k={k} p={p} vor={vor} />
    ))}
  </ul>
);

/** Rumpf einer offenen Gruppe: die Kacheln der Leistung, darunter je Unterleistung ein Zwischentitel (✓ im Angebot) mit ihren Kacheln */
function AbschnittRumpf({ g, p, vor }: { g: BausteinAbschnitt; p: BausteinProps; vor: string }) {
  return (
    <>
      {g.kacheln.length > 0 ? kachelRaster(g.kacheln, p, vor) : null}
      {g.unter.map((u) => (
        <div key={u.leistung} className="bs-unter" role="group" aria-label={u.gruppe}>
          <p className="bs-unter-titel">
            {u.gruppe}
            {u.leistungId !== null && p.imAngebot.has(u.leistungId) ? (
              <span className="bs-drin" title="Im Angebot" role="img" aria-label="im Angebot">
                ✓
              </span>
            ) : null}
          </p>
          {kachelRaster(u.kacheln, p, vor)}
        </div>
      ))}
    </>
  );
}

/** Schlüssel der Gruppe, in der eine Leistung steht: eine Unterleistung in der ihrer Hauptleistung */
function gruppeVon(abschnitte: BausteinAbschnitt[], leistung: string | null): string | null {
  if (leistung === null) return null;
  return abschnitte.find((g) => g.unter.some((u) => u.leistung === leistung))?.leistung ?? leistung;
}

/**
 * Suche und Gruppen (Entwurf `.bs-*`): je Leistung eine graue Kopfzeile, Favoriten zuerst, „Sonstiges“ zuletzt; Unterleistungen stehen mit
 * Zwischentitel in der Gruppe ihrer Hauptleistung (✓ und Zahl zählen sie mit). Offen ist immer nur eine Gruppe, die zuletzt angeklickte;
 * wechselt das Ziel zu einer anderen Leistung, deren Gruppe (bei einer Unterleistung die ihrer Hauptleistung). Beim Suchen sind alle
 * Gruppen mit Treffern offen; Esc leert die Suche. In der Spalte und im Blatt am Handy.
 */
export function BausteinListe(props: BausteinProps & { suche: string }) {
  const vor = props.vor ?? "";
  const [wahl, setWahl] = useState<{ gruppe: string | null; ziel: string | null } | null>(null);
  const alle = bausteinAbschnitte(props.gruppen);
  const zielGruppe = gruppeVon(alle, props.zielLeistung);
  const offeneGruppe = wahl && wahl.ziel === props.zielLeistung ? wahl.gruppe : zielGruppe;
  const suchen = props.suche.trim() !== "";
  const offen = (schluessel: string) => suchen || offeneGruppe === schluessel;
  const klick = (schluessel: string) => () => setWahl({ gruppe: offen(schluessel) && !suchen ? null : schluessel, ziel: props.zielLeistung });
  // Ohne Suche sind es dieselben Abschnitte
  const gruppen = suchen ? bausteinAbschnitte(bausteineFiltern(props.gruppen, props.suche)) : alle;
  const sonstiges = <Sonstiges p={props} suche={props.suche} offen={offen("sonst")} onKlick={klick("sonst")} />;
  const leer = suchen && gruppen.length === 0 && !SONSTIGES.some((s) => passtSuche(s.name, props.suche));
  const drin = (g: BausteinGruppe) => g.leistungId !== null && props.imAngebot.has(g.leistungId);
  return (
    <div className="bs-liste">
      {gruppen.map((g) => {
        const schluessel = g.leistung ?? "favoriten";
        const kv = g.leistung === null ? `${vor}fav-` : vor;
        return (
          <section key={schluessel} className={offen(schluessel) ? "bs-gruppe offen" : "bs-gruppe"} aria-label={g.gruppe}>
            <GruppenKopf
              name={g.gruppe}
              offen={offen(schluessel)}
              drin={drin(g) || g.unter.some(drin)}
              zahl={g.kacheln.length + g.unter.reduce((n, u) => n + u.kacheln.length, 0)}
              k={`${vor}gruppe-${schluessel}`}
              onKlick={klick(schluessel)}
            />
            {offen(schluessel) ? <AbschnittRumpf g={g} p={props} vor={kv} /> : null}
          </section>
        );
      })}
      {sonstiges}
      {leer ? <p className="bs-leer">Nichts gefunden für „{props.suche.trim()}“.</p> : null}
    </div>
  );
}

/** Suchfeld „Baustein suchen …“: Esc leert es (und schließt sonst nichts) */
export function BausteinSuche(props: { wert: string; onWert: (s: string) => void }) {
  return (
    <input
      type="search"
      className="bs-suche"
      placeholder="Baustein suchen …"
      aria-label="Baustein suchen"
      autoComplete="off"
      value={props.wert}
      onChange={(e) => props.onWert(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || props.wert === "") return;
        e.preventDefault();
        props.onWert("");
      }}
    />
  );
}

/**
 * Spalte „Bausteine“ (Desktop): Suche, darunter „Antippen fügt hinzu zu: <Bereich>“, dann die Gruppen. Antippen oder Enter fügt hinzu
 * (gleiche Art +1), Ziehen auf einen Bereich derselben Leistung fügt dort ein; der Stern schaltet den Favoriten (gilt für alle Angebote).
 */
export function Bausteine(props: BausteinProps & { zielName: string | null }) {
  const [suche, setSuche] = useState("");
  return (
    <aside className="bs-spalte" aria-labelledby="bs-titel">
      <h2 className="bs-titelzeile" id="bs-titel">
        Bausteine
      </h2>
      <div className="bs-oben">
        <BausteinSuche wert={suche} onWert={setSuche} />
        <p className="bs-ziel" role="status">
          {props.zielName ? (
            <>
              Antippen fügt hinzu zu: <b>{props.zielName}</b>
            </>
          ) : (
            "Antippen oder auf einen Bereich ziehen"
          )}
        </p>
      </div>
      <BausteinListe {...props} suche={suche} />
    </aside>
  );
}
