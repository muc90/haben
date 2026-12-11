/**
 * Annahmeseite im Kundenteil (/k/a/<token>): Stand des verschickten Angebots, Annahme, abgelegte PDFs.
 * Jede Abfrage läuft über die Versand-ID aus dem Link; der Client nennt nie eine ID oder einen Dateinamen. Die Rolle betrieb_kunde
 * liest von `annahme` nur einzelne Spalten (nie Unterschrift oder IP) und darf `versand` nicht sperren: Gegen zwei Annahmen
 * zugleich sichern die Unique-Schlüssel von `buchung` (Termin) und `annahme` (Versand). Die Annahme wird mit SQL eingefügt: Drizzle
 * nennt jede Spalte (die übrigen mit `default`), die Rolle darf aber nur bestimmte Spalten setzen.
 */
import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import {
  type AngebotStandKunde,
  type AnnahmeEingabe,
  type AnnahmeKunde,
  annahmeFehler,
  fruehesterTermin,
  type Kundenart,
  type Termin,
  type VersandInhalt,
  type VersandStand,
  versandStand,
  waehlbareTermine,
} from "../../lib/annahme.ts";
import { gleicherTermin, tagMonat } from "../../lib/annahme-anzeige.ts";
import { unterschriftGueltig } from "../../lib/unterschrift.ts";
import type { Db } from "../db/index.ts";
import { annahme, buchung, versand } from "../db/schema-versand.ts";
import { istUuid } from "../fotos/ablage.ts";
import { linkLesen } from "../links.ts";
import { dateiname, NACHWEIS_PFAD, nachweisDatei, VERSAND_PFAD, versandBeendet } from "../versand/ablage.ts";
import { auftragLesen, termineVon } from "./auftrag.ts";
import { benutzt, type Ergebnis, type Fehler, fehler, LINK_UNGUELTIG } from "./fotoseite.ts";

export type { AngebotStandKunde, AnnahmeKunde };
export type Vergeben = { ok: false; status: 409; meldung: string; termine: Termin[] };

export const VERGEBEN = "Dieser Termin wurde gerade vergeben.";
export const ALLE_VERGEBEN = "Die vorgeschlagenen Termine sind inzwischen alle vergeben.";
export const SCHON_ANGENOMMEN = "Dieses Angebot wurde bereits angenommen.";
export const STAND_MELDUNG: Record<Exclude<VersandStand, "offen">, string> = {
  angenommen: SCHON_ANGENOMMEN,
  abgelaufen: "Dieses Angebot ist abgelaufen und kann online nicht mehr angenommen werden.",
  ersetzt: "Dieses Angebot wurde durch ein neues ersetzt. Bitte nutzen Sie den Link aus meiner letzten E-Mail.",
  storniert: "Dieser Auftrag wurde storniert.",
};
const UNGUELTIG: Fehler = { ok: false, status: 404, meldung: LINK_UNGUELTIG, linkUngueltig: true };

export type GelesenerVersand = {
  id: string;
  linkId: string;
  inhalt: VersandInhalt;
  art: Kundenart;
  gueltigBis: string;
  termineSpaeter: boolean;
  pdfDatei: string;
  anlageDatei: string | null;
  stand: VersandStand;
  /** Die Annahme dieses Versands, falls es eine gibt */
  annahmeId: string | null;
  /** Der geltende Termin, vom Innenteil gespiegelt (null: Annahme noch nicht verarbeitet) */
  termin: { stand: "geplant" | "offen" | null; geplant: Termin | null };
};

/**
 * Der Versand hinter dem Token. Ein Versand kann mehrere gültige Links haben: den aus der Mail mit dem Angebot (`versand.link_id`;
 * erneutes Senden löscht ihn und hängt einen neuen an) und zusätzliche zur Seite „Ihr Auftrag“ aus Bestätigung und gedrucktem
 * Nachweis. Es zählt nur, dass der Link besteht und einen vorhandenen Versand nennt; `linkId` ist der benutzte Link.
 */
