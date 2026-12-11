// Regeln des Eingangs vor dem festgeschriebenen Angebot: Entwurf, neue und doppelte Anfragen, Besichtigung, Fotos und Foto-Link.
// Die Reihenfolge der Abfragen ist die Rangfolge; `eingangStand` (eingang-stand.ts) ruft sie als letzte.
import { formatTagMonat } from "./datum.ts";
import type { EingangFakten } from "./eingang-stand.ts";
import { fotosText, punkt, seite, type Teil, tagKurz } from "./eingang-text.ts";

const BLOCK = { vormittag: "Vormittag", nachmittag: "Nachmittag" } as const;

/** Angebotsentwurf, neu, Besichtigung */
function vorDenFotos(f: EingangFakten): Teil | null {
  if (f.angebot) {
    return {
      kennung: "entwurf",
      gruppe: "zutun",
      status: { wort: "Angebot in Arbeit", ton: "neutral", entwurf: true },
      detail: `zuletzt ${formatTagMonat(f.angebot.geaendertAm)}`,
      schritt: seite("Weiterrechnen", "angebot"),
    };
  }
  if (!f.gelesen && f.doppeltVon) {
    return {
      kennung: "neu_doppelt",
      gruppe: "zutun",
      kundeWartet: true,
      status: { wort: "Neu", ton: "info" },
      detail: `gehört wohl zu Anfrage vom ${formatTagMonat(f.doppeltVon.erstelltAm)}`,
      schritt: { art: "zusammenfuehren", text: "Zusammenführen …", zielId: f.doppeltVon.id },
    };
  }
  if (!f.gelesen) {
    return {
      kennung: "neu",
      gruppe: "zutun",
      kundeWartet: true,
      status: { wort: "Neu", ton: "info" },
      detail: f.fotos.alle > 0 ? fotosText(f.fotos.alle) : "",
      schritt: f.telefon ? { art: "anrufen", text: "Anrufen", telefon: f.telefon } : null,
    };
  }
  if (f.status === "besichtigung" && f.besichtigung) {
    const b = f.besichtigung;
    return {
      kennung: "besichtigung",
      gruppe: "wartet",
      status: { wort: "Besichtigung", ton: "neutral" },
      detail: `${tagKurz(b.datum)}, ${BLOCK[b.block]}`,
      schritt: null,
    };
  }
  if (f.status === "besichtigung") {
    return {
      kennung: "besichtigung_noetig",
      gruppe: "zutun",
      status: { wort: "Besichtigung nötig", ton: "neutral" },
      detail: "noch nicht eingeplant",
      schritt: seite("Einplanen", "besichtigung"),
    };
  }
  return null;
}

/** Fotos und Foto-Link; ohne E-Mail-Adresse geht nichts raus, der Knopf erstellt dann nur den Link zum Kopieren */
function fotoStand(f: EingangFakten): Teil {
  const { fotos, link } = f;
  if (link.stand === "erledigt" || fotos.inhaber > 0) {
    return {
      kennung: "fotos_da",
      gruppe: "zutun",
      status: { wort: "Fotos da", ton: "neutral" },
      detail: fotosText(fotos.alle),
      schritt: seite("Kalkulieren", "angebot"),
    };
  }
  if (link.stand === "offen") {
    const bis = link.gueltigBis ? `gilt bis ${formatTagMonat(link.gueltigBis)}` : null;
    return {
      kennung: "link_offen",
      gruppe: "wartet",
      status: { wort: "Foto-Link offen", ton: "neutral" },
      detail: punkt(fotos.alle > 0 && fotosText(fotos.alle), bis),
      schritt: null,
    };
  }
  if (link.stand === "abgelaufen") {
    const seit = link.gueltigBis ? `seit ${formatTagMonat(link.gueltigBis)}` : null;
    return {
      kennung: "link_abgelaufen",
      gruppe: "zutun",
      status: { wort: "Link abgelaufen", ton: "warn", stufe: "notice" },
      detail: punkt(seit, fotos.alle > 0 && fotosText(fotos.alle)),
      schritt: seite(f.email ? "Link neu senden" : "Link neu erstellen", "foto-link"),
    };
  }
  return {
    kennung: "ohne_fotos",
    gruppe: "zutun",
    status: { wort: "Ohne Fotos", ton: "neutral" },
    detail: link.stand === "gesperrt" ? "Link gesperrt" : "Foto-Link oder Besichtigung",
    schritt: seite(f.email ? "Foto-Link senden" : "Foto-Link erstellen", "foto-link"),
  };
}

/** Stand einer Anfrage ohne festgeschriebenes Angebot und ohne Auftrag */
export function anfrageStand(f: EingangFakten): Teil {
  return vorDenFotos(f) ?? fotoStand(f);
}
