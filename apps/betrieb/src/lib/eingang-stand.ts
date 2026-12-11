// Stand einer Anfrage im Eingang: aus den Fakten einer Anfrage leitet diese reine Funktion Gruppe, Status,
// Auskunft und nächsten Schritt ab. Der Server sammelt die Fakten, die Liste zeigt nur an.
import { formatTagMonat } from "./datum.ts";
import { centKurz } from "./geld.ts";
import { heute, wochentag } from "./plan/datum.ts";

export type LinkStand = "kein" | "offen" | "erledigt" | "abgelaufen" | "gesperrt";

export type EingangFakten = {
  status: "offen" | "besichtigung" | "abgesagt" | "erledigt";
  gelesen: boolean;
  erstelltAm: Date;
  link: { stand: LinkStand; gueltigBis: Date | null };
  fotos: { alle: number; inhaber: number; zuletzt: Date | null };
  angebot: null | { status: "entwurf" | "festgeschrieben"; geaendertAm: Date; festgeschriebenAm: Date | null; bruttoCent: number | null };
  auftrag: null | {
    status: "offen" | "eingeplant" | "erledigt" | "storniert";
    dauerMinuten: number;
    sofortBeginnen: boolean | null;
    fruehestens: string | null;
    erstelltAm: Date;
  };
  besichtigung: null | { datum: string; block: "vormittag" | "nachmittag" };
  telefon: string | null;
  /** E-Mail-Adresse des Kunden: Ohne sie entsteht ein Foto-Link nur zum Kopieren */
  email: string | null;
  doppeltVon: null | { id: string; erstelltAm: Date };
  /** Tag der Wiedervorlage („2026-12-20“), null ohne */
  wiedervorlage: string | null;
};

export type EingangGruppe = "zutun" | "wartet" | "angenommen" | "archiv" | "aus";
/** `danger`: aufgehoben (Storniert) oder ein Widerruf, der den Inhaber braucht (DESIGN.md › Status) */
export type StatusAnzeige = { wort: string; ton: "neutral" | "ok" | "info" | "warn" | "danger"; stufe?: "notice" | "urgent"; entwurf?: boolean };
export type NaechsterSchritt =
  | { art: "anrufen"; text: "Anrufen"; telefon: string }
  | { art: "zusammenfuehren"; text: "Zusammenführen …"; zielId: string }
  | { art: "seite"; text: string; ziel: "anfrage" | "foto-link" | "angebot" | "besichtigung" | "plantafel" };
export type EingangStand = {
  gruppe: EingangGruppe;
  kundeWartet: boolean;
  status: StatusAnzeige;
  detail: string;
  schritt: NaechsterSchritt | null;
  zuletzt: Date;
  beginn: Date | null;
};

const WOCHENTAGE = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const BLOCK = { vormittag: "Vormittag", nachmittag: "Nachmittag" } as const;
const KEIN_STATUS: StatusAnzeige = { wort: "", ton: "neutral" };

const fotosText = (n: number) => `${n} ${n === 1 ? "Foto" : "Fotos"}`;
const punkt = (...teile: (string | null | undefined | false)[]) => teile.filter(Boolean).join(" · ");

/** „3 Std.“, „2 Std. 30“, „45 Min.“ wie die Auskunft im Entwurf */
function dauerKurz(minuten: number): string {
  const h = Math.floor(minuten / 60);
  const r = minuten % 60;
  if (!h) return `${r} Min.`;
  return r ? `${h} Std. ${r}` : `${h} Std.`;
}

/** Mitternacht eines Kalendertags „2026-12-14“ in Europe/Berlin */
function berlinMitternacht(tag: string): Date {
  const [j, m, t] = tag.split("-").map(Number) as [number, number, number];
  const utc = Date.UTC(j, m - 1, t);
  const stunde = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Berlin" }).format(utc));
  // Um Mitternacht UTC ist es in Berlin 1 oder 2 Uhr; um diese Stunden zurückgehen
  return new Date(utc - stunde * 3_600_000);
}

function spaetestes(f: EingangFakten): Date {
  const zeiten = [f.erstelltAm, f.fotos.zuletzt, f.angebot?.geaendertAm, f.angebot?.festgeschriebenAm, f.auftrag?.erstelltAm];
  return new Date(Math.max(...zeiten.filter((z): z is Date => z != null).map((z) => z.getTime())));
}

