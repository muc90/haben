import { createMiddleware } from "@tanstack/react-start";
import { env } from "./env.ts";

export type Teil = "innen" | "kunde";

const NICHT_GEFUNDEN = "Nicht gefunden";

/**
 * Pfad so, wie ihn der Router sieht: einmal dekodiert, `.` und `..` aufgelöst, doppelte `/` zusammengefasst.
 * Gibt null zurück, wenn der Pfad mehrdeutig ist (nicht dekodierbar, kodierter Schrägstrich oder Rückwärtsschrägstrich,
 * NUL, Steuerzeichen, doppelt kodiert); solche Pfade sind nie erlaubt, statt dass der Server rät.
 */
export function normalisiere(rawPath: string): string | null {
  if (/%(2f|5c|00)/i.test(rawPath)) return null;
  let dekodiert: string;
  try {
    dekodiert = decodeURIComponent(rawPath);
  } catch {
    return null;
  }
  // biome-ignore lint/suspicious/noControlCharactersInRegex: Steuerzeichen und NUL sind hier gerade gesucht
  if (/[\\%\u0000-\u001f\u007f]/.test(dekodiert)) return null;
  const segmente: string[] = [];
  for (const segment of dekodiert.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") segmente.pop();
    else segmente.push(segment);
  }
  return `/${segmente.join("/")}`;
}

const istKundenPfad = (pfad: string) => pfad === "/k" || pfad.startsWith("/k/") || pfad === "/api/kunde" || pfad.startsWith("/api/kunde/");

/**
 * Darf dieser Teil den Pfad ausliefern? Kunde: nur `/gesund`, `/k…`, `/api/kunde/…`, `/assets/…`, und nur in Kleinschreibung.
 * Innen: alles außer den Pfaden des Kundenteils. Der Router findet Seiten auch unter anderer Groß- und Kleinschreibung, deshalb
 * sperrt der Innenteil die Kundenpfade ohne Rücksicht darauf; der Kundenteil lässt nur die genaue Schreibweise durch.
 */
export function pfadErlaubt(teil: Teil, rawPath: string): boolean {
  const pfad = normalisiere(rawPath);
  if (pfad === null) return false;
  if (teil === "innen") return !istKundenPfad(pfad.toLowerCase());
  return pfad === "/gesund" || istKundenPfad(pfad) || pfad.startsWith("/assets/");
}

/**
 * Antwort mit den Kopfzeilen für alle Antworten; `/assets/` darf zwischengespeichert werden, alles andere nicht.
 * Innenteil: nur von derselben Origin einbettbar (wie Haben). Kundenteil: nie einbettbar, nicht indexierbar, ohne Referrer.
 * Eine schon vorhandene CSP bleibt unverändert.
 */
export function mitSicherheitsHeadern(response: Response, pathname: string, teil: Teil): Response {
  const kopie = new Response(response.body, response);
  kopie.headers.set("X-Content-Type-Options", "nosniff");
  if (teil === "kunde") {
    kopie.headers.set("Referrer-Policy", "no-referrer");
    kopie.headers.set("X-Robots-Tag", "noindex");
    kopie.headers.set("X-Frame-Options", "DENY");
    if (!kopie.headers.has("content-security-policy")) kopie.headers.set("Content-Security-Policy", "frame-ancestors 'none'");
  } else {
    kopie.headers.set("Referrer-Policy", "same-origin");
    if (!kopie.headers.has("content-security-policy")) kopie.headers.set("Content-Security-Policy", "frame-ancestors 'self'");
  }
  if (!pathname.startsWith("/assets/") && !kopie.headers.has("cache-control")) kopie.headers.set("Cache-Control", "private, no-store");
  return kopie;
}

/**
 * Erste Anfrage-Middleware: Der Kundenteil liefert nur seine Pfade aus, der Innenteil nicht die des Kundenteils.
 * Geprüft wird der Pfad aus der Adresse der Anfrage, vor jeder Weiterverarbeitung. Der Router dekodiert diesen Pfad genau
 * einmal (decodePath), `new URL` hat `.`/`..` und `\` schon aufgelöst; normalisiere() tut dasselbe und weist alles Mehrdeutige ab.
 */
export const teilMiddleware = createMiddleware().server(async ({ request, next }) => {
  const pathname = new URL(request.url).pathname;
  const teil = env().teil;
  if (!pfadErlaubt(teil, pathname)) {
    return mitSicherheitsHeadern(new Response(NICHT_GEFUNDEN, { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } }), pathname, teil);
  }
  const result = await next();
  return { ...result, response: mitSicherheitsHeadern(result.response, pathname, teil) };
});
