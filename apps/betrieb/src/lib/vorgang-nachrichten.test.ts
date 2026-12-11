import { describe, expect, it } from "vitest";
import { nachrichtenListe } from "./vorgang-nachrichten.ts";
import { tag, vorgangFakten } from "./vorgang-testdaten.ts";

const mail = (id: string, am: string, teil: Partial<ReturnType<typeof vorgangFakten>["mails"][number]> = {}) => ({
  id,
  art: "foto_link",
  an: "maria@example.org",
  ok: true,
  fehler: null,
  erstelltAm: tag(am),
  ...teil,
});

describe("nachrichtenListe", () => {
  it("die Anfrage über die Website erscheint als „vom_kunden“", () => {
    const l = nachrichtenListe(vorgangFakten({ nachricht: "Bitte im Mai" }));
    expect(l).toEqual([
      { id: "anfrage", richtung: "vom_kunden", kanal: "Vom Kunden", text: "Bitte im Mai", neben: "Website", am: tag("2026-12-01"), fehler: null },
    ]);
  });

  it("sortiert neueste zuerst, über Mails, Notizen und Eingänge hinweg", () => {
    const f = vorgangFakten({
      mails: [mail("m1", "2026-12-02")],
      notizen: [{ id: "n1", art: "telefon", text: "Rückruf", erstelltAm: tag("2026-12-04") }],
      link: {
        stand: "erledigt",
        erstelltAm: tag("2026-12-02"),
        gueltigBis: tag("2026-12-20"),
        zuletztBenutztAm: null,
        erledigtAm: tag("2026-12-03"),
        gesperrtAm: null,
      },
      eingang: { ...vorgangFakten().eingang, fotos: { alle: 5, inhaber: 0, zuletzt: tag("2026-12-03") } },
    });
    expect(nachrichtenListe(f).map((n) => n.id)).toEqual(["n1", "fotos", "m1", "anfrage"]);
  });

  it("eine gescheiterte Mail trägt den Fehler, eine Mail ist „an_kunde“", () => {
    const l = nachrichtenListe(vorgangFakten({ mails: [mail("m1", "2026-12-02", { ok: false, fehler: "Kein E-Mail-Zugang eingerichtet" })] }));
    expect(l[0]).toMatchObject({
      id: "m1",
      richtung: "an_kunde",
      kanal: "E-Mail an Kunde",
      neben: "an maria@example.org",
      fehler: "Kein E-Mail-Zugang eingerichtet",
    });
  });

  it("das verschickte Angebot ist eine Mail an den Kunden", () => {
    const l = nachrichtenListe(vorgangFakten({ mails: [mail("m1", "2026-12-02", { art: "angebot" })] }));
    expect(l[0]).toMatchObject({ id: "m1", richtung: "an_kunde", kanal: "E-Mail an Kunde", text: "Angebot mit Link zur Annahme" });
  });

  it("die Bestätigung der Annahme ist eine Mail an den Kunden", () => {
    const l = nachrichtenListe(vorgangFakten({ mails: [mail("m1", "2026-12-02", { art: "annahme_bestaetigung" })] }));
    expect(l[0]).toMatchObject({ id: "m1", richtung: "an_kunde", kanal: "E-Mail an Kunde", text: "Bestätigung der Annahme mit Nachweis" });
  });

  it("die Bestätigung einer Zusage von Hand ist eine Mail an den Kunden", () => {
    const l = nachrichtenListe(vorgangFakten({ mails: [mail("m1", "2026-12-02", { art: "zusage_bestaetigung" })] }));
    expect(l[0]).toMatchObject({ id: "m1", richtung: "an_kunde", kanal: "E-Mail an Kunde", text: "Bestätigung der Zusage mit Angebot" });
  });

  it("Eingangsbestätigung des Widerrufs und „Ihr Termin“ sind Mails an den Kunden", () => {
    const l = nachrichtenListe(
      vorgangFakten({ mails: [mail("m1", "2026-12-02", { art: "widerruf_eingang" }), mail("m2", "2026-12-03", { art: "termin_neu" })] }),
    );
    expect(l.find((n) => n.id === "m1")).toMatchObject({ richtung: "an_kunde", text: "Eingangsbestätigung des Widerrufs" });
    expect(l.find((n) => n.id === "m2")).toMatchObject({ richtung: "an_kunde", text: "Neuer Termin" });
    const v = nachrichtenListe(vorgangFakten({ mails: [mail("m3", "2026-12-04", { art: "termin_vorschlaege" })] }));
    expect(v[0]).toMatchObject({ richtung: "an_kunde", text: "Terminvorschläge oder Bitte, neu zu wählen" });
  });

  it("die Stornierung des Auftrags ist eine Mail an den Kunden", () => {
    const l = nachrichtenListe(vorgangFakten({ mails: [mail("m1", "2026-12-05", { art: "storno" })] }));
    expect(l[0]).toMatchObject({ richtung: "an_kunde", kanal: "E-Mail an Kunde", text: "Stornierung des Auftrags" });
  });

  it("Benachrichtigungen an den Inhaber sind keine Nachrichten", () => {
    const l = nachrichtenListe(
      vorgangFakten({
        mails: [
          mail("m1", "2026-12-02", { art: "neue_anfrage", an: "chef@example.org" }),
          mail("m2", "2026-12-03", { art: "kunde_meldung", an: "chef@example.org" }),
        ],
      }),
    );
    expect(l.map((n) => n.id)).toEqual(["anfrage"]);
  });

  it("Gesprächsnotizen: Kanal nach Art, Richtung „notiz“", () => {
    const l = nachrichtenListe(
      vorgangFakten({
        notizen: [
          { id: "n3", art: "sonstiges", text: "c", erstelltAm: tag("2026-12-05") },
          { id: "n2", art: "persoenlich", text: "b", erstelltAm: tag("2026-12-04") },
          { id: "n1", art: "telefon", text: "a", erstelltAm: tag("2026-12-03") },
        ],
      }),
    );
    expect(l.slice(0, 3).map((n) => [n.richtung, n.kanal])).toEqual([
      ["notiz", "Notiz"],
      ["notiz", "Persönlich"],
      ["notiz", "Telefon"],
    ]);
    expect(l[2]).toMatchObject({ text: "a", neben: null, fehler: null });
  });

  it("Fotos des Kunden erscheinen, sobald er abgeschickt hat, mit Anzahl", () => {
    const f = vorgangFakten({
      link: {
        stand: "erledigt",
        erstelltAm: tag("2026-12-02"),
        gueltigBis: tag("2026-12-20"),
        zuletztBenutztAm: null,
        erledigtAm: tag("2026-12-03"),
        gesperrtAm: null,
      },
      eingang: { ...vorgangFakten().eingang, fotos: { alle: 4, inhaber: 1, zuletzt: tag("2026-12-03") } },
    });
    expect(nachrichtenListe(f)[0]).toMatchObject({
      id: "fotos",
      richtung: "vom_kunden",
      kanal: "Vom Kunden",
      text: "3 Fotos abgeschickt",
      am: tag("2026-12-03"),
    });
  });

  it("ohne Text der Anfrage steht ein Ersatz da", () => {
    expect(nachrichtenListe(vorgangFakten())[0]?.text).toBe("Anfrage ohne Nachricht");
  });

  it("ohne Fotos des Kunden (alle vom Inhaber) gibt es keinen Eintrag „0 Fotos abgeschickt“", () => {
    const f = vorgangFakten({
      link: {
        stand: "erledigt",
        erstelltAm: tag("2026-12-02"),
        gueltigBis: tag("2026-12-20"),
        zuletztBenutztAm: null,
        erledigtAm: tag("2026-12-03"),
        gesperrtAm: null,
      },
      eingang: { ...vorgangFakten().eingang, fotos: { alle: 2, inhaber: 2, zuletzt: tag("2026-12-03") } },
    });
    expect(nachrichtenListe(f).map((n) => n.id)).toEqual(["anfrage"]);
  });
});
