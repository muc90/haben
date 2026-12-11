// Portiert aus apps/web/src/components/NavMenu.tsx (Haben): beide Fassungen der Leiste (ausgeklappt und eingeklappt) im DOM,
// CSS zeigt eine. Ohne Firmenwechsel, Eigene Seiten und Betreiberangaben, die Betrieb nicht hat. Der Knopf „Suche“ steht wie in Haben
// (NavSearch in routes/_app.tsx) unter der Marke außerhalb der Fassungen, die Schnellsuche selbst in Schnellsuche.tsx.
import { type KeyboardEvent, type ReactNode, useEffect, useId, useState } from "react";
import { type FlyoutWeg, weiter } from "../lib/flyout-logik.ts";
import { useSyncExternalStore } from "react";
import { SUCHE_ALT_KUERZEL, SUCHE_KUERZEL } from "../lib/schnellsuche.ts";
import { EINKLAPP_KUERZEL, ariaKuerzel } from "../lib/tastatur.ts";
import { STANDARD_BEREICH } from "./einstellungen/bereiche.tsx";
import { Icon, type IconName } from "./Icon.tsx";
import { Kuerzel } from "./Kuerzel.tsx";
import { NavFlyout } from "./NavFlyout.tsx";
import { ModusListe, ThemeWahl } from "./ThemeWahl.tsx";
import { DEFAULT_MODE, readMode, saveMode, subscribeMode } from "../lib/theme.ts";
import type { VerweisKomponente } from "./verweis.tsx";

export type { VerweisKomponente };

/** Name eines Symbols der eingeklappten Leiste beim Überfahren und mit Fokus (.nav-tip); der Name für Hilfstechnik steht im aria-label */
export function NavTip({ children }: { children: ReactNode }) {
  return (
    <span className="nav-tip" aria-hidden="true">
      {children}
    </span>
  );
}

export interface LeistenProps {
  pfad: string;
  /** Suchparameter `bereich` der Seite, damit der aktive Bereich der Einstellungen markiert ist */
  bereich?: string;
  openFlyout?: { key: string; weg: FlyoutWeg } | null;
  onFlyoutOpen?: (key: string, weg: FlyoutWeg) => void;
  /** Schließt nur das Flyout mit diesem Schlüssel, nie ein inzwischen geöffnetes anderes */
  onFlyoutClose?: (key: string) => void;
  eingeklappt: boolean;
  onToggleCollapse: () => void;
  onAbmelden: () => void;
  abmeldenBusy?: boolean;
  habenUrl?: string;
  /** Zahl der Anfragen, bei denen der Kunde auf Antwort wartet; nur über 0 sichtbar */
  eingangWartet?: number;
  Verweis: VerweisKomponente;
}

const START = { to: "/", label: "Start", icon: "overview" } as const;
/** Haben hat kein Symbol „Posteingang“; das nächstliegende ist „mail“. Die Zahl am Link (Kunde wartet auf Antwort) ist eine Entscheidung vom 10.12.2026 und weicht von Haben ab, das in der Navigation keine Zahlen zeigt */
const EINGANG = { to: "/eingang", label: "Eingang", icon: "mail" } as const;
/** Plantafel direkt unter Eingang, wie im Entwurf (tectovia/docs/entwuerfe/phase-5-plantafel.html) */
const PLANTAFEL = { to: "/plan", label: "Plantafel", icon: "calendar" } as const;
/** Stammdaten (Leistungen, Arten, Zuschläge) zwischen Plantafel und Einstellungen, wie bei Plancraft; Symbol „article“ wie Artikel in Haben */
const STAMMDATEN = { to: "/stammdaten", label: "Stammdaten", icon: "article" } as const;
export interface NavGruppe {
  label: string;
  icon: IconName;
  links: readonly { to: string; label: string; bereich: string }[];
}

/** Die Gruppen der Navigation (wie NAV_GROUPS in Haben); eingeklappt öffnet das Symbol ein Flyout mit den Links */
export const NAV_GRUPPEN: readonly NavGruppe[] = [
  {
    label: "Einstellungen",
    icon: "settings",
    links: [
      { to: "/einstellungen?bereich=verbindung", label: "Verbindung", bereich: "verbindung" },
      { to: "/einstellungen?bereich=leistungen", label: "Leistungen", bereich: "leistungen" },
      { to: "/einstellungen?bereich=hoehe", label: "Höhe", bereich: "hoehe" },
      { to: "/einstellungen?bereich=planung", label: "Planung", bereich: "planung" },
      { to: "/einstellungen?bereich=anfahrt", label: "Anfahrt", bereich: "anfahrt" },
      { to: "/einstellungen?bereich=rechtstexte", label: "Rechtstexte", bereich: "rechtstexte" },
      { to: "/einstellungen?bereich=konto", label: "Konto", bereich: "konto" },
    ],
  },
];

