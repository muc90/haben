// Regeln des Eingangs ab dem festgeschriebenen Angebot: Storno, was der Kunde gemeldet hat (Widerruf, Terminwünsche), eine Bestätigung,
// die den Inhaber braucht, der Versand des Angebots und der Auftrag. `eingangStand` (eingang-stand.ts) setzt die Rangfolge zusammen.
import { STORNO_GRUND_TEXT } from "./auftrag-stand.ts";
import { formatTagMonat } from "./datum.ts";
import type { AnnahmeWeg, EingangFakten, KundenMeldung, StandKennung, StatusAnzeige } from "./eingang-stand.ts";
import { berlinMitternacht, dauerKurz, punkt, seite, type Teil, terminText } from "./eingang-text.ts";
import { centKurz } from "./geld.ts";
import { heute, plusTage } from "./plan/datum.ts";

/**
 * So lange nach der Annahme gilt ein fehlender Auftrag als „der Lauf ist gleich dran“: Er läuft jede Minute, dazu die Dauer eines
 * Laufs. Danach braucht die Annahme den Inhaber („Bestätigung offen“).
 */
export const WARTET_AUF_LAUF_MS = 2 * 60_000;
/** Ein verschicktes Angebot, das in höchstens so vielen Tagen abläuft, heißt „Läuft ab“ */
const LAEUFT_AB_TAGE = 3;
const KEIN_STATUS: StatusAnzeige = { wort: "", ton: "neutral" };

/** Wie die Zusage kam, kurz für Auskunft und Weg */
export const WEG_KURZ: Record<AnnahmeWeg, string> = { online: "online", telefon: "Telefon", email: "E-Mail", persoenlich: "persönlich" };

/** Ein stornierter Auftrag steht im Archiv; lehnt Haben die Absage ab, muss der Inhaber es dort richtigstellen */
export function stornoStand(f: EingangFakten): Teil | null {
  if (f.auftrag?.status !== "storniert") return null;
  const s = f.auftrag.storno;
  const haben = s?.haben === "offen" ? "Haben noch nicht informiert" : s?.haben === "lehnt_ab" ? "Haben lehnt ab" : null;
  const detail = punkt(s?.grund && STORNO_GRUND_TEXT[s.grund], s && `am ${formatTagMonat(s.am)}`, haben);
  const status: StatusAnzeige = { wort: "Storniert", ton: "danger" };
  if (s?.haben === "lehnt_ab") return { kennung: "storniert_haben", gruppe: "zutun", status, detail, schritt: seite("Auftrag öffnen", "termine") };
  return { kennung: "storniert", gruppe: "archiv", status, detail, schritt: null };
}

const meldung = (f: EingangFakten, art: KundenMeldung) => f.meldungen.find((m) => m.art === art) ?? null;

/** Der Kunde braucht einen anderen Termin: gemeldet, ausgefallen, oder sein gewählter war belegt (und noch keine neuen Vorschläge) */
function terminWunsch(f: EingangFakten): { kennung: StandKennung; wort: string; detail: string } | null {
  const passt = meldung(f, "termin_passt_nicht");
  if (passt) return { kennung: "termin_passt_nicht", wort: "Termin passt nicht", detail: `am ${formatTagMonat(passt.am)}` };
  const neu = meldung(f, "neue_termine");
  if (neu) return { kennung: "neue_termine", wort: "Neue Termine", detail: `gewünscht am ${formatTagMonat(neu.am)}` };
  const t = f.auftrag;
  if (t?.status !== "offen" || (f.versand?.termineOffen ?? 0) > 0) return null;
  if (t.ausgefallenAm) return { kennung: "termin_ausgefallen", wort: "Termin ausgefallen", detail: `${formatTagMonat(t.ausgefallenAm)} fiel aus` };
  const belegt = f.versand?.annahme?.belegt;
  return belegt ? { kennung: "termin_belegt", wort: "Termin belegt", detail: `${terminText(belegt)} war belegt` } : null;
}

/** Die Annahme braucht den Inhaber: Der Auftrag ist nicht angelegt, oder die Bestätigung kommt ohne ihn nicht an */
function bestaetigungOffen(f: EingangFakten, jetzt: Date): string | null {
  const a = f.versand?.annahme;
  if (!a) return null;
  if (!a.verarbeitet) return jetzt.getTime() - a.am.getTime() > WARTET_AUF_LAUF_MS ? "Auftrag nicht angelegt" : null;
  return a.bestaetigung === "ohne_adresse" ? "keine E-Mail-Adresse" : a.bestaetigung === "aufgegeben" ? "Mail kam nicht an" : null;
}

/**
 * Was den Inhaber vor allem anderen braucht, auch vor einer fälligen Wiedervorlage: ein offener Widerruf, dann ein Terminwunsch des
 * Kunden, dann eine Annahme, deren Bestätigung hängt. Nur solange der Auftrag läuft (oder noch angelegt wird).
 */
