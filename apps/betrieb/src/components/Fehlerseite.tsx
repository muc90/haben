import type { ReactNode } from "react";
import { Icon } from "./Icon.tsx";
import { KundeRahmen } from "./KundeRahmen.tsx";

/** Fehlerseite im Innenteil, wenn ein Loader scheitert (im Rahmen der Seite); die technische Meldung zeigt sie nie */
export function InnenFehler(props: { onNeuLaden: () => void }) {
  return (
    <div role="alert" className="banner banner-danger">
      <Icon name="alert" />
      <div>
        <strong>Etwas ist schiefgelaufen</strong>
        <p>Die Seite konnte nicht geladen werden. Bitte versuchen Sie es noch einmal.</p>
        <button type="button" className="btn" onClick={props.onNeuLaden}>
          Erneut versuchen
        </button>
      </div>
    </div>
  );
}

/**
 * „Nicht gefunden“ im Innenteil, im Rahmen der Seite (wie NichtGefunden in Haben, apps/web/src/components/Fehlerseiten.tsx):
 * Überschrift, Erklärung und ein Knopf zurück, etwa zum Eingang.
 */
export function InnenNichtGefunden(props: { titel: string; text: string; zurueck: ReactNode }) {
  return (
    <div className="nicht-gefunden">
      <h1>{props.titel}</h1>
      <p className="muted">{props.text}</p>
      <div className="actions">{props.zurueck}</div>
    </div>
  );
}

/** Fehlerseite des Kundenteils: Ansprache wie auf der Website, ohne Technik und ohne Verweis in die App */
export function KundeFehler() {
  return (
    <KundeRahmen titel="Das hat leider nicht geklappt">
      <p>Die Seite lässt sich gerade nicht anzeigen. Bitte versuchen Sie es in ein paar Minuten noch einmal oder melden Sie sich bei mir.</p>
    </KundeRahmen>
  );
}

/** Neutraler Notfall für alle Routen ohne eigene Fehlerseite; verrät nichts vom Innenteil */
export function StandardFehler() {
  return (
    <main>
      <h1>Das hat leider nicht geklappt</h1>
      <p>Bitte versuchen Sie es später noch einmal.</p>
    </main>
  );
}