/** Start ist nur auf „/“ aktiv */
export function startAktiv(pfad: string): boolean {
  return pfad === "/";
}

/** Eingang ist auf der Liste und auf jeder Seite einer Anfrage aktiv (auch „Neue Anfrage“) */
export function eingangAktiv(pfad: string): boolean {
  return pfad === "/eingang" || pfad.startsWith("/anfragen/");
}

/** Plantafel ist auf /plan aktiv (mit jeder Woche) und auf jeder Seite darunter */
export function plantafelAktiv(pfad: string): boolean {
  return pfad === "/plan" || pfad.startsWith("/plan/");
}

/** Stammdaten sind auf /stammdaten aktiv (mit jeder Leistung, jedem Reiter und jedem Drawer) */
export function stammdatenAktiv(pfad: string): boolean {
  return pfad === "/stammdaten";
}

/**
 * Welcher Bereich der Einstellungen gerade offen ist: auf `/einstellungen` der Suchparameter (ohne ihn der Standardbereich, wie auf dem Desktop),
 * auf den Seiten einer Leistung Leistungen; sonst keiner. So ist nie mehr als ein Link der Gruppe aktiv.
 */
export function aktiverBereich(pfad: string, bereich: string | undefined): string | null {
  if (pfad === "/einstellungen") return bereich ?? STANDARD_BEREICH;
  if (pfad.startsWith("/einstellungen/leistungen/")) return "leistungen";
  return null;
}

function Einklappknopf({ eingeklappt, onToggleCollapse }: Pick<LeistenProps, "eingeklappt" | "onToggleCollapse">) {
  return (
    <button
      type="button"
      className="nav-link nav-collapse-btn nav-tip-anker"
      aria-expanded={!eingeklappt}
      // Ausgeklappt kommt der Name aus dem Text, sonst passte das sichtbare Kürzel nicht zu einem aria-label (WCAG 2.5.3)
      aria-label={eingeklappt ? "Seitenleiste ausklappen" : undefined}
      aria-keyshortcuts={ariaKuerzel(EINKLAPP_KUERZEL)}
      onClick={onToggleCollapse}
    >
      <Icon name={eingeklappt ? "sidebar-open" : "sidebar-close"} />
      <span className="nav-collapse-label">
        <span className="visually-hidden">Seitenleiste </span>Einklappen
      </span>
      {!eingeklappt && <Kuerzel tasten={EINKLAPP_KUERZEL} className="nav-kbd" aria-hidden="true" />}
      {eingeklappt && (
        <NavTip>
          Seitenleiste ausklappen <Kuerzel tasten={EINKLAPP_KUERZEL} />
        </NavTip>
      )}
    </button>
  );
}

/**
 * Knopf „Suche“ unter der Marke, außerhalb des rollenden Menüs: ausgeklappt mit Namen und Kürzeln, eingeklappt nur die Lupe mit Hinweis,
 * am Handy die Lupe neben „Menü“. Der Klick fokussiert den Knopf, damit der Fokus nach dem Schließen (auch in Safari) hierher zurückkommt.
 */
export function SuchKnopf({ onOeffnen }: { onOeffnen: () => void }) {
  return (
    <button
      type="button"
      className="nav-suche nav-tip-anker"
      aria-keyshortcuts={`${ariaKuerzel(SUCHE_KUERZEL)} ${ariaKuerzel(SUCHE_ALT_KUERZEL)}`}
      onClick={(event) => {
        event.currentTarget.focus();
        onOeffnen();
      }}
    >
      <Icon name="search" />
      <span className="nav-suche-text">Suche</span>
      <Kuerzel tasten={SUCHE_KUERZEL} className="nav-kbd" aria-hidden="true" />
      <Kuerzel tasten={SUCHE_ALT_KUERZEL} className="nav-kbd" aria-hidden="true" />
      <NavTip>
        Suche <Kuerzel tasten={SUCHE_KUERZEL} />
      </NavTip>
    </button>
  );
}

