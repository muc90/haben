import { Link, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useRef, useState } from "react";
import { massgeblicheSumme } from "../../lib/festschreiben.ts";
import { hatMenge, startOffen, vorbelegungHinweis, zielBereich } from "../../lib/rechner/ansicht.ts";
import type { RechnerLeistung } from "../../lib/vorbelegung.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import type { AnfahrtRegel } from "../../server/angebote/regeln.ts";
import type { AngebotStand } from "../../server/angebote/stand.ts";
import { angebotNeuRechnenFn } from "../../server/functions/angebote.ts";
import { Icon } from "../Icon.tsx";
import { MeldungBanner } from "../MeldungBanner.tsx";
import { rechnerAktionen } from "../rechner/aktionen.ts";
import { BausteinBlatt } from "../rechner/BausteinBlatt.tsx";
import { Bausteine } from "../rechner/Bausteine.tsx";
import { FotoSpalte } from "../rechner/FotoSpalte.tsx";
import { type Ablegen, useAnfahrtAmStand, useHinweisWeg, useUebernahme, useZiehbar, useZiehen } from "../rechner/use-seite.ts";
import { type RechnerStand, useRechnerStand } from "../rechner/use-rechner-stand.ts";
import { useZuschlaege } from "../rechner/use-zuschlaege.ts";
import { Zuschlagleiste } from "../rechner/Zuschlagleiste.tsx";
import { Blatt } from "./Blatt.tsx";
import { PositionRechner } from "./PositionRechner.tsx";
import { SpeicherHinweis } from "./SpeicherHinweis.tsx";
import { bausteinBedienung, useBausteinBlatt } from "./use-bausteine.ts";
import { type EintragBedienung, useEintraege } from "./use-eintraege.ts";

const STATUS: Record<string, string | undefined> = { entwurf: "Entwurf", festgeschrieben: "Festgeschrieben", ersetzt: "Ersetzt" };

type Ziel = "/anfragen/$id/angebot/kunde" | "/anfragen/$id/angebot/haben";

/**
 * Link, der vorher alles speichert, was noch ansteht (getippte Mengen, laufende Aktionen, Anfahrt); scheitert dabei etwas, bleibt
 * die Seite mit der Meldung stehen. Kein Vorladen, damit die nächste Seite nicht einen Stand vor dem Speichern zeigt. Mit Strg oder
 * mittlerer Taste wie ein normaler Link.
 */
function GehenNachSpeichern(props: { to: Ziel; anfrageId: string; fertig: () => Promise<boolean>; klasse: string; children: ReactNode }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  return (
    <Link
      to={props.to}
      params={{ id: props.anfrageId }}
      preload={false}
      className={props.klasse}
      aria-disabled={busy || undefined}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        void props
          .fertig()
          .then((ok) => (ok ? navigate({ to: props.to, params: { id: props.anfrageId } }) : undefined))
          .finally(() => setBusy(false));
      }}
    >
      {props.children}
    </Link>
  );
}

/** „Bearbeiten“ oder „Vorschau“: blendet alles aus, was nur zum Bearbeiten da ist (der Streifen „Zuschläge“ bleibt) */
function AnsichtWahl(props: { pdf: boolean; onPdf: (pdf: boolean) => void }) {
  return (
    <div className="ab-segment" role="group" aria-label="Ansicht">
      <button type="button" aria-pressed={!props.pdf} onClick={() => props.onPdf(false)}>
        Bearbeiten
      </button>
      <button type="button" aria-pressed={props.pdf} onClick={() => props.onPdf(true)}>
        Vorschau
      </button>
    </div>
  );
}

