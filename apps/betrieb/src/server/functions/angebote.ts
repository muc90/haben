import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { type ZeileEingabe, kmEingabe, zeileEingabe } from "../angebote/eingabe.ts";
import { angebotEntwurfHolen, angebotKmSetzen, zeileLoeschen, zeileSpeichern } from "../angebote/kalkulation.ts";
import { entwurfInHaben, gueltigBisSetzen, habenSeite } from "../angebote/entwurf.ts";
import { festschreiben, neuesAngebotDaraus } from "../angebote/festschreiben.ts";
import { kundeAnlegen, kundeLoesen, kundeSeite, kundeSuchen, kundeWaehlen, objektAnlegen, objektWaehlen } from "../angebote/kunde.ts";
import { bereichAendern, bereichAnlegen, bereichEntfernen, bereichKopieren, bereichVerschieben, bereichZuschlag } from "../angebote/bereiche.ts";
import {
  angebotTexteEingabe,
  ausGruppeEingabe,
  bausteinEingabe,
  bereichAenderungFnEingabe,
  bereichNeuEingabe,
  eintragEingabe,
  positionAenderungEingabe,
  positionZielEingabe,
  positionsTextEingabe,
  preisEingabe,
  richtungEingabe,
  schnappschussEingabe,
  stelleEingabe,
  zeileWiederherstellenEingabe,
  zuschlagRefEingabe,
} from "../angebote/eingabe.ts";
import { angebotNeuRechnen, festpreisSetzen } from "../angebote/neuberechnung.ts";
import { objektHinweiseSetzen } from "../angebote/objekt-hinweise.ts";
import {
  type Schnappschuss,
  angebotTexteSetzen,
  eintragVerschieben,
  leistungEntfernen,
  leistungHinzufuegen,
  leistungWiederherstellen,
  positionsTextSetzen,
  zeileWiederherstellen,
} from "../angebote/eintraege.ts";
import {
  bausteinEinfuegen,
  positionAendern,
  positionAus,
  positionEntfernen,
  positionKopieren,
  positionVerschieben,
  positionZuschlag,
} from "../angebote/positionen.ts";
import { rechnerRegelnLaden } from "../angebote/regeln.ts";
import { angebotStand } from "../angebote/stand.ts";
import { vorschauArtikel } from "../angebote/vorschau-artikel.ts";
import { db } from "../db/index.ts";
import type { angebotZeile } from "../db/schema.ts";
import { pruefe } from "../einstellungen/schema.ts";
import { kmVorschlag } from "../plan/orte.ts";
import { fehlerMiddleware, inhaberMiddleware } from "../middleware.ts";

/** Zuerst die Sitzung, dann übersetzt fehlerMiddleware jeden Fehler für den Browser (wie in Haben) */
const MIDDLEWARE = [inhaberMiddleware, fehlerMiddleware];

const id = z.guid("Die ID ist ungültig");

/** Aktuelle Regeln aller Leistungen und die Anfahrtsregel für die Live-Rechnung im Browser (nur lesen) */
export const rechnerRegelnFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .handler(async () => rechnerRegelnLaden(db));

/** Haben-Artikel je Leistung für die Angebotsvorschau; Haben nicht erreichbar ist kein Fehler (nur lesen) */
export const vorschauArtikelFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .handler(async () => vorschauArtikel(db));

/** Legt den Entwurf zur Anfrage an, falls keiner da ist (mehrfach aufrufbar) */
export const angebotEntwurfHolenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => angebotEntwurfHolen(db, data));

export const angebotStandFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => angebotStand(db, data));

// Rechner nach Bereichen und Positionen: der Browser schickt nur Eingaben, der Server rechnet und speichert unter der Sperre des Entwurfs

export const bereichAnlegenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ angebotId: id, bereich: bereichNeuEingabe, stelle: stelleEingabe.optional() }))
  .handler(async ({ data }) => bereichAnlegen(db, data.angebotId, data.bereich, data.stelle));

/** Name, Notiz und „Ebene (Höhe)“: als Schlüssel aus EBENEN_WAHL (`wahl`) oder als Art und Ebene */
export const bereichAendernFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ bereichId: id, aenderung: bereichAenderungFnEingabe }))
  .handler(async ({ data }) => bereichAendern(db, data.bereichId, data.aenderung));

