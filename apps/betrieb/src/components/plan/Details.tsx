// Details im Drawer (Base UI, @base-ui/react/drawer): am Desktop von rechts, 420 px; am Handy ein Blatt von unten.
// Kopf: Kunde, Art, Ort. Rumpf: Fakten (Adresse, Leistung, Termin, Wunsch), geschätzte Zeit mit Rechenweg und Fahrt davor,
// darunter die einfachen Aktionen (DetailAktionen).
import { Drawer } from "@base-ui/react/drawer";
import { useRef, useSyncExternalStore } from "react";
import { caZeit, rund5, uhrzeit } from "../../lib/plan/datum.ts";
import type { Meldung } from "../../lib/use-aktion.ts";
import { tagKurz, tagLang } from "../../lib/plan/woche.ts";
import type { EintragAnzeige, PlanStand } from "../../server/plan/stand.ts";
import { Icon } from "../Icon.tsx";
import { MeldungBanner } from "../MeldungBanner.tsx";
import { type Ausfuehren, DetailAktionen } from "./DetailAktionen.tsx";
import { karteMit, sichtbar } from "./fokus.ts";
import { dauerRund, dauerText, eintragName, fahrtDavor, type Gewaehlt, zeitVon } from "./plan-daten.ts";

const BLATT = "(max-width: 899px)";
const abonniere = (f: () => void) => {
  const mq = window.matchMedia(BLATT);
  mq.addEventListener("change", f);
  return () => mq.removeEventListener("change", f);
};
const istBlatt = () => window.matchMedia(BLATT).matches;
/** Unter 900 px ist ein Drawer ein Blatt von unten (Wischen nach unten schließt) */
export const useBlatt = () => useSyncExternalStore(abonniere, istBlatt, () => false);

type Zeile = [string, string];

/** Der Öffner, wenn er noch da und sichtbar ist; sonst am Handy „Noch einzuplanen“ (von dort kam der Auftrag) */
function oeffnerFokus(el: Element | null): HTMLElement | null {
  if (el instanceof HTMLElement && el.isConnected && el.getClientRects().length && el !== document.body) return el;
  return sichtbar(".h-offen");
}

/** Kopf: Titel mit Art, darunter der Ort */
function kopf(g: Gewaehlt): { titel: string; art: string | null; ort: string } {
  if (g.art === "auftrag") return { titel: g.a.kunde, art: null, ort: g.a.ortText };
  if (g.art === "kandidat") return { titel: g.k.kunde, art: "Besichtigung", ort: g.k.ortText };
  if (g.art === "mittag") return { titel: "Mittagspause", art: null, ort: tagLang(g.datum) };
  const e = g.e;
  if (e.art === "blockiert") return { titel: eintragName(e), art: "Blockiert", ort: "privat" };
  return { titel: e.kunde ?? eintragName(e), art: e.art === "besichtigung" ? "Besichtigung" : null, ort: e.ortText ?? "" };
}

