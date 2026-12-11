import type { ReactNode } from "react";

/**
 * Rahmen des Kundenteils: Logo-Platz, Inhalt mit Überschrift, Fuß mit Impressum und Datenschutz. Verlinkt nie einen Pfad dieser App.
 * `breit`: Inhalt bis 68rem statt 42rem, für Seiten mit zwei Spalten am Desktop (Foto-Seite). `klasse`: eigene Klasse des Inhalts
 * für Seiten mit eigenem Raster (Annahmeseite).
 */
export function KundeRahmen(props: { children?: ReactNode; titel: string; breit?: boolean; klasse?: string }) {
  const klassen = ["kunde-inhalt", props.breit ? "kunde-inhalt-breit" : "", props.klasse ?? ""].filter(Boolean).join(" ");
  return (
    <div className="kunde">
      <header className="kunde-kopf">
        <span className="kunde-logo">Tectovia</span>
      </header>
      <main className={klassen}>
        <h1>{props.titel}</h1>
        {props.children}
      </main>
      <footer className="kunde-fuss">
        <a href="https://www.tectovia.de/impressum/">Impressum</a>
        <a href="https://www.tectovia.de/datenschutz/">Datenschutz</a>
      </footer>
    </div>
  );
}
