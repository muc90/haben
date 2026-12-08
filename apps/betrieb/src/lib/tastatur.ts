// Portiert aus apps/web/src/lib/tastatur.ts (Haben): nur, was die Navigation braucht
import { useSyncExternalStore } from "react";

/** „mod“ ist am Mac und auf iPhone/iPad die Befehlstaste (⌘), sonst Strg. Angezeigt wird ein Kürzel nur über `Kuerzel`, nie fest als „Strg“ oder „⌘“. */
export type Taste = "mod" | (string & {});

type NavigatorWie = { userAgentData?: { platform?: string }; platform?: string; userAgent?: string };

/** Ob das Gerät von Apple ist; ohne Browser (SSR) false: Der Server zeigt „Strg“ */
export function istApple(nav: NavigatorWie | undefined = globalThis.navigator): boolean {
  if (!nav) return false;
  const plattform = nav.userAgentData?.platform || nav.platform || nav.userAgent || "";
  return /Mac|iPhone|iPad|iPod/i.test(plattform);
}

/** Beschriftung je Taste, so wie sie auf der Tastatur steht */
export function tastenNamen(tasten: readonly Taste[], apple: boolean): string[] {
  return tasten.map((taste) => (taste === "mod" ? (apple ? "⌘" : "Strg") : taste));
}

/** Wert für aria-keyshortcuts: „mod“ gilt mit Strg und mit der Befehlstaste */
export function ariaKuerzel(tasten: readonly Taste[]): string {
  if (!tasten.includes("mod")) return tasten.join("+");
  const mit = (statt: string) => tasten.map((taste) => (taste === "mod" ? statt : taste)).join("+");
  return `${mit("Control")} ${mit("Meta")}`;
}

/** Ob ein Tastendruck die Taste mit „mod“ trifft (Strg oder ⌘, kein Alt, kein Umschalt); Port von passtTaste in lib/tastenkuerzel.ts */
export function passtTaste(event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">, tasten: readonly Taste[]): boolean {
  const mod = tasten.includes("mod");
  const taste = tasten.at(-1) ?? "";
  if (event.altKey || (event.ctrlKey || event.metaKey) !== mod) return false;
  return !event.shiftKey && event.key.toLowerCase() === taste.toLowerCase();
}

/** Seitenleiste ein- und ausklappen (EINKLAPP_KUERZEL in Haben) */
export const EINKLAPP_KUERZEL: readonly Taste[] = ["mod", "B"];

const nieAendern = () => () => {};

/** Ob Apple; beim Rendern auf dem Server und beim Hydrieren false, danach der Wert des Browsers */
export function useApple(): boolean {
  return useSyncExternalStore(nieAendern, istApple, () => false);
}