/** Seitenkopf: „‹ Anfrage“, Titel, Status, gespeichert; rechts „Bearbeiten“/„Vorschau“, „Echtes PDF aus Haben“ und „Weiter zu Kunde und Angebot“ */
function Kopf(props: {
  r: RechnerStand;
  anfrage: AnfrageDetail;
  nurLesen: boolean;
  pdf: boolean;
  onPdf: (pdf: boolean) => void;
  fertig: () => Promise<boolean>;
}) {
  const { r, anfrage } = props;
  const status = r.stand.angebot.status;
  const weiter = hatMenge(r.stand.positionen, r.mengen);
  return (
    <header className="page-head ab-kopf">
      <div className="kopf-titel">
        <Link to="/anfragen/$id" params={{ id: anfrage.id }} className="zurueck">
          ‹ Anfrage
        </Link>
        <div className="title-with-status">
          <h1>Angebot für {anfrage.name}</h1>
          <span className={status === "entwurf" ? "status" : "status status-ok"}>
            <span className="status-label">{STATUS[status] ?? status}</span>
          </span>
          <SpeicherHinweis status={r.status} />
        </div>
      </div>
      <div className="ab-kopf-knoepfe">
        {props.nurLesen ? null : <AnsichtWahl pdf={props.pdf} onPdf={props.onPdf} />}
        <GehenNachSpeichern to="/anfragen/$id/angebot/haben" anfrageId={anfrage.id} fertig={props.fertig} klasse="btn">
          Echtes PDF aus Haben
        </GehenNachSpeichern>
        {weiter ? (
          <GehenNachSpeichern to="/anfragen/$id/angebot/kunde" anfrageId={anfrage.id} fertig={props.fertig} klasse="btn btn-primary">
            Weiter zu Kunde und Angebot
          </GehenNachSpeichern>
        ) : (
          <span className="muted ab-klein">Noch keine Position mit Menge.</span>
        )}
      </div>
    </header>
  );
}

/** Hinweise über dem Blatt: Übernahme eines alten Entwurfs, nur lesen, Abweichung zu Haben, geänderte Preise, Bereinigung */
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

/** Reiter „Angebot“ und „Fotos“ (nur am Handy sichtbar) */
function Reiter(props: { reiter: "blatt" | "fotos"; onReiter: (r: "blatt" | "fotos") => void }) {
  return (
    <div className="ab-reiter" role="tablist" aria-label="Angebot oder Fotos">
      {(["blatt", "fotos"] as const).map((x) => (
        <button key={x} type="button" role="tab" aria-selected={props.reiter === x} onClick={() => props.onReiter(x)}>
          {x === "blatt" ? "Angebot" : "Fotos"}
        </button>
      ))}
    </div>
  );
}

/**
 * Seitenkopf, Meldungen und Hinweise über dem Raster; „Mit aktuellen Preisen neu rechnen“ rechnet auch die Anfahrt neu. „Position
 * entfernt · Rückgängig“ bleibt oben stehen, auch wenn die Seite rollt, bis die nächste Entfernung ihn ersetzt oder er geschlossen wird;
 * in der Vorschau steht er nicht da.
 */
function Oben(props: {
  r: RechnerStand;
  ez: EintragBedienung;
  anf: ReturnType<typeof useAnfahrtAmStand>;
  anfrage: AnfrageDetail;
  nurLesen: boolean;
  pdf: boolean;
  onPdf: (pdf: boolean) => void;
  fertig: () => Promise<boolean>;
}) {
  const { r, anf, nurLesen } = props;
  const { stand } = r;
  const uebernahme = useUebernahme(r, props.anfrage.id);
  const fest = nurLesen ? massgeblicheSumme({ ...stand.angebot, betriebCent: stand.summeBruttoCent }) : null;
  const regelnGeaendert = !nurLesen && (stand.kalkulationen.some((k) => k.regelnGeaendert) || anf.regelGeaendert);
  return (
    <>
      <Kopf r={r} anfrage={props.anfrage} nurLesen={nurLesen} pdf={props.pdf} onPdf={props.onPdf} fertig={props.fertig} />
      {r.meldungen.map((m) => (
        <MeldungBanner key={m.quelle} meldung={m.meldung} />
      ))}
      {props.ez.entfernt && !props.pdf ? (
        <MeldungBanner
          meldung={{ ton: "ok", text: "Position entfernt" }}
          aktion={{ text: "Rückgängig", onClick: () => void props.ez.rueckgaengig(), k: "rueckgaengig" }}
          onSchliessen={props.ez.schliessen}
          rollen={false}
          klasse="ab-rueck"
        />
      ) : null}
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
    </>
  );
}

/**
 * Die offene Position (nur eine); beim Öffnen wird ihr erster Bereich (oder `bereichId`) Ziel der Bausteine, „Fertig“ gibt den Fokus an
 * ihren Titel zurück. Zu Beginn offen: `start` (die erste angefragte Leistung ohne Menge, solange es keine Position mit Menge gibt).
 */
