// Zustand der Plantafel im Browser: Auswahl (Klick, Doppelklick, Alt+Enter, Escape), offener Drawer, Hinweise „passt“ und
// „in der Nähe“ für die gewählte Sache, Aktionen mit Fehleranzeige. Nach jeder Aktion lädt der Router den Stand des Servers neu.
import { useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ABWAHL_MS, AUSWAHL_LEER, type AuswahlEreignis, auswahlSchritt, type AuswahlZustand } from "../../lib/plan/auswahl.ts";
import { blockVorbei } from "../../lib/plan/bedienung.ts";
import { jetztHier } from "../../lib/plan/datum.ts";
import { hinweiseFuer, type TagHinweise } from "../../lib/plan/hinweise.ts";
import { vorwahlEreignis } from "../../lib/plan/vorwahl.ts";
import { type Wunsch, wunschZeitraum } from "../../lib/plan/wunsch.ts";
import { useAktion } from "../../lib/use-aktion.ts";
import type { PlanStand } from "../../server/plan/stand.ts";
import { finde, type Gewaehlt, umfeldVon, wahlFuer } from "./plan-daten.ts";
import { istBlatt } from "./use-blatt.ts";

export type PlanZustand = ReturnType<typeof usePlan>;

/** Erkannter Wunsch des Gewählten mit dem Text der Anfrage und dem Kunden (für den Hinweis über der Tafel) */
export type WunschWahl = Wunsch & { text: string; kunde: string };

/** Auswahl (Klick, Doppelklick, Alt+Enter, Escape, Abwahl nach Doppelklick-Zeit) und welcher Eintrag im Drawer steht */
function useAuswahl() {
  const [auswahl, setAuswahl] = useState<AuswahlZustand>(AUSWAHL_LEER);
  const aktuell = useRef(auswahl);
  const [drawer, setDrawer] = useState<string | null>(null);

  const schritt = useCallback((e: AuswahlEreignis) => {
    const r = auswahlSchritt(aktuell.current, e);
    aktuell.current = r.zustand;
    setAuswahl(r.zustand);
    if (r.wirkung === "drawerOeffnen" && "id" in e) setDrawer(e.id);
  }, []);

  // Abwählen nach einem Klick auf die gewählte Karte erst nach der Zeit eines Doppelklicks
  useEffect(() => {
    const id = auswahl.abwahlFuer;
    if (!id) return;
    const t = setTimeout(() => schritt({ typ: "abwahlFaellig", id }), ABWAHL_MS);
    return () => clearTimeout(t);
  }, [auswahl, schritt]);

  // Escape hebt die Wahl auf, solange kein Drawer und kein Dialog offen ist (die schließen sich selbst)
  useEffect(() => {
    function taste(ev: KeyboardEvent) {
      // Menüs und Dialoge (Base UI, ConfirmDialog) schließen sich selbst
      if (ev.key !== "Escape" || drawer || document.querySelector('dialog[open], [role="dialog"], [role="menu"]')) return;
      if (aktuell.current.gewaehlt) schritt({ typ: "aufheben" });
    }
    document.addEventListener("keydown", taste);
    return () => document.removeEventListener("keydown", taste);
  }, [drawer, schritt]);

  return { auswahl, aktuell, drawer, setDrawer, schritt };
}

/** `?besichtigung=`: den Kandidaten einmal wählen (am Handy: Details öffnen); eine unbekannte oder schon eingeplante Anfrage wird übergangen */
function useVorwahl(stand: PlanStand, vorwahl: string | undefined, schritt: (e: AuswahlEreignis) => void) {
  const vorgewaehlt = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!vorwahl || vorgewaehlt.current === vorwahl) return;
    vorgewaehlt.current = vorwahl;
    // Im Effekt, nicht über useBlatt: beim Hydrieren gälte sonst zuerst der Desktop
    const e = vorwahlEreignis(stand.besichtigungKandidaten, vorwahl, istBlatt());
    if (e) schritt(e);
  }, [vorwahl, stand, schritt]);
}

