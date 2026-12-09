import { Link } from "@tanstack/react-router";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { summeRechnen } from "../../lib/angebot-summe.ts";
import { massgeblicheSumme } from "../../lib/festschreiben.ts";
import { leistungenKurz } from "../../lib/katalog.ts";
import { type Eingabe, malZehntel } from "../../lib/kalkulation.ts";
import { anzeige } from "../../lib/rechner-anzeige.ts";
import type { Meldung } from "../../lib/use-aktion.ts";
import { type RechnerLeistung, vorbelegung } from "../../lib/vorbelegung.ts";
import { regelHinweisZeigen, zuschlaegeBereinigen } from "../../lib/zuschlag-bereinigen.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import type { AnfahrtRegel } from "../../server/angebote/regeln.ts";
import type { AngebotStand } from "../../server/angebote/stand.ts";
import { Auswahl } from "../Auswahl.tsx";
import { ConfirmDialog } from "../ConfirmDialog.tsx";
import { MeldungBanner } from "../MeldungBanner.tsx";
import { FotoSpalte } from "./FotoSpalte.tsx";
import { LeistungAnsicht, LeistungRechner } from "./LeistungRechner.tsx";
import { AnfahrtKarte, type SummeDaten, SummeKarte, SummenLeiste } from "./Summe.tsx";
import { useAnfahrt } from "./use-anfahrt.ts";
import { type Posten, useRechner } from "./use-rechner.ts";
import { type Zeile, Zusatzzeilen } from "./Zusatzzeilen.tsx";

const STATUS = { entwurf: "Entwurf", festgeschrieben: "Festgeschrieben", ersetzt: "Ersetzt" } as Record<string, string | undefined>;

type Props = { anfrage: AnfrageDetail; stand: AngebotStand; regeln: { leistungen: RechnerLeistung[]; anfahrt: AnfahrtRegel }; weiter?: ReactNode };

/** Leistungen aus dem Stand des Angebots, mit den aktuellen Regeln für die Live-Rechnung */
function startPosten(stand: AngebotStand, leistungen: RechnerLeistung[], nurLesen: boolean): Posten[] {
  return stand.kalkulationen.flatMap((k) => {
    const leistung = leistungen.find((l) => l.id === k.leistungId);
    if (!leistung) return [];
    const { ergebnis, endpreisCent, ueberschriebenCent, ueberschriebenVonCent, ueberschriebenVeraltet, wirksamCent, regelnGeaendert } = k;
    const server = { ergebnis, endpreisCent, ueberschriebenCent, ueberschriebenVonCent, ueberschriebenVeraltet, wirksamCent, regelnGeaendert };
    // Gelöschte Zuschläge gleich herausnehmen; useRechner speichert die bereinigte Eingabe nach dem Öffnen
    // Neue Kalkulationen (nach Bereichen) haben keine Eingabe mehr; die alte Oberfläche zeigt sie ohne Mengen (bis Task 6)
    const alt = k.eingabe ?? { mengen: {}, zuschlaege: [] };
    const { eingabe, hinweise } = nurLesen ? { eingabe: alt, hinweise: [] } : zuschlaegeBereinigen(alt, leistung.regeln, k.regeln);
    return [{ leistung, eingabe, server, geaendert: hinweise.length > 0, ...(hinweise.length > 0 ? { hinweise } : {}) }];
  });
}

/** Ein Entwurf, der seit dem Anlegen nie geändert wurde (jedes Speichern setzt geaendertAm) */
function unberuehrt(stand: AngebotStand): boolean {
  return new Date(stand.angebot.geaendertAm).getTime() === new Date(stand.angebot.erstelltAm).getTime();
}

/** Ein frischer Entwurf bekommt die Leistungen und Mengen aus der Anfrage; `hinzufuegen` speichert sie gleich */
function useVorbelegung(aktiv: boolean, anfrage: AnfrageDetail, leistungen: RechnerLeistung[], hinzufuegen: (l: RechnerLeistung, e: Eingabe) => void) {
  const erledigt = useRef(false);
  useEffect(() => {
    if (!aktiv || erledigt.current) return;
    erledigt.current = true;
    const angaben = anfrage.angaben.flatMap((g) => g.zeilen.map((z) => ({ schluessel: z.schluessel, menge: z.menge })));
    for (const v of vorbelegung(anfrage, angaben, leistungen)) {
      const leistung = leistungen.find((l) => l.id === v.leistungId);
      if (leistung) hinzufuegen(leistung, v.eingabe);
    }
  }, [aktiv, anfrage, leistungen, hinzufuegen]);
}

