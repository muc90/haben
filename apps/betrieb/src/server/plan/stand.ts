// Lesemodell der Plantafel (Spec §8): Tage mit Tagesablauf (Planungskern), Fahrten (eine Runde über fahrtenFuerTage), Wetter,
// Abwesenheiten, Feiertage, Einträge mit Anzeige-Daten, „Noch einzuplanen“ und Besichtigungs-Kandidaten. Fällt
// openrouteservice aus oder fehlt der Schlüssel, wird geschätzt bzw. fehlt der Ort; nichts davon lässt den Stand scheitern.
import { and, asc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { plusTage } from "../../lib/plan/datum.ts";
import { feiertagAm } from "../../lib/plan/feiertage.ts";
import { tagesablauf } from "../../lib/plan/tagesablauf.ts";
import { type Block, type Eintrag, type Ort, TAGSTATUS_LEER, type TagErgebnis, type TagStatus } from "../../lib/plan/typen.ts";
import type { Db } from "../db/index.ts";
import { anfahrt, anfrage } from "../db/schema.ts";
import { abwesenheit, planeintrag, tagstatus } from "../db/schema-plan.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";
import { type PlanungEingabe, planungLaden } from "../einstellungen/planung.ts";
import { type AuftragAnzeige, auftraegeAnzeigen, nochEinzuplanen, type Offen } from "./auftraege.ts";
import { alsPlanung } from "../../lib/plan/planung.ts";
import type { OrsOptionen } from "./ors.ts";
import {
  type Adresse,
  fahrtenAusSpeicher,
  fahrtenFuerTage,
  ortGespeichert,
  ortHolen,
  ortSchluessel,
  PARALLEL,
  standardOrs,
  startortAdresse,
  startortHolen,
  type TagOrte,
} from "./orte.ts";
import { type Tageswetter, wetterFuer } from "./wetter.ts";

/** Längster Zeitraum eines Abrufs (Zeitleiste: 6–8 Wochen) */
export const STAND_HOECHSTENS_TAGE = 62;

type Zeile = typeof planeintrag.$inferSelect;

/** Ein Eintrag der Tafel mit allem, was Karte, Tooltip und Drawer zeigen */
export type EintragAnzeige = {
  id: string;
  art: Zeile["art"];
  datum: string;
  block: Block | null;
  reihenfolge: number | null;
  startMinuten: number | null;
  /** Einsatz ohne Abbau, sonst die ganze Dauer */
  dauerMinuten: number;
  dauerVonHand: boolean;
  ganzerTag: boolean;
  teil: string | null;
  titel: string | null;
  auftragId: string | null;
  anfrageId: string | null;
  /** Kunde (Einsatz, Besichtigung) */
  kunde: string | null;
  ortText: string | null;
  leistungen: string[];
  /** Nur Einsatz: Aufbau + Putzen = dauerMinuten, Abbau aus den Einstellungen */
  aufteilung: { aufbau: number; putzen: number; abbau: number } | null;
  ort: Ort;
  /** Einsatz eines per Versand angenommenen Auftrags: Verschieben fragt, ob der Kunde „Ihr neuer Termin“ bekommt */
  kundenTermin?: boolean;
  /** Erster Tag nach der Widerrufsfrist ohne „Sofort beginnen“; davor warnt die Tafel und zeigt kein „passt“ */
  fruehestens?: string | null;
};

export type Kandidat = { anfrageId: string; kunde: string; ortText: string; wunschzeitraum: string | null; ort: Ort };
export type NochEinzuplanen = AuftragAnzeige & Offen & { ort: Ort };

export type PlanStand = {
  von: string;
  bis: string;
  planung: PlanungEingabe;
  startort: Ort;
  /** Startort, wie er in Einstellungen › Anfahrt steht („ab Hausham“); null, wenn keiner eingetragen ist */
  startortName: string | null;
  /** Je Tag das Ergebnis des Planungskerns, der gespeicherte Status, die Einträge für den Kern (Vorschau im Browser) und das Wetter */
  tage: (TagErgebnis & { tagStatus: TagStatus; eintraege: Eintrag[]; wetter: Tageswetter | null })[];
  eintraege: EintragAnzeige[];
  abwesenheiten: (typeof abwesenheit.$inferSelect)[];
  feiertage: { datum: string; name: string }[];
  nochEinzuplanen: NochEinzuplanen[];
  besichtigungKandidaten: Kandidat[];
};

function tageVonBis(von: string, bis: string): string[] {
  const tage: string[] = [];
  for (let d = von; d <= bis; d = plusTage(d, 1)) {
    tage.push(d);
    if (tage.length > STAND_HOECHSTENS_TAGE) throw new EingabeFehler(`Die Tafel zeigt höchstens ${STAND_HOECHSTENS_TAGE} Tage auf einmal`);
  }
  return tage;
}

const adresseVon = (f: { strasse: string | null; plz: string | null; ort: string }): Adresse => ({ strasse: f.strasse ?? "", plz: f.plz ?? "", ort: f.ort });
const adressText = (a: Adresse) => [a.strasse, [a.plz, a.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ");

/** Koordinaten aller Adressen (je Adresse einmal, höchstens PARALLEL gleichzeitig); unbekannt bleibt null */
async function orteHolen(db: Db, adressen: Adresse[], o: OrsOptionen): Promise<(a: Adresse) => Ort> {
  const je = new Map<string, Adresse>(adressen.map((a) => [ortSchluessel(a), a]));
  const orte = new Map<string, Ort>();
  const liste = [...je];
  for (let i = 0; i < liste.length; i += PARALLEL) {
    await Promise.all(
      liste.slice(i, i + PARALLEL).map(async ([s, a]) => {
        orte.set(s, await ortHolen(db, a, o).catch(() => null));
      }),
    );
  }
  return (a) => orte.get(ortSchluessel(a)) ?? null;
}

/** Besichtigung nötig, aber noch kein Termin */
async function kandidatenLaden(db: Db) {
  return db
    .select({ id: anfrage.id, name: anfrage.name, strasse: anfrage.strasse, plz: anfrage.plz, ort: anfrage.ort, wunschzeitraum: anfrage.wunschzeitraum })
    .from(anfrage)
    .leftJoin(planeintrag, and(eq(planeintrag.anfrageId, anfrage.id), eq(planeintrag.art, "besichtigung")))
    .where(and(eq(anfrage.status, "besichtigung"), isNull(planeintrag.id)))
    .orderBy(asc(anfrage.erstelltAm));
}

function anzeige(z: Zeile, a: AuftragAnzeige | undefined, f: { name: string; adresse: Adresse } | undefined, abbau: number) {
  const adresse = a?.adresse ?? f?.adresse ?? null;
  const aufbau = a ? Math.min(a.aufbauMinuten, z.dauerMinuten) : 0;
  return {
    id: z.id,
    art: z.art,
    datum: z.datum,
    block: z.block,
    reihenfolge: z.reihenfolge,
    startMinuten: z.startMinuten,
    dauerMinuten: z.dauerMinuten,
    dauerVonHand: z.dauerVonHand,
    ganzerTag: z.ganzerTag,
    teil: z.teil,
    titel: z.titel,
    auftragId: z.auftragId,
    anfrageId: z.anfrageId ?? a?.anfrageId ?? null,
    kunde: a?.kunde ?? f?.name ?? null,
    ortText: a?.ortText ?? (adresse ? adressText(adresse) : null),
    leistungen: a?.leistungen ?? [],
    aufteilung: z.art === "einsatz" ? { aufbau, putzen: z.dauerMinuten - aufbau, abbau } : null,
    kundenTermin: a?.kundenTermin === true,
    fruehestens: a && a.sofortBeginnen !== true ? a.fruehestens : null,
    adresse,
  };
}

const fuerKern = (e: EintragAnzeige): Eintrag => ({
  id: e.id,
  art: e.art,
  block: e.block,
  reihenfolge: e.reihenfolge ?? 0,
  startMinuten: e.startMinuten,
  dauerMinuten: e.dauerMinuten,
  ganzerTag: e.ganzerTag,
  ort: e.ort,
  ...(e.titel ? { titel: e.titel } : {}),
});

/** Orte eines Tages in Tour-Reihenfolge wie im Kern (tour.ts): ein Einsatz über den ganzen Tag zählt zum Vormittag */
function tagOrte(eintraege: Eintrag[], startort: Ort): TagOrte {
  const tour = eintraege
    .filter((e) => e.art === "einsatz" || e.art === "besichtigung")
    .sort((a, b) => a.reihenfolge - b.reihenfolge || a.id.localeCompare(b.id));
  const vm = (e: Eintrag) => (e.art === "einsatz" && e.ganzerTag) || e.block !== "nachmittag";
  return { start: startort, vormittag: tour.filter(vm).map((e) => e.ort), nachmittag: tour.filter((e) => !vm(e)).map((e) => e.ort) };
}

/** Anzeige-Daten der Zeilen (noch mit Adresse statt Ort) */
async function rohAnzeigen(db: Db, zeilen: Zeile[], abbau: number) {
  const auftraege = await auftraegeAnzeigen(db, [...new Set(zeilen.flatMap((z) => (z.auftragId ? [z.auftragId] : [])))]);
  const anfrageIds = [...new Set(zeilen.flatMap((z) => (z.art === "besichtigung" && z.anfrageId ? [z.anfrageId] : [])))];
  const anfragen = new Map(
    (anfrageIds.length ? await db.select().from(anfrage).where(inArray(anfrage.id, anfrageIds)) : []).map((f) => [
      f.id,
      { name: f.name, adresse: adresseVon(f) },
    ]),
  );
  return zeilen.map((z) => anzeige(z, z.auftragId ? auftraege.get(z.auftragId) : undefined, z.anfrageId ? anfragen.get(z.anfrageId) : undefined, abbau));
}

/** Stand der Tafel von … bis … (Tage einschließlich) */
export async function planStand(db: Db, von: string, bis: string, o: OrsOptionen = standardOrs()): Promise<PlanStand> {
  const tage = tageVonBis(von, bis);
  const [p, zeilen, stati, abw, noch, kand, wetter, [anfahrtZeile]] = await Promise.all([
    planungLaden(db),
    db
      .select()
      .from(planeintrag)
      .where(and(gte(planeintrag.datum, von), lte(planeintrag.datum, bis))),
    db
      .select()
      .from(tagstatus)
      .where(and(gte(tagstatus.datum, von), lte(tagstatus.datum, bis))),
    db
      .select()
      .from(abwesenheit)
      .where(and(lte(abwesenheit.von, bis), gte(abwesenheit.bis, von)))
      .orderBy(asc(abwesenheit.von)),
    nochEinzuplanen(db),
    kandidatenLaden(db),
    wetterFuer(db, tage),
    db.select({ startort: anfahrt.startort }).from(anfahrt).limit(1),
  ]);
  const planung = alsPlanung(p);
  const roh = await rohAnzeigen(db, zeilen, planung.abbauMinuten);
  const startText = anfahrtZeile?.startort?.trim() || null;
  const [startort, ortVon] = await Promise.all([
    startortHolen(db, o, startText).catch(() => null),
    orteHolen(db, [...roh.flatMap((e) => (e.adresse ? [e.adresse] : [])), ...noch.map((n) => n.adresse), ...kand.map(adresseVon)], o),
  ]);
  const eintraege: EintragAnzeige[] = roh.map(({ adresse, ...e }) => ({ ...e, ort: adresse ? ortVon(adresse) : null }));

  const jeTag = new Map(tage.map((d) => [d, eintraege.filter((e) => e.datum === d).map(fuerKern)]));
  // Eine Runde für alle Tage
  const fahrt = await fahrtenFuerTage(
    db,
    tage.map((d) => tagOrte(jeTag.get(d) ?? [], startort)),
    o,
  );
  const statusVon = new Map(stati.map(({ datum, ...s }) => [datum, s]));
  const abwesendAm = (d: string) => abw.some((a) => a.von <= d && a.bis >= d);

  return {
    von,
    bis,
    planung: p,
    startort,
    startortName: startText,
    tage: tage.map((d) => {
      const tagStatus = statusVon.get(d) ?? TAGSTATUS_LEER;
      const ein = jeTag.get(d) ?? [];
      const t = tagesablauf(d, ein, planung, startort, tagStatus, fahrt, abwesendAm(d) ? "abwesenheit" : null);
      return { ...t, tagStatus, eintraege: ein, wetter: wetter[d] ?? null };
    }),
    eintraege,
    abwesenheiten: abw,
    feiertage: tage.flatMap((d) => {
      const name = feiertagAm(d);
      return name ? [{ datum: d, name }] : [];
    }),
    nochEinzuplanen: noch.map((n) => ({ ...n, ort: ortVon(n.adresse) })),
    besichtigungKandidaten: kand.map((k) => {
      const a = adresseVon(k);
      return { anfrageId: k.id, kunde: k.name, ortText: adressText(a), wunschzeitraum: k.wunschzeitraum, ort: ortVon(a) };
    }),
  };
}

/**
 * Tagesablauf eines einzelnen Tages nur aus dem Zwischenspeicher: Orte und Fahrten, soweit gespeichert, sonst geschätzt bzw.
 * ohne Ort. Kein Netz, nichts geschrieben, kein „Noch einzuplanen“: für Seiten, die nur lesen (Anfrage, auch beim Vorladen).
 */
export async function tagAusSpeicher(db: Db, datum: string): Promise<TagErgebnis> {
  const [p, zeilen, [st], [abw], [anfahrtZeile]] = await Promise.all([
    planungLaden(db),
    db.select().from(planeintrag).where(eq(planeintrag.datum, datum)),
    db.select().from(tagstatus).where(eq(tagstatus.datum, datum)),
    db
      .select({ von: abwesenheit.von })
      .from(abwesenheit)
      .where(and(lte(abwesenheit.von, datum), gte(abwesenheit.bis, datum)))
      .limit(1),
    db.select({ startort: anfahrt.startort }).from(anfahrt).limit(1),
  ]);
  const planung = alsPlanung(p);
  const startText = anfahrtZeile?.startort?.trim() || null;
  const startort = startText ? await ortGespeichert(db, startortAdresse(startText)) : null;
  const roh = await rohAnzeigen(db, zeilen, planung.abbauMinuten);
  const ein = await Promise.all(roh.map(async ({ adresse, ...e }) => fuerKern({ ...e, ort: adresse ? await ortGespeichert(db, adresse) : null })));
  const fahrt = await fahrtenAusSpeicher(db, [tagOrte(ein, startort)]);
  const tagStatus = st ? { faelltAus: st.faelltAus, vormittag: st.vormittag, nachmittag: st.nachmittag, mittagGeloescht: st.mittagGeloescht } : TAGSTATUS_LEER;
  return tagesablauf(datum, ein, planung, startort, tagStatus, fahrt, abw ? "abwesenheit" : null);
}
