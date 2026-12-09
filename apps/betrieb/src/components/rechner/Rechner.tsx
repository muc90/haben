import { Link } from "@tanstack/react-router";
import { type CSSProperties, type DragEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { massgeblicheSumme } from "../../lib/festschreiben.ts";
import { leistungenKurz } from "../../lib/katalog.ts";
import {
  ablage,
  istZweizeilig,
  naechstesGeschoss,
  spaltenVorlage,
  type Ziehen,
  vorbelegungHinweis,
  weitereBereiche,
  zielBereich,
  zuschlagSpalten,
} from "../../lib/rechner/ansicht.ts";
import type { Kachel } from "../../lib/rechner/bausteine.ts";
import type { RechnerLeistung } from "../../lib/vorbelegung.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import type { AnfahrtRegel } from "../../server/angebote/regeln.ts";
import type { AngebotStand } from "../../server/angebote/stand.ts";
import { angebotEntwurfHolenFn, angebotNeuRechnenFn } from "../../server/functions/angebote.ts";
import { Icon } from "../Icon.tsx";
import { MeldungBanner } from "../MeldungBanner.tsx";
import { Zusatzzeilen } from "../angebot/Zusatzzeilen.tsx";
import { type RechnerAktionen, type StandPosition, alleKacheln, rechnerAktionen } from "./aktionen.ts";
import { BereichKarte } from "./BereichKarte.tsx";
import { Bausteine } from "./Bausteine.tsx";
import { FotoSpalte } from "./FotoSpalte.tsx";
import { Menue } from "./Menue.tsx";
import type { ZiehenHilfen } from "./PositionZeile.tsx";
import { AnfahrtKarte, Leiste, SpeicherHinweis } from "./Unten.tsx";
import { useAnfahrt } from "./use-anfahrt.ts";
import { useRechnerStand } from "./use-rechner-stand.ts";

const STATUS: Record<string, string | undefined> = { entwurf: "Entwurf", festgeschrieben: "Festgeschrieben", ersetzt: "Ersetzt" };

type Props = { anfrage: AnfrageDetail; stand: AngebotStand; regeln: { leistungen: RechnerLeistung[]; anfahrt: AnfahrtRegel }; weiter?: ReactNode };

/** Ziehen nur am Desktop mit Maus; sonst Klick und Menüs */
function useZiehbar(): boolean {
  const [ja, setJa] = useState(false);
  useEffect(() => {
    const m = matchMedia("(min-width: 900px) and (pointer: fine)");
    setJa(m.matches);
    const neu = () => setJa(m.matches);
    m.addEventListener("change", neu);
    return () => m.removeEventListener("change", neu);
  }, []);
  return ja;
}

/** Breite der Rechner-Karte (für ein- oder zweizeilige Positionen) */
function useBreite<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [breite, setBreite] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBreite(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, breite];
}

/** Ein Entwurf im alten Format (Phase 4) wird beim ersten Öffnen hier übernommen; der Hinweis dazu steht einmal auf der Seite */
function useUebernahme(stand: AngebotStand, anfrageId: string, laden: () => Promise<void>): string[] {
  const [hinweise, setHinweise] = useState<string[]>([]);
  const alt = stand.angebot.status === "entwurf" && stand.bereiche.length === 0;
  useEffect(() => {
    if (!alt) return;
    void angebotEntwurfHolenFn({ data: anfrageId }).then(async (r) => {
      setHinweise(r.hinweise);
      await laden();
    });
  }, [alt, anfrageId, laden]);
  return hinweise;
}