/** „passt“ und „in der Nähe“ je Tag für das Gezogene, sonst das Gewählte */
function useHinweise(stand: PlanStand, wahlSache: Gewaehlt | null) {
  return useMemo(() => {
    const wahl = wahlFuer(stand, wahlSache);
    const je = new Map<string, TagHinweise>();
    // Nur mit einer Wahl (im Browser): abgelaufene Blöcke bekommen kein „passt“
    const jetzt = wahl ? jetztHier() : null;
    const umfeld = umfeldVon(stand);
    if (wahl && jetzt)
      for (const tag of stand.tage)
        je.set(
          tag.datum,
          hinweiseFuer(tag, tag.eintraege, wahl, (b) => blockVorbei(tag.datum, b, stand.planung, jetzt), umfeld),
        );
    return je;
  }, [stand, wahlSache]);
}

/**
 * Wunschzeitraum des gewählten bzw. gezogenen Auftrags (oder der Besichtigung): Tage außerhalb blendet die Tafel ab,
 * darüber steht „Wunsch von …“
 */
function useWunsch(g: Gewaehlt | null) {
  return useMemo((): WunschWahl | null => {
    const k =
      g?.art === "auftrag" ? { text: g.a.wunschzeitraum, kunde: g.a.kunde } : g?.art === "kandidat" ? { text: g.k.wunschzeitraum, kunde: g.k.kunde } : null;
    const w = k?.text ? wunschZeitraum(k.text, jetztHier().heute) : null;
    return k?.text && w ? { ...w, text: k.text, kunde: k.kunde } : null;
  }, [g]);
}

/**
 * Führt eine Änderung aus und lädt danach den Stand des Servers; Fehler stehen als Meldung über der Tafel.
 * Läuft schon eine, geschieht nichts (ein zweiter Zug oder Menüpunkt während des Ladens).
 */
function useAusfuehren() {
  const router = useRouter();
  const aktion = useAktion();
  const laeuft = useRef(false);
  const ausfuehren = async (arbeit: () => Promise<unknown>): Promise<boolean> => {
    if (laeuft.current) return false;
    laeuft.current = true;
    try {
      return await aktion.run(async () => {
        try {
          await arbeit();
        } finally {
          await router.invalidate();
        }
      });
    } finally {
      laeuft.current = false;
    }
  };
  return { aktion, laeuft, ausfuehren };
}

export function usePlan(stand: PlanStand, vorwahl?: string) {
  const { auswahl, aktuell, drawer, setDrawer, schritt } = useAuswahl();
  const { aktion, laeuft, ausfuehren } = useAusfuehren();
  // Beim Ziehen zeigt die Tafel „passt“ und „in der Nähe“ für das Gezogene statt für das Gewählte
  const [gezogen, setGezogen] = useState<string | null>(null);

  // Nach dem Neuladen kann die gewählte Sache fehlen (eingeplant, gelöscht): dann gilt nichts als gewählt
  const gewaehlt = useMemo(() => finde(stand, auswahl.gewaehlt), [stand, auswahl.gewaehlt]);
  const imDrawer = useMemo(() => finde(stand, drawer), [stand, drawer]);
  useEffect(() => {
    if (aktuell.current.gewaehlt && !gewaehlt) schritt({ typ: "aufheben" });
  }, [gewaehlt, schritt, aktuell]);
  useVorwahl(stand, vorwahl, schritt);

  const fuerHinweise = useMemo(() => finde(stand, gezogen) ?? gewaehlt, [stand, gezogen, gewaehlt]);
  const hinweise = useHinweise(stand, fuerHinweise);
  const wunsch = useWunsch(fuerHinweise);

  return {
    stand,
    gewaehlt,
    gewaehltSchluessel: gewaehlt ? auswahl.gewaehlt : null,
    hinweise,
    wunsch,
    schritt,
    gezogen,
    setGezogen,
    drawer: imDrawer,
    drawerZu: () => setDrawer(null),
    ausfuehren,
    busy: aktion.busy,
    /** Läuft gerade eine Änderung samt Neuladen? Dann nimmt ausfuehren nichts an */
    laeuftGerade: () => laeuft.current,
    meldung: aktion.meldung,
    meldungWeg: () => aktion.setMeldung(null),
    /** Hinweis ohne Serveraufruf (z. B. Ablegen auf einem gesperrten Tag) als Meldung über der Tafel */
    melde: (text: string, ton: "danger" | "ok" = "danger") => aktion.setMeldung({ ton, text }),
  };
}
