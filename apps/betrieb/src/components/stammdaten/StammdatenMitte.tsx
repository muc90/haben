import { useState } from "react";
import type { LeistungMitArtikel } from "../../server/einstellungen/leistungen.ts";
import { leistungVerschiebenFn, typVerschiebenFn } from "../../server/functions/einstellungen.ts";
import { Zuschlaege } from "../einstellungen/zuschlaege.tsx";
import { RouterVerweis } from "../verweis.tsx";
import { ZeilenMenue } from "../ZeilenMenue.tsx";
import { ArtenTabelle } from "./ArtenTabelle.tsx";
import { type Reiter, type StammdatenSuche, artenFiltern, einheitText, geschwisterRand } from "./stammdaten.ts";

/** Einheit der Zuschläge „je …“: die gemeinsame Einheit der Arten, sonst „Einheit“ */
function zuschlagEinheit(l: LeistungMitArtikel): string {
  const einheiten = new Set(l.typen.map((t) => t.einheit));
  const [einzige] = einheiten;
  return einheiten.size === 1 && einzige ? einheitText(einzige) : "Einheit";
}

/**
 * Mitte der Stammdaten: Name der Leistung mit Menü ⋯ (Leistung bearbeiten, ordnen), Reiter „Arten“ und „Zuschläge“, darüber die Suche
 * und „+ Art“, darunter die Arten als Tabelle. In „Alle Leistungen“ nur die Suche und die Arten aller Leistungen.
 */
export function StammdatenMitte(props: {
  leistungen: LeistungMitArtikel[];
  leistung: LeistungMitArtikel | undefined;
  reiter: Reiter;
  oeffnen: (werte: Pick<StammdatenSuche, "art" | "drawer">) => void;
  ausfuehren: (aktion: () => Promise<unknown>) => Promise<void>;
}) {
  const { leistung, reiter, oeffnen, ausfuehren } = props;
  // Die Suche gilt für die gewählte Leistung; mit einer anderen Leistung beginnt sie leer
  const [suchFeld, setSuchFeld] = useState({ fuer: leistung?.schluessel, text: "" });
  const text = suchFeld.fuer === leistung?.schluessel ? suchFeld.text : "";
  const gruppen = artenFiltern(leistung ? [leistung] : props.leistungen, text);
  const rand = leistung ? geschwisterRand(props.leistungen, leistung) : { erste: true, letzte: true };
  return (
    <section className="sd-mitte" aria-labelledby="sd-titel">
      <header className="sd-kopf">
        <h2 id="sd-titel">
          {leistung?.name ?? "Alle Leistungen"}
          {leistung && !leistung.aktiv ? <span className="muted sd-kopf-zusatz"> ausgeblendet</span> : null}
        </h2>
        {leistung ? (
          <ZeilenMenue
            label={`Aktionen für ${leistung.name}`}
            punkte={[
              { text: "Leistung bearbeiten", onWahl: () => oeffnen({ drawer: "leistung" }) },
              {
                text: "Nach oben",
                onWahl: () => void ausfuehren(() => leistungVerschiebenFn({ data: { schluessel: leistung.schluessel, richtung: -1 } })),
                gesperrt: rand.erste,
              },
              {
                text: "Nach unten",
                onWahl: () => void ausfuehren(() => leistungVerschiebenFn({ data: { schluessel: leistung.schluessel, richtung: 1 } })),
                gesperrt: rand.letzte,
              },
            ]}
          />
        ) : null}
      </header>
      {leistung ? (
        <nav className="sd-reiter" aria-label="Ansicht der Leistung">
          <RouterVerweis to={`/stammdaten?leistung=${leistung.schluessel}`} aria-current={reiter === "arten" ? "page" : undefined}>
            Arten
          </RouterVerweis>
          <RouterVerweis to={`/stammdaten?leistung=${leistung.schluessel}&reiter=zuschlaege`} aria-current={reiter === "zuschlaege" ? "page" : undefined}>
            Zuschläge
          </RouterVerweis>
        </nav>
      ) : null}
      {reiter === "zuschlaege" && leistung ? (
        <Zuschlaege key={leistung.id} schluessel={leistung.schluessel} zuschlaege={leistung.zuschlaege} einheit={zuschlagEinheit(leistung)} />
      ) : (
        <>
          <div className="sd-werkzeug">
            <input
              type="search"
              className="sd-suche"
              value={text}
              onChange={(e) => setSuchFeld({ fuer: leistung?.schluessel, text: e.target.value })}
              placeholder={`Suche in ${leistung?.name ?? "allen Leistungen"} …`}
              aria-label={`Suche in ${leistung?.name ?? "allen Leistungen"}`}
            />
            {leistung ? (
              <button type="button" className="btn" onClick={() => oeffnen({ art: "neu" })}>
                + Art
              </button>
            ) : null}
          </div>
          <ArtenTabelle
            gruppen={gruppen}
            mitUeberschrift={!leistung}
            leistungSchluessel={leistung?.schluessel}
            onOeffnen={(art) => oeffnen({ art: art.id })}
            onVerschieben={(art, richtung) => void ausfuehren(() => typVerschiebenFn({ data: { id: art.id, richtung } }))}
            verweis={RouterVerweis}
          />
        </>
      )}
    </section>
  );
}