/** Ziehen mit HTML5 Drag and Drop: Baustein auf Bereich, Position am Griff auf Position oder Bereich; das Ziel ist markiert */
function useZiehen(a: RechnerAktionen, ziehbar: boolean) {
  const [markiert, setMarkiert] = useState<string | null>(null);
  const ziehen = useRef<{ was: Ziehen; kachel?: Kachel; position?: StandPosition }>({ was: null });
  const ende = () => {
    ziehen.current = { was: null };
    setMarkiert(null);
    for (const el of document.querySelectorAll(".wird-gezogen")) el.classList.remove("wird-gezogen");
  };
  const z: ZiehenHilfen = {
    ziehbar,
    markiert,
    onGriffStart(e, p) {
      ziehen.current = { was: { art: "position", id: p.id }, position: p };
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", p.id);
      const zeile = e.currentTarget.closest(".rk-pos");
      if (zeile instanceof HTMLElement) {
        e.dataTransfer.setDragImage(zeile, 16, 20);
        setTimeout(() => zeile.classList.add("wird-gezogen"));
      }
    },
    onUeber(e, bereichId, positionId) {
      const { was } = ziehen.current;
      // Über der gezogenen Zeile selbst: kein Ziel, auch nicht der Bereich darunter
      if (was?.art === "position" && was.id === positionId) {
        e.stopPropagation();
        setMarkiert(null);
        return;
      }
      const ab = ablage(was, { bereichId, positionId });
      if (!ab) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = was?.art === "position" ? "move" : "copy";
      if (markiert !== ab.markiert) setMarkiert(ab.markiert);
    },
    onAblegen(e, bereichId, positionId) {
      const { was, kachel, position } = ziehen.current;
      const ab = ablage(was, { bereichId, positionId });
      if (!ab) return;
      e.preventDefault();
      e.stopPropagation();
      ende();
      if (ab.aktion.art === "einfuegen" && kachel) a.einfuegen(kachel, ab.aktion.bereichId);
      if (ab.aktion.art === "verschieben" && position) a.verschieben(position, ab.aktion.ziel);
    },
    onEnde: ende,
  };
  const ziehStart = (e: DragEvent<HTMLElement>, k: Kachel) => {
    ziehen.current = { was: { art: "baustein", leistung: k.leistung, artSchluessel: k.art }, kachel: k };
    e.dataTransfer.effectAllowed = "copy";
    e.dataTransfer.setData("text/plain", k.schluessel);
  };
  return { z, ziehStart, ende, markiert, setMarkiert };
}

/** „Passt so“ am Hinweis „Vom Kunden …“ gilt für diesen Entwurf in diesem Tab */
function useHinweisWeg(angebotId: string): [boolean, () => void] {
  const schluessel = `rechner-hinweis-weg:${angebotId}`;
  const [weg, setWeg] = useState(false);
  useEffect(() => setWeg(sessionStorage.getItem(schluessel) === "1"), [schluessel]);
  return [
    weg,
    () => {
      sessionStorage.setItem(schluessel, "1");
      setWeg(true);
    },
  ];
}

function Kopf(props: { anfrage: AnfrageDetail; status: string }) {
  const { anfrage } = props;
  return (
    <header className="page-head rk-seitenkopf">
      <div className="kopf-titel">
        <Link to="/anfragen/$id" params={{ id: anfrage.id }} className="zurueck">
          ‹ Anfrage {anfrage.name}
        </Link>
        <div className="title-with-status">
          <h1>Angebot kalkulieren</h1>
          <span className={props.status === "entwurf" ? "status" : "status status-ok"}>
            <span className="status-label">{STATUS[props.status] ?? props.status}</span>
          </span>
        </div>
        <p className="muted kopf-zeile">
          {[anfrage.strasse, anfrage.ort].filter(Boolean).join(", ")} · {leistungenKurz(anfrage.leistungen)}
        </p>
      </div>
    </header>
  );
}

/** km der Anfahrt (Task 7 setzt das Feld über die Vorschau); nach dem Speichern kommt die Summe vom Server */
function useAnfahrtAmStand(r: ReturnType<typeof useRechnerStand>, aktuell: AnfahrtRegel) {
  return useAnfahrt({
    angebotId: r.stand.angebot.id,
    km: r.stand.angebot.km,
    schnappschuss: r.stand.angebot.anfahrtRegel,
    aktuell,
    geaendert: r.stand.anfahrtGeaendert,
    onFehler: (text) => r.setMeldung({ ton: "danger", text }),
    onGespeichert: () => void r.ausfuehren(async () => undefined),
  });
}

