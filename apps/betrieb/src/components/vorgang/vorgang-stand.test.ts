// Kopf, „Als Nächstes“, Angebot und Foto-Link der Anfrage-Seite für die Stände ab dem Versand (Phase 6), über dieselbe Tabelle wie
// der Eingang (eingang-faktenlagen.ts): Kopf und Eingang sagen dasselbe, jede Lage hat genau einen Hauptknopf oder keinen.
import { type AnchorHTMLAttributes, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FAKTENLAGEN, auftragAusAnnahme, festgeschrieben, verschickt } from "../../lib/eingang-faktenlagen.ts";
import { type EingangFakten, eingangStand, standOhneWiedervorlage } from "../../lib/eingang-stand.ts";
import { euroText } from "../../lib/haben-angebot.ts";
import { mitEingang, tag } from "../../lib/vorgang-testdaten.ts";
import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import { AngebotKarte } from "../anfragen/AngebotKarte.tsx";
import { FotoLinkKarte } from "../anfragen/FotoLinkKarte.tsx";
import { EinfacherVerweis } from "../verweis.tsx";
import { AngebotReiter } from "./AngebotReiter.tsx";
import { NaechstesKarte, naechstesAus } from "./NaechstesKarte.tsx";
import type { ReiterId } from "./reiter.ts";
import type { VorgangSeite } from "./typen.ts";
import { Uebersicht } from "./Uebersicht.tsx";
import { type HauptAktionen, VorgangKopf } from "./VorgangKopf.tsx";

vi.mock("../../server/functions/anfragen.ts", () => ({}));
vi.mock("../../server/functions/angebote.ts", () => ({}));

