// Darstellung (System, Hell, Dunkel) unten in der Navigation, nach apps/web/src/components/ThemePicker.tsx (Haben), vereinfacht:
// nur der Modus (die Farbe ist fest Ozean), eine Liste statt zwei Spalten, im Fluss unter dem Knopf (auch im Handy-Menü).
import { type KeyboardEvent, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { DEFAULT_MODE, MODES, type ModeId, readMode, saveMode, subscribeMode } from "../lib/theme.ts";
import { Icon, type IconName } from "./Icon.tsx";

const MODE_ICON: Record<ModeId, IconName> = { system: "monitor", hell: "sun", dunkel: "moon" };

/** Die Auswahl als Liste mit Haken am Gewählten; ↑/↓ wandern, Enter und Leertaste wählen. Auch im Flyout der eingeklappten Leiste. */
export function ModusListe(props: { modus: ModeId; onWahl: (modus: ModeId) => void; onEsc?: () => void }) {
  const liste = useRef<HTMLDivElement>(null);
  function taste(event: KeyboardEvent) {
    const schritt = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (event.key === "Escape" && props.onEsc) {
      event.preventDefault();
      event.stopPropagation();
      props.onEsc();
    }
    if (!schritt) return;
    event.preventDefault();
    event.stopPropagation();
    const optionen = [...(liste.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
    const jetzt = optionen.indexOf(document.activeElement as HTMLElement);
    optionen[(jetzt + schritt + optionen.length) % optionen.length]?.focus();
  }
  return (
    <div ref={liste} role="listbox" aria-label="Darstellung" className="modus-liste" onKeyDown={taste}>
      {MODES.map((m) => (
        <button
          key={m.id}
          type="button"
          role="option"
          aria-selected={m.id === props.modus}
          className="nav-link nav-foot-link"
          onClick={() => props.onWahl(m.id)}
        >
          <Icon name={MODE_ICON[m.id]} />
          <span className="modus-text">{m.label}</span>
          {m.id === props.modus ? <Icon name="check" /> : null}
        </button>
      ))}
    </div>
  );
}

/** Beschriftung „Darstellung“ über einem Knopf mit dem Modus, der die Liste im Fluss aufklappt; Esc und Klick daneben schließen, der Fokus kehrt zum Knopf zurück */
export function ThemeWahl() {
  const modus = useSyncExternalStore(subscribeMode, readMode, () => DEFAULT_MODE);
  const [offen, setOffen] = useState(false);
  const wurzel = useRef<HTMLDivElement>(null);
  const knopf = useRef<HTMLButtonElement>(null);
  const listeId = useId();

  useEffect(() => {
    if (!offen) return;
    wurzel.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    const daneben = (event: Event) => {
      if (!wurzel.current?.contains(event.target as Node)) setOffen(false);
    };
    document.addEventListener("click", daneben);
    document.addEventListener("focusin", daneben);
    return () => {
      document.removeEventListener("click", daneben);
      document.removeEventListener("focusin", daneben);
    };
  }, [offen]);

  const schliessen = () => {
    setOffen(false);
    knopf.current?.focus();
  };
  return (
    <div ref={wurzel} className="nav-theme">
      {/* Wie in Haben: „Darstellung“ als Beschriftung über dem Feld, das den gewählten Modus zeigt */}
      <span id={`${listeId}-label`} className="nav-theme-label">
        Darstellung
      </span>
      <button
        ref={knopf}
        type="button"
        className="nav-link nav-foot-link nav-theme-knopf"
        aria-expanded={offen}
        aria-controls={listeId}
        aria-labelledby={`${listeId}-label ${listeId}-wert`}
        onClick={() => setOffen(!offen)}
      >
        <Icon name={MODE_ICON[modus]} />
        <span id={`${listeId}-wert`} className="modus-text">
          {MODES.find((m) => m.id === modus)?.label}
        </span>
        <Icon name="chevron-down" />
      </button>
      <div id={listeId} hidden={!offen}>
        {offen ? <ModusListe modus={modus} onWahl={(m) => saveMode(m)} onEsc={schliessen} /> : null}
      </div>
    </div>
  );
}
