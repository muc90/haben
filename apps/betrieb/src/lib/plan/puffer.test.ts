import { describe, expect, it } from "vitest";
import { ablage } from "./bedienung.ts";
import { uhrzeit } from "./datum.ts";
import { tagesablauf } from "./tagesablauf.ts";
import { eintrag, fahrtWieImEntwurf, MONTAG, ORTE, PLANUNG } from "./testdaten.ts";
import { type Eintrag, type Sperre, type TagErgebnis, TAGSTATUS_LEER } from "./typen.ts";

const plan = (eintraege: Eintrag[], gesperrt: Sperre = null) =>
  tagesablauf("2026-12-14", eintraege, PLANUNG, ORTE.Hausham, TAGSTATUS_LEER, fahrtWieImEntwurf, gesperrt);
const puffer = (t: TagErgebnis) => t.segmente.filter((s) => s.art === "puffer").map((s) => `${s.block} ${uhrzeit(s.start)}–${uhrzeit(s.ende)}`);
const morgens = (dauerMinuten: number) => [eintrag({ id: "m", art: "einsatz", block: "vormittag", reihenfolge: 1, dauerMinuten })];

describe("Puffer am Blockende als eigenes Stück", () => {
  it("Mo 14.12. aus dem Entwurf: 11:30–12:00 und 16:30–17:00 (die Fahrt vor der Pause liegt darüber)", () => {
    const t = plan(MONTAG);
    expect(puffer(t)).toEqual(["vormittag 11:30–12:00", "nachmittag 16:30–17:00"]);
    // Restzeit und Status bleiben, wie sie waren
    expect(t.frei).toEqual({ vormittag: 70, nachmittag: 40 });
    expect(t.status).toEqual({ vormittag: "frei", nachmittag: "frei" });
  });

  it("enden die Einträge um 11:45, bleibt der Puffer 11:45–12:00 (kein freies Kästchen davor)", () => {
    const t = plan(morgens(205)); // 205 + 20 Abbau = 8:00–11:45
    expect(puffer(t)).toEqual(["vormittag 11:45–12:00", "nachmittag 16:30–17:00"]);
    expect(t.segmente.some((s) => s.art === "frei" && s.block === "vormittag")).toBe(false);
  });

  it("läuft der Block über, gibt es keinen Puffer; unter 5 Min. auch nicht", () => {
    expect(puffer(plan(morgens(220)))).toEqual(["nachmittag 16:30–17:00"]); // bis 12:00
    const lang = [eintrag({ id: "n", art: "einsatz", block: "nachmittag", reihenfolge: 1, dauerMinuten: 240 })];
    expect(puffer(plan(lang))).toEqual(["vormittag 11:30–12:00"]); // 13:00–17:20, über 20 Min.
    expect(puffer(plan(morgens(216)))).toEqual(["nachmittag 16:30–17:00"]); // bis 11:56: 4 Min.
    expect(puffer(plan(morgens(215)))).toEqual(["vormittag 11:55–12:00", "nachmittag 16:30–17:00"]);
  });

  it("ein Blockiert am Blockende nimmt dem Puffer seine Zeit", () => {
    const t = plan([eintrag({ id: "b", art: "blockiert", startMinuten: 16 * 60 + 40, dauerMinuten: 20 })]);
    // Lücke 13:00–16:40 und 17:00: der Puffer liegt am Ende der freien Zeit, vor dem Blockiert
    expect(puffer(t)).toEqual(["vormittag 11:30–12:00", "nachmittag 16:10–16:40"]);
  });

  it("über den ganzen Tag: der Vormittag hat keinen Puffer; gesperrte Tage keinen", () => {
    const ganz = [eintrag({ id: "g", art: "einsatz", block: "vormittag", reihenfolge: 1, dauerMinuten: 300, ganzerTag: true })];
    expect(puffer(plan(ganz))).toEqual(["nachmittag 16:30–17:00"]);
    expect(puffer(plan([], "abwesenheit"))).toEqual([]);
  });
});

describe("Ablegen über dem Puffer", () => {
  it("landet im Block, ans Ende (der Puffer ist kein eigenes Ziel)", () => {
    const t = plan(MONTAG);
    const liste = t.segmente
      .filter((s) => s.eintragId && (s.art === "einsatz" || s.art === "besichtigung"))
      .map((s) => ({
        id: s.eintragId as string,
        block: s.block,
        reihenfolge: MONTAG.find((e) => e.id === s.eintragId)?.reihenfolge ?? 0,
        start: s.start,
        ende: s.ende,
      }));
    // 11:45 liegt im Puffer des Vormittags (11:30–12:00)
    expect(ablage(liste, PLANUNG, 705, "")).toMatchObject({ block: "vormittag", nachEintragId: undefined });
  });
});