type Anzeige = { p: Posten; a: ReturnType<typeof anzeige> };

/** Summe aus dem, was die Karten gerade zeigen (nach dem Speichern sind das die Werte des Servers) */
function summeDaten(anzeigen: Anzeige[], anfahrtCent: number, zeilen: Zeile[]): SummeDaten {
  const summe = summeRechnen({ leistungenCent: anzeigen.map((x) => x.a.wirksamCent), anfahrtCent, zeilen });
  return {
    ...summe,
    posten: anzeigen.map(({ p, a }) => ({ name: p.leistung.name, cent: a.wirksamCent })),
    anfahrtCent,
    zusatz: zeilen.filter((z) => z.art !== "optional").map((z) => ({ name: z.bezeichnung, cent: malZehntel(z.mengeZehntel, z.preisCent) })),
    minuten: anzeigen.reduce((s, x) => s + x.a.ergebnis.minuten, 0),
  };
}

function RechnerKopf(props: { anfrage: AnfrageDetail; status: string; weiter?: ReactNode }) {
  const { anfrage } = props;
  return (
    <header className="page-head">
      <div className="kopf-titel">
        <Link to="/anfragen/$id" params={{ id: anfrage.id }} className="zurueck">
          ‹ Anfrage
        </Link>
        <div className="title-with-status">
          <h1>Angebot für {anfrage.name}</h1>
          <span className={props.status === "entwurf" ? "status" : "status status-ok"}>
            <span className="status-label">{STATUS[props.status] ?? props.status}</span>
          </span>
        </div>
        <p className="muted kopf-zeile">
          {anfrage.ort} · {leistungenKurz(anfrage.leistungen)}
        </p>
      </div>
      {props.weiter ? <div className="actions nur-desktop">{props.weiter}</div> : null}
    </header>
  );
}

/** Handy: zwei Reiter über dem Inhalt; am Desktop ausgeblendet (beide Spalten stehen nebeneinander) */
function Reiter(props: { reiter: "rechner" | "fotos"; fotoAnzahl: number; onReiter: (r: "rechner" | "fotos") => void }) {
  return (
    <div className="tabs rechner-reiter" role="group" aria-label="Ansicht">
      {(["rechner", "fotos"] as const).map((x) => (
        <button key={x} type="button" className={props.reiter === x ? "tab active" : "tab"} aria-pressed={props.reiter === x} onClick={() => props.onReiter(x)}>
          {x === "rechner" ? "Rechner" : `Fotos (${props.fotoAnzahl})`}
        </button>
      ))}
    </div>
  );
}

/**
 * Rechner eines Angebots. Desktop: links die Fotos und Angaben (fest beim Scrollen), rechts je Leistung eine Karte, darunter
 * Zusatzzeilen, Anfahrt und Summe. Handy: Reiter „Rechner“ und „Fotos“, die Summe klebt unten. Festgeschrieben: nur ansehen.
 */
