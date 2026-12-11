// Regeln für die Annahme eines Angebots im Netz: Fristen, Terminwahl, Prüfung der Eingabe. Ohne Datenbank, ohne Oberfläche.
// Datum immer als „2027-01-31“; Rechnen mit Kalendertagen über `plusTage` (UTC auf reinen Daten, Zeitumstellung stört nicht).
import { deutscherTag } from "./datum.ts";
import { plusTage, wochentag } from "./plan/datum.ts";
import { feiertagAm } from "./plan/feiertage.ts";

export type Kundenart = "privat" | "firma";
export type Termin = { datum: string; block: "vormittag" | "nachmittag" };
/** `ustBp`: Steuersatz der Zeile in Basispunkten (1900 = 19 %); fehlt in Schnappschüssen, die vor der Annahmeseite entstanden */
export type VersandZeile = {
  nr: number;
  text: string;
  detail: string | null;
  bruttoCent: number;
  optional: boolean;
  arbeitskosten: boolean;
  ustBp?: number;
};
/** Beginn der Blöcke in Minuten nach Mitternacht und ihre Länge, aus den Einstellungen der Plantafel beim Versand */
export type BlockZeiten = { vormittagAb: number; nachmittagAb: number; blockMinuten: number };
/** Die Aufstellung der Mengen (Anlage) je Leistung, fertig formatiert wie im PDF */
export type AnlageLeistung = {
  titel: string;
  gesamt: string;
  bereiche: { name: string; ebene: string | null; notiz: string | null; positionen: { text: string; menge: string; mass: string | null }[] }[];
};
/** `zeiten` und `anlage` fehlen in Schnappschüssen, die vor der Annahmeseite entstanden; die Seite kommt dann ohne sie aus */
export type VersandInhalt = {
  nummer: string;
  name: string;
  anrede: string;
  einsatzort: string;
  zeilen: VersandZeile[];
  summeCent: number;
  dauerMinuten: number;
  rechtstexte: { agb: string; widerruf: string; datenschutz: string; geprueft: boolean };
  zeiten?: BlockZeiten;
  anlage?: AnlageLeistung[];
};

export const WIDERRUF_TAGE = 14;

/**
 * Wortlaut des Verlangens, vor Ablauf der Widerrufsfrist zu beginnen, wie im abgenommenen Entwurf (tectovia/docs/entwuerfe). Die
 * Annahmeseite zeigt ihn am Haken, der Nachweis der Annahme zitiert ihn.
 */
export const SOFORT_TEXT =
  "Ich verlange ausdrücklich, dass die Arbeiten vor Ablauf der Widerrufsfrist beginnen. Mir ist bekannt, dass ich mein Widerrufsrecht verliere, sobald die Leistung vollständig erbracht ist.";

/**
 * Der Knopf auf der Seite „Ihr Auftrag“, mit dem ein Privatkunde den früheren Beginn verlangt. Bestätigung einer Zusage von Hand und
 * Dialog nennen ihn schon; die Seite bekommt ihn mit Task 7 und muss genau diesen Text tragen.
 */
export const FRUEHER_BEGINNEN_KNOPF = "Bitte schon vor Ablauf der 14 Tage beginnen";

/** Werktag im Sinne von § 193 BGB: kein Samstag, Sonntag oder Feiertag (die Feiertage der Plantafel, lib/plan/feiertage.ts) */
const werktag = (datum: string, istFeiertag: (d: string) => boolean): boolean => wochentag(datum) < 5 && !istFeiertag(datum);

/**
 * Letzter Tag der Widerrufsfrist: Tag der Annahme (in Deutschland) plus 14 Kalendertage; fällt er auf einen Samstag, Sonntag oder
 * Feiertag, endet die Frist am nächsten Werktag (§ 193 BGB). `angenommenAm` als Zeitpunkt (ISO) oder Tag.
 */
export function widerrufBis(angenommenAm: string, istFeiertag: (d: string) => boolean = (d) => feiertagAm(d) !== undefined): string {
  const tag = /^\d{4}-\d{2}-\d{2}$/.test(angenommenAm) ? angenommenAm : deutscherTag(new Date(angenommenAm));
  let bis = plusTage(tag, WIDERRUF_TAGE);
  while (!werktag(bis, istFeiertag)) bis = plusTage(bis, 1);
  return bis;
}

/** Erster Tag, an dem ohne „Sofort beginnen“ gearbeitet werden darf: der Tag nach dem letzten Tag der Widerrufsfrist ab `ab` */
export const fruehesterTermin = (ab: string): string => plusTage(widerrufBis(ab), 1);

