/** Erste Bereiche eines Entwurfs: Vorbelegung aus der Anfrage und Übernahme von Entwürfen im alten Format (Phase 4, Eingabe je Leistung). */
import { and, eq, isNotNull } from "drizzle-orm";
import type { Eingabe, Regeln } from "../../lib/kalkulation.ts";
import type { ZuschlagGruppe, ZuschlagRef } from "../../lib/rechner/typen.ts";
import { vorbelegungBereiche } from "../../lib/vorbelegung.ts";
import type { Db } from "../db/index.ts";
import { anfrage, angabe, angebot, angebotBereich, angebotPosition, kalkulation } from "../db/schema.ts";
import { geaendert, leereKalkulation, neuRechnen } from "./neuberechnung.ts";
import { leistungenLaden } from "./regeln.ts";
import { eintraegeLaden, naechsteStelle, reiheSchreiben } from "./reihenfolge.ts";
import type { Tx } from "./sperre.ts";

const GRUPPEN: readonly string[] = ["verschmutzung", "erschwernis", "erstreinigung"];
export const TEILMENGEN_HINWEIS = "Zuschläge auf Teilmengen wurden nicht übernommen.";

/**
 * Neuer Entwurf: je angefragter Leistung ihr Startbereich mit den Positionen aus der Anfrage und ihre Kalkulation, gleich gerechnet; auch
 * ohne Menge steht die Leistung so im Blatt („angefragt, noch keine Menge“, zählt nicht zur Summe). Die Leistungen stehen in der
 * Reihenfolge der Einstellungen vor vorhandenen freien Zeilen. Gilt nicht als Änderung (`geaendert_am` bleibt).
 */
export async function vorbelegungAnlegen(tx: Tx, angebotId: string, anfrageId: string): Promise<void> {
  const db = tx as unknown as Db;
  const [[a], angaben, leistungen] = await Promise.all([
    tx.select({ leistungen: anfrage.leistungen }).from(anfrage).where(eq(anfrage.id, anfrageId)),
    tx.select({ schluessel: angabe.schluessel, menge: angabe.menge }).from(angabe).where(eq(angabe.anfrageId, anfrageId)),
    leistungenLaden(db),
  ]);
  const bereiche = vorbelegungBereiche({ leistungen: (a?.leistungen as string[] | undefined) ?? [] }, angaben, leistungen);
  for (const b of bereiche) {
    const [neu] = await tx
      .insert(angebotBereich)
      .values({ angebotId, leistungId: b.leistungId, art: b.art, name: b.name, ebene: b.ebene, reihenfolge: 0 })
      .returning({ id: angebotBereich.id });
    if (!neu) throw new Error("Der Bereich wurde nicht angelegt");
    if (b.positionen.length > 0) await tx.insert(angebotPosition).values(b.positionen.map((p, i) => ({ ...p, bereichId: neu.id, reihenfolge: i })));
    // Je Leistung eine Kalkulation, in der Reihenfolge der Bereiche (Einstellungen); die Neuberechnung füllt sie, wo es Positionen gibt
    await tx
      .insert(kalkulation)
      .values({ angebotId, leistungId: b.leistungId, ...(await leereKalkulation(tx, b.leistungId)), reihenfolge: naechsteStelle(angebotId) })
      .onConflictDoNothing();
  }
  await neuRechnen(
    tx,
    angebotId,
    bereiche.flatMap((b) => b.positionen.map((p) => p.leistungId)),
  );
  // Die Leistungen vorn, vorhandene freie Zeilen dahinter
  const reihe = await eintraegeLaden(tx, angebotId);
  await reiheSchreiben(tx, [...reihe.filter((e) => e.art === "leistung"), ...reihe.filter((e) => e.art === "zeile")]);
}

type AltePosition = { art: string; mengeZehntel: number; zuschlaege: ZuschlagRef[]; hoeheHand: boolean };

/**
 * Positionen aus einer alten Eingabe: je Menge > 0 eine Position (Pauschale: Menge 1). Zuschläge auf die ganze Menge (bzw. die ganze Menge
 * eines Typs) werden Positionszuschläge, je Gruppe einer; die abgelöste Gruppe „Höhe“ wird „Höhe von Hand“. Zuschläge auf Teilmengen entfallen.
 */
