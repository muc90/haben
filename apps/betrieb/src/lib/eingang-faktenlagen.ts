// Nur für Tests (wird von keinem Code der App importiert, landet also nicht im Bündel): alle Faktenlagen des Eingangs, an denen
// eingang-stand.test.ts den nächsten Schritt prüft und vorgang-weg.test.ts den Schritt „jetzt“ des Wegs. Eine neue Regel im Eingang
// gehört hier als neue Zeile hinein; beide Tests laufen dann über sie.
// Wiedervorlage: Im Eingang geht eine fällige Wiedervorlage vor (Schritt „Anfrage öffnen“); der Weg übergeht sie und zeigt den
// Schritt, bei dem die Anfrage wirklich steht. Darum nennen diese Zeilen für `weg` den Schritt der Fakten ohne Wiedervorlage.
import type { EingangFakten } from "./eingang-stand.ts";
import type { WegSchluessel } from "./vorgang-weg.ts";

export const tag = (t: string) => new Date(`${t}T10:00:00Z`);

export const fakten = (teil: Partial<EingangFakten> = {}): EingangFakten => ({
  status: "offen",
  gelesen: true,
  erstelltAm: tag("2026-12-01"),
  link: { stand: "kein", gueltigBis: null },
  fotos: { alle: 0, inhaber: 0, zuletzt: null },
  angebot: null,
  auftrag: null,
  besichtigung: null,
  telefon: null,
  email: "maria@example.org",
  doppeltVon: null,
  wiedervorlage: null,
  ...teil,
});

export const auftrag = (teil: Partial<NonNullable<EingangFakten["auftrag"]>> = {}) => ({
  status: "offen" as const,
  dauerMinuten: 180,
  sofortBeginnen: true,
  fruehestens: null,
  erstelltAm: tag("2026-12-09"),
  ...teil,
});

export const entwurf = { status: "entwurf" as const, geaendertAm: tag("2026-12-06"), festgeschriebenAm: null, bruttoCent: null };
export const festgeschrieben = { status: "festgeschrieben" as const, geaendertAm: tag("2026-12-03"), festgeschriebenAm: tag("2026-12-04"), bruttoCent: 32100 };

/** „anrufen“, „zusammenfuehren“, „seite:<ziel>“ oder null: wohin der Eingang den Inhaber führt */
export type SchrittKennung = "anrufen" | "zusammenfuehren" | `seite:${string}` | null;

export type Faktenlage = {
  name: string;
  fakten: EingangFakten;
  /** Nächster Schritt, den `eingangStand` für diese Lage nennt */
  schritt: SchrittKennung;
  /** Schritt „jetzt“ im Weg; null: keiner */
  weg: WegSchluessel | null;
  /** Beschriftung des Schritts, wo sie von den Fakten abhängt (Foto-Link mit oder ohne E-Mail-Adresse) */
  text?: string;
};