export const bereichVerschiebenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ bereichId: id, richtung: richtungEingabe }))
  .handler(async ({ data }) => bereichVerschieben(db, data.bereichId, data.richtung));

export const bereichKopierenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => bereichKopieren(db, data));

export const bereichEntfernenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => bereichEntfernen(db, data));

export const bereichZuschlagFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ bereichId: id, ref: zuschlagRefEingabe, an: z.boolean() }))
  .handler(async ({ data }) => bereichZuschlag(db, data.bereichId, data.ref, data.an));

export const bausteinEinfuegenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ angebotId: id, bereichId: id, baustein: bausteinEingabe }))
  .handler(async ({ data }) => bausteinEinfuegen(db, data.angebotId, data.bereichId, data.baustein));

export const positionAendernFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ positionId: id, aenderung: positionAenderungEingabe }))
  .handler(async ({ data }) => positionAendern(db, data.positionId, data.aenderung));

export const positionVerschiebenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ positionId: id, ziel: positionZielEingabe }))
  .handler(async ({ data }) => positionVerschieben(db, data.positionId, data.ziel));

export const positionKopierenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => positionKopieren(db, data));

export const positionEntfernenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => positionEntfernen(db, data));

export const positionZuschlagFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ positionId: id, ref: zuschlagRefEingabe, an: z.boolean() }))
  .handler(async ({ data }) => positionZuschlag(db, data.positionId, data.ref, data.an));

export const positionAusFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ positionId: id, gruppe: ausGruppeEingabe, aus: z.boolean() }))
  .handler(async ({ data }) => positionAus(db, data.positionId, data.gruppe, data.aus));

/** Festpreis einer Leistung von Hand; null = Rechenergebnis übernehmen */
export const festpreisSetzenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ angebotId: id, leistungId: id, cent: preisEingabe.nullable() }))
  .handler(async ({ data }) => festpreisSetzen(db, data.angebotId, data.leistungId, data.cent));

/** „Neu rechnen?“ nach geänderten Preisen oder Höhen */
export const angebotNeuRechnenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => angebotNeuRechnen(db, data));

// Angebotsblatt: Reihenfolge, Texte, Leistung hinzufügen, entfernen und wiederherstellen

/** Eintrag vor `vor` schieben; `vor` null = ans Ende, vor die Anfahrt */
export const eintragVerschiebenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ angebotId: id, eintrag: eintragEingabe, vor: eintragEingabe.nullable() }))
  .handler(async ({ data }) => eintragVerschieben(db, data.angebotId, data.eintrag, data.vor));

/** Text unter der Position einer Leistung; leer = Detail des Haben-Artikels */
export const positionsTextSetzenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ kalkulationId: id, text: positionsTextEingabe }))
  .handler(async ({ data }) => positionsTextSetzen(db, data.kalkulationId, data.text));

/** Einleitung und Schluss; null = Vorgabe */
export const angebotTexteSetzenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ angebotId: id, texte: angebotTexteEingabe }))
  .handler(async ({ data }) => angebotTexteSetzen(db, data.angebotId, data.texte));

export const leistungHinzufuegenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ angebotId: id, leistungId: id }))
  .handler(async ({ data }) => leistungHinzufuegen(db, data.angebotId, data.leistungId));

/** Entfernt die Leistung; der Schnappschuss bleibt im Browser für „Rückgängig“ */
export const leistungEntfernenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => leistungEntfernen(db, data));

/** „Rückgängig“: der Schnappschuss wird geprüft (Form, Angebot, IDs) und die Leistung an alter Stelle neu gerechnet */
export const leistungWiederherstellenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator((d: { angebotId: string; schnappschuss: Schnappschuss }) => ({
    angebotId: pruefe(id, d.angebotId),
    schnappschuss: pruefe(schnappschussEingabe, d.schnappschuss),
  }))
  .handler(async ({ data }) => leistungWiederherstellen(db, data.angebotId, data.schnappschuss));