export function Rechner({ anfrage, stand, regeln, weiter }: Props) {
  const nurLesen = stand.angebot.status !== "entwurf";
  const angebotId = stand.angebot.id;
  const [meldung, setMeldung] = useState<Meldung>(null);
  const [ansage, setAnsage] = useState("");
  const [reiter, setReiter] = useState<"rechner" | "fotos">("rechner");
  const [zeilen, setZeilen] = useState<Zeile[]>(stand.zeilen);
  const [entfernen, setEntfernen] = useState<Posten | null>(null);
  const onFehler = useCallback((text: string) => setMeldung({ ton: "danger", text }), []);
  const reihenfolge = useMemo(() => regeln.leistungen.map((l) => l.id), [regeln.leistungen]);
  const [start] = useState(() => startPosten(stand, regeln.leistungen, nurLesen));
  const r = useRechner({ angebotId, start, reihenfolge, onFehler, ansagen: setAnsage });
  const anf = useAnfahrt({
    angebotId,
    km: stand.angebot.km,
    schnappschuss: stand.angebot.anfahrtRegel,
    aktuell: regeln.anfahrt,
    geaendert: stand.anfahrtGeaendert,
    onFehler,
  });

  useVorbelegung(!nurLesen && stand.kalkulationen.length === 0 && unberuehrt(stand), anfrage, regeln.leistungen, r.hinzufuegen);

  const anzeigen = r.posten.map((p) => ({ p, a: anzeige({ ...p, regeln: p.leistung.regeln }) }));
  const gerechnet = summeDaten(anzeigen, anf.betrag?.betragCent ?? 0, zeilen);
  // Festgeschrieben: maßgeblich ist das Brutto aus Haben; weicht es ab, ohne die USt-Zeilen aus Betrieb und mit Warnung
  const fest = nurLesen ? massgeblicheSumme({ ...stand.angebot, betriebCent: stand.summeBruttoCent }) : null;
  const summe = fest?.warnung ? { ...gerechnet, gesamtCent: fest.cent, ust: [] } : gerechnet;
  const regelnGeaendert = !nurLesen && regelHinweisZeigen(r.posten, anf.regelGeaendert);
  const fehlend = regeln.leistungen.filter((l) => l.aktiv && !r.posten.some((p) => p.leistung.id === l.id));

  return (
    <>
      <RechnerKopf anfrage={anfrage} status={stand.angebot.status} weiter={weiter} />
      <MeldungBanner meldung={meldung} />
      {nurLesen ? (
        <div className="banner" role="status">
          Dieses Angebot ist festgeschrieben und lässt sich nicht mehr ändern.
        </div>
      ) : null}
      {fest?.warnung ? (
        <div className="banner banner-warn" role="status">
          {fest.warnung}
        </div>
      ) : null}
      {regelnGeaendert ? (
        <div className="banner banner-aktion" role="status">
          <span>Preise haben sich seit der Kalkulation geändert. Neu rechnen?</span>
          <button type="button" className="btn btn-sm" onClick={() => void Promise.all([r.neuRechnen(), anf.neuRechnen()])}>
            Mit aktuellen Preisen neu rechnen
          </button>
        </div>
      ) : null}
      <Reiter reiter={reiter} fotoAnzahl={anfrage.fotoAnzahl} onReiter={setReiter} />
      <div className="rechner" data-reiter={reiter}>
        <aside className="rechner-fotos" aria-label="Fotos und Angaben des Kunden">
          <FotoSpalte anfrage={anfrage} />
        </aside>
        <div className="rechner-haupt">
          {anzeigen.length === 0 ? (
            <section className="card">
              <h2>Leistungen</h2>
              <p className="muted">Noch keine Leistung im Angebot. Wähle unten eine aus.</p>
            </section>
          ) : null}
          {anzeigen.map(({ p }) =>
            nurLesen ? (
              <LeistungAnsicht key={p.leistung.id} posten={p} />
            ) : (
              <LeistungRechner
                key={p.leistung.id}
                posten={p}
                onEingabe={(e) => r.setEingabe(p.leistung.id, e)}
                onUeberschreiben={(cent, sofort) => r.setUeberschreiben(p.leistung.id, cent, sofort)}
                onEntfernen={() => setEntfernen(p)}
              />
            ),
          )}
          {!nurLesen && fehlend.length > 0 ? (
            <div className="rechner-hinzu">
              <Auswahl
                label="Leistung hinzufügen"
                value=""
                optionen={[["", "Leistung wählen …"], ...fehlend.map((l) => [l.id, l.name] as const)]}
                onChange={(id) => {
                  const l = fehlend.find((x) => x.id === id);
                  if (l) r.hinzufuegen(l);
                }}
              />
            </div>
          ) : null}
          <Zusatzzeilen angebotId={angebotId} zeilen={zeilen} nurLesen={nurLesen} onZeilen={setZeilen} onFehler={onFehler} />
          <AnfahrtKarte text={anf.text} betrag={anf.betrag} ungueltig={anf.km === "ungueltig"} status={anf.status} nurLesen={nurLesen} onText={anf.aendern} />
          <SummeKarte s={summe} />
        </div>
      </div>
      <SummenLeiste gesamtCent={summe.gesamtCent} weiter={weiter} />
      <p className="visually-hidden" aria-live="polite">
        {ansage}
      </p>
      <ConfirmDialog
        open={entfernen !== null}
        title={entfernen ? `${entfernen.leistung.name} aus dem Angebot entfernen?` : ""}
        confirmLabel="Entfernen"
        danger
        onConfirm={() => {
          if (entfernen) void r.entfernen(entfernen.leistung.id);
        }}
        onClose={() => setEntfernen(null)}
      >
        <p>Mengen, Zuschläge und ein von Hand gesetzter Preis dieser Leistung gehen verloren.</p>
      </ConfirmDialog>
    </>
  );
}