export function kundeStand(f: EingangFakten, jetzt: Date): Teil | null {
  if (f.auftrag && f.auftrag.status !== "offen" && f.auftrag.status !== "eingeplant") return null;
  const widerruf = meldung(f, "widerruf");
  if (widerruf) {
    return {
      kennung: "widerruf",
      gruppe: "zutun",
      kundeWartet: true,
      status: { wort: "Widerruf", ton: "warn", stufe: "urgent" },
      detail: `am ${formatTagMonat(widerruf.am)}`,
      // Auf der Seite ist der Auftrag schon offen: dort heißt der Schritt nach dem, was zu tun ist
      schritt: { ...seite("Auftrag öffnen", "termine"), textSeite: "Widerruf bearbeiten" },
    };
  }
  const termin = terminWunsch(f);
  if (termin) {
    return {
      kennung: termin.kennung,
      gruppe: "zutun",
      kundeWartet: true,
      status: { wort: termin.wort, ton: "warn", stufe: "notice" },
      detail: termin.detail,
      schritt: seite("Vorschläge schicken", "termine"),
    };
  }
  const offen = bestaetigungOffen(f, jetzt);
  if (!offen) return null;
  // Ohne Auftrag gibt es noch nichts zu bestätigen: Der Inhaber sieht auf „Angebot in Haben“ nach, warum, und versucht es dort erneut
  const schritt = f.versand?.annahme?.verarbeitet === false ? "Annahme prüfen" : "Bestätigung zustellen";
  return {
    kennung: "bestaetigung_offen",
    gruppe: "zutun",
    status: { wort: "Bestätigung offen", ton: "warn", stufe: "notice" },
    detail: offen,
    schritt: seite(schritt, "versand"),
  };
}

/** Das festgeschriebene Angebot, solange es niemand angenommen hat: nicht verschickt, abgelaufen, Mail gescheitert, läuft ab, verschickt */
export function angebotStand(f: EingangFakten, jetzt: Date): Teil | null {
  const g = f.angebot;
  if (g?.status !== "festgeschrieben") return null;
  const v = f.versand;
  const brutto = g.bruttoCent != null && centKurz(g.bruttoCent);
  if (!v) {
    const am = `am ${formatTagMonat(g.festgeschriebenAm ?? g.geaendertAm)}`;
    return {
      kennung: "festgeschrieben",
      gruppe: "zutun",
      status: { wort: "Festgeschrieben", ton: "ok" },
      detail: punkt(am, brutto),
      schritt: seite("Angebot senden", "versand"),
    };
  }
  if (v.annahme) return null;
  const tag = heute(jetzt);
  const bis = `gültig bis ${formatTagMonat(v.gueltigBis)}`;
  // Abgelaufen erst am Tag nach dem letzten gültigen
  if (tag > v.gueltigBis) {
    return {
      kennung: "abgelaufen",
      gruppe: "zutun",
      status: { wort: "Abgelaufen", ton: "warn", stufe: "notice" },
      detail: punkt(bis, brutto),
      schritt: seite("Nachfassen", "versand"),
    };
  }
  const verschickt = `am ${formatTagMonat(v.verschicktAm)}`;
  if (v.gescheitert)
    return {
      kennung: "versand_gescheitert",
      gruppe: "zutun",
      status: { wort: "Versand gescheitert", ton: "danger" },
      detail: verschickt,
      schritt: seite("Erneut senden", "versand"),
    };
  if (plusTage(tag, LAEUFT_AB_TAGE) >= v.gueltigBis) {
    return {
      kennung: "laeuft_ab",
      gruppe: "wartet",
      status: { wort: "Läuft ab", ton: "warn", stufe: "notice" },
      detail: `am ${formatTagMonat(v.gueltigBis)}`,
      schritt: null,
    };
  }
  return { kennung: "verschickt", gruppe: "wartet", status: { wort: "Angebot verschickt", ton: "info" }, detail: punkt(verschickt, bis), schritt: null };
}

/** Angenommen und noch ohne Auftrag (der Lauf legt ihn gleich an), offen zum Einplanen, neue Vorschläge beim Kunden, eingeplant */
export function auftragStand(f: EingangFakten, jetzt: Date): Teil | null {
  const t = f.auftrag;
  const v = f.versand;
  if (!t) {
    const a = v?.annahme;
    return a
      ? {
          kennung: "angenommen_lauf",
          gruppe: "wartet",
          status: { wort: "Angenommen", ton: "ok" },
          detail: punkt(`am ${formatTagMonat(a.am)}`, WEG_KURZ[a.weg]),
          schritt: null,
        }
      : null;
  }
  if (t.status === "eingeplant") {
    return {
      kennung: "eingeplant",
      gruppe: "aus",
      status: { wort: "Eingeplant", ton: "ok" },
      detail: t.termin ? terminText(t.termin) : "auf der Plantafel",
      schritt: null,
    };
  }
  if (t.status !== "offen") return { kennung: "auftrag_erledigt", gruppe: "aus", status: KEIN_STATUS, detail: "", schritt: null };
  const zurWahl = v?.termineOffen ?? 0;
  if (zurWahl > 0) {
    const termine = `${zurWahl} ${zurWahl === 1 ? "Termin" : "Termine"} zur Wahl`;
    return { kennung: "vorschlaege_verschickt", gruppe: "wartet", status: { wort: "Vorschläge verschickt", ton: "info" }, detail: termine, schritt: null };
  }
  const beginn = t.sofortBeginnen ? jetzt : t.fruehestens ? berlinMitternacht(t.fruehestens) : t.erstelltAm;
  const ab = t.sofortBeginnen ? "ab sofort" : t.fruehestens ? `ab ${formatTagMonat(beginn)}` : null;
  return {
    kennung: "angenommen",
    gruppe: "angenommen",
    status: { wort: "Angenommen", ton: "ok" },
    detail: punkt(`am ${formatTagMonat(t.erstelltAm)}`, dauerKurz(t.dauerMinuten), ab),
    schritt: seite("Einplanen", "plantafel"),
    beginn,
  };
}