/** „Rückgängig“ nach dem Löschen einer freien Zeile (zeileLoeschenFn liefert sie mit ihrer Stelle) */
export const zeileWiederherstellenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator((d: { angebotId: string; zeile: typeof angebotZeile.$inferSelect }) => ({
    angebotId: pruefe(id, d.angebotId),
    zeile: pruefe(zeileWiederherstellenEingabe, d.zeile),
  }))
  .handler(async ({ data }) => zeileWiederherstellen(db, data.angebotId, data.zeile));

export const zeileSpeichernFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator((d: { angebotId: string; zeile: ZeileEingabe }) => ({ angebotId: pruefe(id, d.angebotId), zeile: pruefe(zeileEingabe, d.zeile) }))
  .handler(async ({ data }) => zeileSpeichern(db, data.angebotId, data.zeile));

export const zeileLoeschenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => zeileLoeschen(db, data));

export const angebotKmSetzenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator((d: { angebotId: string; km: number | null }) => ({ angebotId: pruefe(id, d.angebotId), km: pruefe(kmEingabe, d.km) }))
  .handler(async ({ data }) => angebotKmSetzen(db, data.angebotId, data.km));

/** Vorschlag für die Anfahrt-km: Fahrstrecke Startort → Einsatzort in km; null, wenn ein Ort fehlt oder der Dienst nicht antwortet (nur lesen) */
export const kmVorschlagFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => kmVorschlag(db, data).catch(() => null));

const kundeDaten = z.object({
  name: z.string().max(1000),
  strasse: z.string().max(1000),
  plz: z.string().max(1000),
  ort: z.string().max(1000),
  email: z.string().max(5000).optional(),
  telefon: z.string().max(1000).optional(),
});
const objektDaten = z.object({
  bezeichnung: z.string().max(1000).optional(),
  strasse: z.string().max(1000),
  plz: z.string().max(1000),
  ort: z.string().max(1000),
  hinweise: z.string().max(5000).optional(),
});

export const kundeSeiteFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => kundeSeite(db, data));

export const kundeSuchenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.string().max(1000))
  .handler(async ({ data }) => kundeSuchen(data));

export const kundeWaehlenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ angebotId: id, habenKontaktId: id }))
  .handler(async ({ data }) => kundeWaehlen(db, data.angebotId, data.habenKontaktId));

export const kundeLoesenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => kundeLoesen(db, data));

export const kundeAnlegenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ angebotId: id, daten: kundeDaten }))
  .handler(async ({ data }) => kundeAnlegen(db, data.angebotId, data.daten));

export const objektAnlegenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ angebotId: id, daten: objektDaten }))
  .handler(async ({ data }) => objektAnlegen(db, data.angebotId, data.daten));

export const objektWaehlenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ angebotId: id, objektId: id.nullable() }))
  .handler(async ({ data }) => objektWaehlen(db, data.angebotId, data.objektId));

/** Länge und Leeres prüft objektHinweiseSetzen mit deutscher Meldung */
export const objektHinweiseSetzenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ objektId: id, hinweise: z.string().max(5000) }))
  .handler(async ({ data }) => objektHinweiseSetzen(db, data.objektId, data.hinweise));

/** Seite „Angebot in Haben“: der Entwurf, wie Haben ihn liefert (Haben-Fehler als Meldung im Ergebnis) */
export const habenSeiteFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => habenSeite(db, data));

/** Legt den Entwurf in Haben an oder aktualisiert ihn (wiederholbar, ein Angebot je externer Referenz) */
export const entwurfInHabenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => ({ habenAngebotId: (await entwurfInHaben(db, data)).id }));

export const gueltigBisSetzenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ angebotId: id, datum: z.string().max(20) }))
  .handler(async ({ data }) => gueltigBisSetzen(db, data.angebotId, data.datum));

/** Schreibt das Angebot in Haben fest (vergibt die Nummer); wiederholbar, bei einem Fehler bleibt es Entwurf */
export const festschreibenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => festschreiben(db, data));

/** Neuer Entwurf mit kopierter Kalkulation; das festgeschriebene Angebot gilt danach als ersetzt */
export const neuesAngebotDarausFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => neuesAngebotDaraus(db, data));
