const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type TurnstilePruefung = (token: string, ip: string) => Promise<boolean>;

/** Prüft das Token bei Cloudflare; jeder Fehler (Netz, Zeitüberschreitung, falsche Antwort) gilt als nicht bestanden */
export function turnstilePruefung(secret: string, abrufen: typeof fetch = fetch): TurnstilePruefung {
  return async (token, ip) => {
    try {
      const antwort = await abrufen(SITEVERIFY, {
        method: "POST",
        body: new URLSearchParams({ secret, response: token, remoteip: ip }),
        signal: AbortSignal.timeout(5_000),
      });
      if (!antwort.ok) return false;
      const daten = (await antwort.json()) as { success?: unknown };
      return daten.success === true;
    } catch {
      return false;
    }
  };
}
