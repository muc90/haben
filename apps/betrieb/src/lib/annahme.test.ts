import { describe, expect, it } from "vitest";
import {
  annahmeFehler,
  auftragNeu,
  einsatzOrt,
  frueherMoeglich,
  fruehesterTermin,
  knopfText,
  summeMitOptionen,
  versandStand,
  waehlbareTermine,
  widerrufBis,
  widerrufMoeglich,
  type AnnahmeEingabe,
  type Termin,
  type VersandInhalt,
} from "./annahme.ts";

const inhalt: VersandInhalt = {
  nummer: "A-2027-001",
  name: "Bad Müller",
  anrede: "Guten Tag Frau Müller",
  einsatzort: "Hafenstraße 1, Hamburg",
  zeilen: [
    { nr: 1, text: "Badsanierung", detail: null, bruttoCent: 30_000, optional: false, arbeitskosten: true },
    { nr: 2, text: "Handtuchheizkörper", detail: "elektrisch", bruttoCent: 4_500, optional: true, arbeitskosten: false },
  ],
  summeCent: 30_000,
  dauerMinuten: 480,
  rechtstexte: { agb: "AGB", widerruf: "Widerruf", datenschutz: "Datenschutz", geprueft: true },
};
const t = (datum: string, block: Termin["block"] = "vormittag"): Termin => ({ datum, block });

describe("fruehesterTermin", () => {
  it("der Tag nach dem letzten Tag der Frist (§ 193 BGB: Wochenende und Feiertag verschieben ihn)", () => {
    // 31.01. + 14 = So 14.02. → Mo 15.02., frühestens Di 16.02. (vor § 193: 15.02.)
    expect(fruehesterTermin("2027-01-31")).toBe("2027-02-16");
    // 14.02. + 14 = So 28.02. → Mo 01.03., frühestens 02.03. (vor § 193: 01.03.)
    expect(fruehesterTermin("2027-02-14")).toBe("2027-03-02");
    // Ohne Verschiebung: 04.01. + 14 = Mo 18.01., frühestens 19.01.
    expect(fruehesterTermin("2027-01-04")).toBe("2027-01-19");
  });
  it("über die Zeitumstellung am 28.03.2027", () => {
    // 20.03. + 14 = Sa 03.04. → Mo 05.04., frühestens 06.04. (vor § 193: 04.04.)
    expect(fruehesterTermin("2027-03-20")).toBe("2027-04-06");
  });
});

describe("widerrufMoeglich", () => {
  // Angenommen am Montag, 4. Januar 2027, abends in Deutschland (UTC schon nach Mitternacht wäre ein anderer Tag)
  const privat = { art: "privat" as const, angenommenAm: "2027-01-04T22:30:00Z" };

  it("Privatkunde: am 14. Tag nach der Annahme noch, am 15. nicht mehr", () => {
    expect(widerrufMoeglich(privat, "2027-01-04")).toBe(true);
    expect(widerrufMoeglich(privat, "2027-01-18")).toBe(true);
    expect(widerrufMoeglich(privat, "2027-01-19")).toBe(false);
  });

  it("§ 193 BGB: fällt der letzte Tag auf Samstag, Sonntag oder Feiertag, endet die Frist am nächsten Werktag", () => {
    // 11.12.2026 + 14 = Fr 25.12. (1. Weihnachtstag), 26.12. (2. Weihnachtstag), So 27.12. → Mo 28.12.
    expect(widerrufBis("2026-12-11")).toBe("2026-12-28");
    const privat = { art: "privat" as const, angenommenAm: "2026-12-11T09:00:00Z" };
    expect(widerrufMoeglich(privat, "2026-12-28")).toBe(true);
    expect(widerrufMoeglich(privat, "2026-12-29")).toBe(false);
    // Ostern 2027: 12.03. + 14 = Fr 26.03. (Karfreitag) → Sa, So, Mo 29.03. (Ostermontag) → Di 30.03.
    expect(widerrufBis("2027-03-12")).toBe("2027-03-30");
  });

  it("rechnet mit dem Tag in Deutschland: 23:30 Uhr deutscher Zeit am 4. Januar zählt als 4. Januar", () => {
    expect(widerrufBis("2027-01-04T22:30:00Z")).toBe("2027-01-18");
    expect(widerrufBis("2027-01-04")).toBe("2027-01-18");
  });

  it("Firmenkunde: nie", () => {
    expect(widerrufMoeglich({ ...privat, art: "firma" }, "2027-01-04")).toBe(false);
  });
});

