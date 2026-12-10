import { describe, expect, it } from "vitest";
import { uhrzeit } from "./datum.ts";
import { tagesablauf } from "./tagesablauf.ts";
import { eintrag, fahrtWieImEntwurf, MONTAG, ORTE, PLANUNG } from "./testdaten.ts";
import { type Eintrag, type Planung, type Sperre, type TagErgebnis, type TagStatus, TAGSTATUS_LEER } from "./typen.ts";

const plan = (eintraege: Eintrag[], o: { planung?: Partial<Planung>; status?: Partial<TagStatus>; datum?: string; gesperrt?: Sperre } = {}) =>
  tagesablauf(
    o.datum ?? "2026-12-14",
    eintraege,
    { ...PLANUNG, ...o.planung },
    ORTE.Hausham,
    { ...TAGSTATUS_LEER, ...o.status },
    fahrtWieImEntwurf,
    o.gesperrt ?? null,
  );

/** Zeitachse als lesbare Zeilen, z. B. „einsatz hofer 8:00–9:35“ (ohne Puffer, den prüft puffer.test.ts) */
const achse = (t: TagErgebnis) =>
  t.segmente.filter((s) => s.art !== "puffer").map((s) => `${s.art}${s.eintragId ? ` ${s.eintragId}` : ""} ${uhrzeit(s.start)}–${uhrzeit(s.ende)}`);

describe("Mo 14.12. aus dem Entwurf", () => {
  it("Modus Ankunft: erster Termin zum Blockstart, Fahrt davor zählt nicht", () => {
    const t = plan(MONTAG);
    expect(achse(t)).toEqual([
      "fahrt 7:55–8:00",
      "einsatz hofer 8:00–9:35", // 75 Min. + 20 Min. Abbau
      "fahrt 9:35–9:50",
      "besichtigung rieder 9:50–10:20",
      "frei 10:20–11:30", // 70 Min.; danach 30 Min. Puffer
      "fahrt 11:41–12:00", // Miesbach → Schliersee vor der Pause, zählt nicht (Ankunft)
      "mittagspause mittag 12:00–13:00",
      "einsatz bichler 13:00–15:50",
      "frei 15:50–16:30",
    ]);
    expect(t.frei).toEqual({ vormittag: 70, nachmittag: 40 });
    expect(t.status).toEqual({ vormittag: "frei", nachmittag: "frei" });
    expect(t.gesperrt).toBeNull();
  });

  it("Fahrten tragen von/nach, Meter und Sekunden", () => {
    const t = plan(MONTAG);
    const fahrten = t.segmente.filter((s) => s.art === "fahrt").map((s) => s.fahrt);
    expect(fahrten).toEqual([
      { meter: 2000, sekunden: 300, geschaetzt: false, vonId: "start", nachId: "hofer" },
      { meter: 10000, sekunden: 900, geschaetzt: false, vonId: "hofer", nachId: "rieder" },
      { meter: 13000, sekunden: 1140, geschaetzt: false, vonId: "rieder", nachId: "bichler" },
    ]);
    expect(t.segmente.find((s) => s.eintragId === "bichler")?.block).toBe("nachmittag");
    expect(t.segmente.find((s) => s.art === "frei" && s.start === 620)?.vonOrt).toEqual(ORTE.Miesbach);
  });

  it("Modus Abfahrt: Fahrt beginnt zum Blockstart und zählt", () => {
    const t = plan(MONTAG, { planung: { zeitGiltFuer: "abfahrt" } });
    expect(achse(t)).toEqual([
      "fahrt 8:00–8:05",
      "einsatz hofer 8:05–9:40",
      "fahrt 9:40–9:55",
      "besichtigung rieder 9:55–10:25",
      "frei 10:25–11:30",
      "mittagspause mittag 12:00–13:00",
      "fahrt 13:00–13:19",
      "einsatz bichler 13:19–16:09",
      "frei 16:09–16:30",
    ]);
    expect(t.frei).toEqual({ vormittag: 65, nachmittag: 21 });
  });

  it("Mittagspause auf 11:00 liegt im Vormittag und nimmt ihm Zeit", () => {
    // Spec §5: 240 − 95 − 15 − 30 − 60 (Pause) − 30 (Puffer) = 10. Der Entwurf zeigt 40, weil er Pause und Puffer überlappen lässt.
    const mittag = eintrag({ id: "m1", art: "mittagspause", startMinuten: 660, dauerMinuten: 60 });
    const t = plan([...MONTAG, mittag]);
    expect(achse(t)).toEqual([
      "fahrt 7:55–8:00",
      "einsatz hofer 8:00–9:35",
      "fahrt 9:35–9:50",
      "besichtigung rieder 9:50–10:20",
      "mittagspause m1 11:00–12:00",
      "fahrt 12:41–13:00",
      "einsatz bichler 13:00–15:50",
      "frei 15:50–16:30",
    ]);
    expect(t.frei).toEqual({ vormittag: 10, nachmittag: 40 });
    expect(t.status.vormittag).toBe("voll");
  });

  it("Mittagspause gelöscht oder aus: keine Pause", () => {
    expect(achse(plan(MONTAG, { status: { mittagGeloescht: true } }))).not.toContain("mittagspause mittag 12:00–13:00");
    const aus = plan(MONTAG, { planung: { mittag: { an: false, ab: 720, minuten: 60 } } });
    expect(aus.segmente.some((s) => s.art === "mittagspause")).toBe(false);
  });

  it("gleiche Zeiten an einem Tag der Zeitumstellung (Minuten sind Wanduhr)", () => {
    const sa = plan(MONTAG, { datum: "2026-03-28" });
    expect(achse(sa)).toEqual(achse(plan(MONTAG)));
  });
});

