// Server Functions zum Versand eines Angebots: nur der Inhaber, Eingaben mit Zod und deutschen Meldungen geprüft. Die Logik liegt in
// server/versand/.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { db } from "../db/index.ts";
import { pruefe } from "../einstellungen/schema.ts";
import { fehlerMiddleware, inhaberMiddleware } from "../middleware.ts";
import { meldungErledigt } from "../versand/auftrag-karte.ts";
import { neueVorschlaege, neueVorschlaegeEingabe } from "../versand/neue-vorschlaege.ts";
import { versandSeite } from "../versand/seite.ts";
import { auftragStornieren, stornoEingabe } from "../versand/storno.ts";
import { annahmeErneutVerarbeiten, bestaetigungErneutSenden, bestaetigungZugestellt } from "../versand/bestaetigung-hand.ts";
import { angebotVersenden, versandEingabe } from "../versand/versenden.ts";
import { terminAusschnitt } from "../versand/vorschlaege.ts";
import { zusageEingabe, zusageEintragen } from "../versand/zusage.ts";

const MIDDLEWARE = [inhaberMiddleware, fehlerMiddleware];

const id = z.guid("Die ID ist ungültig");
const ausschnittEingabe = z.object({
  angebotId: id,
  montag: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Das Datum ist ungültig"),
});

/** Karte „Versenden“: Kundenart, Wunsch, Wochenausschnitt, Vorschau der Mail, Stand nach dem Versand */
export const versandSeiteFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => versandSeite(db, data));

/** Wochenausschnitt (zwei Wochen ab Montag) mit den freien Blöcken für das Angebot, zum Blättern */
export const freieTermineFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator((eingabe: unknown) => pruefe(ausschnittEingabe, eingabe))
  .handler(async ({ data }) => terminAusschnitt(db, data.angebotId, data.montag));

/** Verschickt das Angebot; eine gescheiterte Mail ist kein Fehler (`ok: false` mit Grund, der Versand bleibt) */
export const angebotVersendenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator((eingabe: unknown) => pruefe(versandEingabe, eingabe))
  .handler(async ({ data }) => angebotVersenden(db, data));

/** Der Kunde hat am Telefon, per E-Mail oder persönlich zugesagt: Annahme eintragen und verarbeiten (Auftrag, Haben, Bestätigung) */
export const zusageEintragenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator((eingabe: unknown) => pruefe(zusageEingabe, eingabe))
  .handler(async ({ data }) => zusageEintragen(db, data));

/** „Übergeben“: Die Bestätigung hat der Inhaber dem Kunden auf Papier gegeben. Eingabe: die ID des Angebots */
export const bestaetigungZugestelltFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => bestaetigungZugestellt(db, data));

/** „Bestätigung erneut senden“ (ID des Angebots): ein neuer Versuch, auch nachdem der Lauf aufgegeben hat; gescheitert: `ok: false` */
export const bestaetigungErneutFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => bestaetigungErneutSenden(db, data));

/**
 * „Jetzt noch einmal versuchen“ (ID des Angebots; welche Annahme dazugehört, liest der Server): legt den Auftrag zu einer hängenden
 * Annahme sofort an und macht mit Haben und Bestätigung weiter; gescheitert: `ok: false` mit Grund
 */
export const annahmeVerarbeitenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => annahmeErneutVerarbeiten(db, data));

/** „Auftrag stornieren“ mit Grund: Tafel, Versand und Meldungen in einer Transaktion, danach Haben und die Mail an den Kunden */
export const auftragStornierenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator((eingabe: unknown) => pruefe(stornoEingabe, eingabe))
  .handler(async ({ data }) => auftragStornieren(db, data));

/** „Neue Terminvorschläge schicken“: 1 bis 3 freie Termine ersetzen die bisherigen, der Kunde bekommt eine Mail mit Link */
export const neueVorschlaegeFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator((eingabe: unknown) => pruefe(neueVorschlaegeEingabe, eingabe))
  .handler(async ({ data }) => neueVorschlaege(db, data));

const erledigtEingabe = z.object({ anfrageId: id, meldungId: id });

/** „Erledigt“ an einer Meldung des Kunden; die Meldung muss zu dieser Anfrage gehören */
export const meldungErledigtFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator((eingabe: unknown) => pruefe(erledigtEingabe, eingabe))
  .handler(async ({ data }) => meldungErledigt(db, data));
