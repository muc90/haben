// Portiert aus apps/web/src/lib/nav-rail.ts (Haben); nur der Speicherschlüssel heißt anders.
export const NAV_KEY = "betrieb-nav";
export const NAV_COLLAPSED_VALUE = "eingeklappt";

const NAV_EVENT = "betrieb:nav";

/** `/anfragen/<uuid>` und alles darunter (Rechner, Angebot, später Kunde/Objekt); `/anfragen/neu` zählt nicht */
export const ANFRAGE_PFAD = /^\/anfragen\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:[/?#]|$)/i;

export function istAnfrageSeite(pfad: string): boolean {
  return ANFRAGE_PFAD.test(pfad);
}

/**
 * Ob die Leiste auf dieser Seite eingeklappt ist: auf Anfrage-Seiten von selbst (außer der Inhaber hat sie dort
 * vorübergehend aufgeklappt), sonst nach seiner gespeicherten Vorliebe.
 */
export function navEingeklapptFuer(pfad: string, vorliebe: boolean, vorlaeufig: boolean | null): boolean {
  return istAnfrageSeite(pfad) ? (vorlaeufig ?? true) : vorliebe;
}

// Seite und vorübergehende Wahl auf Anfrage-Seiten; wird nie gespeichert und fällt beim Verlassen der Anfrage-Seiten weg
let aktuellerPfad = "";
let vorlaeufig: boolean | null = null;

/**
 * Setzt `data-nav="collapsed"` schon vor dem ersten Zeichnen im `<head>`, damit die schmale Seitenleiste beim
 * Neuladen nicht kurz aufspringt. Im Browser läuft dasselbe Skript wie in `THEME_SCRIPT`; ohne Zugriff auf
 * `localStorage` bleibt die Leiste ausgeklappt. Es läuft je Dokument nur einmal: der Router führt Head-Skripte bei jeder
 * Navigation erneut aus und würde sonst die vorübergehende Wahl auf Anfrage-Seiten überschreiben.
 */
export const NAV_SCRIPT = `(function(){var d=document.documentElement;if(d.dataset.navInit)return;d.dataset.navInit="1";try{var v=localStorage.getItem(${JSON.stringify(NAV_KEY)});if(v===${JSON.stringify(NAV_COLLAPSED_VALUE)}||v==="collapsed"){document.documentElement.dataset.nav="collapsed";}}catch(e){}try{if(new RegExp(${JSON.stringify(ANFRAGE_PFAD.source)},"i").test(location.pathname)){document.documentElement.dataset.nav="collapsed";}}catch(e){}})();`;

function leseVorliebe(speicher: Pick<Storage, "getItem"> | undefined): boolean {
  try {
    const wert = speicher?.getItem(NAV_KEY) ?? null;
    return wert === NAV_COLLAPSED_VALUE || wert === "collapsed";
  } catch {
    return false; // Speicher gesperrt: ausgeklappt
  }
}

function setzeAnzeige(wurzel: { dataset: DOMStringMap }, eingeklappt: boolean): void {
  if (eingeklappt) wurzel.dataset.nav = "collapsed";
  else delete wurzel.dataset.nav;
}

export function readNavCollapsed(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.dataset.nav === "collapsed";
}

export function saveNavCollapsed(collapsed: boolean): void {
  if (typeof document !== "undefined") {
    if (collapsed) document.documentElement.dataset.nav = "collapsed";
    else delete document.documentElement.dataset.nav;
  }
  try {
    if (typeof localStorage !== "undefined") {
      if (collapsed) localStorage.setItem(NAV_KEY, NAV_COLLAPSED_VALUE);
      else localStorage.removeItem(NAV_KEY);
    }
  } catch {
    // Eingeschränkter Speichermodus (z. B. privates Fenster ohne Storage-Recht)
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(NAV_EVENT));
}

export function subscribeNavCollapsed(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== NAV_KEY) return;
    const vorliebe = event.newValue === NAV_COLLAPSED_VALUE || event.newValue === "collapsed";
    setzeAnzeige(document.documentElement, navEingeklapptFuer(aktuellerPfad, vorliebe, vorlaeufig));
    listener();
  };
  window.addEventListener(NAV_EVENT, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(NAV_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Übernimmt den Zustand nach `<html>`: das Skript im <head> läuft bei einer Navigation im Browser (etwa gleich nach der
 * Anmeldung) nicht erneut. Auf Anfrage-Seiten gilt `navEingeklapptFuer`, sonst die gespeicherte Vorliebe.
 * `speicher` und `wurzel` sind Parameter, damit die Logik ohne Browser prüfbar ist. Gibt zurück, ob sich etwas geändert hat.
 */
export function uebernehmeNavZustand(
  speicher: Pick<Storage, "getItem"> | undefined = typeof localStorage === "undefined" ? undefined : localStorage,
  wurzel: { dataset: DOMStringMap } | undefined = typeof document === "undefined" ? undefined : document.documentElement,
): boolean {
  if (!wurzel) return false;
  const eingeklappt = navEingeklapptFuer(aktuellerPfad, leseVorliebe(speicher), vorlaeufig);
  if ((wurzel.dataset.nav === "collapsed") === eingeklappt) return false;
  setzeAnzeige(wurzel, eingeklappt);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(NAV_EVENT));
  return true;
}

/** Meldet die aktuelle Seite; beim Verlassen der Anfrage-Seiten verfällt die vorübergehende Wahl, dann gilt wieder die Vorliebe */
export function setzeNavPfad(pfad: string): boolean {
  aktuellerPfad = pfad;
  if (!istAnfrageSeite(pfad)) vorlaeufig = null;
  return uebernehmeNavZustand();
}

/** Klappt die Leiste um: auf Anfrage-Seiten nur vorübergehend, sonst als gespeicherte Vorliebe */
export function schalteNavUm(): void {
  const eingeklappt = !readNavCollapsed();
  if (!istAnfrageSeite(aktuellerPfad)) {
    saveNavCollapsed(eingeklappt);
    return;
  }
  vorlaeufig = eingeklappt;
  setzeAnzeige(document.documentElement, eingeklappt);
  window.dispatchEvent(new Event(NAV_EVENT));
}
