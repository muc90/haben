/** Seite einer Anfrage im Innenteil: alles zum Anzeigen, Status und Notiz */
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { type AngabeEinheit, schritteFuer } from "../../lib/foto-schritte.ts";
import type { KundenLeistung } from "../../lib/katalog.ts";
import type { Db } from "../db/index.ts";
import { anfrage, angabe, angebot, foto, link, mailVersand, versand } from "../db/schema.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import type { EingangFakten } from "../../lib/eingang-stand.ts";
import { type BesichtigungTermin, besichtigungTermin } from "./besichtigung.ts";
import {
  type AngebotFassung,
  type FruehereAnfrage,
  type ObjektKurz,
  angebotFassungen,
  angebotSumme,
  fruehereAnfragen,
  mitGleicherNummer,
  objektDesAngebots,
} from "./detail-vorgang.ts";
import { type AngebotVersand, versaendeDerAnfrage } from "./detail-versaende.ts";
import { type LinkStand, eingangFakten, linkStandAus } from "./eingang.ts";
import { type AuftragKarteDaten, type AuftragMeldung, angenommenCent, auftragKarte, meldungenOhneAuftrag } from "../versand/auftrag-karte.ts";
import { type Notiz, notizenVon } from "./notizen.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const GIBT_ES_NICHT = "Diese Anfrage gibt es nicht.";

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
export type MailZeile = { id: string; art: string; an: string; ok: boolean; fehler: string | null; erstelltAm: Date };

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
  leistungen: KundenLeistung[];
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
  /** Alle Mails zur Anfrage, neueste zuerst (art = foto_link an den Kunden, neue_anfrage und fotos_da an den Inhaber) */
  mails: MailZeile[];
  notizen: Notiz[];
  /** Tag der Wiedervorlage „2026-12-20“ */
  wiedervorlageAm: string | null;
  /** Dieselben Fakten wie im Eingang; daraus leiten Status, nächster Schritt und Weg ab */
  eingang: EingangFakten;
  /** Das Objekt des jüngsten Angebots */
  objekt: ObjektKurz | null;
  /** Andere Anfragen desselben Kunden in Haben, neueste zuerst, höchstens fünf */
  frueher: FruehereAnfrage[];
  /** Alle Fassungen des Angebots, neueste zuerst */
  angebote: AngebotFassung[];
  /** Jeder Versand, auch früherer Angebote, jüngster zuerst (Reiter Dokumente, frühere Fassungen, Verlauf) */
  versaende: AngebotVersand[];
  /** Das Angebot zur Anfrage (Entwurf zuerst, sonst das jüngste); null, solange keins kalkuliert wird */
  angebot: {
    status: string;
    nummer: string | null;
    summeCent: number;
    /** Nach der Annahme: der Festpreis mit den gewählten Optionen (sonst fehlt das Feld oder ist null) */
    angenommenCent?: number | null;
    warnung: string | null;
    /** Versand an den Kunden; `anlage`: mit Anlage (Reiter Dokumente). Ob die Mail ankam: `eingang.versand.gescheitert` */
    versand: { id: string; am: Date; anlage: boolean } | null;
  } | null;
  /** Der geplante Besichtigungstermin auf der Plantafel; null, solange keiner eingeplant ist */
  besichtigung: BesichtigungTermin | null;
  /** Der Auftrag aus einem angenommenen Angebot (Reiter Termine und Dokumente); null ohne Annahme */
  auftrag: AuftragKarteDaten | null;
  /** Angenommen, der Auftrag noch nicht angelegt: offene Meldungen des Kunden für den Reiter Termine (mit Auftrag stehen sie auf der Karte) */
  meldungenOhneAuftrag: AuftragMeldung[];
};

type Schritte = ReturnType<typeof schritteFuer>;

/** Ausgefüllte Mengen je Schritt; Schritte mit Textfeldern oder ohne Menge fallen weg */
function angabenGruppieren(schritte: Schritte, angaben: { schluessel: string; menge: number | null }[]): AngabenGruppe[] {
  const menge = new Map(angaben.filter((x) => x.menge !== null).map((x) => [x.schluessel, x.menge as number]));
  return schritte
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
}

