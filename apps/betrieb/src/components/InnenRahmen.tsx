import type { ReactNode } from "react";

const SEITEN = [
  ["/", "Start"],
  ["/einstellungen", "Einstellungen"],
] as const;

/** Rahmen des Innenteils: Kopf mit Navigation, Link zu Haben und Abmelden. Die Seiten selbst haben keinen Rahmen. */
export function InnenRahmen(props: { children?: ReactNode; habenUrl?: string; pfad: string; onAbmelden: () => void; abmeldenBusy?: boolean }) {
  const aktuell = (href: string) => (href === "/" ? props.pfad === "/" : props.pfad === href || props.pfad.startsWith(`${href}/`));
  return (
    <div className="innen">
      <header className="kopf">
        <strong className="kopf-name">Betrieb</strong>
        <nav aria-label="Hauptnavigation" className="kopf-nav">
          {SEITEN.map(([href, text]) => (
            <a key={href} href={href} aria-current={aktuell(href) ? "page" : undefined}>
              {text}
            </a>
          ))}
          {props.habenUrl ? (
            <a href={props.habenUrl} className="kopf-extern">
              Zu Haben
            </a>
          ) : null}
        </nav>
        <button type="button" className="btn" onClick={props.onAbmelden} disabled={props.abmeldenBusy}>
          Abmelden
        </button>
      </header>
      <main className="inhalt">{props.children}</main>
    </div>
  );
}