const seite = (text: string, ziel: Extract<NaechsterSchritt, { art: "seite" }>["ziel"]): NaechsterSchritt => ({ art: "seite", text, ziel });

type Teil = Omit<EingangStand, "zuletzt" | "beginn" | "kundeWartet"> & { kundeWartet?: boolean; beginn?: Date | null };

/** Archiv, dann eine fällige Wiedervorlage, dann der Stand der Arbeit (`arbeitsStand`) */
function regel(f: EingangFakten, jetzt: Date, zuletzt: Date): Teil {
  const datum = formatTagMonat(zuletzt);

  if (f.status === "abgesagt") return { gruppe: "archiv", status: { wort: "Abgesagt", ton: "neutral" }, detail: `am ${datum}`, schritt: null };
  if (f.status === "erledigt") return { gruppe: "archiv", status: { wort: "Erledigt", ton: "ok" }, detail: `am ${datum}`, schritt: null };
  if (f.wiedervorlage && f.wiedervorlage <= heute(jetzt)) {
    return {
      gruppe: "zutun",
      status: { wort: "Wiedervorlage", ton: "warn", stufe: "notice" },
      detail: f.wiedervorlage === heute(jetzt) ? "heute fällig" : `fällig seit ${formatTagMonat(f.wiedervorlage)}`,
      schritt: seite("Anfrage öffnen", "anfrage"),
    };
  }
  const teil = arbeitsStand(f, jetzt);
  // Eine künftige Wiedervorlage ändert den Stand nicht, die Auskunft nennt sie
  if (f.wiedervorlage && teil.gruppe !== "aus") return { ...teil, detail: punkt(teil.detail, `Wiedervorlage am ${formatTagMonat(f.wiedervorlage)}`) };
  return teil;
}