function useOffen(stand: AngebotStand, bearbeiten: boolean, setZiel: (id: string) => void, start: string | null) {
  const [offenId, setOffenId] = useState<string | null>(start);
  return {
    offen: bearbeiten ? (stand.kalkulationen.find((k) => k.id === offenId) ?? null) : null,
    /** `bereichId` von der Aufruferin, wenn `stand` hier noch alt ist (gleich nach dem Anlegen der Leistung) */
    oeffnen(kalkulationId: string, bereichId?: string) {
      const k = stand.kalkulationen.find((x) => x.id === kalkulationId);
      setOffenId(kalkulationId);
      const erster = bereichId ?? [...stand.bereiche].sort((a, b) => a.reihenfolge - b.reihenfolge).find((b) => b.leistung === k?.leistungSchluessel)?.id;
      if (erster) setZiel(erster);
    },
    schliessen() {
      setOffenId(null);
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-k="pos-${offenId}"]`)?.focus());
    },
    /** Ihre Leistung wurde entfernt: zu, ohne Fokus (der geht an „Rückgängig“) */
    zuWenn: (kalkulationId: string) => setOffenId((alt) => (alt === kalkulationId ? null : alt)),
  };
}

/**
 * Streifen „Zuschläge · nur intern“ zwischen Blatt und Bausteinen; bleibt auch in der Vorschau. Er zeigt nur die Zuschläge der Leistung
 * des Ziel-Bereichs (ohne Ziel: der offenen Position). Antippen nimmt denselben Weg wie Ablegen auf dem Kopf des Ziel-Bereichs.
 */
function Streifen(props: {
  zus: ReturnType<typeof useZuschlaege>;
  ziehbar: boolean;
  ziel: { id: string; name: string; leistung: string } | null;
  /** Leistung der offenen Position, wenn es kein Ziel gibt */
  offenLeistung: string | null;
}) {
  const { zus, ziel } = props;
  return (
    <aside className="ab-streifen" aria-label="Zuschläge, nur intern">
      <Zuschlagleiste
        marken={zus.streifen(ziel?.leistung ?? props.offenLeistung)}
        ziehbar={props.ziehbar}
        zielName={ziel?.name ?? null}
        onAntippen={(m) => ziel && zus.abgelegt(m.schluessel, ziel.id, null)}
        onZiehStart={zus.zh.ziehStart}
        onZiehEnde={zus.zh.ziehEnde}
      />
    </aside>
  );
}

type Props = { anfrage: AnfrageDetail; stand: AngebotStand; regeln: { leistungen: RechnerLeistung[]; anfahrt: AnfahrtRegel } };

/**
 * Angebot als Blatt (Plan Angebotsblatt, Task 6). Desktop: Fotos links, das Blatt in der Mitte, der Streifen „Zuschläge“ und die
 * Bausteine rechts; die Seite rollt, die Spalten bleiben stehen. Wie breit was ist, entscheidet die Breite der Seite (ohne
 * Navigation, angebot-blatt.css): ist sie zu schmal, liegen geöffnete Fotos über dem Blattrand, noch schmaler steht der Streifen
 * über den Bausteinen. Handy: Reiter „Angebot“/„Fotos“, Bausteine als Blatt von unten. Ein Klick in eine Leistung öffnet ihren Rechner. Jede
 * Bedienung speichert sofort (`useRechnerStand`), danach gilt der Stand des Servers. Festgeschrieben: nur lesen.
 */
export function AngebotSeite({ anfrage, stand: start, regeln }: Props) {
  const r = useRechnerStand({ anfrageId: anfrage.id, start, regeln: regeln.leistungen });
  const { stand } = r;
  const nurLesen = stand.angebot.status !== "entwurf";
  const [pdf, setPdf] = useState(false);
  const bearbeiten = !nurLesen && !pdf;
  const ziehbar = useZiehbar() && !nurLesen;
  const [anfang] = useState(() => startOffen(start));
  const [gewaehlt, setZiel] = useState<string | null>(anfang?.bereichId ?? null);
  const { offen, oeffnen, schliessen, zuWenn } = useOffen(stand, bearbeiten, setZiel, anfang?.kalkulationId ?? null);
  const ez = useEintraege(r, zuWenn);
  // null: die Breite entscheidet (CSS, Container-Grenze in angebot-blatt.css), bis der Inhaber auf- oder zuklappt
  const [fotosZu, setFotosZu] = useState<boolean | null>(null);
  const [reiter, setReiter] = useState<"blatt" | "fotos">("blatt");
  const [hinweisWeg, hinweisWegklicken] = useHinweisWeg(stand.angebot.id);
  const anf = useAnfahrtAmStand(r, regeln.anfahrt);
  const blatt = useBausteinBlatt(r, setZiel);

  const bereiche = [...stand.bereiche].sort((a, b) => a.reihenfolge - b.reihenfolge);
  const zielId = zielBereich(bereiche, gewaehlt);
  const ziel = bereiche.find((b) => b.id === zielId) ?? null;
  const a = rechnerAktionen(r, setZiel);
  // Die Zuschläge brauchen `markeStart` aus dem Ziehen; darum bekommt das Ziehen seine Ziele beim Ablegen über die Ref
  const ablegen = useRef<Ablegen>({ zuschlag: () => {}, baustein: () => {} });
  const { z, ziehStart, markeStart, ende, markiert, setMarkiert } = useZiehen(
    a,
    ziehbar,
    ablegen.current,
    (id) => stand.bereiche.find((b) => b.id === id)?.leistung,
  );
  const zus = useZuschlaege(r, a, regeln.leistungen, { markeStart, ende });
  const hinweis = vorbelegungHinweis(stand.angebot, stand.bereiche, stand.positionen, hinweisWeg);
  const { onAbgelegt, ...bs } = bausteinBedienung(r, a, { zielId, setZiel, oeffnen, freiePosition: () => void ez.freiePosition(null) });
  ablegen.current.zuschlag = zus.abgelegt;
  ablegen.current.baustein = onAbgelegt;
  const fertig = async () => (await Promise.all([r.fertig(), anf.fertig()])).every(Boolean);

  const klassen = ["ab-raster", fotosZu === true ? "fotos-zu" : "", nurLesen ? "nur-lesen" : ""].filter(Boolean).join(" ");
  return (
    <div className={bearbeiten ? "ab-seite" : "ab-seite nur-pdf"}>
      <Oben r={r} ez={ez} anf={anf} anfrage={anfrage} nurLesen={nurLesen} pdf={pdf} onPdf={setPdf} fertig={fertig} />
      <Reiter reiter={reiter} onReiter={setReiter} />
      <div className={klassen} data-reiter={reiter} onDragOver={() => markiert && setMarkiert(null)}>
        <FotoSpalte anfrage={anfrage} zu={fotosZu} onZu={setFotosZu} />
        <div className="ab-mitte">
          <Blatt
            r={r}
            anf={anf}
            anfrageId={anfrage.id}
            angefragt={anfrage.leistungen}
            bearbeiten={bearbeiten}
            offenId={offen?.id ?? null}
            onOeffnen={oeffnen}
            ez={ez}
            kinder={
              offen ? (
                <PositionRechner
                  r={r}
                  a={a}
                  kalkulation={offen}
                  ziel={zielId}
                  onZiel={setZiel}
                  onFertig={schliessen}
                  z={z}
                  zh={zus.zh}
                  hinweis={hinweis}
                  onHinweisWeg={hinweisWegklicken}
                />
              ) : null
            }
          />
        </div>
        {nurLesen ? null : (
          <div className="ab-rechts">
            <Streifen zus={zus} ziehbar={ziehbar} ziel={ziel} offenLeistung={offen?.leistungSchluessel ?? null} />
            <Bausteine {...bs} zielName={ziel?.name ?? null} ziehbar={ziehbar} onZiehStart={ziehStart} onZiehEnde={ende} />
          </div>
        )}
      </div>
      {nurLesen ? null : (
        <div className="ab-handy-leiste">
          <button type="button" className="btn" data-k="blatt-auf" onClick={() => blatt.auf()}>
            <Icon name="plus" size={16} /> Hinzufügen
          </button>
        </div>
      )}
      <BausteinBlatt offen={blatt.offen && !nurLesen} bereiche={bereiche} zielId={zielId} onZiel={setZiel} ansage={blatt.ansage} onZu={blatt.zu} {...bs} />
      <p className="visually-hidden" aria-live="polite">
        {r.ansage}
      </p>
    </div>
  );
}
