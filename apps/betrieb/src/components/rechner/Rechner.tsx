import { Link } from "@tanstack/react-router";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { massgeblicheSumme } from "../../lib/festschreiben.ts";
import { leistungenKurz } from "../../lib/katalog.ts";
import {
  hatMenge,
  istZweizeilig,
  naechstesGeschoss,
  spaltenVorlage,
  vorbelegungHinweis,
  weitereBereiche,
  zielBereich,
  zuschlagSpalten,
} from "../../lib/rechner/ansicht.ts";
import type { ZellenSchluessel } from "../../lib/rechner/typen.ts";
import type { RechnerLeistung } from "../../lib/vorbelegung.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import type { AnfahrtRegel } from "../../server/angebote/regeln.ts";
import type { AngebotStand } from "../../server/angebote/stand.ts";
import { angebotNeuRechnenFn } from "../../server/functions/angebote.ts";
import { Icon } from "../Icon.tsx";
import { MeldungBanner } from "../MeldungBanner.tsx";
import { type RechnerAktionen, alleKacheln, neuLeistungBereiche, rechnerAktionen } from "./aktionen.ts";
import { BausteinBlatt } from "./BausteinBlatt.tsx";
import { BereichKarte } from "./BereichKarte.tsx";
import { Bausteine } from "./Bausteine.tsx";
import { FotoSpalte } from "./FotoSpalte.tsx";
import { Fusszeile, SpeicherHinweis } from "./Fusszeile.tsx";
import { Menue } from "./Menue.tsx";
import type { ZiehenHilfen } from "./PositionZeile.tsx";
import { useAnfahrtAmStand, useBreite, useHinweisWeg, useUebernahme, useZiehbar, useZiehen } from "./use-seite.ts";
import { useRechnerStand } from "./use-rechner-stand.ts";
import { useZuschlaege } from "./use-zuschlaege.ts";
import { Vorschau } from "./Vorschau.tsx";
import { Zuschlagleiste } from "./Zuschlagleiste.tsx";
import type { ZuschlagHilfen } from "./ZuschlagZelle.tsx";

const STATUS: Record<string, string | undefined> = { entwurf: "Entwurf", festgeschrieben: "Festgeschrieben", ersetzt: "Ersetzt" };

type Props = { anfrage: AnfrageDetail; stand: AngebotStand; regeln: { leistungen: RechnerLeistung[]; anfahrt: AnfahrtRegel } };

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

/** „+ Geschoss“ (nächste Ebene) und „+ Bereich“ (Dach, Außenflächen, Wintergarten, Keller) unter den Bereichen einer Leistung; ein „+ Position“ gibt es am Desktop nicht */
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