/** Fakten und Rechenweg „Geschätzte Zeit“ */
function inhalt(g: Gewaehlt, stand: PlanStand): Inhalt {
  const abbau = stand.planung.abbauMinuten;
  if (g.art === "auftrag") {
    const a = g.a;
    const aufbau = a.teil ? 0 : Math.min(a.aufbauMinuten, a.restMinuten);
    const fakten: Zeile[] = [
      ["Adresse", a.ortText],
      ["Leistung", a.leistungen.join(", ") || "–"],
      ["Termin", "noch nicht eingeplant"],
    ];
    if (a.teil) fakten.push(["Teil", a.teil]);
    if (a.wunschzeitraum) fakten.push(["Wunsch", a.wunschzeitraum]);
    if (a.sofortBeginnen) fakten.push(["Beginn", "Sofort beginnen"]);
    else if (a.fruehestens) fakten.push(["Beginn", `ab ${tagKurz(a.fruehestens)}`]);
    const rechnung: Zeile[] = [
      ...(aufbau ? [["Aufbau", dauerText(aufbau)] as Zeile] : []),
      ["Putzen", dauerText(a.restMinuten - aufbau)],
      ["Abbau und Geräte reinigen", dauerText(abbau)],
      ["Zusammen (ohne Fahrt)", dauerRund(a.restMinuten + abbau)],
    ];
    return { fakten, rechnung, hinweis: a.ausgefallenAm ? `Ausgefallen am ${tagKurz(a.ausgefallenAm)} – Kunde bekommt neue Terminvorschläge.` : null };
  }
  if (g.art === "kandidat") {
    const fakten: Zeile[] = [
      ["Adresse", g.k.ortText],
      ["Termin", "noch nicht eingeplant"],
    ];
    if (g.k.wunschzeitraum) fakten.push(["Wunsch", g.k.wunschzeitraum]);
    return { fakten, rechnung: [["Besichtigung", dauerText(stand.planung.besichtigungMinuten)]], hinweis: null };
  }
  if (g.art === "mittag") {
    const s = g.segment;
    const wann = `${tagKurz(g.datum)}, ${uhrzeit(rund5(s.start))}–${uhrzeit(rund5(s.ende))}`;
    return {
      fakten: [
        ["Wann", wann],
        ["Dauer", dauerText(s.ende - s.start)],
      ],
      rechnung: [],
      hinweis: g.e ? null : "Aus den Einstellungen; eine Änderung gilt nur für diesen Tag.",
    };
  }
  return eintragInhalt(g.e, stand);
}

type Inhalt = { fakten: Zeile[]; rechnung: Zeile[]; hinweis: string | null };

/** Einsatz, Besichtigung oder Blockiert auf der Tafel: Termin, Rechenweg und Fahrt davor */
function eintragInhalt(e: EintragAnzeige, stand: PlanStand): Inhalt {
  const tag = stand.tage.find((t) => t.datum === e.datum);
  const zeit = zeitVon(tag, e.id);
  const wann = `${tagLang(e.datum)}${e.ganzerTag ? ", über den ganzen Tag" : e.block ? `, ${e.block === "vormittag" ? "vormittags" : "nachmittags"}` : ""}${zeit ? ` · ${caZeit(zeit.start, zeit.ende)}` : ""}`;
  if (e.art === "blockiert")
    return {
      fakten: [
        ["Wann", wann],
        ["Dauer", dauerText(e.dauerMinuten)],
      ],
      rechnung: [],
      hinweis: "Privat. Kunden sehen nur, dass die Zeit belegt ist.",
    };
  const fakten: Zeile[] = [
    ["Adresse", e.ortText ?? "–"],
    ["Leistung", e.leistungen.join(", ") || "–"],
    ["Termin", wann],
  ];
  if (e.teil) fakten.push(["Teil", e.teil]);
  if (e.dauerVonHand) fakten.push(["Dauer", "von dir geändert"]);
  const f = fahrtDavor(tag, e.id)?.fahrt;
  const von = f
    ? f.vonId === "start"
      ? (stand.startortName ?? "Startort")
      : eintragName(stand.eintraege.find((x) => x.id === f.vonId) ?? { art: "einsatz", kunde: null, titel: null, ortText: null })
    : "";
  const fahrtMin = f ? Math.round(f.sekunden / 60) : 0;
  const a = e.aufteilung;
  const rechnung: Zeile[] = [
    ...(a
      ? ([
          ...(a.aufbau ? [["Aufbau", dauerText(a.aufbau)]] : []),
          ["Putzen", dauerText(a.putzen)],
          ["Abbau und Geräte reinigen", dauerText(a.abbau)],
        ] as Zeile[])
      : [["Besichtigung", dauerText(e.dauerMinuten)] as Zeile]),
    f
      ? [
          `Fahrt hierher ab ${von} (${Math.max(1, Math.round(f.meter / 1000))} km${f.geschaetzt ? ", geschätzt" : ""})`,
          `${f.geschaetzt ? "ca. " : ""}${dauerRund(fahrtMin)}`,
        ]
      : ["Fahrt hierher", "keine"],
    ["Zusammen (mit Fahrt hierher)", dauerRund(e.dauerMinuten + (a ? a.abbau : 0) + fahrtMin)],
  ];
  return { fakten, rechnung, hinweis: null };
}

