// Server Functions der Plantafel: nur der Inhaber (inhaberMiddleware), Eingaben mit Zod und deutschen Meldungen geprüft.
// Die Logik und die Tagsperre liegen in server/plan/. Nach jeder Änderung verschwinden belegte Blöcke aus offenen Terminvorschlägen.
// Den Termin auf „Ihr Auftrag“ ziehen die Änderungen selbst nach (versand/termin-spiegel.ts); die Mail an den Kunden nach dem
// Verschieben oder Einplanen geht nur, wenn der Inhaber es auf der Tafel wählt (versand/termin-geaendert.ts).
import { createMiddleware, createServerFn } from "@tanstack/react-start";
import type { z } from "zod";
import { db } from "../db/index.ts";
import { pruefe } from "../einstellungen/schema.ts";
import { fehlerMiddleware, inhaberMiddleware } from "../middleware.ts";
import { dauerSetzen, ganzerTag, teilen } from "../plan/einsatz.ts";
import {
  abwesenheitEingabe,
  abwesenheitIdEingabe,
  ausfallEingabe,
  besichtigungEingabe,
  blockiertTageEingabe,
  blockiertZeitEingabe,
  blockStatusEingabe,
  dauerEingabe,
  eintragIdEingabe,
  einplanenEingabe,
  ersetzenEingabe,
  ganzerTagEingabe,
  mittagEingabe,
  reihenfolgeEingabe,
  standEingabe,
  teilenEingabe,
  verschiebenEingabe,
} from "../plan/eingabe.ts";
import { einplanen, eintragLoeschen, reihenfolge, verschieben, zurueck } from "../plan/eintraege.ts";
import { planStand } from "../plan/stand.ts";
import { auftragVonEintrag, nachTafelInformieren } from "../versand/termin-geaendert.ts";
import { vorschlaegeAbgleichen } from "../versand/vorschlaege.ts";
import {
  abwesenheitEintragen,
  abwesenheitLoeschen,
  besichtigungEintragen,
  blockiertEintragenTage,
  blockiertZeit,
  blockStatus,
  durchTerminErsetzen,
  mittagspause,
  tagFaelltAus,
} from "../plan/tag.ts";

/** Zuerst die Sitzung, dann übersetzt fehlerMiddleware jeden Fehler für den Browser */
const MIDDLEWARE = [inhaberMiddleware, fehlerMiddleware];

/**
 * Nach einer gelungenen Änderung der Tafel: Vorschläge offener Versände, deren Block nicht mehr frei ist, verschwinden (Spec §6.3,
 * „Trägt der Inhaber selbst einen Termin ein …“). Scheitert der Abgleich, bleibt die Änderung gültig; der nächste holt ihn nach.
 */
const vorschlaegeMiddleware = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const ergebnis = await next();
  try {
    await vorschlaegeAbgleichen(db);
  } catch (fehler) {
    console.error("Terminvorschläge ließen sich nicht abgleichen", { fehler: fehler instanceof Error ? fehler.name : typeof fehler });
  }
  return ergebnis;
});

/** Für jede ändernde Function: wie MIDDLEWARE, danach der Abgleich der Vorschläge */
const AENDERND = [inhaberMiddleware, fehlerMiddleware, vorschlaegeMiddleware];

/** Prüft mit dem Schema und wirft die erste Meldung als EingabeFehler (deutsch, wörtlich an den Browser) */
const mit =
  <T>(schema: z.ZodType<T>) =>
  (eingabe: unknown): T =>
    pruefe(schema, eingabe);

/** Stand der Tafel von … bis … (höchstens 62 Tage) */
export const planStandFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(mit(standEingabe))
  .handler(async ({ data }) => planStand(db, data.von, data.bis));

/**
 * Mit `kundeInformieren` bekommt der Kunde eines angenommenen Auftrags „Ihr neuer Termin“ (`mail`: Ergebnis, null: keine Mail); `frist`:
 * der Einsatz liegt in der Widerrufsfrist (Warnung, kein Verbot)
 */
export const einplanenFn = createServerFn({ method: "POST" })
  .middleware(AENDERND)
  .validator(mit(einplanenEingabe))
  .handler(async ({ data }) => {
    const r = await einplanen(db, data);
    return { ...r, ...(await nachTafelInformieren(db, data.auftragId, data.kundeInformieren === true)) };
  });