export const FAKTENLAGEN: Faktenlage[] = [
  { name: "abgesagt", fakten: fakten({ status: "abgesagt" }), schritt: null, weg: null },
  { name: "erledigt", fakten: fakten({ status: "erledigt" }), schritt: null, weg: null },
  { name: "Auftrag eingeplant", fakten: fakten({ auftrag: auftrag({ status: "eingeplant" }), angebot: festgeschrieben }), schritt: null, weg: "einsatz" },
  { name: "Auftrag offen", fakten: fakten({ auftrag: auftrag(), angebot: festgeschrieben }), schritt: "seite:plantafel", weg: "termin" },
  { name: "Angebot festgeschrieben", fakten: fakten({ angebot: festgeschrieben }), schritt: "seite:angebot", weg: "annahme" },
  { name: "Angebotsentwurf", fakten: fakten({ angebot: entwurf }), schritt: "seite:angebot", weg: "angebot" },
  {
    name: "ungelesen und vermutlich doppelt",
    fakten: fakten({ gelesen: false, telefon: "0160 4471208", doppeltVon: { id: "a1", erstelltAm: tag("2026-11-28") } }),
    schritt: "zusammenfuehren",
    weg: "fotos",
  },
  {
    name: "ungelesen mit Telefon und Fotos",
    fakten: fakten({ gelesen: false, telefon: "0160 4471208", fotos: { alle: 3, inhaber: 0, zuletzt: tag("2026-12-02") } }),
    schritt: "anrufen",
    weg: "fotos",
  },
  { name: "ungelesen ohne Telefon und Fotos", fakten: fakten({ gelesen: false }), schritt: null, weg: "fotos" },
  {
    name: "Besichtigung mit Termin",
    fakten: fakten({ status: "besichtigung", besichtigung: { datum: "2026-12-14", block: "vormittag" } }),
    schritt: null,
    weg: "angebot",
  },
  { name: "Besichtigung ohne Termin", fakten: fakten({ status: "besichtigung" }), schritt: "seite:besichtigung", weg: "fotos" },
  {
    name: "Fotos da (Link erledigt)",
    fakten: fakten({ link: { stand: "erledigt", gueltigBis: null }, fotos: { alle: 4, inhaber: 0, zuletzt: null } }),
    schritt: "seite:angebot",
    weg: "angebot",
  },
  { name: "Fotos da (Inhaber)", fakten: fakten({ fotos: { alle: 4, inhaber: 1, zuletzt: null } }), schritt: "seite:angebot", weg: "angebot" },
  { name: "Link offen", fakten: fakten({ link: { stand: "offen", gueltigBis: tag("2026-12-20") } }), schritt: null, weg: "fotos" },
  {
    name: "Link abgelaufen",
    fakten: fakten({ link: { stand: "abgelaufen", gueltigBis: tag("2026-12-05") } }),
    schritt: "seite:foto-link",
    weg: "fotos",
    text: "Link neu senden",
  },
  {
    name: "Link abgelaufen, ohne E-Mail-Adresse",
    fakten: fakten({ link: { stand: "abgelaufen", gueltigBis: tag("2026-12-05") }, email: null }),
    schritt: "seite:foto-link",
    weg: "fotos",
    text: "Link neu erstellen",
  },
  { name: "ohne Link", fakten: fakten(), schritt: "seite:foto-link", weg: "fotos", text: "Foto-Link senden" },
  { name: "ohne Link, ohne E-Mail-Adresse", fakten: fakten({ email: null }), schritt: "seite:foto-link", weg: "fotos", text: "Foto-Link erstellen" },
  { name: "Link gesperrt", fakten: fakten({ link: { stand: "gesperrt", gueltigBis: null } }), schritt: "seite:foto-link", weg: "fotos" },
  // Heute ist in beiden Tests der 10.12.2026
  { name: "Wiedervorlage heute, ohne Link", fakten: fakten({ wiedervorlage: "2026-12-10" }), schritt: "seite:anfrage", weg: "fotos" },
  {
    name: "Wiedervorlage fällig beim Angebotsentwurf",
    fakten: fakten({ angebot: entwurf, wiedervorlage: "2026-12-08" }),
    schritt: "seite:anfrage",
    weg: "angebot",
  },
  {
    name: "Wiedervorlage fällig beim festgeschriebenen Angebot",
    fakten: fakten({ angebot: festgeschrieben, wiedervorlage: "2026-12-10" }),
    schritt: "seite:anfrage",
    weg: "annahme",
  },
  {
    name: "Wiedervorlage morgen, Link offen",
    fakten: fakten({ link: { stand: "offen", gueltigBis: tag("2026-12-20") }, wiedervorlage: "2026-12-11" }),
    schritt: null,
    weg: "fotos",
  },
  { name: "abgesagt mit fälliger Wiedervorlage", fakten: fakten({ status: "abgesagt", wiedervorlage: "2026-12-09" }), schritt: null, weg: null },
];
