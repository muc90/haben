// Portiert aus apps/web/src/components/NavMenu.tsx (Haben): beide Fassungen der Leiste (ausgeklappt und eingeklappt) im DOM,
// CSS zeigt eine. Ohne Gruppen, Flyouts, Firmenwechsel, Schnellsuche, Eigene Seiten, Theme-Wahl und Betreiberangaben.
import type { ComponentType, KeyboardEvent, MouseEventHandler, ReactNode } from "react";
import { type FlyoutWeg, weiter } from "../lib/flyout-logik.ts";
import { EINKLAPP_KUERZEL, ariaKuerzel } from "../lib/tastatur.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { Kuerzel } from "./Kuerzel.tsx";
import { NavFlyout } from "./NavFlyout.tsx";

/** Link im Rahmen: im Router ein `Link`, ohne Router (Test) ein einfaches `<a>` */
export type VerweisKomponente = ComponentType<{
  to: string;
  className?: string;
  "aria-label"?: string;
  "aria-current"?: "page";
  "data-status"?: string;
  onClick?: MouseEventHandler;
  children: ReactNode;
}>;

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
  Verweis: VerweisKomponente;
}

const START = { to: "/", label: "Start", icon: "overview" } as const;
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
      { to: "/einstellungen?bereich=anfahrt", label: "Anfahrt", bereich: "anfahrt" },
    ],
  },
];

/** Start ist nur auf „/“ aktiv */
export function startAktiv(pfad: string): boolean {
  return pfad === "/";
}

/**
 * Welcher Bereich der Einstellungen gerade offen ist: auf `/einstellungen` der Suchparameter (ohne ihn Leistungen, wie auf dem Desktop),
 * auf den Seiten einer Leistung Leistungen; sonst keiner. So ist nie mehr als ein Link der Gruppe aktiv.
 */
export function aktiverBereich(pfad: string, bereich: string | undefined): string | null {
  if (pfad === "/einstellungen") return bereich ?? "leistungen";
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

function Eintrag(props: {
  link: { to: string; label: string; icon?: IconName };
  aktiv: boolean;
  Verweis: VerweisKomponente;
  rail?: boolean;
  mitSymbol?: boolean;
}) {
  const { link, Verweis, aktiv } = props;
  return (
    <Verweis
      to={link.to}
      className={props.rail ? "nav-link nav-rail-link nav-tip-anker" : "nav-link"}
      aria-label={props.rail ? link.label : undefined}
      data-status={aktiv ? "active" : undefined}
      aria-current={aktiv ? "page" : undefined}
    >
      {link.icon ? <Icon name={link.icon} /> : null}
      {props.rail ? <NavTip>{link.label}</NavTip> : link.label}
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

// Die Symbole der eingeklappten Leiste von oben nach unten (Marke zuerst)
const SYMBOLE = ".brand, .nav-variante-rail :is(.nav-rail-trigger, .nav-rail-link, .nav-collapse-btn)";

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

/** Beide Fassungen im DOM, CSS zeigt eine (display: contents); so liefert der Server die eingeklappte Leiste schon fertig */
export function NavVarianten(props: LeistenProps) {
  const { pfad, Verweis } = props;
  const bereich = aktiverBereich(pfad, props.bereich);
  const flyout = (key: string) => ({
    open: props.openFlyout?.key === key ? props.openFlyout.weg : null,
    onOpen: (weg: FlyoutWeg) => props.onFlyoutOpen?.(key, weg),
    onClose: () => props.onFlyoutClose?.(key),
  });
  return (
    <>
      <div className="nav-variante nav-variante-voll">
        <Eintrag link={START} aktiv={startAktiv(pfad)} Verweis={Verweis} />
        {NAV_GRUPPEN.map((gruppe) => (
          <div key={gruppe.label} className="nav-group" role="group" aria-label={gruppe.label}>
            <div className="nav-group-label" aria-hidden="true">
              {gruppe.label}
            </div>
            {gruppe.links.map((link) => (
              <Eintrag key={link.to} link={link} aktiv={bereich === link.bereich} Verweis={Verweis} />
            ))}
          </div>
        ))}
        <div className="nav-spacer" />
        <div className="nav-foot">
          <Konto habenUrl={props.habenUrl} onAbmelden={props.onAbmelden} abmeldenBusy={props.abmeldenBusy} />
        </div>
        <Einklappknopf eingeklappt={props.eingeklappt} onToggleCollapse={props.onToggleCollapse} />
      </div>
      <div className="nav-variante nav-variante-rail">
        <Eintrag link={START} aktiv={startAktiv(pfad)} Verweis={Verweis} rail />
        {NAV_GRUPPEN.map((gruppe) => (
          <NavFlyout key={gruppe.label} label={gruppe.label} icon={gruppe.icon} active={bereich !== null} {...flyout(gruppe.label)}>
            {gruppe.links.map((link) => (
              <Eintrag key={link.to} link={link} aktiv={bereich === link.bereich} Verweis={Verweis} />
            ))}
          </NavFlyout>
        ))}
        <div className="nav-spacer" />
        <div className="nav-foot nav-foot-rail">
          <Konto habenUrl={props.habenUrl} onAbmelden={props.onAbmelden} abmeldenBusy={props.abmeldenBusy} rail />
        </div>
        <Einklappknopf eingeklappt={props.eingeklappt} onToggleCollapse={props.onToggleCollapse} />
      </div>
    </>
  );
}