export function Details(props: {
  g: Gewaehlt | null;
  stand: PlanStand;
  zu: () => void;
  busy: boolean;
  meldung: Meldung;
  ausfuehren: Ausfuehren;
  loeschen: (g: Gewaehlt) => void;
  verschieben?: (g: Gewaehlt) => void;
}) {
  const blatt = useBlatt();
  // Beim Schließen bleibt der Inhalt stehen, bis der Drawer hinausgefahren ist
  const zuletzt = useRef<Gewaehlt | null>(null);
  // Wer den Drawer geöffnet hat: dorthin geht der Fokus, wenn die Karte danach fehlt (z. B. aus dem Blatt am Handy)
  const oeffner = useRef<Element | null>(null);
  const offen = useRef(false);
  if (props.g && !offen.current && typeof document !== "undefined") oeffner.current = document.activeElement;
  offen.current = props.g !== null;
  if (props.g) zuletzt.current = props.g;
  const g = props.g ?? zuletzt.current;
  return (
    <Drawer.Root open={props.g !== null} onOpenChange={(offen) => !offen && props.zu()} swipeDirection={blatt ? "down" : "right"}>
      <Drawer.Portal>
        <Drawer.Backdrop className="pt-drawer-hinten" />
        <Drawer.Viewport className="pt-drawer-bahn">
          <Drawer.Popup className="pt-drawer" finalFocus={() => (g ? karteMit(g.schluessel) : null) ?? oeffnerFokus(oeffner.current) ?? true}>
            {g ? <DetailInhalt {...props} g={g} /> : null}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function DetailInhalt(props: {
  g: Gewaehlt;
  stand: PlanStand;
  busy: boolean;
  meldung: Meldung;
  ausfuehren: Ausfuehren;
  loeschen: (g: Gewaehlt) => void;
  verschieben?: (g: Gewaehlt) => void;
}) {
  const k = kopf(props.g);
  const { fakten, rechnung, hinweis } = inhalt(props.g, props.stand);
  return (
    <>
      <div className="sheet-griff" aria-hidden="true" />
      <div className="drawer-kopf">
        <div>
          <Drawer.Title className="drawer-titel">
            {k.titel}
            {k.art ? (
              <span className={`k-art ${k.art === "Blockiert" ? "blockiert" : "besichtigung"}`}>
                <Icon name={k.art === "Blockiert" ? "lock" : "eye"} size={14} /> {k.art}
              </span>
            ) : null}
          </Drawer.Title>
          <Drawer.Description className="muted klein">{k.ort}</Drawer.Description>
        </div>
        <Drawer.Close className="btn btn-ghost btn-icon" aria-label="Details schließen">
          <Icon name="close" />
        </Drawer.Close>
      </div>
      <div className="drawer-rumpf">
        {props.meldung?.ton === "danger" ? (
          <section>
            <MeldungBanner meldung={props.meldung} />
          </section>
        ) : null}
        <section>
          <dl className="pt-fakten">
            {fakten.map(([dt, dd]) => (
              <div key={dt}>
                <dt>{dt}</dt>
                <dd>{dd}</dd>
              </div>
            ))}
          </dl>
          {hinweis ? <p className={hinweis.startsWith("Ausgefallen") ? "k-notiz" : "muted klein pt-hinweis"}>{hinweis}</p> : null}
        </section>
        {rechnung.length ? (
          <section>
            <h3>Geschätzte Zeit</h3>
            <ul className="rechenweg">
              {rechnung.map(([a, b]) => (
                <li key={a}>
                  <span>{a}</span>
                  <span className="num">{b}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <DetailAktionen g={props.g} busy={props.busy} ausfuehren={props.ausfuehren} loeschen={props.loeschen} verschieben={props.verschieben} />
      </div>
    </>
  );
}
