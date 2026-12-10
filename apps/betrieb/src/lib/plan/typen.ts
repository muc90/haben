// Planungskern der Plantafel: reine Typen, keine Server-Importe (läuft im Browser und auf dem Server).
// Zeiten: Minuten ab Mitternacht in Europe/Berlin (Wanduhr, Spec §11.8), Dauern ganze Minuten.
// Entfernungen in Metern, Fahrzeiten in Sekunden.

export type Block = "vormittag" | "nachmittag";
export const BLOECKE: readonly Block[] = ["vormittag", "nachmittag"];

/** Einstellungen „Planung“ (Tabelle `innen.planung`) */
export type Planung = {
  vormittagAb: number;
  nachmittagAb: number;
  blockMinuten: number;
  /** Abbau je Einsatz; wird nur an Einsätze angehängt (nicht an Besichtigung, Blockiert, Mittagspause) */
  abbauMinuten: number;
  pufferMinuten: number;
  zeitGiltFuer: "ankunft" | "abfahrt";
  mittag: { an: boolean; ab: number; minuten: number };
};

export type Ort = { schluessel: string; lat: number; lon: number } | null;

/**
 * Eintrag eines Tages.
 * - einsatz/besichtigung: gehören zu `block` und folgen `reihenfolge`; die Uhrzeit rechnet der Kern.
 *   `startMinuten` wird für sie nicht beachtet.
 * - blockiert/mittagspause: feste `startMinuten`; blockiert mit `ganzerTag` oder ohne Start belegt den ganzen Tag.
 * - `dauerMinuten` beim Einsatz OHNE Abbau (wie `auftrag.dauer_minuten`); der Kern addiert `abbauMinuten`.
 *   Bei Besichtigung, Blockiert und Mittagspause ist `dauerMinuten` die ganze Dauer.
 * - einsatz mit `ganzerTag`: beginnt im Vormittag (in dessen Reihenfolge) und läuft um feste Einträge
 *   (Mittagspause, Blockiert) herum weiter; belegt für Kunden beide Blöcke.
 */
export type Eintrag = {
  id: string;
  art: "einsatz" | "besichtigung" | "blockiert" | "mittagspause";
  block: Block | null;
  reihenfolge: number;
  startMinuten: number | null;
  dauerMinuten: number;
  ganzerTag: boolean;
  ort: Ort;
  titel?: string;
};

export type Fahrt = { meter: number; sekunden: number; geschaetzt: boolean };
export type FahrtZwischen = (von: Ort, nach: Ort) => Fahrt;

/**
 * Ein Stück der Zeitachse. Ein Einsatz über den ganzen Tag ergibt mehrere Segmente mit derselben `eintragId`.
 * `ueberBlockende`: Minuten, die der Eintrag über das Ende seines Blocks läuft (Warnrahmen „über …“).
 * `vonOrt` (nur bei „frei“): von wo man in diese Lücke fahren würde (letzter Ort davor, sonst Startort).
 */
export type Segment = {
  /** „puffer“: die Reserve am Blockende (Einstellungen › Planung), soweit sie frei ist; nur zur Anzeige */
  art: Eintrag["art"] | "fahrt" | "frei" | "puffer";
  eintragId?: string;
  start: number;
  ende: number;
  block: Block | null;
  ueberBlockende?: number;
  fahrt?: Fahrt & { vonId: string | "start"; nachId: string };
  vonOrt?: Ort;
};

export type BlockWahl = "auto" | "voll" | "offen";

export type TagStatus = { faelltAus: boolean; vormittag: BlockWahl; nachmittag: BlockWahl; mittagGeloescht: boolean };

export const TAGSTATUS_LEER: TagStatus = { faelltAus: false, vormittag: "auto", nachmittag: "auto", mittagGeloescht: false };

export type Sperre = null | "feiertag" | "abwesenheit" | "ausfall";

/**
 * Ergebnis eines Tages. `frei` = Blocklänge − Σ Dauer − Σ gezählte Fahrten − Puffer − Mittagspause/Blockiert im Block
 * (negativ = überbucht). `vonHand` ist die Wahl aus `TagStatus` (für `freieBloecke`: Samstag und Sonntag nur „offen“).
 */
export type TagErgebnis = {
  datum: string;
  gesperrt: Sperre;
  segmente: Segment[];
  frei: Record<Block, number>;
  status: Record<Block, "frei" | "voll" | "ueberbucht">;
  vonHand: Record<Block, BlockWahl>;
  feiertagName?: string;
};

/** Id der Mittagspause ab Werk (wenn für den Tag kein eigener Mittagspausen-Eintrag gespeichert ist) */
export const MITTAG_AB_WERK = "mittag";

/** Freie Zeit erscheint erst ab dieser Länge als Kästchen (Spec §4) */
export const FREI_AB_MINUTEN = 15;