/** Stand nach Auftrag, Angebot, Fotos und Besichtigung, ohne Archiv und Wiedervorlage */
function arbeitsStand(f: EingangFakten, jetzt: Date): Teil {
  const { auftrag, angebot, fotos, link } = f;

  if (auftrag && auftrag.status !== "offen") return { gruppe: "aus", status: KEIN_STATUS, detail: "", schritt: null };
  if (auftrag) {
    const beginn = auftrag.sofortBeginnen ? jetzt : auftrag.fruehestens ? berlinMitternacht(auftrag.fruehestens) : auftrag.erstelltAm;
    const ab = auftrag.sofortBeginnen ? "ab sofort" : auftrag.fruehestens ? `ab ${formatTagMonat(beginn)}` : null;
    return {
      gruppe: "angenommen",
      status: { wort: "Angenommen", ton: "ok" },
      detail: punkt(`am ${formatTagMonat(auftrag.erstelltAm)}`, dauerKurz(auftrag.dauerMinuten), ab),
      schritt: seite("Einplanen", "plantafel"),
      beginn,
    };
  }

  if (angebot?.status === "festgeschrieben") {
    const am = formatTagMonat(angebot.festgeschriebenAm ?? angebot.geaendertAm);
    return {
      gruppe: "zutun",
      status: { wort: "Festgeschrieben", ton: "ok" },
      detail: punkt(`am ${am}`, angebot.bruttoCent != null && centKurz(angebot.bruttoCent)),
      schritt: seite("Angebot öffnen", "angebot"),
    };
  }
  if (angebot) {
    return {
      gruppe: "zutun",
      status: { wort: "Angebot in Arbeit", ton: "neutral", entwurf: true },
      detail: `zuletzt ${formatTagMonat(angebot.geaendertAm)}`,
      schritt: seite("Weiterrechnen", "angebot"),
    };
  }

  if (!f.gelesen && f.doppeltVon) {
    return {
      gruppe: "zutun",
      kundeWartet: true,
      status: { wort: "Neu", ton: "info" },
      detail: `gehört wohl zu Anfrage vom ${formatTagMonat(f.doppeltVon.erstelltAm)}`,
      schritt: { art: "zusammenfuehren", text: "Zusammenführen …", zielId: f.doppeltVon.id },
    };
  }
  if (!f.gelesen) {
    return {
      gruppe: "zutun",
      kundeWartet: true,
      status: { wort: "Neu", ton: "info" },
      detail: fotos.alle > 0 ? fotosText(fotos.alle) : "",
      schritt: f.telefon ? { art: "anrufen", text: "Anrufen", telefon: f.telefon } : null,
    };
  }

  if (f.status === "besichtigung" && f.besichtigung) {
    const tag = f.besichtigung.datum;
    const zeit = `${WOCHENTAGE[wochentag(tag)]} ${tag.slice(8, 10)}.${tag.slice(5, 7)}.`;
    return { gruppe: "wartet", status: { wort: "Besichtigung", ton: "neutral" }, detail: `${zeit}, ${BLOCK[f.besichtigung.block]}`, schritt: null };
  }
  if (f.status === "besichtigung") {
    return {
      gruppe: "zutun",
      status: { wort: "Besichtigung nötig", ton: "neutral" },
      detail: "noch nicht eingeplant",
      schritt: seite("Einplanen", "besichtigung"),
    };
  }

  if (link.stand === "erledigt" || fotos.inhaber > 0) {
    return { gruppe: "zutun", status: { wort: "Fotos da", ton: "neutral" }, detail: fotosText(fotos.alle), schritt: seite("Kalkulieren", "angebot") };
  }
  if (link.stand === "offen") {
    const bis = link.gueltigBis ? `gilt bis ${formatTagMonat(link.gueltigBis)}` : null;
    return {
      gruppe: "wartet",
      status: { wort: "Foto-Link offen", ton: "neutral" },
      detail: punkt(fotos.alle > 0 && fotosText(fotos.alle), bis),
      schritt: null,
    };
  }
  // Ohne E-Mail-Adresse geht nichts raus: Der Knopf erstellt nur den Link zum Kopieren
  if (link.stand === "abgelaufen") {
    const seit = link.gueltigBis ? `seit ${formatTagMonat(link.gueltigBis)}` : null;
    return {
      gruppe: "zutun",
      status: { wort: "Link abgelaufen", ton: "warn", stufe: "notice" },
      detail: punkt(seit, fotos.alle > 0 && fotosText(fotos.alle)),
      schritt: seite(f.email ? "Link neu senden" : "Link neu erstellen", "foto-link"),
    };
  }
  return {
    gruppe: "zutun",
    status: { wort: "Ohne Fotos", ton: "neutral" },
    detail: link.stand === "gesperrt" ? "Link gesperrt" : "Foto-Link oder Besichtigung",
    schritt: seite(f.email ? "Foto-Link senden" : "Foto-Link erstellen", "foto-link"),
  };
}

/**
 * Die erste passende Regel gewinnt, in der Reihenfolge der Entwurfstabelle. Eine Wiedervorlage ist fällig, sobald in Berlin ihr
 * Tag begonnen hat; sie geht dann allem vor außer dem Archiv.
 */
export function eingangStand(f: EingangFakten, jetzt: Date): EingangStand {
  const zuletzt = spaetestes(f);
  const { kundeWartet = false, beginn = null, ...rest } = regel(f, jetzt, zuletzt);
  return { ...rest, kundeWartet, zuletzt, beginn };
}

/**
 * Stand der Arbeit ohne Wiedervorlage, für die Seite der Anfrage: Dort ist man schon, „Anfrage öffnen“ hilft nicht weiter. Hauptknopf,
 * „Als Nächstes“ und der Weg zeigen darum, wo die Arbeit steht; das Statuswort im Kopf bleibt das aus `eingangStand`.
 */
export function standOhneWiedervorlage(f: EingangFakten, jetzt: Date): EingangStand {
  return eingangStand({ ...f, wiedervorlage: null }, jetzt);
}

// Phase 6/7 ergänzen hier die Regeln, die heute keine Daten haben (Reihenfolge nach „Angebot festgeschrieben“):
// - „Termin passt nicht“ (zutun, kundeWartet, warn notice)
// - „Angebot verschickt“ (wartet)
// - „Läuft bald ab“ (Frist ≤ 7 Tage: zutun, warn urgent, „Nachfassen“)
// - „Angebot abgelaufen“ (zutun, warn notice)
// - „Mangel gemeldet“ (zutun, kundeWartet, warn urgent)