/** Wie einplanenFn: Der Termin auf „Ihr Auftrag“ folgt immer, die Mail nur mit `kundeInformieren` */
export const verschiebenFn = createServerFn({ method: "POST" })
  .middleware(AENDERND)
  .validator(mit(verschiebenEingabe))
  .handler(async ({ data }) => {
    await verschieben(db, data);
    return nachTafelInformieren(db, await auftragVonEintrag(db, data.eintragId), data.kundeInformieren === true);
  });

export const reihenfolgeFn = createServerFn({ method: "POST" })
  .middleware(AENDERND)
  .validator(mit(reihenfolgeEingabe))
  .handler(async ({ data }) => reihenfolge(db, data.eintragId, data.richtung));

export const zurueckFn = createServerFn({ method: "POST" })
  .middleware(AENDERND)
  .validator(mit(eintragIdEingabe))
  .handler(async ({ data }) => zurueck(db, data.eintragId));

export const teilenFn = createServerFn({ method: "POST" })
  .middleware(AENDERND)
  .validator(mit(teilenEingabe))
  .handler(async ({ data }) => teilen(db, data.eintragId, data.ersterTeilMinuten));

export const ganzerTagFn = createServerFn({ method: "POST" })
  .middleware(AENDERND)
  .validator(mit(ganzerTagEingabe))
  .handler(async ({ data }) => ganzerTag(db, data.eintragId, data.an));

export const dauerSetzenFn = createServerFn({ method: "POST" })
  .middleware(AENDERND)
  .validator(mit(dauerEingabe))
  .handler(async ({ data }) => dauerSetzen(db, data.eintragId, data.minuten));

export const besichtigungEintragenFn = createServerFn({ method: "POST" })
  .middleware(AENDERND)
  .validator(mit(besichtigungEingabe))
  .handler(async ({ data }) => besichtigungEintragen(db, data));

/** Blockiert an mehreren Tagen (alle oder keiner) */
export const blockiertEintragenTageFn = createServerFn({ method: "POST" })
  .middleware(AENDERND)
  .validator(mit(blockiertTageEingabe))
  .handler(async ({ data }) => blockiertEintragenTage(db, data));

/** Blockiert mit Startzeit verschieben (Ziehen auf der Zeitachse) */
export const blockiertZeitFn = createServerFn({ method: "POST" })
  .middleware(AENDERND)
  .validator(mit(blockiertZeitEingabe))
  .handler(async ({ data }) => blockiertZeit(db, data));

export const mittagspauseFn = createServerFn({ method: "POST" })
  .middleware(AENDERND)
  .validator(mit(mittagEingabe))
  .handler(async ({ data }) => mittagspause(db, data));

export const durchTerminErsetzenFn = createServerFn({ method: "POST" })
  .middleware(AENDERND)
  .validator(mit(ersetzenEingabe))
  .handler(async ({ data }) => durchTerminErsetzen(db, data));

export const abwesenheitEintragenFn = createServerFn({ method: "POST" })
  .middleware(AENDERND)
  .validator(mit(abwesenheitEingabe))
  .handler(async ({ data }) => abwesenheitEintragen(db, data));

export const abwesenheitLoeschenFn = createServerFn({ method: "POST" })
  .middleware(AENDERND)
  .validator(mit(abwesenheitIdEingabe))
  .handler(async ({ data }) => abwesenheitLoeschen(db, data.id));

export const tagFaelltAusFn = createServerFn({ method: "POST" })
  .middleware(AENDERND)
  .validator(mit(ausfallEingabe))
  .handler(async ({ data }) => tagFaelltAus(db, data.datum, data.an));

export const blockStatusFn = createServerFn({ method: "POST" })
  .middleware(AENDERND)
  .validator(mit(blockStatusEingabe))
  .handler(async ({ data }) => blockStatus(db, data.datum, data.block, data.wahl));

/** Löscht Besichtigung, Blockiert oder Mittagspause (Einsätze gehen über zurueckFn) */
export const eintragLoeschenFn = createServerFn({ method: "POST" })
  .middleware(AENDERND)
  .validator(mit(eintragIdEingabe))
  .handler(async ({ data }) => eintragLoeschen(db, data.eintragId));
