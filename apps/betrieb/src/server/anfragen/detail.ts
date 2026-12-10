/** Seite einer Anfrage im Innenteil: alles zum Anzeigen, Status und Notiz */
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { type AngabeEinheit, schritteFuer } from "../../lib/foto-schritte.ts";
import type { LeistungSchluessel } from "../../lib/katalog.ts";
import type { Db } from "../db/index.ts";
import { anfrage, angabe, angebot, foto, link, mailVersand } from "../db/schema.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { massgeblicheSumme } from "../../lib/festschreiben.ts";
import { angebotStandVon } from "../angebote/stand.ts";
import { type BesichtigungTermin, besichtigungTermin } from "./besichtigung.ts";
import { type LinkStand, linkStandAus } from "./eingang.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const GIBT_ES_NICHT = "Diese Anfrage gibt es nicht.";
/** So viele Mails stehen auf der Seite */
const LETZTE_MAILS = 5;

export type AngabenGruppe = {
  schritt: string;
  titel: string;
  zeilen: { schluessel: string; name: string; menge: number; einheit: AngabeEinheit }[];
};
export type DetailFoto = { id: string; quelle: "kunde" | "inhaber"; breite: number; hoehe: number };
export type FotoGruppe = { schluessel: string; titel: string; fotos: DetailFoto[] };
export type LinkDetail = {
  stand: LinkStand;
  erstelltAm: Date;
  gueltigBis: Date;
  zuletztBenutztAm: Date | null;
  /** Der Kunde hat abgeschickt */
  erledigtAm: Date | null;
  gesperrtAm: Date | null;
};
export type MailZeile = { art: string; an: string; ok: boolean; fehler: string | null; erstelltAm: Date };

export type AnfrageDetail = {
  id: string;
  kanal: string;
  status: string;
  name: string;
  email: string | null;
  telefon: string | null;
  strasse: string | null;
  plz: string | null;
  ort: string;
  leistungen: LeistungSchluessel[];
  wunschzeitraum: string | null;
  nachricht: string | null;
  notiz: string | null;
  /** Vorgemerkter Kunde in Haben („übernehmen“ oder beim manuellen Anlegen gewählt) */
  habenKontaktId: string | null;
  erstelltAm: Date;
  /** null = ungelesen; die Seite ruft dann alsGelesen auf */
  gelesenAm: Date | null;
  /** Mengen je Leistung, nur ausgefüllte */
  angaben: AngabenGruppe[];
  hinweise: string | null;
  /** Alle Schritte mit Fotos, auch leere (für „Fotos selbst hochladen“); Fotos ohne bekannten Schritt unter „Weitere Fotos“ */
  fotoSchritte: FotoGruppe[];
  fotoAnzahl: number;
  link: LinkDetail | null;
  /** Die letzten Foto-Link-Mails (art = foto_link) */
  mails: MailZeile[];
  /** Das Angebot zur Anfrage (Entwurf zuerst, sonst das jüngste); null, solange keins kalkuliert wird */
  angebot: { status: string; nummer: string | null; summeCent: number; warnung: string | null } | null;
  /** Der geplante Besichtigungstermin auf der Plantafel; null, solange keiner eingeplant ist */
  besichtigung: BesichtigungTermin | null;
};

/**
 * Alles für die Seite einer Anfrage, null wenn es sie nicht gibt. Ohne Nebenwirkung: Der Router lädt die Seite schon beim
 * Überfahren eines Eintrags im Eingang vor. Als gelesen markiert erst alsGelesen, wenn die Seite wirklich offen ist.
 */
