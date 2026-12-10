import { useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { HabenGrund } from "../../lib/haben-grund.ts";
import type { ArtMitNutzung, LeistungMitArtikel } from "../../server/einstellungen/leistungen.ts";
import { leistungLoeschenFn, typLoeschenFn } from "../../server/functions/einstellungen.ts";
import type { HabenArtikel } from "../../server/haben/client.ts";
import { ConfirmDialog } from "../ConfirmDialog.tsx";
import { Meldung } from "../einstellungen/felder.tsx";
import { RouterVerweis } from "../verweis.tsx";
import { ArtDrawer } from "./ArtDrawer.tsx";
import { LeistungDrawer } from "./LeistungDrawer.tsx";
import { LeistungenListe } from "./LeistungenListe.tsx";
import { StammdatenMitte } from "./StammdatenMitte.tsx";
import { type StammdatenSuche, fehlerText } from "./stammdaten.ts";

type Frage = { art: "leistung"; leistung: LeistungMitArtikel } | { art: "art"; leistung: LeistungMitArtikel; typ: ArtMitNutzung } | null;
type Ergebnis = { art: "ok" | "fehler"; text: string } | null;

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
  const router = useRouter();
  const navigate = useNavigate({ from: "/stammdaten" });
  const [frage, setFrage] = useState<Frage>(null);
  const [ergebnis, setErgebnis] = useState<Ergebnis>(null);
  // Hat diese Seite den Drawer geöffnet (Schritt im Verlauf)? Dann schließt ihn „Zurück“, sonst ersetzt das Schließen die Adresse.
  const selbstGeoeffnet = useRef(false);
  const drawerOffen = suche.art !== undefined || suche.drawer !== undefined;
  useEffect(() => {
    if (!drawerOffen) selbstGeoeffnet.current = false;
  }, [drawerOffen]);

  const leistung = suche.leistung ? leistungen.find((l) => l.schluessel === suche.leistung) : undefined;
  const reiter = leistung ? (suche.reiter ?? "arten") : "arten";

  const ohneDrawer = (s: StammdatenSuche): StammdatenSuche => ({ ...s, art: undefined, drawer: undefined });
  function oeffnen(werte: Pick<StammdatenSuche, "art" | "drawer">) {
    selbstGeoeffnet.current = true;
    setErgebnis(null);
    void navigate({ search: (s: StammdatenSuche) => ({ ...ohneDrawer(s), ...werte }) });
  }
  function schliessen() {
    if (selbstGeoeffnet.current) {
      selbstGeoeffnet.current = false;
      router.history.back();
    } else void navigate({ search: ohneDrawer, replace: true });
  }
  function waehlen(schluessel: string | undefined) {
    void navigate({ search: { leistung: schluessel } });
  }
  async function ausfuehren(aktion: () => Promise<unknown>, erfolg?: string) {
    setErgebnis(null);
    try {
      await aktion();
      await router.invalidate();
      if (erfolg) setErgebnis({ art: "ok", text: erfolg });
    } catch (e) {
      setErgebnis({ art: "fehler", text: fehlerText(e) });
    }
  }
  function loeschen(f: NonNullable<Frage>) {
    if (f.art === "art") return void ausfuehren(() => typLoeschenFn({ data: f.typ.id }), `Art „${f.typ.name}“ gelöscht.`);
    void ausfuehren(async () => {
      await leistungLoeschenFn({ data: f.leistung.schluessel });
      if (suche.leistung === f.leistung.schluessel) await navigate({ search: {}, replace: true });
    }, `Leistung „${f.leistung.name}“ gelöscht.`);
  }

  // Art im Drawer: aus der gewählten Leistung, in „Alle Leistungen“ aus allen
  const offeneArt =
    suche.art && suche.art !== "neu"
      ? (leistungen.flatMap((l) => l.typen.map((t) => ({ leistung: l, art: t }))).find((x) => x.art.id === suche.art) ?? null)
      : suche.art === "neu" && leistung
        ? { leistung, art: null }
        : null;
  const leistungZiel = suche.drawer === "neue-leistung" ? { leistung: null } : suche.drawer === "leistung" && leistung ? { leistung } : null;

  return (
    <div className="stack seite">
      <h1>Stammdaten</h1>
      {ergebnis ? <Meldung art={ergebnis.art}>{ergebnis.text}</Meldung> : null}
      {suche.leistung && !leistung ? <Meldung art="fehler">Diese Leistung gibt es nicht. Hier stehen alle Leistungen.</Meldung> : null}
      <div className="sd">
        <LeistungenListe
          leistungen={leistungen}
          aktiv={leistung?.schluessel}
          onNeu={() => oeffnen({ drawer: "neue-leistung" })}
          onWahl={waehlen}
          verweis={RouterVerweis}
        />
        <StammdatenMitte leistungen={leistungen} leistung={leistung} reiter={reiter} oeffnen={oeffnen} ausfuehren={ausfuehren} />
      </div>
      <ArtDrawer
        ziel={offeneArt}
        zu={schliessen}
        onLoeschen={(z) => {
          schliessen();
          setFrage({ art: "art", leistung: z.leistung, typ: z.art });
        }}
      />
      <LeistungDrawer
        ziel={leistungZiel}
        alle={leistungen}
        artikelListe={props.artikelListe}
        habenGrund={props.habenGrund}
        zu={schliessen}
        onAngelegt={(schluessel) => {
          selbstGeoeffnet.current = false;
          void navigate({ search: { leistung: schluessel }, replace: true });
        }}
        onLoeschen={(l) => {
          schliessen();
          setFrage({ art: "leistung", leistung: l });
        }}
      />
      <ConfirmDialog
        open={frage !== null}
        title={frage?.art === "art" ? `Art „${frage.typ.name}“ löschen?` : `Leistung „${frage?.leistung.name ?? ""}“ löschen?`}
        confirmLabel="Löschen"
        danger
        onClose={() => setFrage(null)}
        onConfirm={() => frage && loeschen(frage)}
      >
        <p>
          {frage?.art === "art"
            ? "Die Art verschwindet aus den Bausteinen. Das lässt sich nicht zurückholen."
            : "Die Leistung verschwindet mit ihren Arten und Zuschlägen. Das lässt sich nicht zurückholen."}
        </p>
      </ConfirmDialog>
    </div>
  );
}
