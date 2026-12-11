/**
 * Annahmeseite im Kundenteil (/k/a/<token>): Stand des verschickten Angebots, Annahme, abgelegte PDFs.
 * Jede Abfrage läuft über die Versand-ID aus dem Link; der Client nennt nie eine ID oder einen Dateinamen. Die Rolle betrieb_kunde
 * liest von `annahme` nur einzelne Spalten (nie Unterschrift oder IP) und darf `versand` nicht sperren: Gegen zwei Annahmen
 * zugleich sichern die Unique-Schlüssel von `buchung` (Termin) und `annahme` (Versand). Die Annahme wird mit SQL eingefügt: Drizzle
 * nennt jede Spalte (die übrigen mit `default`), die Rolle darf aber nur bestimmte Spalten setzen.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { asc, desc, eq, inArray, sql } from "drizzle-orm";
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
import { annahme, buchung, terminvorschlag, versand } from "../db/schema-versand.ts";
import { istUuid } from "../fotos/ablage.ts";
import { linkLesen } from "../links.ts";
import { dateiname, VERSAND_PFAD, versandBeendet } from "../versand/ablage.ts";
import { benutzt, type Ergebnis, type Fehler, fehler, LINK_UNGUELTIG } from "./fotoseite.ts";

export type { AngebotStandKunde, AnnahmeKunde };
export type Vergeben = { ok: false; status: 409; meldung: string; termine: Termin[] };

export const VERGEBEN = "Dieser Termin wurde gerade vergeben.";
export const ALLE_VERGEBEN = "Die vorgeschlagenen Termine sind inzwischen alle vergeben.";
export const SCHON_ANGENOMMEN = "Dieses Angebot wurde bereits angenommen.";
const STAND_MELDUNG: Record<Exclude<VersandStand, "offen">, string> = {
  angenommen: SCHON_ANGENOMMEN,
  abgelaufen: "Dieses Angebot ist abgelaufen und kann online nicht mehr angenommen werden.",
  ersetzt: "Dieses Angebot wurde durch ein neues ersetzt. Bitte nutzen Sie den Link aus meiner letzten E-Mail.",
  storniert: "Dieser Auftrag wurde storniert.",
};
const UNGUELTIG: Fehler = { ok: false, status: 404, meldung: LINK_UNGUELTIG, linkUngueltig: true };

type GelesenerVersand = {
  id: string;
  linkId: string;
  inhalt: VersandInhalt;
  art: Kundenart;
  gueltigBis: string;
  termineSpaeter: boolean;
  pdfDatei: string;
  anlageDatei: string | null;
  stand: VersandStand;
};

/**
 * Der Versand hinter dem Token. Ein Versand kann mehrere gültige Links haben: den aus der Mail mit dem Angebot (`versand.link_id`;
 * erneutes Senden löscht ihn und hängt einen neuen an) und zusätzliche zur Seite „Ihr Auftrag“ aus Bestätigung und gedrucktem
 * Nachweis. Es zählt nur, dass der Link besteht und einen vorhandenen Versand nennt; `linkId` ist der benutzte Link.
 */
async function versandFuer(db: Db, token: string, heute: string): Promise<Ergebnis<GelesenerVersand>> {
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
  const { id, inhalt, kundenart, gueltigBis, termineSpaeter, pdfDatei, anlageDatei, beendet } = v.v;
  const stand = versandStand({ gueltigBis, beendet: beendet ?? null, angenommen: v.annahmeId !== null }, heute);
  return { ok: true, wert: { id, linkId, inhalt, art: kundenart ?? "privat", gueltigBis, termineSpaeter, pdfDatei, anlageDatei, stand } };
}

/** Vorschläge des Versands und welche davon schon gebucht sind (von wem auch immer) */
async function termineVon(db: Db, versandId: string): Promise<{ vorschlaege: Termin[]; gebucht: Termin[] }> {
  const vorschlaege = await db
    .select({ datum: terminvorschlag.datum, block: terminvorschlag.block })
    .from(terminvorschlag)
    .where(eq(terminvorschlag.versandId, versandId))
    .orderBy(asc(terminvorschlag.datum), desc(terminvorschlag.block));
  if (vorschlaege.length === 0) return { vorschlaege, gebucht: [] };
  const gebucht = await db
    .select({ datum: buchung.datum, block: buchung.block })
    .from(buchung)
    .where(
      inArray(
        buchung.datum,
        vorschlaege.map((t) => t.datum),
      ),
    );
  return { vorschlaege, gebucht };
}

/** Was der Kunde noch wählen kann, gesperrte (nur mit „Sofort beginnen“) eingeschlossen: nicht gebucht, nicht vorbei */
const offeneTermine = (t: { vorschlaege: Termin[]; gebucht: Termin[] }, art: Kundenart, heute: string) =>
  waehlbareTermine(t.vorschlaege, t.gebucht, { art, sofort: true, heute });

async function annahmeLesen(db: Db, versandId: string): Promise<AnnahmeKunde | null> {
  const [a] = await db
    .select({
      name: annahme.name,
      angenommenAm: annahme.angenommenAm,
      sofortBeginnen: annahme.sofortBeginnen,
      optionen: annahme.optionen,
      datum: annahme.datum,
      block: annahme.block,
    })
    .from(annahme)
    .where(eq(annahme.versandId, versandId));
  if (!a) return null;
  const termin = a.datum && a.block ? { datum: a.datum, block: a.block } : null;
  return { name: a.name, angenommenAm: a.angenommenAm.toISOString(), sofortBeginnen: a.sofortBeginnen, termin, optionen: a.optionen };
}

