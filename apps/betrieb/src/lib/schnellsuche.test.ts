import { describe, expect, it } from "vitest";
import type { SuchTreffer } from "../server/anfragen/suche.ts";
import { AKTIONEN, SEITEN, abschnitteBauen, oeffnetSchnellsuche, schliesstSchnellsuche } from "./schnellsuche.ts";

const taste = (key: string, mod: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean } = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mod,
});

describe("oeffnetSchnellsuche", () => {
  it("öffnet mit Strg+K und ⌘+K, auch in einem Feld", () => {
    expect(oeffnetSchnellsuche(taste("k", { ctrlKey: true }), false, false)).toBe(true);
    expect(oeffnetSchnellsuche(taste("K", { metaKey: true }), false, false)).toBe(true);
    expect(oeffnetSchnellsuche(taste("k", { ctrlKey: true }), true, false)).toBe(true);
  });

  it("öffnet mit / außerhalb von Feldern, auch mit Umschalt (deutsche Tastatur)", () => {
    expect(oeffnetSchnellsuche(taste("/"), false, false)).toBe(true);
    expect(oeffnetSchnellsuche(taste("/", { shiftKey: true }), false, false)).toBe(true);
  });

  it("/ in einem Eingabefeld öffnet nicht", () => {
    expect(oeffnetSchnellsuche(taste("/"), true, false)).toBe(false);
  });

  it("öffnet nicht, wenn ein anderer Dialog offen ist", () => {
    expect(oeffnetSchnellsuche(taste("k", { ctrlKey: true }), false, true)).toBe(false);
    expect(oeffnetSchnellsuche(taste("/"), false, true)).toBe(false);
  });

  it("lässt andere Kürzel in Ruhe: Strg+B, K allein, Alt+K, Strg+/", () => {
    expect(oeffnetSchnellsuche(taste("b", { ctrlKey: true }), false, false)).toBe(false);
    expect(oeffnetSchnellsuche(taste("k"), false, false)).toBe(false);
    expect(oeffnetSchnellsuche(taste("k", { ctrlKey: true, altKey: true }), false, false)).toBe(false);
    expect(oeffnetSchnellsuche(taste("/", { ctrlKey: true }), false, false)).toBe(false);
  });
});

/** Wie ein echtes KeyboardEvent: Die Felder sind Getter am Prototyp, ein Spread `{ ...e }` übernimmt keins davon */
function echtesEreignis(key: string, mod: { ctrlKey?: boolean; metaKey?: boolean } = {}) {
  const werte = { key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mod };
  const proto = Object.fromEntries(Object.keys(werte).map((k) => [k, { get: () => werte[k as keyof typeof werte], enumerable: false }]));
  const e = Object.create(Object.defineProperties({}, proto)) as typeof werte;
  expect({ ...e }).toEqual({});
  return e;
}

describe("Tasten aus dem Browser (Getter, keine eigenen Felder)", () => {
  it("Strg+K und ⌘+K öffnen und schließen auch mit einem echten Ereignis", () => {
    expect(oeffnetSchnellsuche(echtesEreignis("k", { ctrlKey: true }), false, false)).toBe(true);
    expect(oeffnetSchnellsuche(echtesEreignis("k", { metaKey: true }), true, false)).toBe(true);
    expect(schliesstSchnellsuche(echtesEreignis("k", { ctrlKey: true }))).toBe(true);
    expect(oeffnetSchnellsuche(echtesEreignis("b", { ctrlKey: true }), false, false)).toBe(false);
  });
});

describe("schliesstSchnellsuche", () => {
  it("Esc und Strg+K schließen, / tippt im Feld", () => {
    expect(schliesstSchnellsuche(taste("Escape"))).toBe(true);
    expect(schliesstSchnellsuche(taste("k", { ctrlKey: true }))).toBe(true);
    expect(schliesstSchnellsuche(taste("/"))).toBe(false);
    expect(schliesstSchnellsuche(taste("a"))).toBe(false);
  });
});

describe("Seiten und Aktionen", () => {
  it("führt Eingang, Plantafel, Stammdaten, Einstellungen und Start; Neue Anfrage öffnet das Formular", () => {
    expect(SEITEN.map((s) => [s.titel, s.to])).toEqual([
      ["Eingang", "/eingang"],
      ["Plantafel", "/plan"],
      ["Stammdaten", "/stammdaten"],
      ["Einstellungen", "/einstellungen"],
      ["Start", "/"],
    ]);
    expect(AKTIONEN).toEqual([{ titel: "Neue Anfrage", kontext: "Eingang", to: "/anfragen/neu" }]);
  });
});

const jetzt = new Date("2026-12-10T10:00:00Z");
const treffer = (name: string, o: Partial<SuchTreffer> = {}): SuchTreffer => ({
  id: `id-${name}`,
  name,
  ort: "Bonn",
  leistungen: ["fenster"],
  eingangAm: new Date("2026-11-23T09:00:00Z"),
  archiviert: false,
  status: { wort: "Neu", ton: "info" },
  detail: "",
  ...o,
});

describe("abschnitteBauen", () => {
  it("ohne Suche: „Zuletzt“ ohne „Alle anzeigen“, dann alle Seiten und Aktionen", () => {
    const a = abschnitteBauen([treffer("Weber")], "", jetzt);
    expect(a.map((x) => x.titel)).toEqual(["Zuletzt", "Seiten", "Aktionen"]);
    expect(a[0]?.alle).toBeUndefined();
    expect(a[1]?.eintraege).toHaveLength(SEITEN.length);
  });

  it("mit Suche: „Anfragen“ mit „Alle anzeigen“ auf den gefilterten Eingang", () => {
    const [anfragen] = abschnitteBauen([treffer("Weber")], "web", jetzt);
    expect(anfragen?.titel).toBe("Anfragen");
    expect(anfragen?.alle).toBe("/eingang?suche=web");
    expect(anfragen?.eintraege[0]).toMatchObject({ titel: "Weber", to: "/anfragen/id-Weber", art: "anfrage" });
  });

  it("„Alle anzeigen“ zeigt das Archiv, wenn alle Treffer archiviert sind", () => {
    const [anfragen] = abschnitteBauen([treffer("Weber", { archiviert: true })], "Müller & Söhne", jetzt);
    expect(anfragen?.alle).toBe("/eingang?suche=M%C3%BCller+%26+S%C3%B6hne&archiv=true");
    const gemischt = abschnitteBauen([treffer("A", { archiviert: true }), treffer("B")], "a", jetzt);
    expect(gemischt[0]?.alle).toBe("/eingang?suche=a");
  });

  it("Kontext: Ort · Leistungen · Eingang, archivierte mit „ · archiviert“", () => {
    const [anfragen] = abschnitteBauen([treffer("Weber"), treffer("Alt", { archiviert: true, leistungen: [] })], "e", jetzt);
    expect(anfragen?.eintraege[0]?.kontext).toBe("Bonn · Fenster · Eingang Mo 23.11.");
    expect(anfragen?.eintraege[1]?.kontext).toBe("Bonn · Eingang Mo 23.11. · archiviert");
  });

  it("filtert Seiten und Aktionen nach Titel und Kontext und lässt leere Gruppen weg", () => {
    expect(abschnitteBauen([], "plan", jetzt).map((x) => [x.titel, x.eintraege.map((e) => e.titel)])).toEqual([["Seiten", ["Plantafel", "Einstellungen"]]]);
    expect(abschnitteBauen([], "neue", jetzt).map((x) => x.titel)).toEqual(["Aktionen"]);
    expect(abschnitteBauen([], "xyz", jetzt)).toEqual([]);
  });
});