/** Hinweise über dem Rechner: Übernahme eines alten Entwurfs, nur lesen, Abweichung zu Haben, geänderte Preise, Bereinigung */
function Hinweise(props: { stand: AngebotStand; uebernahme: string[]; warnung: string | null; regelnGeaendert: boolean; onNeuRechnen: () => void }) {
  return (
    <>
      {props.uebernahme.map((t) => (
        <div key={t} className="banner banner-warn" role="status">
          Der Entwurf wurde in Geschosse übernommen. {t}
        </div>
      ))}
      {props.stand.angebot.status !== "entwurf" ? (
        <div className="banner" role="status">
          Dieses Angebot ist festgeschrieben und lässt sich nicht mehr ändern.
        </div>
      ) : null}
      {props.warnung ? (
        <div className="banner banner-warn" role="status">
          {props.warnung}
        </div>
      ) : null}
      {props.regelnGeaendert ? (
        <div className="banner banner-aktion" role="status">
          <span>Preise haben sich seit der Kalkulation geändert. Neu rechnen?</span>
          <button type="button" className="btn btn-sm" onClick={props.onNeuRechnen}>
            Mit aktuellen Preisen neu rechnen
          </button>
        </div>
      ) : null}
      {props.stand.hinweise.length > 0 ? (
        <div className="banner banner-warn" role="status">
          {[...new Set(props.stand.hinweise.map((h) => h.text))].join(" ")}
        </div>
      ) : null}
    </>
  );
}

/** „+ Geschoss“ (nächste Ebene) und „+ Bereich“ (Dach, Außenflächen, Wintergarten, Keller); ein „+ Position“ gibt es am Desktop nicht */
function BereichNeu({ bereiche, a }: { bereiche: AngebotStand["bereiche"]; a: RechnerAktionen }) {
  const neueBereiche = weitereBereiche(bereiche);
  return (
    <div className="rk-bereich-neu">
      <button type="button" className="btn btn-dashed" data-k="geschoss-neu" onClick={() => a.bereichNeu(naechstesGeschoss(bereiche))}>
        <Icon name="plus" size={16} /> Geschoss
      </button>
      <Menue
        label="Bereich"
        knopfKlasse="btn btn-dashed"
        links
        knopf={
          <>
            <Icon name="plus" size={16} /> Bereich <Icon name="chevron-down" size={16} />
          </>
        }
        eintraege={() =>
          neueBereiche.length > 0
            ? neueBereiche.map((n) => ({ art: "punkt" as const, text: n.name, rechts: n.hinweis, onWahl: () => a.bereichNeu(n) }))
            : [{ art: "titel" as const, text: "Alle Bereiche sind schon da" }]
        }
      />
    </div>
  );
}

/**
 * Rechner nach Bereichen am Desktop: Fotos links (einklappbar), Bereiche mit Positionen in der Mitte, Bausteine rechts. Die Seite rollt
 * nicht; jede Spalte rollt für sich. Jede Bedienung speichert sofort, danach gilt der Stand des Servers. Festgeschrieben: nur lesen.
 */
