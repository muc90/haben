// Klick auf einen Tag der Zeitleiste: einfacher Klick → Woche (nach TAGKLICK_MS), Doppelklick → Tag im Drawer,
// Enter → Woche, Alt+Enter → Tag. Strg/Cmd/Umschalt und die mittlere Taste bleiben beim Browser (neuer Tab sofort).
import { useNavigate } from "@tanstack/react-router";
import { type KeyboardEvent, type MouseEvent, useEffect, useRef } from "react";
import { planSuche } from "../../lib/plan/ansicht.ts";
import { TAGKLICK_LEER, TAGKLICK_MS, type TagKlickEreignis, tagKlickSchritt } from "../../lib/plan/tagklick.ts";
import { montagVon } from "../../lib/plan/woche.ts";
import { merkeFokusTag } from "./fokus.ts";

export type TagKlick = { klick: (ev: MouseEvent, datum: string) => void; taste: (ev: KeyboardEvent, datum: string) => void };

/** `von`: erster Tag der Zeitleiste; ändert er sich (‹ › oder Heute), fällt ein wartender Klick weg */
export function useTagKlick(heuteMontag: string, zeigeTag: ((datum: string) => void) | undefined, von?: string): TagKlick {
  const navigate = useNavigate();
  const zustand = useRef(TAGKLICK_LEER);
  const uhr = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Beim Verlassen der Zeitleiste fällt ein wartender Klick weg
  useEffect(
    () => () => {
      if (uhr.current) clearTimeout(uhr.current);
    },
    [],
  );
  const halt = () => {
    if (uhr.current) clearTimeout(uhr.current);
    uhr.current = null;
  };
  // Geblättert: ein Klick aus dem alten Zeitraum öffnet nicht 250 ms später doch noch dessen Woche
  // biome-ignore lint/correctness/useExhaustiveDependencies: läuft bei jedem neuen Zeitraum
  useEffect(() => {
    halt();
    zustand.current = TAGKLICK_LEER;
  }, [von]);

  function schritt(e: TagKlickEreignis) {
    const r = tagKlickSchritt(zustand.current, e);
    zustand.current = r.zustand;
    if (r.wirkung !== null || e.typ !== "faellig") halt();
    if (r.wirkung === "warten") uhr.current = setTimeout(() => schritt({ typ: "faellig", datum: e.datum }), TAGKLICK_MS);
    if (r.wirkung === "woche") {
      merkeFokusTag(e.datum);
      void navigate({ to: "/plan", search: planSuche({ montag: montagVon(e.datum), heuteMontag, ansicht: "woche", tag: e.datum }) });
    }
    if (r.wirkung === "tag") zeigeTag?.(e.datum);
    return r.wirkung;
  }

  return {
    klick(ev, datum) {
      if (ev.button !== 0) return;
      const wirkung = schritt({ typ: "klick", datum, anzahl: ev.detail, neuerTab: ev.metaKey || ev.ctrlKey || ev.shiftKey });
      if (wirkung !== "browser") ev.preventDefault();
    },
    taste(ev, datum) {
      if (ev.key !== "Enter" || !ev.altKey || !zeigeTag) return;
      ev.preventDefault();
      schritt({ typ: "tagTaste", datum });
    },
  };
}
