// Portiert aus apps/web/src/components/CommandPalette.tsx und PaletteListbox.tsx (Haben), vereinfacht: Anfragen, Seiten und Aktionen,
// ohne „Zuletzt angesehen“, Befehle und Beträge. Aussehen nach tectovia/docs/entwuerfe/phase-6-eingang.html (#schnell).
import { type KeyboardEvent as ReactKeyboardEvent, type RefObject, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FELD } from "../lib/navigation-zustand.ts";
import { type SuchAbschnitt, type SuchEintrag, abschnitteBauen, oeffnetSchnellsuche, schliesstSchnellsuche, statusText } from "../lib/schnellsuche.ts";
import type { SuchTreffer } from "../server/anfragen/suche.ts";
import { isDialogOpen } from "./ConfirmDialog.tsx";
import { Icon } from "./Icon.tsx";
import { Kuerzel } from "./Kuerzel.tsx";
import { Status } from "./StatusAnzeige.tsx";
import type { VerweisKomponente } from "./verweis.tsx";

/** Holt die Anfragen zur Suche vom Server; ein neuer Aufruf bricht den alten über `signal` ab */
export type SuchFunktion = (suche: string, signal: AbortSignal) => Promise<SuchTreffer[]>;

/** Pause nach dem letzten Tastendruck, bevor die Suche den Server fragt */
const PAUSE_MS = 150;
/** Bis hier füllt die Schnellsuche den Bildschirm (schnellsuche.css) */
const HANDY_MEDIA = "(max-width: 640px)";

/** Strg/⌘+K und `/` öffnen die Suche auf jeder Seite des Innenteils (an `window`, vor den Feldern der Seite) */
export function useSchnellsucheKuerzel(offen: boolean, oeffnen: () => void): void {
  const offenRef = useRef(offen);
  offenRef.current = offen;
  const oeffnenRef = useRef(oeffnen);
  oeffnenRef.current = oeffnen;
  useEffect(() => {
    function taste(event: KeyboardEvent) {
      if (offenRef.current || event.isComposing) return;
      const imFeld = event.target instanceof Element && event.target.closest(FELD) !== null;
      if (!oeffnetSchnellsuche(event, imFeld, isDialogOpen())) return;
      event.preventDefault();
      oeffnenRef.current();
    }
    window.addEventListener("keydown", taste, { capture: true });
    return () => window.removeEventListener("keydown", taste, { capture: true });
  }, []);
}

/** Fragt den Server erst nach einer Pause; eine neue Eingabe bricht die laufende Anfrage ab, ihre Antwort zählt nicht mehr */
function useAnfragenSuche(suchen: SuchFunktion | undefined, text: string) {
  const [antwort, setAntwort] = useState<{ text: string; treffer: SuchTreffer[]; fehler: boolean } | null>(null);
  useEffect(() => {
    if (!suchen) return;
    const abbruch = new AbortController();
    const fertig = (treffer: SuchTreffer[], fehler = false) => {
      if (!abbruch.signal.aborted) setAntwort({ text, treffer, fehler });
    };
    // Beim Öffnen ohne Pause, damit „Zuletzt“ gleich dasteht
    const timer = window.setTimeout(
      () =>
        void suchen(text, abbruch.signal).then(
          (t) => fertig(t),
          () => fertig([], true),
        ),
      text ? PAUSE_MS : 0,
    );
    return () => {
      window.clearTimeout(timer);
      abbruch.abort();
    };
  }, [suchen, text]);
  const aktuell = antwort?.text === text;
  return { treffer: aktuell ? antwort.treffer : [], laedt: !!suchen && !aktuell, fehler: aktuell && antwort.fehler };
}

/** Pfeiltasten, Pos1/Ende und Enter im Feld; der Fokus bleibt im Feld, die aktive Zeile zeigt aria-activedescendant */
function tasteImFeld(event: ReactKeyboardEvent<HTMLInputElement>, aktiv: number, anzahl: number, setzen: (i: number) => void, waehlen: () => void) {
  if (event.nativeEvent.isComposing || anzahl === 0) return;
  const ziel = { ArrowDown: (aktiv + 1) % anzahl, ArrowUp: (aktiv - 1 + anzahl) % anzahl, Home: 0, End: anzahl - 1 }[event.key];
  if (ziel !== undefined) {
    event.preventDefault();
    setzen(ziel);
  } else if (event.key === "Enter" && aktiv >= 0) {
    event.preventDefault();
    waehlen();
  }
}

export interface SchnellsucheProps {
  onSchliessen: () => void;
  navigiere: (to: string) => void;
  suchen?: SuchFunktion;
  Verweis: VerweisKomponente;
  jetzt?: Date;
}

