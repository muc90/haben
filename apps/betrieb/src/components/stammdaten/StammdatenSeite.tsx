import type { HabenGrund } from "../../lib/haben-grund.ts";
import type { LeistungMitArtikel } from "../../server/einstellungen/leistungen.ts";
import type { HabenArtikel } from "../../server/haben/client.ts";
import { ConfirmDialog } from "../ConfirmDialog.tsx";
import { Meldung } from "../einstellungen/felder.tsx";
import { RouterVerweis } from "../verweis.tsx";
import { ArtDrawer } from "./ArtDrawer.tsx";
import { LeistungDrawer } from "./LeistungDrawer.tsx";
import { LeistungenListe } from "./LeistungenListe.tsx";
import { StammdatenMitte } from "./StammdatenMitte.tsx";
import type { StammdatenSuche } from "./stammdaten.ts";
import { type Frage, auswahlAus, useStammdatenAktionen } from "./use-stammdaten.ts";

/** Rückfrage vor dem Löschen einer Art oder Leistung (DESIGN.md, Rückfragen); der Drawer ist dann schon zu */
function LoeschenFrage(props: { frage: Frage; zu: () => void; los: (f: NonNullable<Frage>) => void }) {
  const { frage } = props;
  return (
    <ConfirmDialog
      open={frage !== null}
      title={frage?.art === "art" ? `Art „${frage.typ.name}“ löschen?` : `Leistung „${frage?.leistung.name ?? ""}“ löschen?`}
      confirmLabel="Löschen"
      danger
      onClose={props.zu}
      onConfirm={() => frage && props.los(frage)}
    >
      <p>
        {frage?.art === "art"
          ? "Die Art verschwindet aus den Bausteinen. Das lässt sich nicht zurückholen."
          : "Die Leistung verschwindet mit ihren Arten und Zuschlägen. Das lässt sich nicht zurückholen."}
      </p>
    </ConfirmDialog>
  );
}

/**
 * Stammdaten wie bei Plancraft: links die Leistungen, in der Mitte die Arten (oder Zuschläge) der gewählten Leistung, ein Drawer von
 * rechts zum Bearbeiten. Leistung, Reiter und offene Art stehen in der Adresse; ein geöffneter Drawer ist ein Schritt im Verlauf, Zurück
 * schließt ihn.
 */
export function StammdatenSeite(props: {
  leistungen: LeistungMitArtikel[];
  artikelListe: HabenArtikel[] | null;
  habenGrund: HabenGrund | null;
  suche: StammdatenSuche;
}) {
  const { leistungen, suche } = props;
  const a = useStammdatenAktionen(suche);
  const { leistung, reiter, offeneArt, leistungZiel } = auswahlAus(leistungen, suche);
  return (
    <div className="stack seite">
      <h1>Stammdaten</h1>
      {a.ergebnis ? <Meldung art={a.ergebnis.art}>{a.ergebnis.text}</Meldung> : null}
      {suche.leistung && !leistung ? <Meldung art="fehler">Diese Leistung gibt es nicht. Hier stehen alle Leistungen.</Meldung> : null}
      <div className="sd">
        <LeistungenListe
          leistungen={leistungen}
          aktiv={leistung?.schluessel}
          onNeu={() => a.oeffnen({ drawer: "neue-leistung" })}
          onWahl={a.waehlen}
          verweis={RouterVerweis}
        />
        <StammdatenMitte leistungen={leistungen} leistung={leistung} reiter={reiter} oeffnen={a.oeffnen} ausfuehren={a.ausfuehren} />
      </div>
      <ArtDrawer ziel={offeneArt} zu={a.schliessen} onLoeschen={(z) => a.fragen({ art: "art", leistung: z.leistung, typ: z.art })} />
      <LeistungDrawer
        ziel={leistungZiel}
        alle={leistungen}
        artikelListe={props.artikelListe}
        habenGrund={props.habenGrund}
        zu={a.schliessen}
        onAngelegt={a.angelegt}
        onLoeschen={(l) => a.fragen({ art: "leistung", leistung: l })}
      />
      <LoeschenFrage frage={a.frage} zu={a.frageZu} los={a.loeschen} />
    </div>
  );
}