/** Summe des Angebots plus die gewählten optionalen Zeilen (ganze Cent) */
export function summeMitOptionen(inhalt: Pick<VersandInhalt, "zeilen" | "summeCent">, optionen: number[]): number {
  const gewaehlt = inhalt.zeilen.filter((z) => z.optional && optionen.includes(z.nr));
  return gewaehlt.reduce((summe, z) => summe + z.bruttoCent, inhalt.summeCent);
}

export type GewaehlteOption = { nr: number; text: string; bruttoCent: number };

/** Die optionalen Zeilen, die der Kunde dazu gewählt hat, mit Text und Betrag aus dem Schnappschuss */
export const gewaehlteOptionen = (inhalt: Pick<VersandInhalt, "zeilen">, optionen: number[]): GewaehlteOption[] =>
  inhalt.zeilen.filter((z) => z.optional && optionen.includes(z.nr)).map((z) => ({ nr: z.nr, text: z.text, bruttoCent: z.bruttoCent }));

export const knopfText = (art: Kundenart): "Zahlungspflichtig beauftragen" | "Verbindlich annehmen" =>
  art === "privat" ? "Zahlungspflichtig beauftragen" : "Verbindlich annehmen";

export type VersandStand = "offen" | "abgelaufen" | "angenommen" | "storniert" | "ersetzt";

/** Beendet geht vor angenommen, angenommen vor abgelaufen; am Tag `gueltigBis` selbst ist es noch offen */
export function versandStand(v: { gueltigBis: string; beendet: "storniert" | "ersetzt" | null; angenommen: boolean }, heute: string): VersandStand {
  if (v.beendet) return v.beendet;
  if (v.angenommen) return "angenommen";
  return v.gueltigBis < heute ? "abgelaufen" : "offen";
}

const gleich = (a: Termin, b: Termin) => a.datum === b.datum && a.block === b.block;

/** Termine, die der Kunde jetzt wählen darf: nicht gebucht, nicht vorbei, bei Privatkunden ohne „sofort“ erst ab fruehesterTermin(heute) */
export function waehlbareTermine(vorschlaege: Termin[], gebucht: Termin[], k: { art: Kundenart; sofort: boolean | null; heute: string }): Termin[] {
  const frueh = k.art === "privat" && !k.sofort ? fruehesterTermin(k.heute) : k.heute;
  return vorschlaege.filter((t) => t.datum >= frueh && !gebucht.some((g) => gleich(g, t)));
}

export type AnnahmeEingabe = { name: string; unterschrift: string | null; sofortBeginnen: boolean | null; optionen: number[]; termin: Termin | null };

export const NAME_FEHLT = "Bitte geben Sie Ihren vollen Namen an.";

/** Prüft eine Annahme gegen den Versand; `null` = in Ordnung, sonst die deutsche Meldung für den Kunden */
export function annahmeFehler(e: AnnahmeEingabe, v: { inhalt: VersandInhalt; art: Kundenart; termineSpaeter: boolean; waehlbar: Termin[] }): string | null {
  if (!e.name.trim()) return NAME_FEHLT;
  if (!e.unterschrift) return "Bitte unterschreiben Sie im Feld.";
  const optionalNr = new Set(v.inhalt.zeilen.filter((z) => z.optional).map((z) => z.nr));
  if (e.optionen.some((nr) => !optionalNr.has(nr))) return "Diese Auswahl gibt es im Angebot nicht.";
  if (e.termin) return v.waehlbar.some((t) => gleich(t, e.termin as Termin)) ? null : "Dieser Termin ist nicht mehr frei.";
  return !v.termineSpaeter && v.waehlbar.length > 0 ? "Bitte wählen Sie einen Termin." : null;
}

/** Meldungen des Kunden auf der Seite „Ihr Auftrag“ */
export type MeldungArt = "termin_passt_nicht" | "neue_termine" | "widerruf" | "sofort_beginnen";
/** `name` bei Widerruf und früherem Beginn, `text` bei „passt nicht“, `bestaetigt`: der Haken beim früheren Beginn */
export type MeldungEingabe = { art: MeldungArt; name?: string; text?: string; bestaetigt?: boolean };

/**
 * Was die Seite „Ihr Auftrag“ über den Stand weiß, nur aus Zeilen, die die Rolle betrieb_kunde lesen darf; Zeitpunkte als ISO.
 * `gewaehlt`: aus neuen Vorschlägen gewählt, noch nicht eingetragen (Buchung); `neueTermine`: neue Vorschläge zur Wahl;
 * `widerrufBis`: letzter Tag der Frist (null bei Firmenkunden); die übrigen: Eingang der Meldung (Widerruf und früher Beginnen
 * überhaupt, die beiden anderen nur, solange der Inhaber sie nicht erledigt hat).
 */
