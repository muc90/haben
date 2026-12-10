// Rahmen des Innenteils nach apps/web/src/routes/_app.tsx (Haben): Navigation links, am Handy oben mit „Menü“
import { type ReactNode, useEffect, useRef, useState } from "react";
import { uebernehmeModus } from "../lib/theme.ts";
import {
  schalteNavUm,
  useEingeklappt,
  useEinklappKuerzel,
  useFlyoutZustand,
  useMobileMenuEscape,
  useNavPfad,
  useNavTipEscape,
} from "../lib/navigation-zustand.ts";
import { Icon } from "./Icon.tsx";
import { NavVarianten, SuchKnopf, symbolWechseln } from "./NavLeiste.tsx";
import { TectoviaZeichen } from "./TectoviaZeichen.tsx";
import { Schnellsuche, type SuchFunktion, useSchnellsucheKuerzel } from "./Schnellsuche.tsx";
import { EinfacherVerweis, type VerweisKomponente } from "./verweis.tsx";

/**
 * Feste Seitenleiste am Desktop (über 860 px, auf 64 px einklappbar mit Strg+B), Leiste oben mit dem Knopf „Menü“ bis 860 px.
 * habenUrl ist die Adresse von Haben im Browser; ohne sie gibt es keinen Link „Zu Haben“. Die Schnellsuche (Strg/⌘+K, `/`) öffnet
 * ihre Ziele mit `navigiere` und holt Anfragen mit `suchen`; ohne `suchen` zeigt sie nur Seiten und Aktionen.
 */
export function InnenRahmen(props: {
  children?: ReactNode;
  habenUrl?: string;
  /** Anfragen, bei denen der Kunde auf Antwort wartet; als Zahl am Link „Eingang“, nur über 0 */
  eingangWartet?: number;
  pfad: string;
  /** Suchparameter `bereich` der Einstellungen */
  bereich?: string;
  onAbmelden: () => void;
  abmeldenBusy?: boolean;
  verweis?: VerweisKomponente;
  suchen?: SuchFunktion;
  navigiere?: (to: string) => void;
}) {
  const Verweis = props.verweis ?? EinfacherVerweis;
  const [menuOpen, setMenuOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const [sucheOffen, setSucheOffen] = useState(false);
  // Das Handy-Menü schließt, damit die Lupe daneben der Auslöser bleibt, zu dem der Fokus zurückkehrt
  const sucheOeffnen = () => {
    setMenuOpen(false);
    setSucheOffen(true);
  };
  useSchnellsucheKuerzel(sucheOffen, sucheOeffnen);
  const eingeklappt = useEingeklappt();
  const flyouts = useFlyoutZustand(eingeklappt);
  // Das Skript im <head> läuft nur beim Laden der Seite; nach einer Navigation im Browser (etwa der Anmeldung oder dem
  // Öffnen einer Anfrage) übernimmt das hier den Zustand der Leiste
  useNavPfad(props.pfad);
  useEffect(() => {
    uebernehmeModus();
  }, []);
  useNavTipEscape();
  useEinklappKuerzel();
  useMobileMenuEscape(menuOpen, () => setMenuOpen(false), toggle);

  return (
    <div className="shell">
      <a href="#inhalt" className="skip-link">
        Zum Inhalt springen
      </a>
      <nav className={`nav${menuOpen ? " open" : ""}`} aria-label="Hauptnavigation" onKeyDown={symbolWechseln}>
        <Verweis to="/" className="brand nav-tip-anker">
          <TectoviaZeichen />
          <span className="brand-text">Betrieb</span>
        </Verweis>
        <SuchKnopf onOeffnen={sucheOeffnen} />
        <button
          type="button"
          ref={toggle}
          className="nav-toggle"
          aria-expanded={menuOpen}
          aria-controls="hauptmenue"
          onClick={() => setMenuOpen((offen) => !offen)}
        >
          <Icon name={menuOpen ? "close" : "menu"} /> Menü
        </button>
        {/* Am Handy schließt ein Klick auf einen Link das Menü */}
        <div className="nav-body" id="hauptmenue" onClick={(event) => (event.target as HTMLElement).closest("a") && setMenuOpen(false)}>
          <NavVarianten
            pfad={props.pfad}
            bereich={props.bereich}
            {...flyouts}
            eingeklappt={eingeklappt}
            onToggleCollapse={schalteNavUm}
            onAbmelden={props.onAbmelden}
            abmeldenBusy={props.abmeldenBusy}
            habenUrl={props.habenUrl}
            eingangWartet={props.eingangWartet}
            Verweis={Verweis}
          />
        </div>
      </nav>
      <main className="main" id="inhalt" tabIndex={-1}>
        {props.children}
      </main>
      {sucheOffen ? (
        <Schnellsuche
          onSchliessen={() => setSucheOffen(false)}
          suchen={props.suchen}
          navigiere={props.navigiere ?? ((to) => window.location.assign(to))}
          Verweis={Verweis}
        />
      ) : null}
    </div>
  );
}
