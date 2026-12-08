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

type Kennung = { name?: string; code?: string; constraint?: string };

/** Name, Code und Constraint eines Fehlers (Postgres: code, constraint_name); nie die Meldung, sie kann Parameter enthalten */
function kennung(fehler: unknown): Kennung {
  if (typeof fehler !== "object" || fehler === null) return { name: typeof fehler };
  const f = fehler as { name?: unknown; code?: unknown; constraint_name?: unknown; constraint?: unknown };
  const text = (wert: unknown) => (typeof wert === "string" || typeof wert === "number" ? String(wert) : undefined);
  return { name: text(f.name), code: text(f.code), constraint: text(f.constraint_name) ?? text(f.constraint) };
}

/** Nur die Zeilen „at …“ des Stacks: Die erste Zeile wiederholt die Meldung, und die kann Daten von Kunden enthalten */
function stelle(fehler: unknown): string | undefined {
  if (!(fehler instanceof Error) || !fehler.stack) return undefined;
  const zeilen = fehler.stack.split("\n").filter((z) => /^\s+at /.test(z));
  return zeilen.length > 0 ? zeilen.slice(0, 10).join("\n") : undefined;
}

/**
 * Was über einen unerwarteten Fehler ins Log geht: Fehler-ID, Name, Code, Constraint, dieselben Angaben zur Ursache (Drizzle
 * verpackt den Fehler von Postgres in `cause`) und die Stelle im Code. Meldung und Parameter einer Abfrage fehlen absichtlich:
 * Sie können Name, Telefon oder Adresse eines Kunden enthalten.
 */
export function logDaten(fehlerId: string, fehler: unknown): Record<string, unknown> {
  const ursache = fehler instanceof Error && fehler.cause !== undefined ? kennung(fehler.cause) : undefined;
  return { fehlerId, ...kennung(fehler), ...(ursache ? { ursache } : {}), stelle: stelle(fehler) };
}

/**
 * Für die Routen des Kundenteils (/api/kunde/…): Ein unerwarteter Fehler wird zur Antwort 500 mit allgemeiner Meldung und Fehler-ID,
 * statt bis zum Framework durchzuschlagen. Das schriebe den ganzen Fehler samt Abfrage-Parametern ins Log, und die Antwort käme
 * ohne die Sicherheits-Kopfzeilen der Middleware (teil.ts). Ins Log gehen nur die Metadaten aus logDaten.
 */
export function kundenFehlerAntwort(fehler: unknown, kopf: Record<string, string> = {}, log: (text: string, daten: unknown) => void = console.error): Response {
  const fehlerId = neueFehlerId();
  log("Unerwarteter Fehler im Kundenteil", logDaten(fehlerId, fehler));
  const meldung = `Leider ist ein Fehler aufgetreten. Bitte versuchen Sie es später noch einmal. Falls es wieder passiert, nennen Sie mir bitte die Fehler-ID ${fehlerId}.`;
  return Response.json({ meldung }, { status: 500, headers: kopf });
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
  log("Unerwarteter Fehler in einer Server Function", logDaten(fehlerId, fehler));
  return browserFehler(internerFehler(fehlerId));
}
