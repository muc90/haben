import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { type AnfrageEingabe, anfrageAnlegen, anfrageEingabe } from "../anfragen/anfragen.ts";
import { STATUS_WAHL, alsGelesen, anfrageDetail, notizSpeichern, statusSetzen } from "../anfragen/detail.ts";
import { eingangLaden, eingerichtet, kundeWartetZahl } from "../anfragen/eingang.ts";
import { notizAnlegen, notizLoeschen } from "../anfragen/notizen.ts";
import { wiedervorlageSetzen } from "../anfragen/wiedervorlage.ts";
import { anfrageZusammenfuehren, zusammenfuehrenKandidaten } from "../anfragen/zusammenfuehren.ts";
import { anfragenSuchen } from "../anfragen/suche.ts";
import { env } from "../env.ts";
import { fotoLinkSenden, fotoLinkSperren } from "../anfragen/foto-link.ts";
import { kundeHinweis, kundeVormerken } from "../angebote/kunde.ts";
import { db } from "../db/index.ts";
import { pruefe } from "../einstellungen/schema.ts";
import { mailEingerichtet } from "../mail/versand.ts";
import { fehlerMiddleware, inhaberMiddleware } from "../middleware.ts";

/** Zuerst die Sitzung, dann übersetzt fehlerMiddleware jeden Fehler aus Validator und Handler für den Browser (wie in Haben) */
const MIDDLEWARE = [inhaberMiddleware, fehlerMiddleware];

export const eingangLadenFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .handler(async () => eingangLaden(db));

/** Die Prüfung mit deutschen Meldungen schon an der Grenze; anfrageAnlegen prüft für andere Aufrufer noch einmal */
export const anfrageAnlegenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator((eingabe: AnfrageEingabe) => pruefe(anfrageEingabe, eingabe))
  .handler(async ({ data }) => anfrageAnlegen(db, data));

/** Treffer der Schnellsuche; leer liefert die neuesten offenen Anfragen */
export const anfragenSuchenFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ suche: z.string().max(100, "Die Suche darf höchstens 100 Zeichen lang sein.") }))
  .handler(async ({ data }) => anfragenSuchen(db, data.suche));

export const kundeWartetZahlFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .handler(async () => kundeWartetZahl(db));

/** Für die Startseite: Ist eine Leistung mit einem Artikel in Haben verknüpft, und wie viele Anfragen warten auf Antwort? */
export const startStandFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .handler(async () => {
    const [eingerichtetJa, wartet] = await Promise.all([eingerichtet(db), kundeWartetZahl(db)]);
    return { eingerichtet: eingerichtetJa, wartet };
  });

/** Alles für die Seite der Anfrage; null, wenn es sie nicht gibt. Ohne Nebenwirkung, der Router lädt beim Überfahren vor. */
export const anfrageDetailFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(z.guid())
  .handler(async ({ data: id }) => {
    const detail = await anfrageDetail(db, id);
    return detail ? { ...detail, mailEingerichtet: mailEingerichtet(), jetzt: new Date() } : null;
  });

/** Die Seite ist wirklich offen: gelesen_am setzen, nur beim ersten Mal */
export const alsGelesenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.guid())
  .handler(async ({ data: id }) => alsGelesen(db, id));

/** Erstellt oder erneuert den Foto-Link; scheitert die Mail, kommt die Adresse trotzdem zurück und der Grund in `mail` */
export const fotoLinkSendenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ id: z.guid(), perMail: z.boolean() }))
  .handler(async ({ data }) => fotoLinkSenden(db, data.id, { perMail: data.perMail }));

export const fotoLinkSperrenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.guid())
  .handler(async ({ data: id }) => fotoLinkSperren(db, id));

export const statusSetzenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ id: z.guid(), status: z.enum(STATUS_WAHL) }))
  .handler(async ({ data }) => statusSetzen(db, data.id, data.status));

/** Die Länge prüft notizSpeichern mit deutscher Meldung */
export const notizSpeichernFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ id: z.guid(), text: z.string() }))
  .handler(async ({ data }) => notizSpeichern(db, data.id, data.text));

/** Text und Anfrage prüft notizAnlegen mit deutscher Meldung */
export const notizAnlegenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ anfrageId: z.string(), art: z.enum(["telefon", "persoenlich", "sonstiges"]), text: z.string() }))
  .handler(async ({ data }) => notizAnlegen(db, data));

export const notizLoeschenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.guid())
  .handler(async ({ data: id }) => notizLoeschen(db, id));

/** `am` als „2026-12-20“ oder null zum Löschen; die Prüfung steht in wiedervorlageSetzen */
export const wiedervorlageSetzenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ anfrageId: z.string(), am: z.string().nullable() }))
  .handler(async ({ data }) => wiedervorlageSetzen(db, data.anfrageId, data.am));

/** „Passt zu Kunde … in Haben“ bzw. der vorgemerkte Kunde; Haben-Fehler kommen als `art: "fehler"`, nie als Ausnahme */
export const kundeHinweisFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(z.guid())
  .handler(async ({ data: id }) => kundeHinweis(db, id));

/** „übernehmen“ bzw. „lösen“: merkt den Haben-Kunden an der Anfrage vor; in Haben entsteht nichts */
export const kundeVormerkenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ id: z.guid(), habenKontaktId: z.guid().nullable() }))
  .handler(async ({ data }) => kundeVormerken(db, data.id, data.habenKontaktId));

/** Führt die Quelle in die Ziel-Anfrage ein (Fotos, Angaben, Mails, Link); die Quelle wird gelöscht */
export const anfrageZusammenfuehrenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ quelleId: z.guid(), zielId: z.guid() }))
  .handler(async ({ data }) => anfrageZusammenfuehren(db, env().dateien, data.quelleId, data.zielId));

/** Offene Anfragen, die sich als Ziel eignen; gleiches Telefon oder gleiche E-Mail zuerst */
export const zusammenfuehrenKandidatenFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ quelleId: z.guid(), suche: z.string().max(100) }))
  .handler(async ({ data }) => zusammenfuehrenKandidaten(db, data.quelleId, data.suche));