function Eintrag(props: {
  link: { to: string; label: string; icon?: IconName };
  aktiv: boolean;
  Verweis: VerweisKomponente;
  rail?: boolean;
  mitSymbol?: boolean;
  /** Zahl am Link; nur über 0 sichtbar, der Name für Hilfstechnik nennt sie */
  zahl?: number;
}) {
  const { link, Verweis, aktiv } = props;
  const zahl = props.zahl !== undefined && props.zahl > 0 ? props.zahl : 0;
  const name = zahl > 0 ? `${link.label}, ${zahl} warten auf Antwort` : link.label;
  return (
    <Verweis
      to={link.to}
      className={props.rail ? "nav-link nav-rail-link nav-tip-anker" : "nav-link"}
      aria-label={props.rail || zahl > 0 ? name : undefined}
      data-status={aktiv ? "active" : undefined}
      aria-current={aktiv ? "page" : undefined}
    >
      {link.icon ? <Icon name={link.icon} /> : null}
      {props.rail ? <NavTip>{link.label}</NavTip> : zahl > 0 ? <span className="nav-link-text">{link.label}</span> : link.label}
      {zahl > 0 ? (
        <span className="nav-zahl" aria-hidden="true">
          {zahl}
        </span>
      ) : null}
    </Verweis>
  );
}

function Konto(props: Pick<LeistenProps, "habenUrl" | "onAbmelden" | "abmeldenBusy"> & { rail?: boolean }) {
  const rail = props.rail;
  const klasse = rail ? "nav-link nav-rail-link nav-tip-anker" : "nav-link nav-foot-link";
  return (
    <>
      {props.habenUrl ? (
        <a href={props.habenUrl} className={klasse} aria-label={rail ? "Zu Haben" : undefined}>
          <Icon name="external" />
          {rail ? <NavTip>Zu Haben</NavTip> : "Zu Haben"}
        </a>
      ) : null}
      <button type="button" className={klasse} aria-label={rail ? "Abmelden" : undefined} onClick={props.onAbmelden} disabled={props.abmeldenBusy}>
        <Icon name="logout" />
        {rail ? <NavTip>Abmelden</NavTip> : "Abmelden"}
      </button>
    </>
  );
}

// Die Symbole der eingeklappten Leiste von oben nach unten (Marke und Suche zuerst)
const SYMBOLE = ".brand, .nav-suche, .nav-variante-rail :is(.nav-rail-trigger, .nav-rail-link, .nav-collapse-btn)";

/**
 * Eingeklappt am Desktop wandern ↑/↓ von Symbol zu Symbol, Marke eingeschlossen; im Flyout übernimmt NavFlyout.
 * Kein Pfeil aus der Leiste erreicht die Seite. An der Navigation (`<nav>`); Port aus NavMenu.tsx (Haben).
 */
export function symbolWechseln(event: KeyboardEvent<HTMLElement>) {
  if (!event.key.startsWith("Arrow") || !document.documentElement.dataset.nav || !window.matchMedia("(min-width: 861px)").matches) return;
  const ziel = event.target as HTMLElement;
  const symbole = [...event.currentTarget.querySelectorAll<HTMLElement>(SYMBOLE)].filter((symbol) => !symbol.closest(".nav-flyout"));
  const amSymbol = symbole.includes(ziel);
  if (!amSymbol && !ziel.closest(".nav-flyout")) return;
  event.stopPropagation();
  const schritt = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
  if (!schritt || !amSymbol) return;
  event.preventDefault();
  weiter(symbole, schritt);
}

const GRUPPEN_KEY = "betrieb-nav-gruppen";

function gemerkt(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(GRUPPEN_KEY) ?? "{}") as Record<string, boolean>;
  } catch {
    return {};
  }
}

/**
 * Gruppe der ausgeklappten Leiste als Zeile wie ein Menüpunkt: Symbol, Name, Pfeil nach unten, der sich beim Aufklappen dreht
 * (wie „Firma wechseln“ in Haben). Die Gruppe mit der aktuellen Seite ist offen; sonst gilt die gemerkte Wahl im Browser.
 */
function GruppeVoll(props: { gruppe: NavGruppe; aktivBereich: string | null; Verweis: VerweisKomponente }) {
  const { gruppe, Verweis } = props;
  const aktiv = props.aktivBereich !== null;
  const [offen, setOffen] = useState(aktiv);
  const id = useId();
  // Nach dem Laden gilt die gemerkte Wahl; wer in die Gruppe navigiert, sieht sie offen
  useEffect(() => {
    setOffen(aktiv || gemerkt()[gruppe.label] === true);
  }, [aktiv, gruppe.label]);
  function umschalten() {
    const neu = !offen;
    setOffen(neu);
    try {
      localStorage.setItem(GRUPPEN_KEY, JSON.stringify({ ...gemerkt(), [gruppe.label]: neu }));
    } catch {
      // Speicher gesperrt: gilt bis zum Neuladen
    }
  }
  return (
    <div className="nav-group" role="group" aria-label={gruppe.label}>
      <button
        type="button"
        className="nav-link nav-gruppe-knopf"
        aria-expanded={offen}
        aria-controls={id}
        data-active={aktiv && !offen ? "true" : undefined}
        onClick={umschalten}
      >
        <Icon name={gruppe.icon} />
        <span className="nav-gruppe-text">{gruppe.label}</span>
        <Icon name="chevron-down" />
      </button>
      <div id={id} className="nav-gruppe-links" hidden={!offen}>
        {gruppe.links.map((link) => (
          <Eintrag key={link.to} link={link} aktiv={props.aktivBereich === link.bereich} Verweis={Verweis} />
        ))}
      </div>
    </div>
  );
}