/** Mittlere Karte: Kopf mit „gespeichert“, Zuschlagleiste, die Bereiche mit ihren Positionen, „+ Geschoss“ und „+ Bereich“ */
function RechnerKarte(props: {
  karte: React.RefObject<HTMLElement | null>;
  r: ReturnType<typeof useRechnerStand>;
  bereiche: AngebotStand["bereiche"];
  zielId: string | null;
  spalten: ZellenSchluessel[];
  zweizeilig: boolean;
  hinweis: boolean;
  onHinweisWeg: () => void;
  setZiel: (id: string) => void;
  onPositionNeu: (bereichId: string) => void;
  nurLesen: boolean;
  ziehbar: boolean;
  a: RechnerAktionen;
  z: ZiehenHilfen;
  zh: ZuschlagHilfen & { setScharf: (m: ZuschlagHilfen["scharf"]) => void };
}) {
  const { karte, r, bereiche, zielId, spalten, zweizeilig, hinweis, onHinweisWeg, setZiel, nurLesen, a, z, zh } = props;
  const raster = { "--pos-spalten": spaltenVorlage(spalten.length, zweizeilig) } as CSSProperties;
  const klassen = ["rk-bereiche", zweizeilig ? "zweizeilig" : "", zh.scharf ? "ist-scharf" : ""].filter(Boolean).join(" ");
  return (
    <section ref={karte} className="card rk-rechner" aria-labelledby="rk-titel">
      <div className="rk-rechner-kopf">
        <h2 id="rk-titel">Rechner</h2>
        <SpeicherHinweis status={r.status} />
        <span className="muted rk-klein">Preise und Höhen aus den Einstellungen</span>
      </div>
      {nurLesen ? null : (
        <Zuschlagleiste
          marken={zh.marken}
          scharf={zh.scharf}
          ziehbar={props.ziehbar}
          onScharf={zh.setScharf}
          onZiehStart={zh.ziehStart}
          onZiehEnde={zh.ziehEnde}
        />
      )}
      <div className={klassen} style={raster}>
        {bereiche.map((b, i) => (
          <BereichKarte
            key={b.id}
            b={b}
            index={i}
            positionen={r.stand.positionen.filter((p) => p.bereichId === b.id).sort((x, y) => x.reihenfolge - y.reihenfolge)}
            bereiche={bereiche}
            mengen={r.mengen}
            ergebnisse={r.ergebnisse}
            kacheln={alleKacheln(r.stand)}
            hoehen={r.stand.hoehen}
            spalten={spalten}
            zweizeilig={zweizeilig}
            ziel={b.id === zielId}
            hinweis={hinweis && i === 0}
            onHinweisWeg={() => {
              onHinweisWeg();
              requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-k="ziel-${b.id}"]`)?.focus());
            }}
            onZiel={() => {
              setZiel(b.id);
              r.ansagen(`Ziel für Bausteine: ${b.name}`);
            }}
            onPositionNeu={() => props.onPositionNeu(b.id)}
            nurLesen={nurLesen}
            a={a}
            z={z}
            zh={zh}
          />
        ))}
      </div>
      {nurLesen ? null : <BereichNeu bereiche={neuLeistungBereiche(r.stand)} a={a} />}
    </section>
  );
}

/** Reiter „Rechner“ und „Fotos“ (nur am Handy sichtbar) */
function Reiter(props: { reiter: "rechner" | "fotos"; onReiter: (r: "rechner" | "fotos") => void }) {
  return (
    <div className="rk-reiter" role="tablist" aria-label="Rechner oder Fotos">
      {(["rechner", "fotos"] as const).map((x) => (
        <button key={x} type="button" role="tab" aria-selected={props.reiter === x} aria-controls={`rk-teil-${x}`} onClick={() => props.onReiter(x)}>
          {x === "rechner" ? "Rechner" : "Fotos"}
        </button>
      ))}
    </div>
  );
}

/** Bausteine als Blatt am Handy: „+ Hinzufügen“ in der Leiste oder „+ Position“ im Bereich (dieser Bereich wird Ziel) */
function useBlatt(r: ReturnType<typeof useRechnerStand>, setZiel: (id: string) => void) {
  const [offen, setOffen] = useState(false);
  const beimOeffnen = useRef("");
  return {
    offen,
    ansage: offen && r.ansage !== beimOeffnen.current ? r.ansage : "",
    auf(bereichId?: string) {
      if (bereichId) setZiel(bereichId);
      beimOeffnen.current = r.ansage;
      setOffen(true);
    },
    zu: () => setOffen(false),
  };
}

/** Seitenkopf, Meldungen und Hinweise über den Spalten; „Mit aktuellen Preisen neu rechnen“ rechnet auch die Anfahrt neu */
function Oben(props: {
  r: ReturnType<typeof useRechnerStand>;
  anfrage: AnfrageDetail;
  uebernahme: string[];
  warnung: string | null;
  regelnGeaendert: boolean;
  anf: ReturnType<typeof useAnfahrtAmStand>;
}) {
  const { r, anf } = props;
  const { stand } = r;
  return (
    <>
      <Kopf anfrage={props.anfrage} status={stand.angebot.status} />
      {r.meldungen.map((m) => (
        <MeldungBanner key={m.quelle} meldung={m.meldung} />
      ))}
      <Hinweise
        stand={stand}
        uebernahme={props.uebernahme}
        warnung={props.warnung}
        regelnGeaendert={props.regelnGeaendert}
        onNeuRechnen={() => {
          void r.ausfuehren(() => angebotNeuRechnenFn({ data: stand.angebot.id }), { ansage: "Mit aktuellen Preisen neu gerechnet" });
          void anf.neuRechnen();
        }}
      />
    </>
  );
}

/**
 * Rechner nach Bereichen. Desktop: Fotos links (einklappbar), Bereiche mit Positionen in der Mitte, Bausteine rechts; die Seite rollt
 * nicht, jede Spalte rollt für sich. Handy: Reiter „Rechner“/„Fotos“, normaler Bildlauf, Bausteine als Blatt, feste Leiste unten. Jede
 * Bedienung speichert sofort, danach gilt der Stand des Servers. Festgeschrieben: nur lesen.
 */
export function Rechner({ anfrage, stand: start, regeln }: Props) {
  const r = useRechnerStand({ anfrageId: anfrage.id, start, regeln: regeln.leistungen });
  const { stand } = r;
  const nurLesen = stand.angebot.status !== "entwurf";
  const ziehbar = useZiehbar() && !nurLesen;
  const [gewaehlt, setZiel] = useState<string | null>(null);
  const [fotosZu, setFotosZu] = useState(false);
  const [reiter, setReiter] = useState<"rechner" | "fotos">("rechner");
  const [karte, breite] = useBreite<HTMLElement>();
  const uebernahme = useUebernahme(r, anfrage.id);
  const [hinweisWeg, hinweisWegklicken] = useHinweisWeg(stand.angebot.id);
  const anf = useAnfahrtAmStand(r, regeln.anfahrt);
  const blatt = useBlatt(r, setZiel);

  // Von 900 bis 1199 px starten die Fotos eingeklappt, damit Rechner und Bausteine Platz haben (am Handy gibt es dafür den Reiter)
  useEffect(() => setFotosZu(innerWidth >= 900 && innerWidth < 1200), []);

  const bereiche = [...stand.bereiche].sort((a, b) => a.reihenfolge - b.reihenfolge);
  const zielId = zielBereich(bereiche, gewaehlt);
  const ziel = bereiche.find((b) => b.id === zielId) ?? null;
  const a = rechnerAktionen(r, setZiel);
  const ablegen = useRef<(schluessel: string, bereichId: string, positionId: string | null) => void>(() => {});
  const { z, ziehStart, markeStart, ende, markiert, setMarkiert } = useZiehen(a, ziehbar, (s, b, p) => ablegen.current(s, b, p));
  const zus = useZuschlaege(r, a, regeln.leistungen, { markeStart, ende });
  ablegen.current = zus.abgelegt;
  const spalten = zuschlagSpalten(stand.bereiche, stand.positionen, stand.hoehen, zus.scharf?.gruppe ?? null);
  const zweizeilig = breite > 0 && istZweizeilig(breite, spalten.length);
  const hinweis = vorbelegungHinweis(stand.angebot, stand.bereiche, stand.positionen, hinweisWeg);
  const fest = nurLesen ? massgeblicheSumme({ ...stand.angebot, betriebCent: stand.summeBruttoCent }) : null;
  const regelnGeaendert = !nurLesen && (stand.kalkulationen.some((k) => k.regelnGeaendert) || anf.regelGeaendert);
  const fertig = async () => (await Promise.all([r.fertig(), anf.fertig()])).every(Boolean);

  return (
    <div className="rk-seite">
      <Oben r={r} anfrage={anfrage} uebernahme={uebernahme} warnung={fest?.warnung ?? null} regelnGeaendert={regelnGeaendert} anf={anf} />
      <Reiter reiter={reiter} onReiter={setReiter} />
      <div
        className={`rk-raster${fotosZu ? " fotos-zu" : ""}${nurLesen ? " nur-lesen" : ""}`}
        data-reiter={reiter}
        onDragOver={() => markiert && setMarkiert(null)}
      >
        <FotoSpalte anfrage={anfrage} zu={fotosZu} onZu={setFotosZu} />
        <div className="rk-haupt" id="rk-teil-rechner">
          <RechnerKarte
            karte={karte}
            r={r}
            bereiche={bereiche}
            zielId={zielId}
            spalten={spalten}
            zweizeilig={zweizeilig}
            hinweis={hinweis}
            onHinweisWeg={hinweisWegklicken}
            setZiel={setZiel}
            onPositionNeu={blatt.auf}
            nurLesen={nurLesen}
            ziehbar={ziehbar}
            a={a}
            z={z}
            zh={{ ...zus.zh, setScharf: zus.setScharf }}
          />
          <Vorschau r={r} anf={anf} nurLesen={nurLesen} a={a} />
          <Fusszeile
            gesamtCent={fest?.cent ?? stand.summeBruttoCent}
            minuten={stand.minutenGesamt}
            anfrageId={anfrage.id}
            weiterMoeglich={hatMenge(stand.positionen, r.mengen)}
            fertig={fertig}
            onHinzufuegen={nurLesen ? undefined : () => blatt.auf()}
          />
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
      <BausteinBlatt
        offen={blatt.offen && !nurLesen}
        bereiche={bereiche}
        zielId={zielId}
        onZiel={setZiel}
        gruppen={stand.bausteine}
        ansage={blatt.ansage}
        onEinfuegen={(k) => zielId && a.einfuegen(k, zielId)}
        onFavorit={a.favorit}
        onZu={blatt.zu}
      />
      <p className="visually-hidden" aria-live="polite">
        {r.ansage}
      </p>
    </div>
  );
}
