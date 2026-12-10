import { useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { ArtMitNutzung, LeistungMitArtikel } from "../../server/einstellungen/leistungen.ts";
import { leistungLoeschenFn, typLoeschenFn } from "../../server/functions/einstellungen.ts";
import type { ArtZiel } from "./ArtDrawer.tsx";
import type { LeistungZiel } from "./LeistungDrawer.tsx";
import { type Reiter, type StammdatenSuche, fehlerText } from "./stammdaten.ts";

export type Frage = { art: "leistung"; leistung: LeistungMitArtikel } | { art: "art"; leistung: LeistungMitArtikel; typ: ArtMitNutzung } | null;
export type Ergebnis = { art: "ok" | "fehler"; text: string } | null;

const ohneDrawer = (s: StammdatenSuche): StammdatenSuche => ({ ...s, art: undefined, drawer: undefined });

/** Was die Adresse wählt: Leistung, Reiter, Art im Drawer (aus der gewählten Leistung, in „Alle Leistungen“ aus allen), Leistungs-Drawer */
export function auswahlAus(
  leistungen: readonly LeistungMitArtikel[],
  suche: StammdatenSuche,
): { leistung: LeistungMitArtikel | undefined; reiter: Reiter; offeneArt: ArtZiel | null; leistungZiel: LeistungZiel | null } {
  const leistung = suche.leistung ? leistungen.find((l) => l.schluessel === suche.leistung) : undefined;
  const reiter = leistung ? (suche.reiter ?? "arten") : "arten";
  const offeneArt =
    suche.art && suche.art !== "neu"
      ? (leistungen.flatMap((l) => l.typen.map((t) => ({ leistung: l, art: t }))).find((x) => x.art.id === suche.art) ?? null)
      : suche.art === "neu" && leistung
        ? { leistung, art: null }
        : null;
  const leistungZiel = suche.drawer === "neue-leistung" ? { leistung: null } : suche.drawer === "leistung" && leistung ? { leistung } : null;
  return { leistung, reiter, offeneArt, leistungZiel };
}

/**
 * Aktionen der Stammdaten: Drawer öffnen und schließen (ein per Klick geöffneter Drawer ist ein Schritt im Verlauf, dann schließt ihn
 * „Zurück“, sonst ersetzt das Schließen die Adresse), Leistung wählen, Server-Aktionen mit Ergebnis-Banner, Löschen nach Rückfrage.
 */
export function useStammdatenAktionen(suche: StammdatenSuche) {
  const router = useRouter();
  const navigate = useNavigate({ from: "/stammdaten" });
  const [frage, setFrage] = useState<Frage>(null);
  const [ergebnis, setErgebnis] = useState<Ergebnis>(null);
  const selbstGeoeffnet = useRef(false);
  const drawerOffen = suche.art !== undefined || suche.drawer !== undefined;
  useEffect(() => {
    if (!drawerOffen) selbstGeoeffnet.current = false;
  }, [drawerOffen]);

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
  return {
    frage,
    ergebnis,
    oeffnen,
    schliessen,
    ausfuehren,
    waehlen: (schluessel: string | undefined) => void navigate({ search: { leistung: schluessel } }),
    /** Drawer zu, dann die Rückfrage (wie in der Plantafel) */
    fragen: (f: NonNullable<Frage>) => {
      schliessen();
      setFrage(f);
    },
    frageZu: () => setFrage(null),
    /** Die Seite zeigt die neue Leistung; ging der Haben-Artikel nicht, steht der Hinweis oben (Review Focus 5) */
    angelegt: (schluessel: string, hinweis: string | null) => {
      selbstGeoeffnet.current = false;
      setErgebnis(hinweis ? { art: "fehler", text: hinweis } : null);
      void navigate({ search: { leistung: schluessel }, replace: true });
    },
    loeschen(f: NonNullable<Frage>) {
      if (f.art === "art") return void ausfuehren(() => typLoeschenFn({ data: f.typ.id }), `Art „${f.typ.name}“ gelöscht.`);
      void ausfuehren(async () => {
        await leistungLoeschenFn({ data: f.leistung.schluessel });
        if (suche.leistung === f.leistung.schluessel) await navigate({ search: {}, replace: true });
      }, `Leistung „${f.leistung.name}“ gelöscht.`);
    },
  };
}