/** Fotos je Schritt (auch leere Schritte); Fotos ohne bekannten Schritt unter „Weitere Fotos“ */
function fotosGruppieren(schritte: Schritte, fotos: { id: string; schritt: string; quelle: string; breite: number; hoehe: number }[]): FotoGruppe[] {
  const gruppen: FotoGruppe[] = schritte.filter((s) => s.fotos).map((s) => ({ schluessel: s.schluessel, titel: s.kurz, fotos: [] }));
  const weitere: FotoGruppe = { schluessel: "_weitere", titel: "Weitere Fotos", fotos: [] };
  for (const f of fotos) {
    const gruppe = gruppen.find((g) => g.schluessel === f.schritt) ?? weitere;
    gruppe.fotos.push({ id: f.id, quelle: f.quelle as DetailFoto["quelle"], breite: f.breite, hoehe: f.hoehe });
  }
  if (weitere.fotos.length > 0) gruppen.push(weitere);
  return gruppen;
}

/** Stand des Foto-Links für die Seite */
function linkDetail(l: typeof link.$inferSelect): LinkDetail {
  return {
    stand: linkStandAus(l),
    erstelltAm: l.erstelltAm,
    gueltigBis: l.gueltigBis,
    zuletztBenutztAm: l.zuletztBenutztAm,
    erledigtAm: l.erledigtAm,
    gesperrtAm: l.gesperrtAm,
  };
}

/**
 * Alles für die Seite einer Anfrage, null wenn es sie nicht gibt. Ohne Nebenwirkung: Der Router lädt die Seite schon beim
 * Überfahren eines Eintrags im Eingang vor. Als gelesen markiert erst alsGelesen, wenn die Seite wirklich offen ist.
 */
export async function anfrageDetail(db: Db, id: string, jetzt: Date = new Date()): Promise<AnfrageDetail | null> {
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
      .select({
        id: mailVersand.id,
        art: mailVersand.art,
        an: mailVersand.an,
        ok: mailVersand.ok,
        fehler: mailVersand.fehler,
        erstelltAm: mailVersand.erstelltAm,
      })
      .from(mailVersand)
      .where(eq(mailVersand.anfrageId, id))
      .orderBy(desc(mailVersand.erstelltAm), desc(mailVersand.id)),
    db
      .select({ id: angebot.id, status: angebot.status, nummer: angebot.habenNummer })
      .from(angebot)
      .where(eq(angebot.anfrageId, id))
      .orderBy(desc(eq(angebot.status, "entwurf")), desc(angebot.erstelltAm))
      .limit(1),
  ]);

  const [notizen, objekt, frueher, angebote, versaende] = await Promise.all([
    notizenVon(db, id),
    objektDesAngebots(db, id),
    fruehereAnfragen(db, a),
    angebotFassungen(db, id),
    versaendeDerAnfrage(db, id),
  ]);
  const leistungen = a.leistungen as KundenLeistung[];
  // Alle Fenstertypen: Es erscheinen ohnehin nur ausgefüllte Mengen, auch die eines inzwischen abgeschalteten Typs
  const schritte = schritteFuer(leistungen);
  const angabenGruppen = angabenGruppieren(schritte, angaben);
  const fotoGruppen = fotosGruppieren(schritte, fotos);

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
    link: l ? linkDetail(l) : null,
    mails,
    notizen,
    wiedervorlageAm: a.wiedervorlageAm,
    eingang: await eingangFakten(db, a, await mitGleicherNummer(db, a), jetzt),
    objekt,
    frueher,
    angebote,
    versaende,
    angebot: ang ? await angebotKurz(db, ang) : null,
    besichtigung: await besichtigungTermin(db, id),
    auftrag: await auftragKarte(db, id, jetzt),
    meldungenOhneAuftrag: await meldungenOhneAuftrag(db, id),
  };
}

/**
 * Stand, Nummer, Summe und der Versand (wann, ob die Mail ankam), für die Karte; ab dem Festschreiben gilt die Summe aus Haben (mit Warnung, wenn
 * Betrieb anders rechnete)
 */
async function angebotKurz(db: Db, ang: { id: string; status: string; nummer: string | null }): Promise<NonNullable<AnfrageDetail["angebot"]>> {
  const [summe, [v], angenommen] = await Promise.all([
    angebotSumme(db, ang),
    db.select({ id: versand.id, am: versand.verschicktAm, anlage: versand.anlageDatei }).from(versand).where(eq(versand.angebotId, ang.id)),
    angenommenCent(db, ang.id),
  ]);
  const kurz = { status: ang.status, nummer: ang.nummer, summeCent: summe.cent, angenommenCent: angenommen, warnung: summe.warnung };
  // Ob die Mail ankam, steht in `eingang.versand.gescheitert` (eine Quelle für Eingang und Seite)
  return { ...kurz, versand: v ? { id: v.id, am: v.am, anlage: v.anlage !== null } : null };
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
