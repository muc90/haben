import { asc, desc, eq } from "drizzle-orm";
import { STEUERSATZ_KALKULATION, summeRechnen } from "../../lib/angebot-summe.ts";
import { angebotTexte } from "../../lib/angebot-texte.ts";
import { type GruppenKalk, gruppiert, hauptJeKalkulation } from "../../lib/angebot-gruppen.ts";
import type { AngebotEintrag } from "../../lib/angebot-zeilen.ts";
import { type Eingabe, type Ergebnis, type Regeln, anfahrt as anfahrtBetrag } from "../../lib/kalkulation.ts";
import { bausteine } from "../../lib/rechner/bausteine.ts";
import { materialArten, materialVon } from "../../lib/rechner/rechnen.ts";
import { mengeTitel, titelText } from "../../lib/rechner/umfang.ts";
import type { Hoehen, LeistungErgebnis } from "../../lib/rechner/typen.ts";
import type { Db } from "../db/index.ts";
import { anfrage, angebot, angebotZeile, kalkulation, leistung, objekt } from "../db/schema.ts";
import { favoritenLaden, hoehenLaden } from "../einstellungen/hoehen.ts";
import { pruefe } from "../einstellungen/schema.ts";
import { bereinigung } from "./bereinigen.ts";
import { uuid } from "./eingabe.ts";
import { wirksam } from "./kalkulation.ts";
import { rechnerDatenLaden } from "./neuberechnung.ts";
import { eintraegeOrdnen } from "./reihenfolge.ts";
import { type AnfahrtRegel, anfahrtRegelLaden, leistungenLaden, regelnGleich } from "./regeln.ts";
import type { Tx } from "./sperre.ts";

/** Stand des Angebots zur Anfrage: der Entwurf, sonst das jüngste; null ohne Angebot */
export async function angebotStand(db: Db, anfrageId: string) {
  const id = pruefe(uuid("Die Anfrage-ID ist ungültig"), anfrageId);
  const [kopf] = await db
    .select()
    .from(angebot)
    .where(eq(angebot.anfrageId, id))
    // Entwurf zuerst, sonst das jüngste
    .orderBy(desc(eq(angebot.status, "entwurf")), desc(angebot.erstelltAm))
    .limit(1);
  return kopf ? standAus(db, kopf) : null;
}

/** Stand eines bestimmten Angebots; null, wenn es das Angebot nicht gibt */
export async function angebotStandVon(db: Db, angebotId: string) {
  const id = pruefe(uuid("Die Angebots-ID ist ungültig"), angebotId);
  const [kopf] = await db.select().from(angebot).where(eq(angebot.id, id));
  return kopf ? standAus(db, kopf) : null;
}

/** Ergebnis im Format des Phase-4-Rechners (für die alte Oberfläche und die Haben-Zeilen); neue Kalkulationen speichern `LeistungErgebnis` */
function alsErgebnis(e: Ergebnis | LeistungErgebnis): Ergebnis {
  if (!("positionen" in e)) return e;
  const grundCent = e.positionen.reduce((s, p) => s + p.grundCent, 0);
  return {
    schritte: e.positionen.flatMap((p) => p.schritte),
    grundCent,
    zuschlaegeCent: e.summeCent - grundCent,
    vorMindestCent: e.summeCent,
    endpreisCent: e.endpreisCent,
    mindestGegriffen: e.mindestGegriffen,
    minuten: e.minuten,
    umfangText: e.umfangText,
    fehler: e.fehler,
  };
}

/** Kalkulation mit den Angaben ihrer Leistung (aktuelle Einstellungen) */
const KALKULATION_MIT_LEISTUNG = {
  k: kalkulation,
  schluessel: leistung.schluessel,
  name: leistung.name,
  hauptLeistungId: leistung.hauptLeistungId,
  gruppenName: leistung.gruppenName,
  reihenfolge: leistung.reihenfolge,
};

/**
 * Material einer Kalkulation aus den Positionen, die das gespeicherte Ergebnis gerechnet hat, wie in `rechnenLeistung` (sonst Material ohne
 * Preis); im alten Format ohne Positionen 0
 */
function material(regeln: Regeln, gespeichert: Ergebnis | LeistungErgebnis, eigene: { id: string; art: string; mengeZehntel: number }[]) {
  const gerechnet = "positionen" in gespeichert ? eigene.filter((p) => gespeichert.positionen.some((e) => e.positionId === p.id)) : [];
  return {
    /** Nach den Mengen der Arten (Schnappschuss der Regeln), ohne Deckel; an Haben geht höchstens der wirksame Preis (`materialZeileCent`) */
    materialCent: materialVon(regeln, gerechnet),
    /** Arten mit Material und Menge, für „Material: <Arten>“ */
    materialArten: materialArten(regeln, gerechnet),
  };
}