/** Darstellung in der eingeklappten Leiste: Symbol des Modus, die Liste steht im Flyout */
function DarstellungRail(props: { flyout: ReturnType<typeof flyoutProps> }) {
  const modus = useSyncExternalStore(subscribeMode, readMode, () => DEFAULT_MODE);
  return (
    <NavFlyout label="Darstellung" icon={MODE_SYMBOL[modus]} {...props.flyout}>
      <ModusListe modus={modus} onWahl={saveMode} />
    </NavFlyout>
  );
}

const MODE_SYMBOL = { system: "monitor", hell: "sun", dunkel: "moon" } as const;

function flyoutProps(props: LeistenProps, key: string) {
  return {
    open: props.openFlyout?.key === key ? props.openFlyout.weg : null,
    onOpen: (weg: FlyoutWeg) => props.onFlyoutOpen?.(key, weg),
    onClose: () => props.onFlyoutClose?.(key),
  };
}

/** Beide Fassungen im DOM, CSS zeigt eine (display: contents); so liefert der Server die eingeklappte Leiste schon fertig */
export function NavVarianten(props: LeistenProps) {
  const { pfad, Verweis } = props;
  const bereich = aktiverBereich(pfad, props.bereich);
  const flyout = (key: string) => flyoutProps(props, key);
  return (
    <>
      <div className="nav-variante nav-variante-voll">
        <Eintrag link={START} aktiv={startAktiv(pfad)} Verweis={Verweis} />
        <Eintrag link={EINGANG} aktiv={eingangAktiv(pfad)} Verweis={Verweis} zahl={props.eingangWartet} />
        <Eintrag link={PLANTAFEL} aktiv={plantafelAktiv(pfad)} Verweis={Verweis} />
        <Eintrag link={STAMMDATEN} aktiv={stammdatenAktiv(pfad)} Verweis={Verweis} />
        {NAV_GRUPPEN.map((gruppe) => (
          <GruppeVoll key={gruppe.label} gruppe={gruppe} aktivBereich={bereich} Verweis={Verweis} />
        ))}
        <div className="nav-spacer" />
        <div className="nav-foot">
          <ThemeWahl />
          <Konto habenUrl={props.habenUrl} onAbmelden={props.onAbmelden} abmeldenBusy={props.abmeldenBusy} />
        </div>
        <Einklappknopf eingeklappt={props.eingeklappt} onToggleCollapse={props.onToggleCollapse} />
      </div>
      <div className="nav-variante nav-variante-rail">
        <Eintrag link={START} aktiv={startAktiv(pfad)} Verweis={Verweis} rail />
        <Eintrag link={EINGANG} aktiv={eingangAktiv(pfad)} Verweis={Verweis} rail zahl={props.eingangWartet} />
        <Eintrag link={PLANTAFEL} aktiv={plantafelAktiv(pfad)} Verweis={Verweis} rail />
        <Eintrag link={STAMMDATEN} aktiv={stammdatenAktiv(pfad)} Verweis={Verweis} rail />
        {NAV_GRUPPEN.map((gruppe) => (
          <NavFlyout key={gruppe.label} label={gruppe.label} icon={gruppe.icon} active={bereich !== null} {...flyout(gruppe.label)}>
            {gruppe.links.map((link) => (
              <Eintrag key={link.to} link={link} aktiv={bereich === link.bereich} Verweis={Verweis} />
            ))}
          </NavFlyout>
        ))}
        <div className="nav-spacer" />
        <div className="nav-foot nav-foot-rail">
          <DarstellungRail flyout={flyout("darstellung")} />
          <Konto habenUrl={props.habenUrl} onAbmelden={props.onAbmelden} abmeldenBusy={props.abmeldenBusy} rail />
        </div>
        <Einklappknopf eingeklappt={props.eingeklappt} onToggleCollapse={props.onToggleCollapse} />
      </div>
    </>
  );
}