export function Rechner({ anfrage, stand: start, regeln, weiter }: Props) {
  const r = useRechnerStand({ anfrageId: anfrage.id, start, regeln: regeln.leistungen });
  const { stand } = r;
  const nurLesen = stand.angebot.status !== "entwurf";
  const ziehbar = useZiehbar() && !nurLesen;
  const [gewaehlt, setZiel] = useState<string | null>(null);
  const [fotosZu, setFotosZu] = useState(false);
  const [karte, breite] = useBreite<HTMLElement>();
  const uebernahme = useUebernahme(stand, anfrage.id, r.laden);
  const [hinweisWeg, hinweisWegklicken] = useHinweisWeg(stand.angebot.id);
  const anf = useAnfahrtAmStand(r, regeln.anfahrt);

  // Bis 1199 px starten die Fotos eingeklappt, damit Rechner und Bausteine Platz haben
  useEffect(() => setFotosZu(innerWidth < 1200), []);

  const bereiche = [...stand.bereiche].sort((a, b) => a.reihenfolge - b.reihenfolge);
  const zielId = zielBereich(bereiche, gewaehlt);
  const ziel = bereiche.find((b) => b.id === zielId) ?? null;
  const kacheln = alleKacheln(stand);
  const spalten = zuschlagSpalten(stand.bereiche, stand.positionen, stand.hoehen);
  const zweizeilig = breite > 0 && istZweizeilig(breite, spalten.length);
  const a = rechnerAktionen(r, setZiel);
  const hinweis = vorbelegungHinweis(stand.angebot, stand.bereiche, stand.positionen, hinweisWeg);
  const fest = nurLesen ? massgeblicheSumme({ ...stand.angebot, betriebCent: stand.summeBruttoCent }) : null;
  const regelnGeaendert = !nurLesen && (stand.kalkulationen.some((k) => k.regelnGeaendert) || anf.regelGeaendert);

  const { z, ziehStart, ende, markiert, setMarkiert } = useZiehen(a, ziehbar);

  const raster = { "--pos-spalten": spaltenVorlage(spalten.length, zweizeilig) } as CSSProperties;

  return (
    <div className="rk-seite">
      <Kopf anfrage={anfrage} status={stand.angebot.status} />
      <MeldungBanner meldung={r.meldung} />
      <Hinweise
        stand={stand}
        uebernahme={uebernahme}
        warnung={fest?.warnung ?? null}
        regelnGeaendert={regelnGeaendert}
        onNeuRechnen={() => {
          void r.ausfuehren(() => angebotNeuRechnenFn({ data: stand.angebot.id }), { ansage: "Mit aktuellen Preisen neu gerechnet" });
          void anf.neuRechnen();
        }}
      />
      <div className={`rk-raster${fotosZu ? " fotos-zu" : ""}${nurLesen ? " nur-lesen" : ""}`} onDragOver={() => markiert && setMarkiert(null)}>
        <FotoSpalte anfrage={anfrage} zu={fotosZu} onZu={setFotosZu} />
        <div className="rk-haupt">
          <section ref={karte} className="card rk-rechner" aria-labelledby="rk-titel">
            <div className="rk-rechner-kopf">
              <h2 id="rk-titel">Rechner</h2>
              <SpeicherHinweis status={r.status} />
              <span className="muted rk-klein">Preise und Höhen aus den Einstellungen</span>
            </div>
            {/* Erweiterungspunkt: Zuschlagleiste (Task 7) */}
            <div className={zweizeilig ? "rk-bereiche zweizeilig" : "rk-bereiche"} style={raster}>
              {bereiche.map((b, i) => (
                <BereichKarte
                  key={b.id}
                  b={b}
                  index={i}
                  positionen={stand.positionen.filter((p) => p.bereichId === b.id).sort((x, y) => x.reihenfolge - y.reihenfolge)}
                  bereiche={bereiche}
                  mengen={r.mengen}
                  ergebnisse={r.ergebnisse}
                  kacheln={kacheln}
                  hoehen={stand.hoehen}
                  spalten={spalten}
                  zweizeilig={zweizeilig}
                  ziel={b.id === zielId}
                  hinweis={hinweis && i === 0}
                  onHinweisWeg={() => {
                    hinweisWegklicken();
                    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-k="ziel-${b.id}"]`)?.focus());
                  }}
                  onZiel={() => {
                    setZiel(b.id);
                    r.ansagen(`Ziel für Bausteine: ${b.name}`);
                  }}
                  nurLesen={nurLesen}
                  a={a}
                  z={z}
                />
              ))}
            </div>
            {nurLesen ? null : <BereichNeu bereiche={bereiche} a={a} />}
          </section>
          <Zusatzzeilen
            angebotId={stand.angebot.id}
            zeilen={stand.zeilen}
            nurLesen={nurLesen}
            onZeilen={() => void r.ausfuehren(async () => undefined)}
            onFehler={(text) => r.setMeldung({ ton: "danger", text })}
          />
          <AnfahrtKarte text={anf.text} betrag={anf.betrag} ungueltig={anf.km === "ungueltig"} status={anf.status} nurLesen={nurLesen} onText={anf.aendern} />
          <Leiste gesamtCent={fest?.cent ?? stand.summeBruttoCent} minuten={stand.minutenGesamt} weiter={weiter} />
        </div>
        {nurLesen ? null : (
          <Bausteine
            gruppen={stand.bausteine}
            zielName={ziel?.name ?? null}
            ziehbar={ziehbar}
            onEinfuegen={(k) => zielId && a.einfuegen(k, zielId)}
            onFavorit={a.favorit}
            onZiehStart={ziehStart}
            onZiehEnde={ende}
          />
        )}
      </div>
      <p className="visually-hidden" aria-live="polite">
        {r.ansage}
      </p>
    </div>
  );
}
