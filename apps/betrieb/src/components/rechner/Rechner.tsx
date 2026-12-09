import { Link, useNavigate } from "@tanstack/react-router";
import { type CSSProperties, useEffect, useState } from "react";
import { massgeblicheSumme } from "../../lib/festschreiben.ts";
import { leistungenKurz } from "../../lib/katalog.ts";
import {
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
import { Zusatzzeilen } from "../angebot/Zusatzzeilen.tsx";
import { type RechnerAktionen, alleKacheln, rechnerAktionen } from "./aktionen.ts";
import { BereichKarte } from "./BereichKarte.tsx";
import { Bausteine } from "./Bausteine.tsx";
import { FotoSpalte } from "./FotoSpalte.tsx";
import { Menue } from "./Menue.tsx";
import type { ZiehenHilfen } from "./PositionZeile.tsx";
import { AnfahrtKarte, Leiste, SpeicherHinweis } from "./Unten.tsx";
import { useAnfahrtAmStand, useBreite, useHinweisWeg, useUebernahme, useZiehbar, useZiehen } from "./use-seite.ts";
import { useRechnerStand } from "./use-rechner-stand.ts";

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

/**
 * „Weiter zu Kunde und Angebot“: erst speichern, was noch ansteht (getippte Mengen, laufende Aktionen), dann wechseln. Kein Vorladen beim
 * Überfahren, damit die nächste Seite nicht einen Stand vor dem Speichern zeigt. Mit Strg oder mittlerer Taste wie ein normaler Link.
 */
function Weiter(props: { anfrageId: string; fertig: () => Promise<void> }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  return (
    <Link
      to="/anfragen/$id/angebot/kunde"
      params={{ id: props.anfrageId }}
      preload={false}
      className="btn btn-primary"
      aria-disabled={busy || undefined}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        void props
          .fertig()
          .then(() => navigate({ to: "/anfragen/$id/angebot/kunde", params: { id: props.anfrageId } }))
          .finally(() => setBusy(false));
      }}
    >
      <span className="nur-desktop">Weiter zu Kunde und Angebot</span>
      <span className="nur-handy">Weiter</span>
    </Link>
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

/** Mittlere Karte: Kopf mit „gespeichert“, die Bereiche mit ihren Positionen, „+ Geschoss“ und „+ Bereich“ */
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
  nurLesen: boolean;
  a: RechnerAktionen;
  z: ZiehenHilfen;
}) {
  const { karte, r, bereiche, zielId, spalten, zweizeilig, hinweis, onHinweisWeg, setZiel, nurLesen, a, z } = props;
  const raster = { "--pos-spalten": spaltenVorlage(spalten.length, zweizeilig) } as CSSProperties;
  return (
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
            nurLesen={nurLesen}
            a={a}
            z={z}
          />
        ))}
      </div>
      {nurLesen ? null : <BereichNeu bereiche={bereiche} a={a} />}
    </section>
  );
}

/**
 * Rechner nach Bereichen am Desktop: Fotos links (einklappbar), Bereiche mit Positionen in der Mitte, Bausteine rechts. Die Seite rollt
 * nicht; jede Spalte rollt für sich. Jede Bedienung speichert sofort, danach gilt der Stand des Servers. Festgeschrieben: nur lesen.
 */
export function Rechner({ anfrage, stand: start, regeln }: Props) {
  const r = useRechnerStand({ anfrageId: anfrage.id, start, regeln: regeln.leistungen });
  const { stand } = r;
  const nurLesen = stand.angebot.status !== "entwurf";
  const ziehbar = useZiehbar() && !nurLesen;
  const [gewaehlt, setZiel] = useState<string | null>(null);
  const [fotosZu, setFotosZu] = useState(false);
  const [karte, breite] = useBreite<HTMLElement>();
  const uebernahme = useUebernahme(r, anfrage.id);
  const [hinweisWeg, hinweisWegklicken] = useHinweisWeg(stand.angebot.id);
  const anf = useAnfahrtAmStand(r, regeln.anfahrt);

  // Bis 1199 px starten die Fotos eingeklappt, damit Rechner und Bausteine Platz haben
  useEffect(() => setFotosZu(innerWidth < 1200), []);

  const bereiche = [...stand.bereiche].sort((a, b) => a.reihenfolge - b.reihenfolge);
  const zielId = zielBereich(bereiche, gewaehlt);
  const ziel = bereiche.find((b) => b.id === zielId) ?? null;
  const spalten = zuschlagSpalten(stand.bereiche, stand.positionen, stand.hoehen);
  const zweizeilig = breite > 0 && istZweizeilig(breite, spalten.length);
  const a = rechnerAktionen(r, setZiel);
  const hinweis = vorbelegungHinweis(stand.angebot, stand.bereiche, stand.positionen, hinweisWeg);
  const fest = nurLesen ? massgeblicheSumme({ ...stand.angebot, betriebCent: stand.summeBruttoCent }) : null;
  const regelnGeaendert = !nurLesen && (stand.kalkulationen.some((k) => k.regelnGeaendert) || anf.regelGeaendert);

  const { z, ziehStart, ende, markiert, setMarkiert } = useZiehen(a, ziehbar);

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
            nurLesen={nurLesen}
            a={a}
            z={z}
          />
          <Zusatzzeilen
            angebotId={stand.angebot.id}
            zeilen={stand.zeilen}
            nurLesen={nurLesen}
            onZeilen={() => void r.ausfuehren(async () => undefined)}
            onFehler={(text) => r.setMeldung({ ton: "danger", text })}
          />
          <AnfahrtKarte text={anf.text} betrag={anf.betrag} ungueltig={anf.km === "ungueltig"} status={anf.status} nurLesen={nurLesen} onText={anf.aendern} />
          <Leiste gesamtCent={fest?.cent ?? stand.summeBruttoCent} minuten={stand.minutenGesamt} weiter={<Weiter anfrageId={anfrage.id} fertig={r.fertig} />} />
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