describe("Lage um feste Einträge", () => {
  it("Blockiert 8:00–9:00: die Tour beginnt danach, freie Zeit schrumpft", () => {
    const werkstatt = eintrag({ id: "b1", art: "blockiert", startMinuten: 480, dauerMinuten: 60, titel: "Werkstatt" });
    const t = plan([...MONTAG, werkstatt]);
    expect(achse(t).slice(0, 5)).toEqual([
      "blockiert b1 8:00–9:00",
      "fahrt 9:00–9:05",
      "einsatz hofer 9:05–10:40",
      "fahrt 10:40–10:55",
      "besichtigung rieder 10:55–11:25",
    ]);
    // 240 − 60 − 5 − 95 − 15 − 30 − 30 (Puffer) = 5
    expect(t.frei.vormittag).toBe(5);
    expect(t.segmente.filter((s) => s.art === "frei" && s.block === "vormittag")).toEqual([]);
  });

  it("Blockiert ganzer Tag: nichts frei, nicht überbucht", () => {
    const t = plan([eintrag({ id: "b1", art: "blockiert", ganzerTag: true, dauerMinuten: 1, titel: "Messe" })]);
    expect(achse(t)).toEqual(["blockiert b1 8:00–17:00"]);
    expect(t.frei).toEqual({ vormittag: 0, nachmittag: 0 });
    expect(t.status).toEqual({ vormittag: "voll", nachmittag: "voll" });
  });

  it("Nachmittag beginnt nicht vor dem Nachmittagsstart, Fahrt vom letzten Ort des Vormittags", () => {
    const t = plan([MONTAG[0], MONTAG[2]], { planung: { zeitGiltFuer: "abfahrt" }, status: { mittagGeloescht: true } });
    expect(achse(t)).toContain("fahrt 13:00–13:11"); // Hausham (Hofer) → Schliersee
    expect(achse(t)).toContain("einsatz bichler 13:11–16:01");
  });

  it("Nachmittag ohne Vormittag fährt vom Startort", () => {
    const t = plan([MONTAG[2]], { status: { mittagGeloescht: true } });
    expect(achse(t).slice(0, 3)).toEqual(["frei 8:00–11:30", "fahrt 12:49–13:00", "einsatz bichler 13:00–15:50"]);
    expect(t.segmente.find((s) => s.art === "fahrt")?.fahrt?.vonId).toBe("start");
    expect(t.frei).toEqual({ vormittag: 210, nachmittag: 40 });
  });

  it("ohne Ort keine Fahrt", () => {
    const t = plan([eintrag({ id: "x", art: "einsatz", block: "vormittag", dauerMinuten: 40 })]);
    expect(achse(t)[0]).toBe("einsatz x 8:00–9:00");
  });
});