export function alteEingabeUmwandeln(eingabe: Eingabe, regeln: Regeln, schnappschuss: Regeln | null): { positionen: AltePosition[]; teilmengen: boolean } {
  const { leistung, typen } = regeln;
  const mengen = Object.entries(eingabe.mengen).filter(([, z]) => z > 0);
  const geordnet =
    leistung.eingabeEinheit === "typen"
      ? mengen.sort(([a], [b]) => typen.findIndex((t) => t.schluessel === a) - typen.findIndex((t) => t.schluessel === b))
      : mengen;
  const positionen: AltePosition[] =
    leistung.eingabeEinheit === "pauschale"
      ? [{ art: "menge", mengeZehntel: 10, zuschlaege: [], hoeheHand: false }]
      : geordnet.map(([art, mengeZehntel]) => ({ art: leistung.eingabeEinheit === "typen" ? art : "menge", mengeZehntel, zuschlaege: [], hoeheHand: false }));
  let teilmengen = false;
  for (const w of eingabe.zuschlaege) {
    const z = schnappschuss?.zuschlaege.find((x) => x.id === w.id) ?? regeln.zuschlaege.find((x) => x.id === w.id);
    if (!z) continue;
    const ziele = positionen.filter((p) => w.typ === undefined || p.art === w.typ);
    const ganz = ziele.reduce((s, p) => s + p.mengeZehntel, 0);
    if (w.mengeZehntel !== undefined && w.mengeZehntel < ganz) {
      teilmengen = true;
      continue;
    }
    for (const p of ziele) {
      if (z.gruppe === "hoehe") p.hoeheHand = true;
      else if (GRUPPEN.includes(z.gruppe) && !p.zuschlaege.some((x) => x.gruppe === z.gruppe))
        p.zuschlaege.push({ gruppe: z.gruppe as ZuschlagGruppe, name: z.name });
    }
  }
  return { positionen, teilmengen };
}

/**
 * Ein Entwurf ohne Bereiche mit Kalkulationen im alten Format bekommt einmal (beim Öffnen) je Leistung ein „Erdgeschoss“ mit den alten Mengen als
 * Positionen und wird neu gerechnet; ein Festpreis von Hand bleibt. Ohne alte Kalkulation gibt es die Vorbelegung. Festgeschriebene Angebote
 * bleiben, wie sie sind. Liefert Hinweise.
 */
export async function alteEntwurfUebernehmen(db: Db, angebotId: string): Promise<string[]> {
  return db.transaction(async (tx) => {
    const [a] = await tx
      .select({ status: angebot.status, anfrageId: angebot.anfrageId, erstelltAm: angebot.erstelltAm, geaendertAm: angebot.geaendertAm })
      .from(angebot)
      .where(eq(angebot.id, angebotId))
      .for("update");
    if (a?.status !== "entwurf") return [];
    const [bereich] = await tx.select({ id: angebotBereich.id }).from(angebotBereich).where(eq(angebotBereich.angebotId, angebotId)).limit(1);
    if (bereich) return [];
    const alt = await tx
      .select()
      .from(kalkulation)
      .where(and(eq(kalkulation.angebotId, angebotId), isNotNull(kalkulation.eingabe)));
    // Ein alter Entwurf ohne Kalkulation bekommt die Vorbelegung wie ein neuer – aber nur unberührt: Hat der Inhaber alle Bereiche
    // selbst entfernt, kommen die Angaben des Kunden nicht ungefragt zurück
    if (alt.length === 0) {
      if (a.geaendertAm.getTime() !== a.erstelltAm.getTime()) return [];
      await vorbelegungAnlegen(tx, angebotId, a.anfrageId);
      return [];
    }
    const leistungen = await leistungenLaden(tx as unknown as Db);
    let teilmengen = false;
    for (const k of alt) {
      const regeln = leistungen.find((l) => l.id === k.leistungId)?.regeln;
      if (!regeln) continue;
      const u = alteEingabeUmwandeln(k.eingabe as Eingabe, regeln, k.regeln as Regeln);
      teilmengen ||= u.teilmengen;
      if (u.positionen.length === 0) continue;
      const [eg] = await tx
        .insert(angebotBereich)
        .values({ angebotId, leistungId: k.leistungId, art: "geschoss", name: "Erdgeschoss", ebene: "eg", reihenfolge: 0 })
        .returning({ id: angebotBereich.id });
      if (!eg) throw new Error("Der Bereich wurde nicht angelegt");
      await tx.insert(angebotPosition).values(u.positionen.map((p, i) => ({ ...p, bereichId: eg.id, leistungId: k.leistungId, reihenfolge: i })));
    }
    await tx.update(kalkulation).set({ eingabe: null }).where(eq(kalkulation.angebotId, angebotId));
    await neuRechnen(
      tx,
      angebotId,
      alt.map((k) => k.leistungId),
    );
    await geaendert(tx, angebotId);
    return teilmengen ? [TEILMENGEN_HINWEIS] : [];
  });
}