/** Merkt den Fokus von vorher, öffnet modal und fokussiert das Feld; meldet, ob die Suche den Bildschirm füllt (Handy) */
function useOeffnen(dialog: RefObject<HTMLDialogElement | null>, feld: RefObject<HTMLInputElement | null>, ausloeser: RefObject<HTMLElement | null>) {
  const [handy, setHandy] = useState(false);
  useLayoutEffect(() => {
    if (document.activeElement instanceof HTMLElement) ausloeser.current = document.activeElement;
    setHandy(window.matchMedia(HANDY_MEDIA).matches);
    dialog.current?.showModal();
    feld.current?.focus();
  }, [dialog, feld, ausloeser]);
  return handy;
}

/** Der Dialog steht nur im Dokument, solange er offen ist; so beginnt jede Suche leer */
export function Schnellsuche(props: SchnellsucheProps) {
  const baseId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const feld = useRef<HTMLInputElement>(null);
  const ausloeser = useRef<HTMLElement | null>(null);
  const zeilen = useRef(new Map<number, HTMLDivElement>());
  const maus = useRef(false);
  const [suche, setSuche] = useState("");
  const [aktiv, setAktiv] = useState(0);
  const text = suche.trim();
  const { treffer, laedt, fehler } = useAnfragenSuche(props.suchen, text);
  const [jetzt] = useState(() => props.jetzt ?? new Date());
  const abschnitte = useMemo(() => abschnitteBauen(treffer, text, jetzt), [treffer, text, jetzt]);
  const eintraege = abschnitte.flatMap((a) => a.eintraege);
  const sicher = eintraege.length === 0 ? -1 : Math.min(aktiv, eintraege.length - 1);

  const handy = useOeffnen(dialog, feld, ausloeser);
  useEffect(() => {
    if (sicher >= 0 && !maus.current) zeilen.current.get(sicher)?.scrollIntoView({ block: "nearest" });
  }, [sicher]);

  /** Mit `zurueck` (Esc, Abbrechen, Klick daneben) geht der Fokus dorthin, wo er vor dem Öffnen war; beim Öffnen eines Ziels nicht */
  function schliessen(zurueck: boolean) {
    if (dialog.current?.open) dialog.current.close();
    props.onSchliessen();
    if (zurueck && ausloeser.current?.isConnected) ausloeser.current.focus();
  }
  function waehlen(eintrag: SuchEintrag | undefined) {
    if (!eintrag) return;
    schliessen(false);
    props.navigiere(eintrag.to);
  }

  const listeId = `${baseId}-liste`;
  return (
    <dialog
      ref={dialog}
      className="ss-dialog"
      aria-label="Schnellsuche"
      onCancel={(event) => {
        event.preventDefault();
        schliessen(true);
      }}
      onClick={(event) => {
        if (event.target === dialog.current) schliessen(true);
      }}
    >
      <SuchKopf
        feld={feld}
        listeId={listeId}
        aktivId={sicher >= 0 ? `${baseId}-z${sicher}` : undefined}
        platzhalter={handy ? "Suchen" : "Suchen: Anfragen, Seiten, Aktionen"}
        wert={suche}
        onWert={(wert) => {
          maus.current = false;
          setSuche(wert);
          setAktiv(0);
        }}
        onTaste={(event) => {
          maus.current = false;
          if (schliesstSchnellsuche(event)) {
            event.preventDefault();
            schliessen(true);
            return;
          }
          tasteImFeld(event, sicher, eintraege.length, setAktiv, () => waehlen(eintraege[sicher]));
        }}
        onAbbrechen={() => schliessen(true)}
      />
      <div className="visually-hidden" role="status" aria-live="polite">
        {fehler ? "Suche gerade nicht möglich." : statusText(laedt, eintraege.length)}
      </div>
      <TrefferListe
        baseId={baseId}
        listeId={listeId}
        abschnitte={abschnitte}
        suche={text}
        laedt={laedt}
        fehler={fehler}
        aktiv={sicher}
        zeilen={zeilen}
        Verweis={props.Verweis}
        onMaus={(i) => {
          maus.current = true;
          setAktiv(i);
        }}
        onWahl={waehlen}
        onAlle={() => schliessen(false)}
      />
      {FUSS}
    </dialog>
  );
}

/** Feld mit Lupe als Combobox; der Fokus bleibt hier, die aktive Zeile zeigt aria-activedescendant. „Abbrechen“ nur am Handy */
function SuchKopf(props: {
  feld: RefObject<HTMLInputElement | null>;
  listeId: string;
  aktivId: string | undefined;
  platzhalter: string;
  wert: string;
  onWert: (wert: string) => void;
  onTaste: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  onAbbrechen: () => void;
}) {
  return (
    <div className="ss-kopf">
      <label className="suche">
        <Icon name="search" size={16} />
        <span className="visually-hidden">Suchen</span>
        <input
          ref={props.feld}
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded="true"
          aria-controls={props.listeId}
          aria-activedescendant={props.aktivId}
          maxLength={100}
          autoComplete="off"
          spellCheck={false}
          placeholder={props.platzhalter}
          value={props.wert}
          onChange={(event) => props.onWert(event.target.value)}
          onKeyDown={props.onTaste}
        />
      </label>
      <button type="button" className="btn btn-ghost ss-abbrechen" onClick={props.onAbbrechen}>
        Abbrechen
      </button>
    </div>
  );
}