describe("frueherMoeglich", () => {
  const auftrag = auftragNeu("privat", "2027-01-04T10:00:00Z");
  const s = { art: "privat" as const, sofortBeginnen: false, auftrag, heute: "2027-01-05" };

  it("nur Privatkunde ohne „Sofort beginnen“, in der Frist, ohne Widerruf und ohne frühere Bitte", () => {
    expect(frueherMoeglich(s)).toBe(true);
    expect(frueherMoeglich({ ...s, sofortBeginnen: true })).toBe(false);
    expect(frueherMoeglich({ ...s, art: "firma", sofortBeginnen: null, auftrag: auftragNeu("firma", "2027-01-04T10:00:00Z") })).toBe(false);
    expect(frueherMoeglich({ ...s, heute: "2027-01-19" })).toBe(false);
    expect(frueherMoeglich({ ...s, auftrag: { ...auftrag, widerruf: "2027-01-05T10:00:00Z" } })).toBe(false);
    expect(frueherMoeglich({ ...s, auftrag: { ...auftrag, frueherVerlangt: "2027-01-05T10:00:00Z" } })).toBe(false);
  });
});

describe("summeMitOptionen", () => {
  it("zählt gewählte optionale Zeilen dazu", () => {
    expect(summeMitOptionen(inhalt, [2])).toBe(34_500);
  });
  it("nicht gewählte zählt nicht", () => {
    expect(summeMitOptionen(inhalt, [])).toBe(30_000);
  });
});

describe("knopfText", () => {
  it("Privatkunden beauftragen zahlungspflichtig, Firmen nehmen verbindlich an", () => {
    expect(knopfText("privat")).toBe("Zahlungspflichtig beauftragen");
    expect(knopfText("firma")).toBe("Verbindlich annehmen");
  });
});

describe("versandStand", () => {
  const offen = { gueltigBis: "2027-01-10", beendet: null, angenommen: false };
  it("am Tag der Gültigkeit noch offen", () => {
    expect(versandStand(offen, "2027-01-10")).toBe("offen");
  });
  it("gestern und nicht angenommen: abgelaufen", () => {
    expect(versandStand(offen, "2027-01-11")).toBe("abgelaufen");
  });
  it("gestern und angenommen: angenommen", () => {
    expect(versandStand({ ...offen, angenommen: true }, "2027-01-11")).toBe("angenommen");
  });
  it("beendet geht vor allem", () => {
    expect(versandStand({ ...offen, beendet: "storniert", angenommen: true }, "2027-01-11")).toBe("storniert");
    expect(versandStand({ ...offen, beendet: "ersetzt" }, "2027-01-01")).toBe("ersetzt");
  });
});