export async function versandFuer(db: Db, token: string, heute: string): Promise<Ergebnis<GelesenerVersand>> {
  const l = await linkLesen(db, token, "angebot");
  const versandId = l?.inhalt?.versandId;
  if (!l || typeof versandId !== "string" || !istUuid(versandId)) return UNGUELTIG;
  const [v] = await db
    .select({ v: versand, annahmeId: annahme.id })
    .from(versand)
    .leftJoin(annahme, eq(annahme.versandId, versand.id))
    .where(eq(versand.id, versandId));
  if (!v) return UNGUELTIG;
  const linkId = l.id;
  const { id, inhalt, kundenart, gueltigBis, termineSpaeter, pdfDatei, anlageDatei, beendet, terminStand, terminDatum, terminBlock } = v.v;
  const termin = { stand: terminStand ?? null, geplant: terminDatum && terminBlock ? { datum: terminDatum, block: terminBlock } : null };
  const stand = versandStand({ gueltigBis, beendet: beendet ?? null, angenommen: v.annahmeId !== null }, heute);
  const art = kundenart ?? "privat";
  return { ok: true, wert: { id, linkId, inhalt, art, gueltigBis, termineSpaeter, pdfDatei, anlageDatei, stand, annahmeId: v.annahmeId, termin } };
}

/** Was der Kunde noch wählen kann, gesperrte (nur mit „Sofort beginnen“) eingeschlossen: nicht gebucht, nicht vorbei */
const offeneTermine = (t: { vorschlaege: Termin[]; gebucht: Termin[] }, art: Kundenart, heute: string) =>
  waehlbareTermine(t.vorschlaege, t.gebucht, { art, sofort: true, heute });

export async function annahmeLesen(db: Db, versandId: string): Promise<AnnahmeKunde | null> {
  const [a] = await db
    .select({
      name: annahme.name,
      angenommenAm: annahme.angenommenAm,
      weg: annahme.weg,
      sofortBeginnen: annahme.sofortBeginnen,
      optionen: annahme.optionen,
      datum: annahme.datum,
      block: annahme.block,
    })
    .from(annahme)
    .where(eq(annahme.versandId, versandId));
  if (!a) return null;
  const termin = a.datum && a.block ? { datum: a.datum, block: a.block } : null;
  const angenommenAm = a.angenommenAm.toISOString();
  return { name: a.name, angenommenAm, weg: a.weg, sofortBeginnen: a.sofortBeginnen, termin, optionen: a.optionen };
}

/** Stand für die Seite, auch nach Annahme, Ablauf, Storno oder Ersatz; nie Unterschrift oder IP */
/** Liegt der Nachweis der Annahme schon ab (erst nach Schritt 1)? Ohne Ordner (Tests der Regeln) nein */
async function nachweisDa(dateien: string | undefined, annahmeId: string | null): Promise<boolean> {
  if (!dateien || !annahmeId) return false;
  return access(join(dateien, nachweisDatei(annahmeId))).then(
    () => true,
    () => false,
  );
}

/** Stand für die Seite, auch nach Annahme, Ablauf, Storno oder Ersatz; nie Unterschrift oder IP. `dateien`: für den Nachweis */
export async function angebotStand(db: Db, token: string, heute: string, dateien?: string): Promise<Ergebnis<AngebotStandKunde>> {
  const v = await versandFuer(db, token, heute);
  if (!v.ok) return v;
  const { id, inhalt, art, stand } = v.wert;
  const termine = stand === "offen" ? offeneTermine(await termineVon(db, id), art, heute) : [];
  const annahmeKunde = stand === "angenommen" ? await annahmeLesen(db, id) : null;
  const auftrag = annahmeKunde ? await auftragLesen(db, id, { art, ...annahmeKunde, spiegel: v.wert.termin }, heute) : null;
  await benutzt(db, v.wert.linkId);
  const { dauerMinuten: _dauer, ...kundenInhalt } = inhalt;
  return {
    ok: true,
    wert: {
      stand,
      art,
      inhalt: kundenInhalt,
      gueltigBis: v.wert.gueltigBis,
      termineSpaeter: v.wert.termineSpaeter,
      termine,
      annahme: annahmeKunde,
      auftrag,
      heute,
      fruehester: fruehesterTermin(heute),
      anlage: v.wert.anlageDatei !== null,
      // Nach dem Storno zeigt die Seite die Unterlagen weiter, auch den Nachweis
      nachweis: (annahmeKunde !== null || stand === "storniert") && (await nachweisDa(dateien, v.wert.annahmeId)),
    },
  };
}