/** Die Tasten am Desktop; am Handy entfällt der Fuß */
const FUSS = (
  <div className="ss-fuss" aria-hidden="true">
    <span>
      <Kuerzel tasten={["↑", "↓"]} /> wählen
    </span>
    <span>
      <Kuerzel tasten={["Enter"]} /> öffnen
    </span>
    <span>
      <Kuerzel tasten={["Esc"]} /> schließen
    </span>
  </div>
);

/**
 * Die Liste nach PaletteListbox (Haben): Die Überschriften mit „Alle anzeigen“ stehen außerhalb der Listbox, die ihre Gruppen über
 * aria-owns führt; so enthält die Listbox nur Gruppen und Zeilen.
 */
function TrefferListe(props: {
  baseId: string;
  listeId: string;
  abschnitte: SuchAbschnitt[];
  suche: string;
  laedt: boolean;
  /** Der Server hat nicht geantwortet: Ein „Nichts gefunden“ wäre dann falsch */
  fehler: boolean;
  aktiv: number;
  zeilen: RefObject<Map<number, HTMLDivElement>>;
  Verweis: VerweisKomponente;
  onMaus: (index: number) => void;
  onWahl: (eintrag: SuchEintrag) => void;
  onAlle: () => void;
}) {
  const { baseId, abschnitte, Verweis } = props;
  let laufend = 0;
  return (
    <div className="ss-treffer">
      {props.fehler ? <p className="ss-leer">Suche gerade nicht möglich.</p> : null}
      {abschnitte.length === 0 && !props.fehler ? <p className="ss-leer">{props.laedt ? "Suche läuft …" : `Nichts gefunden für „${props.suche}“.`}</p> : null}
      <div
        id={props.listeId}
        role="listbox"
        aria-label="Treffer"
        aria-owns={abschnitte.map((a) => `${baseId}-g-${a.id}`).join(" ") || undefined}
        hidden={abschnitte.length === 0}
      />
      {abschnitte.map((abschnitt) => {
        const gruppeId = `${baseId}-g-${abschnitt.id}`;
        return (
          <div key={abschnitt.id}>
            <div className="ss-gruppe">
              <span id={`${gruppeId}-titel`}>{abschnitt.titel}</span>
              {abschnitt.alle ? (
                <Verweis
                  to={abschnitt.alle}
                  aria-label={`Alle anzeigen: ${abschnitt.titel}`}
                  onClick={(event) => {
                    if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) props.onAlle();
                  }}
                >
                  Alle anzeigen
                </Verweis>
              ) : null}
            </div>
            <div id={gruppeId} role="group" aria-labelledby={`${gruppeId}-titel`}>
              {abschnitt.eintraege.map((eintrag) => {
                const index = laufend++;
                return (
                  <div
                    key={eintrag.id}
                    id={`${baseId}-z${index}`}
                    ref={(node) => {
                      if (node) props.zeilen.current.set(index, node);
                      else props.zeilen.current.delete(index);
                    }}
                    role="option"
                    tabIndex={-1}
                    aria-selected={index === props.aktiv}
                    className="ss-zeile"
                    onMouseMove={() => index !== props.aktiv && props.onMaus(index)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => props.onWahl(eintrag)}
                  >
                    <span className="ss-kachel" aria-hidden="true">
                      <Icon name={eintrag.icon} size={16} />
                    </span>
                    <span className="ss-text">
                      <span className="ss-titel">{hervorheben(eintrag.titel, props.suche)}</span>
                      <span className="ss-kontext">{hervorheben(eintrag.kontext, props.suche)}</span>
                    </span>
                    {eintrag.status ? <Status status={eintrag.status.status} detail={eintrag.status.detail} /> : <span />}
                    <span className="ss-pfeil" aria-hidden="true">
                      <Icon name="chevron-right" size={16} />
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Der gesuchte Text im Titel und im Kontext fett (highlightMatch in Haben) */
function hervorheben(text: string, suche: string) {
  const start = suche ? text.toLowerCase().indexOf(suche.toLowerCase()) : -1;
  if (start < 0) return text;
  const ende = start + suche.length;
  return (
    <>
      {text.slice(0, start)}
      <strong>{text.slice(start, ende)}</strong>
      {text.slice(ende)}
    </>
  );
}