describe("Einsatz über den ganzen Tag", () => {
  const gross = eintrag({ id: "gross", art: "einsatz", block: "vormittag", dauerMinuten: 340, ganzerTag: true, ort: ORTE.Schliersee });

  it("6 Std. (inkl. Abbau) laufen um die Mittagspause herum", () => {
    const t = plan([gross]);
    expect(achse(t)).toEqual([
      "fahrt 7:49–8:00",
      "einsatz gross 8:00–12:00",
      "mittagspause mittag 12:00–13:00",
      "einsatz gross 13:00–15:00",
      "frei 15:00–16:30",
    ]);
    expect(t.segmente.filter((s) => s.eintragId === "gross").map((s) => s.block)).toEqual(["vormittag", "nachmittag"]);
    expect(t.frei).toEqual({ vormittag: 0, nachmittag: 90 });
    expect(t.status).toEqual({ vormittag: "voll", nachmittag: "voll" }); // für Kunden beide Blöcke belegt
  });

  it("mit Pause um 11:00 geht er nach der Pause gleich weiter", () => {
    const m = eintrag({ id: "m1", art: "mittagspause", startMinuten: 660, dauerMinuten: 60 });
    expect(achse(plan([gross, m])).slice(1, 4)).toEqual(["einsatz gross 8:00–11:00", "mittagspause m1 11:00–12:00", "einsatz gross 12:00–15:00"]);
  });

  it("zu lang: läuft über das Ende des Nachmittags", () => {
    const t = plan([{ ...gross, dauerMinuten: 520 }]);
    const letztes = t.segmente.filter((s) => s.eintragId === "gross").at(-1);
    expect(letztes?.ende).toBe(1020 + 60);
    expect(letztes?.ueberBlockende).toBe(60);
    expect(t.frei.nachmittag).toBe(-90);
    expect(t.status.nachmittag).toBe("ueberbucht");
  });
});

describe("Überbuchung", () => {
  it("läuft über das Blockende, wirft nicht und meldet die Minuten", () => {
    const a = eintrag({ id: "a", art: "einsatz", block: "vormittag", reihenfolge: 1, dauerMinuten: 150, ort: ORTE.Hausham });
    const b = eintrag({ id: "b", art: "einsatz", block: "vormittag", reihenfolge: 2, dauerMinuten: 60, ort: ORTE.Miesbach });
    const t = plan([b, a], { status: { mittagGeloescht: true } });
    expect(achse(t)).toEqual(["fahrt 7:55–8:00", "einsatz a 8:00–10:50", "fahrt 10:50–11:05", "einsatz b 11:05–12:25", "frei 13:00–16:30"]);
    expect(t.segmente.find((s) => s.eintragId === "b")?.ueberBlockende).toBe(25);
    expect(t.segmente.find((s) => s.eintragId === "a")?.ueberBlockende).toBeUndefined();
    expect(t.frei).toEqual({ vormittag: -55, nachmittag: 210 });
    expect(t.status).toEqual({ vormittag: "ueberbucht", nachmittag: "frei" });
  });
});

describe("Überbuchung mit Mittagspause (Review)", () => {
  const a = eintrag({ id: "a", art: "einsatz", block: "vormittag", reihenfolge: 1, dauerMinuten: 150, ort: ORTE.Hausham });
  const b = eintrag({ id: "b", art: "einsatz", block: "vormittag", reihenfolge: 2, dauerMinuten: 60, ort: ORTE.Miesbach });

  it("der überlaufende Eintrag rückt samt Fahrt hinter die Pause; über = Tour-Minuten nach Blockende ohne Pause", () => {
    const t = plan([a, b]);
    expect(achse(t)).toEqual([
      "fahrt 7:55–8:00",
      "einsatz a 8:00–10:50",
      "mittagspause mittag 12:00–13:00",
      "fahrt 13:00–13:15",
      "einsatz b 13:15–14:35",
      "frei 14:35–16:30",
    ]);
    // 15 Min. Fahrt + 80 Min. Einsatz nach 12:00; die Pause zählt nicht mit
    expect(t.segmente.find((s) => s.eintragId === "b")?.ueberBlockende).toBe(95);
    // 240 − 170 − 15 − 80 − 30 (Puffer) = −55, wie ohne Pause
    expect(t.frei.vormittag).toBe(-55);
    expect(t.status).toEqual({ vormittag: "ueberbucht", nachmittag: "frei" });
  });

  it("fehlt nur der Puffer, ist der Block voll, nicht überbucht", () => {
    const t = plan([{ ...a, dauerMinuten: 205 }]); // 8:00–11:45 inkl. Abbau
    expect(achse(t)).toContain("einsatz a 8:00–11:45");
    expect(t.segmente.find((s) => s.eintragId === "a")?.ueberBlockende).toBeUndefined();
    expect(t.frei.vormittag).toBe(-15);
    expect(t.status.vormittag).toBe("voll");
  });
});