export type AuftragKunde = {
  gewaehlt: Termin | null;
  neueTermine: Termin[];
  widerrufBis: string | null;
  /** Eingang des letzten Widerrufs, auch wenn der Inhaber ihn erledigt hat (die Seite nennt ihn weiter) */
  widerruf: string | null;
  /** Ein Widerruf liegt beim Inhaber: Bis er ihn storniert oder erledigt, geht auf der Seite sonst nichts */
  widerrufOffen: boolean;
  frueherVerlangt: string | null;
  terminPasstNicht: string | null;
  keinerPasst: string | null;
  /** Der geltende Termin aus dem Versand (Spiegel der Plantafel); null: die Annahme ist noch nicht verarbeitet */
  terminStand: "geplant" | "offen" | null;
  geplant: Termin | null;
};

/** Der Stand gleich nach der eigenen Annahme, ohne neue Abfrage */
export const auftragNeu = (art: Kundenart, angenommenAm: string): AuftragKunde => ({
  gewaehlt: null,
  neueTermine: [],
  widerrufBis: art === "privat" ? widerrufBis(angenommenAm) : null,
  widerruf: null,
  widerrufOffen: false,
  frueherVerlangt: null,
  terminPasstNicht: null,
  keinerPasst: null,
  terminStand: null,
  geplant: null,
});

const EINGANG: Record<MeldungArt, keyof AuftragKunde> = {
  termin_passt_nicht: "terminPasstNicht",
  neue_termine: "keinerPasst",
  widerruf: "widerruf",
  sofort_beginnen: "frueherVerlangt",
};

/** Der Stand nach einer eigenen Meldung, wenn er sich nicht neu holen lässt: ihr Eingang jetzt (ISO) */
export const nachMeldung = (a: AuftragKunde, art: MeldungArt, jetzt: string): AuftragKunde => ({
  ...a,
  [EINGANG[art]]: jetzt,
  ...(art === "widerruf" ? { neueTermine: [], widerrufOffen: true } : {}),
});

/** Früher beginnen geht nur für Privatkunden ohne „Sofort beginnen“, innerhalb der Frist, solange nichts widerrufen oder verlangt ist */
export const frueherMoeglich = (s: { art: Kundenart; sofortBeginnen: boolean | null; auftrag: AuftragKunde; heute: string }): boolean =>
  s.art === "privat" &&
  s.sofortBeginnen === false &&
  !s.auftrag.frueherVerlangt &&
  !s.auftrag.widerrufOffen &&
  s.auftrag.widerrufBis !== null &&
  s.heute <= s.auftrag.widerrufBis;

/** Der Schnappschuss, wie der Kundenteil ihn zeigt: ohne die Dauer der Arbeit */
export type KundenInhalt = Omit<VersandInhalt, "dauerMinuten">;
/** Eine Annahme, wie der Kunde sie sieht: nie Unterschrift oder IP. `weg` fehlt bei der eigenen Annahme eben auf der Seite (online) */
export type AnnahmeKunde = {
  name: string;
  angenommenAm: string;
  weg?: "online" | "telefon" | "email" | "persoenlich";
  sofortBeginnen: boolean | null;
  termin: Termin | null;
  optionen: number[];
};
/** Stand der Annahmeseite; `heute` und `fruehester` rechnet der Server (Europe/Berlin), `anlage`: Es gibt die Aufstellung als PDF */
export type AngebotStandKunde = {
  stand: VersandStand;
  art: Kundenart;
  inhalt: KundenInhalt;
  gueltigBis: string;
  termineSpaeter: boolean;
  termine: Termin[];
  annahme: AnnahmeKunde | null;
  /** Nur nach der Annahme */
  auftrag: AuftragKunde | null;
  heute: string;
  fruehester: string;
  anlage: boolean;
  /** Der Nachweis der Annahme liegt als PDF bereit (nach Schritt 1 des Laufs) */
  nachweis: boolean;
};
/** Was die Seite bekommt: dazu die Telefonnummer des Betriebs für „Rufen Sie mich an“ (null, wenn keine eingestellt ist) */
export type AngebotSeitenStand = AngebotStandKunde & { telefon: string | null };

/** Der Einsatzort für die Kundenseite und Mails: leer bei „wie Anschrift“ */
export const einsatzOrt = (inhalt: Pick<VersandInhalt, "einsatzort">): string | null =>
  inhalt.einsatzort && inhalt.einsatzort !== "wie Anschrift" ? inhalt.einsatzort : null;
