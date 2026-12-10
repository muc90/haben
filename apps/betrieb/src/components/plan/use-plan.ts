// Zustand der Plantafel im Browser: Auswahl (Klick, Doppelklick, Alt+Enter, Escape), offener Drawer, Hinweise „passt“ und
// „in der Nähe“ für die gewählte Sache, Aktionen mit Fehleranzeige. Nach jeder Aktion lädt der Router den Stand des Servers neu.
import { useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ABWAHL_MS, AUSWAHL_LEER, type AuswahlEreignis, auswahlSchritt, type AuswahlZustand } from "../../lib/plan/auswahl.ts";
import { blockVorbei } from "../../lib/plan/bedienung.ts";
import { jetztHier } from "../../lib/plan/datum.ts";
import { hinweiseFuer, type TagHinweise } from "../../lib/plan/hinweise.ts";
import { vorwahlSchluessel } from "../../lib/plan/vorwahl.ts";
import { type Wunsch, wunschZeitraum } from "../../lib/plan/wunsch.ts";
import { useAktion } from "../../lib/use-aktion.ts";
import type { PlanStand } from "../../server/plan/stand.ts";
import { finde, umfeldVon, wahlFuer } from "./plan-daten.ts";

export type PlanZustand = ReturnType<typeof usePlan>;

/** Erkannter Wunsch des Gewählten mit dem Text der Anfrage und dem Kunden (für den Hinweis über der Tafel) */
export type WunschWahl = Wunsch & { text: string; kunde: string };

export function usePlan(stand: PlanStand, vorwahl?: string) {
  const router = useRouter();
  const aktion = useAktion();
  const [auswahl, setAuswahl] = useState<AuswahlZustand>(AUSWAHL_LEER);
  const aktuell = useRef(auswahl);
  const [drawer, setDrawer] = useState<string | null>(null);
  // Beim Ziehen zeigt die Tafel „passt“ und „in der Nähe“ für das Gezogene statt für das Gewählte
  const [gezogen, setGezogen] = useState<string | null>(null);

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

  // Nach dem Neuladen kann die gewählte Sache fehlen (eingeplant, gelöscht): dann gilt nichts als gewählt
  const gewaehlt = useMemo(() => finde(stand, auswahl.gewaehlt), [stand, auswahl.gewaehlt]);
  const imDrawer = useMemo(() => finde(stand, drawer), [stand, drawer]);
  // Fehlt die gewählte Sache nach dem Neuladen (eingeplant, gelöscht), gilt nichts mehr als gewählt
  useEffect(() => {
    if (aktuell.current.gewaehlt && !gewaehlt) schritt({ typ: "aufheben" });
  }, [gewaehlt, schritt]);

  // `?besichtigung=`: den Kandidaten einmal wählen; eine unbekannte oder schon eingeplante Anfrage wird übergangen
  const vorgewaehlt = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!vorwahl || vorgewaehlt.current === vorwahl) return;
    vorgewaehlt.current = vorwahl;
    const s = vorwahlSchluessel(stand.besichtigungKandidaten, vorwahl);
    if (s) schritt({ typ: "klick", id: s, anzahl: 1 });
  }, [vorwahl, stand, schritt]);

  const hinweise = useMemo(() => {
    const wahl = wahlFuer(stand, finde(stand, gezogen) ?? gewaehlt);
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
  }, [stand, gewaehlt, gezogen]);

  // Wunschzeitraum des gewählten bzw. gezogenen Auftrags (oder der Besichtigung): Tage außerhalb blendet die Tafel ab,
  // darüber steht „Wunsch von …“
  const wunsch = useMemo((): WunschWahl | null => {
    const g = finde(stand, gezogen) ?? gewaehlt;
    const k =
      g?.art === "auftrag" ? { text: g.a.wunschzeitraum, kunde: g.a.kunde } : g?.art === "kandidat" ? { text: g.k.wunschzeitraum, kunde: g.k.kunde } : null;
    const w = k?.text ? wunschZeitraum(k.text, jetztHier().heute) : null;
    return k?.text && w ? { ...w, text: k.text, kunde: k.kunde } : null;
  }, [stand, gewaehlt, gezogen]);

  /**
   * Führt eine Änderung aus und lädt danach den Stand des Servers; Fehler stehen als Meldung über der Tafel.
   * Läuft schon eine, geschieht nichts (ein zweiter Zug oder Menüpunkt während des Ladens).
   */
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