/** Name des verletzten Unique-Schlüssels (Drizzle verpackt den Fehler von Postgres in `cause`), sonst undefined */
export function verletzterSchluessel(error: unknown): string | undefined {
  for (const e of [error, (error as { cause?: unknown })?.cause]) {
    const f = e as { code?: string; constraint_name?: string } | undefined;
    if (f?.code === "23505") return f.constraint_name;
  }
  return undefined;
}

export const vergeben = (meldung: string, termine: Termin[]): Vergeben => ({ ok: false, status: 409, meldung, termine });

/** Prüft die Eingabe gegen Versand und Termine; ein Fehler (400) oder ein vergebener Termin (409) kommt als Ergebnis zurück */
async function pruefen(db: Db, v: GelesenerVersand, e: AnnahmeEingabe, heute: string): Promise<Ergebnis<AnnahmeEingabe> | Vergeben> {
  const sofort = v.art === "firma" ? null : e.sofortBeginnen === true;
  const eingabe = { ...e, name: e.name.trim(), sofortBeginnen: sofort, optionen: [...new Set(e.optionen)].sort((a, b) => a - b) };
  if (eingabe.unterschrift !== null && !unterschriftGueltig(eingabe.unterschrift)) return fehler(400, "Bitte unterschreiben Sie im Feld.");
  const termine = await termineVon(db, v.id);
  const offen = offeneTermine(termine, v.art, heute);
  const { termin } = eingabe;
  if (termin && termine.gebucht.some((g) => gleicherTermin(g, termin)) && termine.vorschlaege.some((t) => gleicherTermin(t, termin)))
    return vergeben(VERGEBEN, offen);
  if (!termin && !v.termineSpaeter && offen.length === 0) return vergeben(ALLE_VERGEBEN, []);
  const waehlbar = waehlbareTermine(termine.vorschlaege, termine.gebucht, { art: v.art, sofort, heute });
  if (termin && offen.some((t) => gleicherTermin(t, termin)) && !waehlbar.some((t) => gleicherTermin(t, termin)))
    return fehler(400, `Termine vor dem ${tagMonat(fruehesterTermin(heute))} gehen nur mit „Sofort beginnen“.`);
  const falsch = annahmeFehler(eingabe, { inhalt: v.inhalt, art: v.art, termineSpaeter: v.termineSpaeter, waehlbar });
  if (falsch) return fehler(400, falsch);
  // Ohne „Termine erst nach der Annahme“ nimmt die Seite nur mit Termin an, auch wenn ohne Haken keiner wählbar ist
  if (!termin && !v.termineSpaeter) return fehler(400, "Bitte wählen Sie einen Termin.");
  return { ok: true, wert: eingabe };
}

const OHNE_IP = "Ihre Annahme konnte nicht gespeichert werden. Bitte versuchen Sie es noch einmal.";

/** Grund, aus dem die Datenbank eine Annahme der Kundenrolle ablehnte (Trigger aus 0037, Code BE002, „annahme_kunde:<grund>“) */
function annahmeAbgelehnt(error: unknown): string | null {
  for (let e: unknown = error, i = 0; e && i < 5; e = (e as { cause?: unknown }).cause, i += 1) {
    const f = e as { code?: string; message?: string };
    if (f.code === "BE002") return /annahme_kunde:(\w+)/.exec(f.message ?? "")?.[1] ?? "";
  }
  return null;
}

/**
 * Der Versand wurde zwischen Lesen und Annahme neu verschickt: geworfen in der Transaktion von `annehmen` (sie rollt zurück) und dort am
 * selben Objekt erkannt
 */
const NEU_VERSCHICKT = new Error("Versand inzwischen neu verschickt");

/**
 * Nimmt das Angebot an: in einer Transaktion erst die Buchung des Termins, dann die Annahme. Wer den Block zuerst einträgt, hat
 * ihn; der andere bekommt 409 mit den noch offenen Terminen und nichts ist gespeichert.
 */
