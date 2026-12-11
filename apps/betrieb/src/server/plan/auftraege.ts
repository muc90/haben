// Aufträge für die Plantafel: Anlegen aus einem Angebot (Testdaten-Skript, ab Phase 6 die Annahme), Anzeige-Daten (Kunde, Ort,
// Leistungen, Aufteilung Aufbau/Putzen aus der Kalkulation) und „noch einzuplanen“ (ohne Einsatz oder mit fehlendem Teil).
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Regeln } from "../../lib/kalkulation.ts";
import { objektKurz } from "../../lib/objekt-adresse.ts";
import type { Db } from "../db/index.ts";
import { anfrage, angebot, annahme, kalkulation, leistung, objekt, versand } from "../db/schema.ts";
import { auftrag, planeintrag } from "../db/schema-plan.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";
import type { Adresse } from "./orte.ts";
import type { Tx } from "./sperre.ts";

type Lesend = Db | Tx;

type Minuten = { gesamt: number; aufbau: number; leistungen: string[] };

/** Minuten aus der Kalkulation je Angebot (wie `minutenGesamt`): Rüstzeit je belegter Leistung + Putzen; eine Abfrage für alle */
export async function kalkulationMinutenFuer(db: Lesend, angebotIds: string[]): Promise<Map<string, Minuten>> {
  const je = new Map<string, Minuten>(angebotIds.map((id) => [id, { gesamt: 0, aufbau: 0, leistungen: [] }]));
  if (!angebotIds.length) return je;
  const zeilen = await db
    .select({ angebotId: kalkulation.angebotId, ergebnis: kalkulation.ergebnis, regeln: kalkulation.regeln, name: leistung.name })
    .from(kalkulation)
    .innerJoin(leistung, eq(leistung.id, kalkulation.leistungId))
    .where(inArray(kalkulation.angebotId, angebotIds))
    .orderBy(asc(leistung.reihenfolge));
  for (const z of zeilen) {
    const m = je.get(z.angebotId);
    const minuten = (z.ergebnis as { minuten?: number }).minuten ?? 0;
    if (!m || minuten <= 0) continue;
    m.gesamt += minuten;
    m.aufbau += Math.min(minuten, (z.regeln as Regeln).leistung?.ruestzeitMinuten ?? 0);
    m.leistungen.push(z.name);
  }
  return je;
}

export async function kalkulationMinuten(db: Lesend, angebotId: string): Promise<Minuten> {
  return (await kalkulationMinutenFuer(db, [angebotId])).get(angebotId) ?? { gesamt: 0, aufbau: 0, leistungen: [] };
}

/**
 * Legt den Auftrag zu einem Angebot an (Dauer aus der Kalkulation, ohne Abbau); gibt es ihn schon, dessen Id. `o` aus der Annahme:
 * „Sofort beginnen“ (null bei Firmenkunden) und der früheste Tag der Arbeit; bei einem vorhandenen Auftrag füllen sie nur, was dort
 * noch leer ist.
 */
export async function auftragAnlegen(db: Lesend, angebotId: string, o?: { sofortBeginnen: boolean | null; fruehestens: string | null }): Promise<string> {
  const [a] = await db.select().from(angebot).where(eq(angebot.id, angebotId));
  if (!a) throw new EingabeFehler("Das Angebot gibt es nicht");
  const { gesamt } = await kalkulationMinuten(db, angebotId);
  if (gesamt <= 0) throw new EingabeFehler("Das Angebot hat keine Minuten in der Kalkulation");
  const [neu] = await db
    .insert(auftrag)
    .values({ angebotId, anfrageId: a.anfrageId, objektId: a.objektId, dauerMinuten: gesamt, ...o })
    .onConflictDoNothing()
    .returning({ id: auftrag.id });
  if (neu) return neu.id;
  const [alt] = await db.select({ id: auftrag.id }).from(auftrag).where(eq(auftrag.angebotId, angebotId));
  if (!alt) throw new Error("Auftrag weder angelegt noch gefunden");
  console.info("Auftrag zum Angebot gab es schon", { auftragId: alt.id });
  if (o)
    await db
      .update(auftrag)
      .set({
        sofortBeginnen: sql`coalesce(${auftrag.sofortBeginnen}, ${o.sofortBeginnen})`,
        fruehestens: sql`coalesce(${auftrag.fruehestens}, ${o.fruehestens}::date)`,
      })
      .where(eq(auftrag.id, alt.id));
  return alt.id;
}

/** Einsätze eines Auftrags (Teil und Dauer) */
async function einsaetze(db: Lesend, auftragIds: string[]) {
  if (!auftragIds.length) return [];
  return db
    .select({ id: planeintrag.id, auftragId: planeintrag.auftragId, teil: planeintrag.teil, dauerMinuten: planeintrag.dauerMinuten })
    .from(planeintrag)
    .where(and(inArray(planeintrag.auftragId, auftragIds), eq(planeintrag.art, "einsatz")));
}

export type Offen = { restMinuten: number; teil: string | null };

/**
 * Was vom Auftrag noch einzuplanen ist: ohne Einsatz der ganze Auftrag; bei geteiltem Auftrag der fehlende Teil (etwa nach
 * „Zurück“ oder „Tag fällt aus“) mit der Restdauer; sonst null.
 */