/** Stand für die Seite, auch nach Annahme, Ablauf, Storno oder Ersatz; nie Unterschrift oder IP */
export async function angebotStand(db: Db, token: string, heute: string): Promise<Ergebnis<AngebotStandKunde>> {
  const v = await versandFuer(db, token, heute);
  if (!v.ok) return v;
  const { id, inhalt, art, stand } = v.wert;
  const termine = stand === "offen" ? offeneTermine(await termineVon(db, id), art, heute) : [];
  const annahmeKunde = stand === "angenommen" ? await annahmeLesen(db, id) : null;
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
      heute,
      fruehester: fruehesterTermin(heute),
      anlage: v.wert.anlageDatei !== null,
    },
  };
}

/** Name des verletzten Unique-Schlüssels (Drizzle verpackt den Fehler von Postgres in `cause`), sonst undefined */
function verletzterSchluessel(error: unknown): string | undefined {
  for (const e of [error, (error as { cause?: unknown })?.cause]) {
    const f = e as { code?: string; constraint_name?: string } | undefined;
    if (f?.code === "23505") return f.constraint_name;
  }
  return undefined;
}

const vergeben = (meldung: string, termine: Termin[]): Vergeben => ({ ok: false, status: 409, meldung, termine });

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

/**
 * Nimmt das Angebot an: in einer Transaktion erst die Buchung des Termins, dann die Annahme. Wer den Block zuerst einträgt, hat
 * ihn; der andere bekommt 409 mit den noch offenen Terminen und nichts ist gespeichert. `test.vorEintrag` läuft in der Transaktion
 * vor dem ersten Eintrag (nur Tests: zwei Annahmen gleichzeitig).
 */
export async function annehmen(
  db: Db,
  token: string,
  e: AnnahmeEingabe,
  ip: string | null,
  heute: string,
  test: { vorEintrag?: () => Promise<void> } = {},
): Promise<Ergebnis<{ angenommenAm: Date }> | Vergeben> {
  const v = await versandFuer(db, token, heute);
  if (!v.ok) return v;
  if (v.wert.stand !== "offen") return fehler(409, STAND_MELDUNG[v.wert.stand]);
  const geprueft = await pruefen(db, v.wert, e, heute);
  if (!geprueft.ok) return geprueft;
  const eingabe = geprueft.wert;
  const versandId = v.wert.id;
  try {
    const angenommenAm = await db.transaction(async (tx) => {
      await test.vorEintrag?.();
      if (eingabe.termin) await tx.insert(buchung).values({ ...eingabe.termin, versandId });
      const [neu] = (await tx.execute(sql`
        insert into kunde.annahme (id, versand_id, weg, name, unterschrift, ip, sofort_beginnen, optionen, datum, block)
        values (${crypto.randomUUID()}, ${versandId}, 'online', ${eingabe.name}, ${eingabe.unterschrift}, ${ip}, ${eingabe.sofortBeginnen},
          ${JSON.stringify(eingabe.optionen)}::jsonb, ${eingabe.termin?.datum ?? null}, ${eingabe.termin?.block ?? null})
        returning angenommen_am`)) as unknown as { angenommen_am: Date }[];
      if (!neu) throw new Error("Die Annahme wurde nicht gespeichert");
      return new Date(neu.angenommen_am);
    });
    return { ok: true, wert: { angenommenAm } };
  } catch (error) {
    // Der Inhaber hat den Versand eben storniert oder ersetzt (die Annahme wartete auf seine Sperre): nichts gespeichert
    const beendet = versandBeendet(error);
    if (beendet) return fehler(409, STAND_MELDUNG[beendet]);
    const schluessel = verletzterSchluessel(error);
    if (schluessel === "buchung_datum_block_pk") {
      const jetzt = await termineVon(db, versandId);
      return vergeben(VERGEBEN, offeneTermine(jetzt, v.wert.art, heute));
    }
    if (schluessel === "annahme_versand_id_unique" || schluessel === "buchung_versand_id_unique") return fehler(409, SCHON_ANGENOMMEN);
    throw error;
  }
}

/** Das abgelegte Angebot oder die Anlage, wie der Kunde sie per Mail bekam; nur Pfade, wie versenden.ts sie anlegt */
export async function angebotDatei(
  db: Db,
  dateien: string,
  token: string,
  art: "angebot" | "anlage",
  heute: string,
): Promise<Ergebnis<{ bytes: Uint8Array; name: string }>> {
  const v = await versandFuer(db, token, heute);
  if (!v.ok) return v;
  const datei = art === "angebot" ? v.wert.pdfDatei : v.wert.anlageDatei;
  const fehlt = fehler(404, "Diese Datei gibt es nicht.");
  if (!datei || !VERSAND_PFAD.test(datei)) return fehlt;
  try {
    const bytes = new Uint8Array(await readFile(join(dateien, datei)));
    return { ok: true, wert: { bytes, name: dateiname(v.wert.inhalt.nummer, art === "angebot" ? "Angebot" : "Anlage") } };
  } catch {
    return fehlt;
  }
}
