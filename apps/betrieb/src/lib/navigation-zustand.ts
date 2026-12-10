// Portiert aus apps/web/src/routes/_app.tsx (Haben): useRailState, useNavTipEscape, useMobileMenuEscape; und aus
// apps/web/src/lib/use-einklapp-kuerzel.ts. Ohne Flyouts und Firmen, die Betrieb nicht hat; das Kürzel der Schnellsuche steht in
// components/Schnellsuche.tsx.
import { type RefObject, useEffect, useState, useSyncExternalStore } from "react";
import type { FlyoutWeg } from "./flyout-logik.ts";
import { readNavCollapsed, schalteNavUm, setzeNavPfad, subscribeNavCollapsed } from "./nav-rail.ts";
import { isDialogOpen } from "../components/ConfirmDialog.tsx";
import { EINKLAPP_KUERZEL, passtTaste } from "./tastatur.ts";

/** Ab dieser Breite steht die Seitenleiste neben der Seite (innen.css) */
export const DESKTOP_MEDIA = "(min-width: 861px)";
/** Wo getippt wird: Dort gelten Kürzel ohne Strg/⌘ nicht */
export const FELD = 'input, select, textarea, [contenteditable], [role="combobox"]';

/** Zustand der eingeklappten Leiste; welche Fassung zu sehen ist, entscheidet allein CSS ([data-nav] und die Breite) */
export function useEingeklappt(): boolean {
  return useSyncExternalStore(subscribeNavCollapsed, readNavCollapsed, () => false);
}

/** Welches Gruppen-Flyout offen ist (höchstens eins); beim Ausklappen der Leiste und beim Wechsel zum Handy schließt es */
export function useFlyoutZustand(eingeklappt: boolean) {
  const [openFlyout, setOpenFlyout] = useState<{ key: string; weg: FlyoutWeg } | null>(null);
  useEffect(() => {
    if (!eingeklappt) setOpenFlyout(null);
    const mq = window.matchMedia(DESKTOP_MEDIA);
    const zu = () => setOpenFlyout(null);
    mq.addEventListener("change", zu);
    return () => mq.removeEventListener("change", zu);
  }, [eingeklappt]);
  return {
    openFlyout,
    onFlyoutOpen: (key: string, weg: FlyoutWeg) => setOpenFlyout({ key, weg }),
    onFlyoutClose: (key: string) => setOpenFlyout((offen) => (offen?.key === key ? null : offen)),
  };
}

/**
 * Strg+B bzw. ⌘+B klappt am Desktop die Seitenleiste ein und aus; nicht in Feldern (dort ist es Fett).
 * Verschwindet die Fassung mit dem Fokus, geht er auf den Knopf der sichtbaren (WCAG 2.4.3).
 */
/** Strg+B wirkt nur am Desktop, nicht in Feldern (dort ist es Fett) und nicht über einem offenen Dialog */
export function einklappenErlaubt(lage: { desktop: boolean; imFeld: boolean; imDialog: boolean }): boolean {
  return lage.desktop && !lage.imFeld && !lage.imDialog;
}

/** Führt `aendern` aus; verschwindet dabei die Fassung mit dem Fokus, geht er auf den Knopf der sichtbaren */
function umschaltenMitFokus(aendern: () => unknown): void {
  const fokusInFassung = document.activeElement?.closest(".nav-variante");
  const vorher = readNavCollapsed();
  aendern();
  const eingeklappt = readNavCollapsed();
  if (fokusInFassung && eingeklappt !== vorher) {
    document.querySelector<HTMLElement>(`.nav-variante-${eingeklappt ? "rail" : "voll"} .nav-collapse-btn`)?.focus();
  }
}

/** Auf Anfrage-Seiten klappt die Leiste von selbst ein (ohne die Vorliebe zu ändern); beim Verlassen gilt die Vorliebe wieder */
export function useNavPfad(pfad: string): void {
  useEffect(() => umschaltenMitFokus(() => setzeNavPfad(pfad)), [pfad]);
}

export function useEinklappKuerzel(): void {
  useEffect(() => {
    const desktop = window.matchMedia(DESKTOP_MEDIA);
    function taste(event: KeyboardEvent) {
      if (!passtTaste(event, EINKLAPP_KUERZEL)) return;
      const imFeld = event.target instanceof Element && event.target.closest(FELD) !== null;
      if (!einklappenErlaubt({ desktop: desktop.matches, imFeld, imDialog: isDialogOpen() })) return;
      event.preventDefault();
      umschaltenMitFokus(schalteNavUm);
    }
    window.addEventListener("keydown", taste);
    return () => window.removeEventListener("keydown", taste);
  }, []);
}

/** Esc blendet den Hinweis eines Symbols der eingeklappten Leiste aus (WCAG 1.4.13); er kommt zurück, wenn der Zeiger das Symbol verlässt */
export function useNavTipEscape(): void {
  useEffect(() => {
    const root = document.documentElement;
    const desktop = window.matchMedia("not all and (max-width: 860px)");
    let ausgeblendet: Element[] = [];
    const taste = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || root.dataset.navTip === "aus" || !root.dataset.nav || !desktop.matches) return;
      const anker = [...document.querySelectorAll(".nav-tip-anker:is(:hover, :focus-visible)")];
      if (anker.length === 0) return;
      event.preventDefault();
      event.stopPropagation();
      ausgeblendet = anker;
      root.dataset.navTip = "aus";
    };
    const wieder = () => {
      ausgeblendet = [];
      delete root.dataset.navTip;
    };
    const zeigerRaus = (event: PointerEvent) => {
      const ziel = event.relatedTarget as Node | null;
      if (ausgeblendet.some((anker) => anker.contains(ziel) || anker.matches(":focus-visible"))) return;
      wieder();
    };
    window.addEventListener("keydown", taste, true);
    document.addEventListener("focusin", wieder);
    document.addEventListener("pointerout", zeigerRaus);
    return () => {
      window.removeEventListener("keydown", taste, true);
      document.removeEventListener("focusin", wieder);
      document.removeEventListener("pointerout", zeigerRaus);
    };
  }, []);
}

/** Esc schließt das Menü am Handy und gibt den Fokus an den Knopf zurück */
export function useMobileMenuEscape(menuOpen: boolean, onClose: () => void, toggle: RefObject<HTMLButtonElement | null>): void {
  useEffect(() => {
    if (!menuOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose();
      toggle.current?.focus();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [menuOpen, onClose, toggle]);
}

export { schalteNavUm };
