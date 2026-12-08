// Nach apps/web/src/server/errors.ts und middleware.ts (Haben): Fachfehler mit ihrer Meldung, alles andere als „Interner Fehler“
import { isNotFound, isRedirect } from "@tanstack/react-router";
import { EingabeFehler } from "./einstellungen/schema.ts";

/** „Interner Fehler“ mit der Fehler-ID der Zeile im Server-Log, damit der Betreiber sie findet */
export const internerFehler = (fehlerId: string) => `Interner Fehler (Fehler-ID ${fehlerId}). Details stehen im Server-Log.`;

const neueFehlerId = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("");

/** Fehler ohne Stack für den Browser */
function browserFehler(meldung: string): Error {
  const fehler = new Error(meldung);
  delete fehler.stack;
  return fehler;
}

/** Der Validator von TanStack Start wirft bei Zod-Schemas einen Error mit den Issues als JSON */
function validatorMeldung(fehler: unknown): string | undefined {
  if (!(fehler instanceof Error) || fehler.constructor !== Error || !fehler.message.startsWith("[")) return undefined;
  try {
    const issues: unknown = JSON.parse(fehler.message);
    if (Array.isArray(issues) && issues.length > 0 && issues.every((i) => typeof i?.message === "string")) return "Die Eingabe ist ungültig.";
  } catch {
    // kein JSON
  }
  return undefined;
}

/**
 * Übersetzt einen Fehler aus Validator oder Handler für den Browser: EingabeFehler mit ihrer Meldung, eine gescheiterte Prüfung
 * des Validators als „Die Eingabe ist ungültig.“, alles andere als „Interner Fehler“ mit Fehler-ID; die Einzelheiten stehen im Log.
 */
export function fuerBrowser(fehler: unknown, log: (text: string, daten: unknown) => void = console.error): unknown {
  if (isRedirect(fehler) || isNotFound(fehler)) return fehler;
  if (fehler instanceof EingabeFehler) return browserFehler(fehler.message);
  const ungueltig = validatorMeldung(fehler);
  if (ungueltig) return browserFehler(ungueltig);
  const fehlerId = neueFehlerId();
  log("Unerwarteter Fehler in einer Server Function", { fehlerId, fehler });
  return browserFehler(internerFehler(fehlerId));
}