/** Reihenfolge für den Stand wie beim Schreiben (`reihenfolge.ts`): Unterleistungen direkt unter ihrer Hauptleistung */
function standEintraege(kalks: (GruppenKalk & { reihenfolge: number })[], zeilen: { id: string; reihenfolge: number | null }[]): AngebotEintrag[] {
  return gruppiert(eintraegeOrdnen(kalks, zeilen), (e) => (e.art === "leistung" ? e.id : null), hauptJeKalkulation(kalks)).map(
    (e): AngebotEintrag => (e.art === "leistung" ? { art: "leistung", kalkulationId: e.id } : { art: "zeile", zeileId: e.id }),
  );
}

async function standAus(db: Db, kopf: typeof angebot.$inferSelect) {
  const [[kunde], [obj], kalks, zeilen, daten, leistungen, hoehen, favoriten] = await Promise.all([
    db.select().from(anfrage).where(eq(anfrage.id, kopf.anfrageId)),
    kopf.objektId ? db.select().from(objekt).where(eq(objekt.id, kopf.objektId)) : Promise.resolve([]),
    db
      .select(KALKULATION_MIT_LEISTUNG)
      .from(kalkulation)
      .innerJoin(leistung, eq(leistung.id, kalkulation.leistungId))
      .where(eq(kalkulation.angebotId, kopf.id))
      .orderBy(asc(kalkulation.reihenfolge), asc(leistung.reihenfolge)),
    db.select().from(angebotZeile).where(eq(angebotZeile.angebotId, kopf.id)).orderBy(asc(angebotZeile.reihenfolge), asc(angebotZeile.id)),
    rechnerDatenLaden(db as unknown as Tx, kopf.id),
    leistungenLaden(db),
    hoehenLaden(db),
    favoritenLaden(db),
  ]);
  const istEntwurf = kopf.status === "entwurf";
  const kalkulationen = kalks.map(({ k, schluessel, name, hauptLeistungId: hauptHeute, gruppenName }) => {
    /*
     * Gruppen nur im Entwurf. Die Hauptleistung kommt aus den heutigen Einstellungen; ein festgeschriebenes oder ersetztes Angebot würde
     * sonst nach einer späteren Änderung anders geordnet und nummeriert als gesendet. Statt die Gruppe beim Festschreiben einzufrieren
     * (neue Spalten, Migration), zeigt Betrieb es flach in der gespeicherten Reihenfolge: Die ist die gesendete, denn jedes Schreiben im
     * Entwurf hat sie schon gruppiert (`reiheSchreiben`). Die Nummern mit Gruppe stehen im Angebot in Haben, das dann maßgeblich ist.
     */
    const hauptLeistungId = istEntwurf ? hauptHeute : null;
    const neu = k.eingabe === null;
    const gespeichert = k.ergebnis as Ergebnis | LeistungErgebnis;
    const aktuell = leistungen.find((l) => l.id === k.leistungId)?.regeln;
    const regeln = k.regeln as Regeln & { hoehen?: Hoehen };
    const eigene = daten.positionen.filter((p) => p.leistungId === k.leistungId);
    return {
      id: k.id,
      leistungId: k.leistungId,
      leistungSchluessel: schluessel,
      leistungName: name,
      /** Hauptleistung nach den Einstellungen (Fugen füllen → Steinreinigung; null = eigenständig) und, als Hauptleistung, der Name ihrer ersten Zeile in der Gruppe („Reinigung“) */
      hauptLeistungId,
      gruppenName,
      /** Stelle im Angebot, eine Zählung mit den freien Zeilen (die Anfahrt steht immer zuletzt) */
      reihenfolge: k.reihenfolge,
      /** „<Name>, <Menge> <Einheit>“ (Gesamtmenge aus den Positionen); an Haben mit der Bezeichnung des Artikels statt des Namens */
      titel: titelText(name, regeln, eigene),
      /** Gesamtmenge „16 Stück“ für den Titel an Haben; null bei Pauschale oder Menge 0 */
      menge: mengeTitel(regeln, eigene),
      /** Text unter der Position; null = Detail des Haben-Artikels */
      text: k.text,
      /** Nur Kalkulationen im alten Format (Phase 4); neue rechnen aus Bereichen und Positionen */
      eingabe: k.eingabe as Eingabe | null,
      ergebnis: alsErgebnis(gespeichert),
      /** Ergebnis je Position (leer im alten Format) */
      positionen: "positionen" in gespeichert ? gespeichert.positionen : [],
      umfangText: gespeichert.umfangText,
      /** Schnappschuss der Regeln (neu mit `hoehen`) beim letzten Rechnen */
      regeln,
      endpreisCent: k.endpreisCent,
      ueberschriebenCent: k.ueberschriebenCent,
      ueberschriebenAm: k.ueberschriebenAm,
      /** Rechenergebnis zum Zeitpunkt des Überschreibens */
      ueberschriebenVonCent: k.ueberschriebenVonCent,
      ueberschriebenVeraltet: k.ueberschriebenCent !== null && k.endpreisCent !== k.ueberschriebenVonCent,
      wirksamCent: wirksam(k),
      ...material(regeln, gespeichert, eigene),
      /** Alle Positionen der Leistung haben Menge 0: zählt nicht zur Summe und gibt keine Zeile im Angebot (der Festpreis von Hand bleibt gespeichert) */
      leer: neu && !eigene.some((p) => p.mengeZehntel > 0),
      steuersatz: STEUERSATZ_KALKULATION,
      /** Preise oder Höhen haben sich seit der Berechnung geändert: „Neu rechnen?“ */
      regelnGeaendert: istEntwurf && aktuell !== undefined && !regelnGleich(k.regeln, neu ? { ...aktuell, hoehen } : aktuell),
    };
  });
  // Die Anfahrt rechnet nur mit dem Schnappschuss am Angebot; Änderungen der Einstellungen wirken erst, wenn km neu gesetzt wird
  const gespeichert = kopf.anfahrtRegel as AnfahrtRegel | null;
  const anf = kopf.km === null || !gespeichert ? null : { km: kopf.km, ...anfahrtBetrag(gespeichert, kopf.km), steuersatz: STEUERSATZ_KALKULATION };
  const anfahrtGeaendert = istEntwurf && gespeichert !== null && !regelnGleich(gespeichert, await anfahrtRegelLaden(db));
  // Dieselbe Rechnung wie im Browser (Rechner), damit die Summen nicht auseinanderlaufen
  const { gesamtCent, ust } = summeRechnen({
    leistungenCent: kalkulationen.filter((k) => !k.leer).map((k) => k.wirksamCent),
    anfahrtCent: anf?.betragCent ?? 0,
    zeilen,
  });
  const texte = angebotTexte(kopf);
  return {
    angebot: { ...kopf, anfahrtRegel: gespeichert },
    /** Leistungen und freie Zeilen in Angebotsreihenfolge (die Anfahrt steht nie darin, sie kommt zuletzt) */
    eintraege: standEintraege(kalkulationen, zeilen),
    /** Einleitung und Schluss, wie sie an Haben gehen (ohne eigenen Text die Vorgabe) */
    einleitung: texte.einleitung,
    schluss: texte.schluss,
    /** Gespeicherte Texte für den Editor; null = Vorgabe */
    einleitungGespeichert: kopf.einleitung,
    schlussGespeichert: kopf.schluss,
    kunde: kunde ?? null,
    objekt: obj ?? null,
    kalkulationen,
    zeilen,
    anfahrt: anf,
    /** Die Anfahrtsregel in den Einstellungen weicht vom Schnappschuss ab (nur im Entwurf) */
    anfahrtGeaendert,
    /** Summe nach der Rechnung in Betrieb; ab dem Festschreiben gilt `angebot.habenBruttoCent` (massgeblicheSumme) */
    summeBruttoCent: gesamtCent,
    ust,
    minutenGesamt: kalkulationen.reduce((s, k) => s + k.ergebnis.minuten, 0),
    /** Entwurf mit Kalkulationen im alten Format (Phase 4): der Rechner übernimmt ihn beim Öffnen (angebotEntwurfHolen) */
    altesFormat: istEntwurf && kalks.some(({ k }) => k.eingabe !== null),
    bereiche: daten.bereiche,
    positionen: daten.positionen,
    /** Gelöschte Zuschläge und Arten im Entwurf; die nächste Speicherung entfernt sie */
    hinweise: istEntwurf ? bereinigung(daten, leistungen).hinweise : [],
    /** Aktuelle Höhen je Ebene (Live-Rechnung im Browser) */
    hoehen,
    favoriten,
    bausteine: bausteine(leistungen, favoriten),
  };
}

export type AngebotStand = NonNullable<Awaited<ReturnType<typeof angebotStand>>>;