export function nochOffen(dauerMinuten: number, eigene: { teil: string | null; dauerMinuten: number }[]): Offen | null {
  if (!eigene.length) return { restMinuten: dauerMinuten, teil: null };
  const n = Number(eigene.find((e) => e.teil)?.teil?.split("/")[1] ?? 0);
  if (!n || eigene.length >= n) return null;
  const vorhanden = new Set(eigene.map((e) => e.teil));
  const fehlt = Array.from({ length: n }, (_, i) => `${i + 1}/${n}`).find((t) => !vorhanden.has(t)) ?? null;
  const rest = dauerMinuten - eigene.reduce((s, e) => s + e.dauerMinuten, 0);
  return { restMinuten: rest > 0 ? rest : dauerMinuten, teil: fehlt };
}

/** Offener Rest eines Auftrags (Tx unter Sperre des Auftrags) */
export async function auftragOffen(tx: Tx, auftragId: string): Promise<{ auftrag: typeof auftrag.$inferSelect; offen: Offen | null }> {
  const [a] = await tx.select().from(auftrag).where(eq(auftrag.id, auftragId)).for("update");
  if (!a) throw new EingabeFehler("Den Auftrag gibt es nicht");
  if (a.status === "erledigt" || a.status === "storniert") throw new EingabeFehler("Der Auftrag ist erledigt oder storniert");
  return { auftrag: a, offen: nochOffen(a.dauerMinuten, await einsaetze(tx, [a.id])) };
}

export type AuftragAnzeige = {
  auftragId: string;
  anfrageId: string;
  kunde: string;
  ortText: string;
  adresse: Adresse;
  leistungen: string[];
  /** Kalkulation ohne Abbau */
  dauerMinuten: number;
  aufbauMinuten: number;
  wunschzeitraum: string | null;
  sofortBeginnen: boolean | null;
  fruehestens: string | null;
  /** Tag, der ausfiel: Hinweis „schicke dem Kunden neue Terminvorschläge“ */
  ausgefallenAm: string | null;
  status: (typeof auftrag.$inferSelect)["status"];
  /** Kam über einen angenommenen, laufenden Versand: Der Kunde sieht den Termin auf „Ihr Auftrag“ (die Tafel fragt beim Verschieben) */
  kundenTermin?: boolean;
};

/** Anzeige-Daten der Aufträge (Einsatzort aus dem Objekt, sonst aus der Anfrage) */
export async function auftraegeAnzeigen(db: Lesend, ids: string[]): Promise<Map<string, AuftragAnzeige>> {
  const ergebnis = new Map<string, AuftragAnzeige>();
  if (!ids.length) return ergebnis;
  const zeilen = await db
    .select({ a: auftrag, anfrage, objekt, kundenTermin: sql<boolean>`${annahme.id} is not null and ${versand.beendet} is null` })
    .from(auftrag)
    .innerJoin(anfrage, eq(anfrage.id, auftrag.anfrageId))
    .leftJoin(objekt, eq(objekt.id, auftrag.objektId))
    .leftJoin(versand, eq(versand.angebotId, auftrag.angebotId))
    .leftJoin(annahme, eq(annahme.versandId, versand.id))
    .where(inArray(auftrag.id, ids));
  const minuten = await kalkulationMinutenFuer(
    db,
    zeilen.map((z) => z.a.angebotId),
  );
  for (const { a, anfrage: f, objekt: o, kundenTermin } of zeilen) {
    const k = minuten.get(a.angebotId) ?? { gesamt: 0, aufbau: 0, leistungen: [] };
    const adresse = o ? { strasse: o.strasse, plz: o.plz, ort: o.ort } : { strasse: f.strasse ?? "", plz: f.plz ?? "", ort: f.ort };
    ergebnis.set(a.id, {
      auftragId: a.id,
      anfrageId: a.anfrageId,
      kunde: f.name,
      ortText: o ? objektKurz(o) : [adresse.strasse, [adresse.plz, adresse.ort].filter(Boolean).join(" ")].filter(Boolean).join(", "),
      adresse,
      leistungen: k.leistungen,
      dauerMinuten: a.dauerMinuten,
      aufbauMinuten: Math.min(k.aufbau, a.dauerMinuten),
      wunschzeitraum: f.wunschzeitraum,
      sofortBeginnen: a.sofortBeginnen,
      fruehestens: a.fruehestens,
      ausgefallenAm: a.ausgefallenAm,
      status: a.status,
      kundenTermin: kundenTermin === true,
    });
  }
  return ergebnis;
}

/** Aufträge mit offenem Rest (ohne Einsatz oder mit fehlendem Teil), älteste zuerst */
export async function nochEinzuplanen(db: Lesend): Promise<(AuftragAnzeige & Offen)[]> {
  const kandidaten = await db
    .select({ id: auftrag.id, dauerMinuten: auftrag.dauerMinuten })
    .from(auftrag)
    .where(inArray(auftrag.status, ["offen", "eingeplant"]))
    .orderBy(asc(auftrag.erstelltAm), asc(auftrag.id));
  const alle = await einsaetze(
    db,
    kandidaten.map((k) => k.id),
  );
  const offen = new Map<string, Offen>();
  for (const k of kandidaten) {
    const o = nochOffen(
      k.dauerMinuten,
      alle.filter((e) => e.auftragId === k.id),
    );
    if (o) offen.set(k.id, o);
  }
  const anzeige = await auftraegeAnzeigen(db, [...offen.keys()]);
  return [...offen].flatMap(([id, o]) => {
    const a = anzeige.get(id);
    return a ? [{ ...a, ...o }] : [];
  });
}