export async function annehmen(
  db: Db,
  token: string,
  e: AnnahmeEingabe,
  ip: string | null,
  heute: string,
): Promise<Ergebnis<{ angenommenAm: Date }> | Vergeben> {
  const v = await versandFuer(db, token, heute);
  if (!v.ok) return v;
  if (v.wert.stand !== "offen") return fehler(409, STAND_MELDUNG[v.wert.stand]);
  // Die IP steht im Nachweis, die Datenbank nimmt eine Annahme der Kundenrolle ohne sie nicht an (0037)
  if (!ip) return fehler(400, OHNE_IP);
  const geprueft = await pruefen(db, v.wert, e, heute);
  if (!geprueft.ok) return geprueft;
  const eingabe = geprueft.wert;
  const versandId = v.wert.id;
  try {
    const angenommenAm = await db.transaction(async (tx) => {
      if (eingabe.termin) await tx.insert(buchung).values({ ...eingabe.termin, versandId });
      const [neu] = (await tx.execute(sql`
        insert into kunde.annahme (id, versand_id, weg, name, unterschrift, ip, sofort_beginnen, optionen, datum, block)
        values (${crypto.randomUUID()}, ${versandId}, 'online', ${eingabe.name}, ${eingabe.unterschrift}, ${ip}, ${eingabe.sofortBeginnen},
          ${JSON.stringify(eingabe.optionen)}::jsonb, ${eingabe.termin?.datum ?? null}, ${eingabe.termin?.block ?? null})
        returning angenommen_am`)) as unknown as { angenommen_am: Date }[];
      if (!neu) throw new Error("Die Annahme wurde nicht gespeichert");
      // Hat der Inhaber eben erneut gesendet (neuer Link, neues PDF), gilt die Annahme dem alten Angebot nicht mehr: Der Trigger wartete
      // auf sein Commit, diese Abfrage sieht es (READ COMMITTED)
      const [jetzt] = await tx.select({ linkId: versand.linkId }).from(versand).where(eq(versand.id, versandId));
      if (jetzt?.linkId !== v.wert.linkId) throw NEU_VERSCHICKT;
      return new Date(neu.angenommen_am);
    });
    return { ok: true, wert: { angenommenAm } };
  } catch (error) {
    // Der Inhaber hat den Versand eben storniert oder ersetzt (die Annahme wartete auf seine Sperre): nichts gespeichert
    const beendet = error === NEU_VERSCHICKT ? "ersetzt" : versandBeendet(error);
    if (beendet) return fehler(409, STAND_MELDUNG[beendet]);
    // Der Tag der Datenbank ist schon der nächste (kurz nach Mitternacht): abgelaufen
    if (annahmeAbgelehnt(error) === "abgelaufen") return fehler(409, STAND_MELDUNG.abgelaufen);
    const schluessel = verletzterSchluessel(error);
    if (schluessel === "buchung_datum_block_pk") {
      const jetzt = await termineVon(db, versandId);
      return vergeben(VERGEBEN, offeneTermine(jetzt, v.wert.art, heute));
    }
    if (schluessel === "annahme_versand_id_unique" || schluessel === "buchung_versand_id_unique") return fehler(409, SCHON_ANGENOMMEN);
    throw error;
  }
}

const DATEI_NAME = { angebot: "Angebot", anlage: "Anlage", nachweis: "Nachweis" } as const;

/** Der Pfad der Datei; der Nachweis nur aus der ID der Annahme dieses Versands (angenommen oder danach storniert), nie aus einer Angabe des Clients */
function dateiVon(v: GelesenerVersand, art: keyof typeof DATEI_NAME): string | null {
  if (art === "angebot") return VERSAND_PFAD.test(v.pdfDatei) ? v.pdfDatei : null;
  if (art === "anlage") return v.anlageDatei && VERSAND_PFAD.test(v.anlageDatei) ? v.anlageDatei : null;
  const datei = (v.stand === "angenommen" || v.stand === "storniert") && v.annahmeId ? nachweisDatei(v.annahmeId) : null;
  return datei && NACHWEIS_PFAD.test(datei) ? datei : null;
}

/** Das abgelegte Angebot oder die Anlage, wie der Kunde sie per Mail bekam, oder der Nachweis der Annahme (sobald abgelegt) */
export async function angebotDatei(
  db: Db,
  dateien: string,
  token: string,
  art: keyof typeof DATEI_NAME,
  heute: string,
): Promise<Ergebnis<{ bytes: Uint8Array; name: string }>> {
  const v = await versandFuer(db, token, heute);
  if (!v.ok) return v;
  const datei = dateiVon(v.wert, art);
  const fehlt = fehler(404, "Diese Datei gibt es nicht.");
  if (!datei) return fehlt;
  try {
    const bytes = new Uint8Array(await readFile(join(dateien, datei)));
    return { ok: true, wert: { bytes, name: dateiname(v.wert.inhalt.nummer, DATEI_NAME[art]) } };
  } catch {
    return fehlt;
  }
}