export async function anfrageDetail(db: Db, id: string): Promise<AnfrageDetail | null> {
  if (!UUID.test(id)) return null;
  const [a] = await db.select().from(anfrage).where(eq(anfrage.id, id));
  if (!a) return null;
  const [angaben, fotos, [l], mails, [ang]] = await Promise.all([
    db.select().from(angabe).where(eq(angabe.anfrageId, id)),
    db
      .select({ id: foto.id, schritt: foto.schritt, quelle: foto.quelle, breite: foto.breite, hoehe: foto.hoehe })
      .from(foto)
      .where(eq(foto.anfrageId, id))
      .orderBy(asc(foto.erstelltAm), asc(foto.id)),
    db
      .select()
      .from(link)
      .where(and(eq(link.anfrageId, id), eq(link.zweck, "fotos"))),
    db
      .select({ art: mailVersand.art, an: mailVersand.an, ok: mailVersand.ok, fehler: mailVersand.fehler, erstelltAm: mailVersand.erstelltAm })
      .from(mailVersand)
      // Nur Mails an den Kunden mit dem Foto-Link; die Benachrichtigungen an den Inhaber gehören nicht auf die Karte
      .where(and(eq(mailVersand.anfrageId, id), eq(mailVersand.art, "foto_link")))
      .orderBy(desc(mailVersand.erstelltAm))
      .limit(LETZTE_MAILS),
    db
      .select({ id: angebot.id, status: angebot.status, nummer: angebot.habenNummer })
      .from(angebot)
      .where(eq(angebot.anfrageId, id))
      .orderBy(desc(eq(angebot.status, "entwurf")), desc(angebot.erstelltAm))
      .limit(1),
  ]);

  const leistungen = a.leistungen as LeistungSchluessel[];
  // Alle Fenstertypen: Es erscheinen ohnehin nur ausgefüllte Mengen, auch die eines inzwischen abgeschalteten Typs
  const schritte = schritteFuer(leistungen);
  const menge = new Map(angaben.filter((x) => x.menge !== null).map((x) => [x.schluessel, x.menge as number]));

  const angabenGruppen: AngabenGruppe[] = schritte
    .filter((s) => s.angaben.length > 0 && s.angaben.every((x) => x.einheit !== "text"))
    .map((s) => ({
      schritt: s.schluessel,
      titel: s.kurz,
      zeilen: s.angaben.flatMap((x) => {
        const m = menge.get(x.schluessel);
        return m === undefined ? [] : [{ schluessel: x.schluessel, name: x.name, menge: m, einheit: x.einheit }];
      }),
    }))
    .filter((g) => g.zeilen.length > 0);

  const fotoGruppen: FotoGruppe[] = schritte.filter((s) => s.fotos).map((s) => ({ schluessel: s.schluessel, titel: s.kurz, fotos: [] }));
  const weitere: FotoGruppe = { schluessel: "_weitere", titel: "Weitere Fotos", fotos: [] };
  for (const f of fotos) {
    const gruppe = fotoGruppen.find((g) => g.schluessel === f.schritt) ?? weitere;
    gruppe.fotos.push({ id: f.id, quelle: f.quelle as DetailFoto["quelle"], breite: f.breite, hoehe: f.hoehe });
  }
  if (weitere.fotos.length > 0) fotoGruppen.push(weitere);

  return {
    id: a.id,
    kanal: a.kanal,
    status: a.status,
    name: a.name,
    email: a.email,
    telefon: a.telefon,
    strasse: a.strasse,
    plz: a.plz,
    ort: a.ort,
    leistungen,
    wunschzeitraum: a.wunschzeitraum,
    nachricht: a.nachricht,
    notiz: a.notiz,
    habenKontaktId: a.habenKontaktId,
    erstelltAm: a.erstelltAm,
    gelesenAm: a.gelesenAm,
    angaben: angabenGruppen,
    hinweise: angaben.find((x) => x.schluessel === "hinweise")?.text ?? null,
    fotoSchritte: fotoGruppen,
    fotoAnzahl: fotos.length,
    link: l
      ? {
          stand: linkStandAus(l),
          erstelltAm: l.erstelltAm,
          gueltigBis: l.gueltigBis,
          zuletztBenutztAm: l.zuletztBenutztAm,
          erledigtAm: l.erledigtAm,
          gesperrtAm: l.gesperrtAm,
        }
      : null,
    mails,
    angebot: ang ? await angebotKurz(db, ang) : null,
    besichtigung: await besichtigungTermin(db, id),
  };
}

/** Stand, Nummer und Summe für die Karte; ab dem Festschreiben gilt die Summe aus Haben (mit Warnung, wenn Betrieb anders rechnete) */
async function angebotKurz(db: Db, ang: { id: string; status: string; nummer: string | null }): Promise<NonNullable<AnfrageDetail["angebot"]>> {
  const stand = await angebotStandVon(db, ang.id);
  const summe = massgeblicheSumme({ status: ang.status, habenBruttoCent: stand?.angebot.habenBruttoCent ?? null, betriebCent: stand?.summeBruttoCent ?? 0 });
  return { status: ang.status, nummer: ang.nummer, summeCent: summe.cent, warnung: summe.warnung };
}

/** Was der Inhaber auf der Seite setzen kann; „erledigt“ entsteht später mit dem Auftrag */
export const STATUS_WAHL = ["offen", "besichtigung", "abgesagt"] as const;
export type StatusWahl = (typeof STATUS_WAHL)[number];

const statusEingabe = z.enum(STATUS_WAHL, { error: "Diesen Status gibt es nicht" });
const notizEingabe = z.string().trim().max(2000, "Die Notiz ist zu lang (höchstens 2000 Zeichen)");

/** Setzt gelesen_am, wenn es noch leer ist; true, wenn sie dadurch gelesen wurde */
export async function alsGelesen(db: Db, id: string): Promise<boolean> {
  if (!UUID.test(id)) throw new EingabeFehler(GIBT_ES_NICHT);
  const geaendert = await db
    .update(anfrage)
    .set({ gelesenAm: new Date() })
    .where(and(eq(anfrage.id, id), isNull(anfrage.gelesenAm)))
    .returning({ id: anfrage.id });
  if (geaendert.length > 0) return true;
  const [vorhanden] = await db.select({ id: anfrage.id }).from(anfrage).where(eq(anfrage.id, id));
  if (!vorhanden) throw new EingabeFehler(GIBT_ES_NICHT);
  return false;
}

async function aendern(db: Db, id: string, werte: Partial<typeof anfrage.$inferInsert>): Promise<void> {
  if (!UUID.test(id)) throw new EingabeFehler(GIBT_ES_NICHT);
  const geaendert = await db.update(anfrage).set(werte).where(eq(anfrage.id, id)).returning({ id: anfrage.id });
  if (geaendert.length === 0) throw new EingabeFehler(GIBT_ES_NICHT);
}

/** Absagen sperrt auch den Foto-Link, in derselben Transaktion; „Wieder öffnen“ entsperrt ihn nicht (ein neuer Link geht immer) */
export async function statusSetzen(db: Db, id: string, status: StatusWahl): Promise<void> {
  const neu = pruefe(statusEingabe, status);
  await db.transaction(async (roh) => {
    const tx = roh as unknown as Db;
    await aendern(tx, id, { status: neu });
    if (neu === "abgesagt") {
      await tx
        .update(link)
        .set({ gesperrtAm: new Date() })
        .where(and(eq(link.anfrageId, id), eq(link.zweck, "fotos"), isNull(link.gesperrtAm)));
    }
  });
}

/** Leer löscht die Notiz */
export async function notizSpeichern(db: Db, id: string, text: string): Promise<void> {
  const notiz = pruefe(notizEingabe, text);
  await aendern(db, id, { notiz: notiz === "" ? null : notiz });
}
