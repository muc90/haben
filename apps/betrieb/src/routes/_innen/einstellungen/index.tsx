import { Link, createFileRoute } from "@tanstack/react-router";
import { AnfahrtFormular } from "../../../components/einstellungen/anfahrt-formular.tsx";
import { EINHEIT_NAMEN, artikelText } from "../../../components/einstellungen/artikel.ts";
import { centZuEuro } from "../../../lib/geld.ts";
import { einstellungenUebersicht } from "../../../server/functions/einstellungen.ts";

export const Route = createFileRoute("/_innen/einstellungen/")({
  loader: () => einstellungenUebersicht(),
  head: () => ({ meta: [{ title: "Einstellungen · Betrieb" }] }),
  component: Uebersicht,
});

const GRUND = {
  nicht_erreichbar: "Haben nicht erreichbar",
  token_ungueltig: "Token ungültig",
  rechte_fehlen: "Rechte des Tokens fehlen",
  unbekannt: "Unbekannter Fehler",
} as const;

function Uebersicht() {
  const { haben, leistungen, anfahrt } = Route.useLoaderData();
  return (
    <div className="stack">
      <h1>Einstellungen</h1>
      <section className="stack" aria-labelledby="haben-titel">
        <h2 id="haben-titel">Verbindung zu Haben</h2>
        {haben.ok ? (
          <p role="status">Verbindung zu Haben: in Ordnung</p>
        ) : (
          <p role="alert">
            Verbindung zu Haben: {GRUND[haben.grund]}. {haben.meldung}
          </p>
        )}
      </section>
      <section className="stack" aria-labelledby="leistungen-titel">
        <h2 id="leistungen-titel">Leistungen</h2>
        <ul className="liste">
          {leistungen.map((l) => (
            <li key={l.id}>
              <span>
                <Link to="/einstellungen/leistungen/$schluessel" params={{ schluessel: l.schluessel }}>
                  {l.name}
                </Link>
                {l.aktiv ? "" : " (aus)"}
                <br />
                <small className="muted">
                  {l.artikel === "nicht_erreichbar"
                    ? "Haben nicht erreichbar, Preis nicht abrufbar"
                    : l.artikel
                      ? artikelText(l.artikel)
                      : l.habenArtikelId
                        ? "Der Artikel fehlt in Haben"
                        : "Kein Artikel verknüpft"}
                  {` · Mindestpreis ${centZuEuro(l.mindestpreisCent)} € · Einheit ${EINHEIT_NAMEN[l.eingabeEinheit as keyof typeof EINHEIT_NAMEN]}`}
                </small>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <AnfahrtFormular anfahrt={anfahrt} />
    </div>
  );
}