describe("geteilter Einsatz (Review Focus 5)", () => {
  const teil1 = eintrag({ id: "t1", art: "einsatz", block: "vormittag", reihenfolge: 1, dauerMinuten: 180, ort: ORTE.Schliersee });
  const teil2 = eintrag({ id: "t2", art: "einsatz", block: "nachmittag", reihenfolge: 1, dauerMinuten: 150, ort: ORTE.Schliersee });

  it("zwei Teile am selben Tag verhalten sich wie zwei eigene Einsätze, je mit Abbau", () => {
    const t = plan([teil2, teil1]);
    expect(achse(t)).toEqual([
      "fahrt 7:49–8:00",
      "einsatz t1 8:00–11:20",
      "fahrt 11:55–12:00",
      "mittagspause mittag 12:00–13:00",
      "einsatz t2 13:00–15:50",
      "frei 15:50–16:30",
    ]);
    expect(t.frei).toEqual({ vormittag: 10, nachmittag: 40 });
    expect(t.status).toEqual({ vormittag: "voll", nachmittag: "frei" });
  });

  it("der zweite Teil an einem anderen Tag fährt vom Startort", () => {
    const t = plan([teil2], { datum: "2026-12-15" });
    expect(achse(t).slice(1, 4)).toEqual(["fahrt 11:49–12:00", "mittagspause mittag 12:00–13:00", "einsatz t2 13:00–15:50"]);
    expect(t.segmente.find((s) => s.art === "fahrt")?.fahrt?.vonId).toBe("start");
  });
});

describe("Blockstatus und gesperrte Tage", () => {
  it("von Hand voll/offen", () => {
    const voll = plan(MONTAG, { status: { vormittag: "voll" } });
    expect(voll.status).toEqual({ vormittag: "voll", nachmittag: "frei" });
    expect(voll.vonHand).toEqual({ vormittag: "voll", nachmittag: "auto" });
    const mittag = eintrag({ id: "m1", art: "mittagspause", startMinuten: 660, dauerMinuten: 60 });
    expect(plan([...MONTAG, mittag], { status: { vormittag: "offen" } }).status.vormittag).toBe("frei");
  });

  it("Feiertag, Ausfall und Abwesenheit", () => {
    const weihnacht = plan([], { datum: "2026-12-25" });
    expect(weihnacht.gesperrt).toBe("feiertag");
    expect(weihnacht.feiertagName).toBe("1. Weihnachtstag");
    expect(weihnacht.segmente).toEqual([]);
    expect(weihnacht.frei).toEqual({ vormittag: 0, nachmittag: 0 });
    expect(weihnacht.status).toEqual({ vormittag: "voll", nachmittag: "voll" });
    expect(plan(MONTAG, { status: { faelltAus: true } }).gesperrt).toBe("ausfall");
    expect(plan([], { gesperrt: "abwesenheit" }).gesperrt).toBe("abwesenheit");
  });

  it("Sonntag ist planbar wie der Samstag: nicht gesperrt, Mittagspause ab Werk, freie Kästchen", () => {
    const so = plan([], { datum: "2026-12-20" });
    const sa = plan([], { datum: "2026-12-19" });
    expect(so.gesperrt).toBeNull();
    expect(achse(so)).toEqual(achse(sa));
    expect(achse(so)).toEqual(["frei 8:00–11:30", "mittagspause mittag 12:00–13:00", "frei 13:00–16:30"]);
    expect(so.status).toEqual({ vormittag: "frei", nachmittag: "frei" });
  });

  it("leerer Arbeitstag: beide Blöcke frei minus Puffer, Mittagspause dazwischen", () => {
    const t = plan([], { datum: "2026-12-15" });
    expect(achse(t)).toEqual(["frei 8:00–11:30", "mittagspause mittag 12:00–13:00", "frei 13:00–16:30"]);
    expect(t.frei).toEqual({ vormittag: 210, nachmittag: 210 });
  });
});