const jetzt = new Date("2026-12-10T09:00:00Z");
const nichts = () => {};
const seite: VorgangSeite = {
  neu: null,
  linkSenden: nichts,
  sperren: nichts,
  notizSpeichern: async () => true,
  hinweiseSpeichern: async () => true,
  kundeGeaendert: async () => {},
  angebotKalkulieren: nichts,
  notizOeffnen: nichts,
  notizLoeschen: nichts,
  wiedervorlageErledigt: nichts,
};
const ReiterVerweis = ({ reiter, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { reiter: ReiterId }) =>
  createElement("a", { href: `?reiter=${reiter}`, ...rest });
const aktionen: HauptAktionen = { Verweis: EinfacherVerweis, busy: false, onKalkulieren: nichts, onFotoLink: nichts, onZusammenfuehren: nichts };
const FEST = { status: "festgeschrieben", nummer: "AN-1", summeCent: 32100, warnung: null };

/** Die Seite zur Faktenlage: Stand der Anfrage und das Angebot folgen den Fakten */
const seiteZu = (f: EingangFakten): AnfrageDetail =>
  mitEingang(f, {
    status: f.status,
    angebot:
      f.angebot?.status === "festgeschrieben" ? { ...FEST, versand: null } : f.angebot ? { ...FEST, status: "entwurf", nummer: null, versand: null } : null,
  });

const kopf = (a: AnfrageDetail) =>
  renderToStaticMarkup(
    createElement(VorgangKopf, { anfrage: a, stand: eingangStand(a.eingang, jetzt), arbeit: standOhneWiedervorlage(a.eingang, jetzt), aktionen, mehr: null }),
  );
const uebersicht = (a: AnfrageDetail) =>
  renderToStaticMarkup(
    createElement(Uebersicht, {
      a: { ...a, mailEingerichtet: true },
      stand: eingangStand(a.eingang, jetzt),
      arbeit: standOhneWiedervorlage(a.eingang, jetzt),
      seite,
      busy: false,
      run: async () => true,
      Verweis: ReiterVerweis,
      SeitenVerweis: EinfacherVerweis,
    }),
  );
const karte = (a: AnfrageDetail) =>
  renderToStaticMarkup(
    createElement(NaechstesKarte, { a, stand: eingangStand(a.eingang, jetzt), arbeit: standOhneWiedervorlage(a.eingang, jetzt), Verweis: ReiterVerweis }),
  );
const primaer = (html: string) => [...html.matchAll(/<(a|button)\b([^>]*)class="[^"]*\bbtn-primary\b[^"]*"([^>]*)>(.*?)<\/\1>/g)].map((m) => m[4]);
const href = (html: string, text: string) => html.match(new RegExp(`<a href="([^"]*)"[^>]*class="btn btn-primary"[^>]*>${text}</a>`))?.[1];
const meldung = (art: "widerruf" | "termin_passt_nicht" | "neue_termine", teil: Partial<EingangFakten> = auftragAusAnnahme()) =>
  mitEingang({ ...teil, meldungen: [{ art, am: tag("2026-12-10") }] });

describe("Anfrage-Seite ab dem Versand", () => {
  it("Kopf und „Als Nächstes“ nennen für jede Faktenlage das Statuswort des Eingangs und höchstens einen Hauptknopf, den Schritt der Arbeit", () => {
    for (const l of FAKTENLAGEN) {
      const a = seiteZu(l.fakten);
      // Die Übersicht hat außer „Als Nächstes“ keine Knöpfe der Arbeit (uebersicht.test.ts); manche Karten brauchen den Router
      const html = kopf(a) + karte(a);
      const stand = eingangStand(l.fakten, jetzt);
      if (stand.status.wort) expect(html, l.name).toContain(`<span class="status-text">${stand.status.wort}</span>`);
      const arbeit = standOhneWiedervorlage(l.fakten, jetzt).schritt;
      // Im Kopf und in der ActionBar derselbe; hier nur der Kopf und die Übersicht
      expect(primaer(html).length, l.name).toBe(arbeit ? 1 : 0);
      // Auf der Seite gilt die eigene Beschriftung des Schritts, wo es eine gibt („Widerruf bearbeiten“)
      if (arbeit && arbeit.art !== "anrufen") expect(primaer(html), l.name).toEqual([(arbeit.art === "seite" && arbeit.textSeite) || arbeit.text]);
    }
  });

  it("Widerruf: „Widerruf bearbeiten“ führt in den Reiter Termine; „Bestätigung zustellen“ und „Nachfassen“ auf „Angebot in Haben“", () => {
    expect(href(kopf(meldung("widerruf")), "Widerruf bearbeiten")).toBe("/anfragen/a1?reiter=termine");
    expect(kopf(meldung("widerruf"))).not.toContain("Auftrag öffnen");
    expect(href(kopf(meldung("termin_passt_nicht")), "Vorschläge schicken")).toBe("/anfragen/a1?reiter=termine");
    const ohneAdresse = mitEingang(auftragAusAnnahme({ annahme: { bestaetigung: "ohne_adresse" } }));
    expect(href(kopf(ohneAdresse), "Bestätigung zustellen")).toBe("/anfragen/a1/angebot/haben");
    expect(href(kopf(mitEingang({ angebot: festgeschrieben, versand: verschickt({ gueltigBis: "2026-12-09" }) })), "Nachfassen")).toBe(
      "/anfragen/a1/angebot/haben",
    );
    expect(href(kopf(mitEingang({ angebot: festgeschrieben }, { angebot: { ...FEST, versand: null } })), "Angebot senden")).toBe("/anfragen/a1/angebot/haben");
  });

  it("„Als Nächstes“ hat für jede Faktenlage eine Überschrift und einen Satz, nie einen Hauptknopf", () => {
    for (const l of FAKTENLAGEN) {
      const n = naechstesAus(standOhneWiedervorlage(l.fakten, jetzt), seiteZu(l.fakten));
      expect(n.titel, l.name).not.toBe("");
      expect(n.text, l.name).not.toBe("");
      // Datumsangaben wie „11.12.“ enden schon mit einem Punkt; kein zweiter dahinter
      expect(n.text, l.name).not.toMatch(/\.\./);
      expect(karte(seiteZu(l.fakten)), l.name).not.toContain("btn-primary");
    }
  });

  it("„Als Nächstes“ sagt, was geschah und was zu tun ist", () => {
    const satz = (a: AnfrageDetail) =>
      karte(a)
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ");
    expect(satz(meldung("widerruf"))).toContain(
      "Als Nächstes: Widerruf bearbeiten Der Kunde hat am 10.12. widerrufen. Storniere den Auftrag oder kläre mit ihm, dass er bleibt.",
    );
    expect(satz(meldung("termin_passt_nicht"))).toContain(
      "Als Nächstes: Neue Termine vorschlagen Der Kunde hat am 10.12. gemeldet, dass der Termin nicht passt.",
    );
    expect(satz(meldung("neue_termine"))).toContain(
      "Als Nächstes: Neue Termine vorschlagen Keiner der vorgeschlagenen Termine passt dem Kunden (gemeldet am 10.12.). Schick ihm neue Vorschläge.",
    );
    expect(satz(mitEingang({ angebot: festgeschrieben, versand: verschickt() }))).toContain(
      "Als Nächstes: Auf die Annahme warten Du hast das Angebot am 03.12. verschickt; es gilt bis 17.12.",
    );
    expect(satz(mitEingang(auftragAusAnnahme({ auftrag: { status: "eingeplant", termin: { datum: "2026-12-16", block: "vormittag" } } })))).toContain(
      "Als Nächstes: Zum Einsatz Der Einsatz steht auf der Plantafel: Mi 16.12., vormittags.",
    );
  });
});

describe("Angebot: verschickt, angenommen, storniert", () => {
  const versandt = { id: "v1", am: new Date("2026-12-03T10:00:00Z"), anlage: false };
  const mit = (teil: Partial<EingangFakten>) => mitEingang(teil, { angebot: { ...FEST, versand: versandt } });
  const kurz = (a: AnfrageDetail) =>
    renderToStaticMarkup(createElement(AngebotKarte, { angebot: a.angebot as NonNullable<AnfrageDetail["angebot"]>, eingang: a.eingang }));
  const reiter = (a: AnfrageDetail) =>
    renderToStaticMarkup(createElement(AngebotReiter, { a: { ...a, mailEingerichtet: true }, seite, busy: false, Verweis: EinfacherVerweis }));

  it("die Karte der Übersicht nennt den letzten Schritt beim Kunden", () => {
    expect(kurz(mit({ angebot: festgeschrieben, versand: verschickt() }))).toContain("verschickt am 03.12.2026");
    expect(kurz(mit(auftragAusAnnahme()))).toContain("angenommen am 09.12.2026 (online)");
    expect(kurz(mit(auftragAusAnnahme({ annahme: { weg: "persoenlich" } })))).toContain("angenommen am 09.12.2026 (persönlich)");
    const storniert = mit(
      auftragAusAnnahme({ auftrag: { status: "storniert", storno: { am: tag("2026-12-10"), grund: "absage_kunde", haben: "informiert" } } }),
    );
    expect(kurz(storniert)).toContain("storniert am 10.12.2026 (Absage des Kunden)");
    expect(kurz(mitEingang({}, { angebot: { ...FEST, status: "entwurf", versand: null } }))).not.toMatch(/verschickt|angenommen|storniert/);
  });

  it("nach der Annahme mit gewählten Optionen: Übersicht und Reiter Angebot nennen die angenommene Summe", () => {
    const a = mitEingang(auftragAusAnnahme(), { angebot: { ...FEST, versand: versandt, angenommenCent: 34900 } });
    expect(kurz(a)).toContain(`${euroText(34900)} inkl. USt und gewählter Optionen`);
    expect(reiter(a)).toContain(`Angenommen mit den gewählten Optionen: ${euroText(34900)}`);
    const ohne = mitEingang(auftragAusAnnahme(), { angebot: { ...FEST, versand: versandt, angenommenCent: FEST.summeCent } });
    expect(reiter(ohne)).not.toContain("gewählten Optionen");
  });

  it("der Reiter Angebot zeigt Angenommen und Storniert als Status mit Auskunft; „Versand gescheitert“ ist rot", () => {
    expect(reiter(mit(auftragAusAnnahme({ annahme: { weg: "telefon" } })))).toMatch(
      /<span class="status-text">Angenommen<\/span><\/span><span class="status-detail"[^>]*>am 09\.12\.2026 \(Telefon\)<\/span>/,
    );
    const storniert = mit(auftragAusAnnahme({ auftrag: { status: "storniert", storno: { am: tag("2026-12-10"), grund: "widerruf", haben: "informiert" } } }));
    expect(reiter(storniert)).toMatch(/status-danger[^"]*"><span class="status-label"><span class="status-text">Storniert<\/span>/);
    expect(reiter(storniert)).toContain("am 10.12.2026 (Widerruf des Kunden)");
    // Eine Quelle: der Versand aus den Fakten des Eingangs
    const gescheitert = mitEingang({ angebot: festgeschrieben, versand: verschickt({ gescheitert: true }) }, { angebot: { ...FEST, versand: versandt } });
    expect(reiter(gescheitert)).toMatch(/status-danger[^"]*"><span class="status-label"><span class="status-text">Versand gescheitert<\/span>/);
  });
});

describe("Foto-Link einer abgesagten Anfrage", () => {
  const ABGESAGT = "Die Anfrage ist abgesagt. Öffne sie wieder, um einen Foto-Link zu senden.";
  const linkKarte = (status: string, ohneFotos: boolean, teil: Partial<EingangFakten> = {}) =>
    renderToStaticMarkup(
      createElement(FotoLinkKarte, {
        anfrage: { ...mitEingang({ status: status as EingangFakten["status"], ...teil }), status, mailEingerichtet: true },
        neu: null,
        busy: false,
        onSenden: nichts,
        onSperren: nichts,
        ohneFotos,
      }),
    );

  it("die Übersicht und der Reiter Fotos bieten keinen Foto-Link an, sondern sagen, wie es wieder geht", () => {
    const html = uebersicht(mitEingang({ status: "abgesagt" }, { status: "abgesagt" }));
    expect(html).toContain(ABGESAGT);
    expect(html).not.toMatch(/>(per E-Mail senden|Link erstellen|neu senden|neu erstellen|sperren)</);
    const reiter = linkKarte("abgesagt", true);
    expect(reiter).toContain(ABGESAGT);
    expect(reiter).not.toMatch(/<button/);
  });

  it("mit Auftrag (auch storniert) kein Foto-Link mehr: die Fotos sind fürs Angebot", () => {
    for (const status of ["offen", "eingeplant", "storniert"] as const) {
      for (const ohneFotos of [true, false]) {
        const html = linkKarte("offen", ohneFotos, auftragAusAnnahme({ auftrag: { status } }));
        expect(html, status).not.toMatch(/<button/);
        expect(html, status).toContain(status === "storniert" ? "Der Auftrag ist storniert" : "Der Kunde hat angenommen");
      }
    }
  });

  it("wieder geöffnet ist alles wieder da", () => {
    expect(linkKarte("offen", true)).toMatch(/>Foto-Link senden<\/button>/);
    expect(linkKarte("offen", true)).not.toContain(ABGESAGT);
  });
});