describe("waehlbareTermine", () => {
  const vorschlaege = [t("2027-01-09"), t("2027-01-20"), t("2027-01-25")];
  const heute = "2027-01-10";
  it("Privatkunde ohne „sofort“ erst nach dem letzten Tag der Frist (§ 193 BGB)", () => {
    // 10.01. + 14 = So 24.01. → letzter Tag Mo 25.01.: der 25.01. (vor § 193 wählbar) ist es nicht mehr, der 26.01. schon
    const mitDienstag = [...vorschlaege, t("2027-01-26")];
    expect(waehlbareTermine(mitDienstag, [], { art: "privat", sofort: false, heute })).toEqual([t("2027-01-26")]);
    expect(waehlbareTermine(mitDienstag, [], { art: "privat", sofort: null, heute })).toEqual([t("2027-01-26")]);
  });
  it("mit „sofort“ beide, gestern nie", () => {
    expect(waehlbareTermine(vorschlaege, [], { art: "privat", sofort: true, heute })).toEqual([t("2027-01-20"), t("2027-01-25")]);
  });
  it("Firmenkunde beide", () => {
    expect(waehlbareTermine(vorschlaege, [], { art: "firma", sofort: null, heute })).toEqual([t("2027-01-20"), t("2027-01-25")]);
  });
  it("gebuchter Termin fehlt immer, auch bei anderem Block nicht", () => {
    const r = waehlbareTermine(vorschlaege, [t("2027-01-25")], { art: "firma", sofort: true, heute });
    expect(r).toEqual([t("2027-01-20")]);
    expect(waehlbareTermine([t("2027-01-25", "nachmittag")], [t("2027-01-25")], { art: "firma", sofort: true, heute })).toHaveLength(1);
  });
});

describe("annahmeFehler", () => {
  const eingabe: AnnahmeEingabe = {
    name: "Erika Müller",
    unterschrift: "data:image/png;base64,AAA",
    sofortBeginnen: false,
    optionen: [],
    termin: t("2027-01-25"),
  };
  const regeln = { inhalt, art: "privat" as const, termineSpaeter: false, waehlbar: [t("2027-01-25")] };
  it("gültig, auch ohne Haken „Sofort beginnen“", () => {
    expect(annahmeFehler(eingabe, regeln)).toBeNull();
  });
  it("leerer Name", () => {
    expect(annahmeFehler({ ...eingabe, name: "  " }, regeln)).toBe("Bitte geben Sie Ihren vollen Namen an.");
  });
  it("fehlende Unterschrift", () => {
    expect(annahmeFehler({ ...eingabe, unterschrift: null }, regeln)).toBe("Bitte unterschreiben Sie im Feld.");
    expect(annahmeFehler({ ...eingabe, unterschrift: "" }, regeln)).toBe("Bitte unterschreiben Sie im Feld.");
  });
  it("Option, die keine optionale Zeile ist", () => {
    expect(annahmeFehler({ ...eingabe, optionen: [1] }, regeln)).toBe("Diese Auswahl gibt es im Angebot nicht.");
    expect(annahmeFehler({ ...eingabe, optionen: [9] }, regeln)).toBe("Diese Auswahl gibt es im Angebot nicht.");
    expect(annahmeFehler({ ...eingabe, optionen: [2] }, regeln)).toBeNull();
  });
  it("Termin nicht wählbar", () => {
    expect(annahmeFehler({ ...eingabe, termin: t("2027-01-20") }, regeln)).toBe("Dieser Termin ist nicht mehr frei.");
  });
  it("kein Termin, obwohl Vorschläge wählbar sind", () => {
    expect(annahmeFehler({ ...eingabe, termin: null }, regeln)).toBe("Bitte wählen Sie einen Termin.");
  });
  it("kein Termin bei „Termine später“", () => {
    expect(annahmeFehler({ ...eingabe, termin: null }, { ...regeln, termineSpaeter: true })).toBeNull();
  });
  it("kein Termin, wenn nichts wählbar ist", () => {
    expect(annahmeFehler({ ...eingabe, termin: null }, { ...regeln, waehlbar: [] })).toBeNull();
  });
});

describe("einsatzOrt", () => {
  it("der Einsatzort, außer „wie Anschrift“ oder leer", () => {
    expect(einsatzOrt({ einsatzort: "Seestraße 12, Starnberg" })).toBe("Seestraße 12, Starnberg");
    expect(einsatzOrt({ einsatzort: "wie Anschrift" })).toBeNull();
    expect(einsatzOrt({ einsatzort: "" })).toBeNull();
  });
});
