// Portiert aus apps/web/src/lib/theme.ts (Haben): Modus der Oberfläche. Die Farbe ist in Betrieb fest „Ozean“, es gibt keine Farbwahl.
// `<html>` trägt data-theme="ozean" und den Modus in data-mode (light, dark); die Wahl liegt nur im Browser (localStorage).

/** In der Reihenfolge der Auswahl: „System“ zuerst, weil es der Standard ist */
export const MODES = [
  { id: "system", label: "System" },
  { id: "hell", label: "Hell" },
  { id: "dunkel", label: "Dunkel" },
] as const;

export type ModeId = (typeof MODES)[number]["id"];

export const MODE_KEY = "betrieb-modus";
export const DEFAULT_MODE: ModeId = "system";
const THEME = "ozean";

/**
 * Inline-Skript im <head> (nur im Innenteil), bevor die Seite gezeichnet wird, damit nichts aufblitzt.
 * „System“ folgt der Einstellung des Geräts, auch wenn sie sich später ändert.
 */
export const THEME_SCRIPT = `(function(){var mk=${JSON.stringify(MODE_KEY)},modes=${JSON.stringify(MODES.map((m) => m.id))};
var m=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)");
function apply(){var mo;try{mo=localStorage.getItem(mk)}catch(e){mo=null}
if(modes.indexOf(mo)<0)mo=${JSON.stringify(DEFAULT_MODE)};
var e=document.documentElement;e.dataset.theme=${JSON.stringify(THEME)};e.dataset.mode=mo==="dunkel"||(mo==="system"&&m&&m.matches)?"dark":"light"}
apply();if(m&&m.addEventListener)m.addEventListener("change",apply);window.__betriebTheme=apply})();`;

type Speicher = Pick<Storage, "getItem">;

/** Gespeicherter Modus; unbekannte oder fehlende Werte gelten als „System“ */
export function liesModus(speicher: Speicher | undefined = typeof localStorage === "undefined" ? undefined : localStorage): ModeId {
  try {
    const wert = speicher?.getItem(MODE_KEY);
    return MODES.find((m) => m.id === wert)?.id ?? DEFAULT_MODE;
  } catch {
    return DEFAULT_MODE;
  }
}

/** Ob die Seite bei diesem Modus dunkel ist; „System“ folgt dem Gerät */
export function istDunkel(modus: ModeId, geraetDunkel: boolean): boolean {
  return modus === "dunkel" || (modus === "system" && geraetDunkel);
}

/** Setzt data-theme und data-mode an `<html>`, ohne etwas zu speichern */
export function zeigeModus(modus: ModeId, wurzel: { dataset: DOMStringMap }, geraetDunkel: boolean): void {
  wurzel.dataset.theme = THEME;
  wurzel.dataset.mode = istDunkel(modus, geraetDunkel) ? "dark" : "light";
}

const listeners = new Set<() => void>();
let nichtGespeichert: ModeId | null = null;

export function readMode(): ModeId {
  return nichtGespeichert ?? liesModus();
}

/** Für useSyncExternalStore: meldet Änderungen aus saveMode und aus einem anderen Tab */
export function subscribeMode(listener: () => void): () => void {
  const aufStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== MODE_KEY) return;
    uebernehmeModus();
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", aufStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", aufStorage);
  };
}

function geraetDunkel(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Zeigt den gespeicherten Modus (nach einer Navigation im Browser, wo das Skript im <head> nicht neu läuft) */
export function uebernehmeModus(): void {
  if (typeof document === "undefined") return;
  zeigeModus(readMode(), document.documentElement, geraetDunkel());
}

export function saveMode(modus: ModeId): void {
  try {
    localStorage.setItem(MODE_KEY, modus);
    nichtGespeichert = null;
  } catch {
    // Speicher gesperrt oder voll: Die Wahl gilt bis zum Neuladen
    nichtGespeichert = modus;
  }
  uebernehmeModus();
  for (const listener of listeners) listener();
}
