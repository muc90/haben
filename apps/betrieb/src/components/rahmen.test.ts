import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { einklappenErlaubt } from "../lib/navigation-zustand.ts";
import { fokusNachEscape, weiter, wegNachKlick } from "../lib/flyout-logik.ts";
import { Auswahl } from "./Auswahl.tsx";
import { InnenRahmen } from "./InnenRahmen.tsx";
import { ConfirmDialogInhalt } from "./ConfirmDialog.tsx";
import { Meldung } from "./einstellungen/felder.tsx";
import { NavVarianten, aktiverBereich, eingangAktiv } from "./NavLeiste.tsx";
import { EinfacherVerweis, type VerweisKomponente } from "./verweis.tsx";
import { KundeRahmen } from "./KundeRahmen.tsx";
import { InnenFehler, InnenNichtGefunden, KundeFehler, StandardFehler } from "./Fehlerseite.tsx";
import { UngueltigerLink } from "./UngueltigerLink.tsx";

const links = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]*)"/g)].map((m) => m[1]);

const Verweis: VerweisKomponente = ({ to, children }) => createElement("a", { href: to }, children);

describe("InnenRahmen", () => {
  const html = renderToStaticMarkup(
    createElement(InnenRahmen, { habenUrl: "http://haben.test", pfad: "/einstellungen", onAbmelden: () => {} }, createElement("p", null, "Inhalt")),
  );
  const voll = html.slice(html.indexOf("nav-variante-voll"), html.indexOf("nav-variante-rail"));
  const rail = html.slice(html.indexOf("nav-variante-rail"));

  it("zeigt Marke, Start und Einstellungen und markiert die aktuelle Seite", () => {
    expect(html).toContain('<nav class="nav" aria-label="Hauptnavigation">');
    expect(html).toContain('<span class="brand-text">Betrieb</span>');
    // Gruppe Einstellungen mit Bereichen; ohne ?bereich ist Leistungen aktiv
    expect(voll).toContain('role="group" aria-label="Einstellungen"');
    expect(voll).toMatch(/<a href="\/einstellungen\?bereich=leistungen" class="nav-link" data-status="active" aria-current="page">Leistungen<\/a>/);
    expect(voll).toContain('href="/einstellungen?bereich=verbindung"');
    expect(voll).toContain('href="/einstellungen?bereich=anfahrt"');
    expect(voll).toContain('href="/einstellungen?bereich=konto"');
    expect(voll).toContain("Start</a>");
    expect(voll.match(/aria-current/g)).toHaveLength(1);
    expect(html).toContain("Inhalt");
  });

  it("führt Eingang mit Symbol direkt unter Start und markiert ihn auf dem Eingang und den Seiten der Anfragen", () => {
    expect(voll).toMatch(/Start<\/a><a href="\/eingang" class="nav-link"><svg[^>]*data-icon="mail"[^>]*>.*?<\/svg>Eingang<\/a>/);
    expect(rail).toMatch(/Start<\/span><\/a><a href="\/eingang" class="nav-link nav-rail-link nav-tip-anker" aria-label="Eingang">/);
    expect(eingangAktiv("/eingang")).toBe(true);
    expect(eingangAktiv("/anfragen/neu")).toBe(true);
    expect(eingangAktiv("/anfragen/11111111-1111-4111-8111-111111111111")).toBe(true);
    expect(eingangAktiv("/")).toBe(false);
    expect(eingangAktiv("/einstellungen")).toBe(false);
    const aufEingang = renderToStaticMarkup(
      createElement(NavVarianten, { pfad: "/anfragen/neu", eingeklappt: false, onToggleCollapse: () => {}, onAbmelden: () => {}, Verweis: EinfacherVerweis }),
    );
    expect(aufEingang).toMatch(/<a href="\/eingang"[^>]*aria-current="page"/);
  });

  it("zeigt statt des Buchstabens das Tectovia-Zeichen und daneben den Namen", () => {
    expect(html).toMatch(/class="brand[^"]*"[^>]*><svg class="tv-mark"[^>]*role="img" aria-label="Tectovia"/);
    expect(html).not.toContain("brand-mark");
    expect(html).toContain("#D9A05B");
  });

  it("zeigt die Zahl am Eingang nur über 0, ohne Hilfstechnik zu stören, und nennt sie im Namen des Links", () => {
    const leiste = (eingangWartet?: number) =>
      renderToStaticMarkup(
        createElement(NavVarianten, {
          pfad: "/",
          eingeklappt: false,
          onToggleCollapse: () => {},
          onAbmelden: () => {},
          Verweis: EinfacherVerweis,
          eingangWartet,
        }),
      );
    for (const keine of [undefined, 0, -1]) expect(leiste(keine)).not.toContain("nav-zahl");
    expect(leiste(0)).not.toContain("warten auf Antwort");
    const mit = leiste(3);
    // ausgeklappt und eingeklappt je einmal, beide mit Namen samt Zahl
    expect(mit.match(/<span class="nav-zahl" aria-hidden="true">3<\/span>/g)).toHaveLength(2);
    expect(mit.match(/aria-label="Eingang, 3 warten auf Antwort"/g)).toHaveLength(2);
  });

  it("verlinkt Haben und bietet Abmelden an, ausgeklappt mit Text", () => {
    expect(links(html)).toContain("http://haben.test");
    expect(voll).toContain("Zu Haben</a>");
    expect(voll).toContain("Abmelden</button>");
  });

  it("hat eine eingeklappte Fassung mit Namen und Hinweisen je Symbol", () => {
    for (const name of ["Start", "Eingang", "Zu Haben", "Abmelden"]) {
      expect(rail).toContain(`aria-label="${name}"`);
      expect(rail).toContain(`<span class="nav-tip" aria-hidden="true">${name}</span>`);
    }
  });

  it("zeigt die Gruppe ausgeklappt als Zeile mit Symbol, Name und Pfeil; offen, wenn sie die aktuelle Seite enthält (gewollte Abweichung von Haben)", () => {
    expect(voll).toMatch(
      /<button type="button" class="nav-link nav-gruppe-knopf" aria-expanded="true"[^>]*><svg[^>]*data-icon="settings".*?nav-gruppe-text">Einstellungen<\/span><svg[^>]*data-icon="chevron-down"/,
    );
    const zu = renderToStaticMarkup(createElement(NavVarianten, { pfad: "/", eingeklappt: false, onToggleCollapse: () => {}, onAbmelden: () => {}, Verweis }));
    expect(zu).toMatch(/nav-gruppe-knopf" aria-expanded="false"/);
    expect(zu).toMatch(/class="nav-gruppe-links" hidden=""/);
  });

  it("hat die Darstellung (System, Hell, Dunkel) ausgeklappt als Knopf und eingeklappt als Flyout", () => {
    expect(voll).toMatch(/class="nav-theme-label">Darstellung<\/span>/);
    expect(voll).toMatch(/class="modus-text">System<\/span>/);
    expect(voll).not.toContain("Darstellung ·");
    expect(voll).toMatch(/nav-theme-knopf" aria-expanded="false"/);
    expect(rail).toMatch(/aria-label="Darstellung"[^>]*>/);
    expect(rail).toContain('role="listbox"');
    for (const m of ["System", "Hell", "Dunkel"]) expect(rail).toContain(`<span class="modus-text">${m}</span>`);
  });

  it("hat eingeklappt für Einstellungen ein Flyout: Symbol mit aria-expanded/aria-controls, Bereiche als Links, zu", () => {
    expect(rail).toMatch(/<button[^>]*class="nav-link nav-rail-trigger"[^>]*aria-expanded="false"[^>]*aria-label="Einstellungen"/);
    expect(rail).toMatch(/<div id="[^"]*" class="nav-flyout" role="group" aria-label="Einstellungen" hidden="">/);
    const flyout = rail.slice(rail.indexOf("nav-flyout"));
    for (const bereich of ["verbindung", "leistungen", "anfahrt", "konto"]) expect(flyout).toContain(`href="/einstellungen?bereich=${bereich}"`);
  });

  it("hat den Einklappknopf mit aria-expanded, Kürzel und Namen für die ausgeklappte Leiste", () => {
    expect(voll).toMatch(/<button[^>]*aria-expanded="true"[^>]*aria-keyshortcuts="Control\+B Meta\+B"/);
    expect(voll).toContain("<kbd>Strg</kbd><kbd>B</kbd>");
  });

  it("beschriftet den Knopf eingeklappt mit „Seitenleiste ausklappen“ und zeigt das Kürzel im Hinweis", () => {
    const eingeklappt = renderToStaticMarkup(
      createElement(NavVarianten, {
        pfad: "/",
        eingeklappt: true,
        onToggleCollapse: () => {},
        onAbmelden: () => {},
        Verweis,
      }),
    );
    expect(eingeklappt).toContain('aria-label="Seitenleiste ausklappen"');
    expect(eingeklappt).toContain('Seitenleiste ausklappen <span class="kuerzel"><kbd>Strg</kbd><kbd>B</kbd></span>');
    expect(eingeklappt).toMatch(/aria-expanded="false"/);
  });

  it("hat am Handy den Menü-Knopf mit aria-expanded und aria-controls auf die Liste", () => {
    expect(html).toMatch(/<button[^>]*class="nav-toggle"[^>]*aria-expanded="false"[^>]*aria-controls="hauptmenue"/);
    expect(html).toContain('id="hauptmenue"');
    expect(html).toContain("Menü</button>");
  });

  it("hat den Knopf „Suche“ unter der Marke, vor „Menü“ und außerhalb des rollenden Menüs, mit Kürzeln und Hinweis", () => {
    const marke = html.indexOf('class="brand-text"');
    const suche = html.indexOf('class="nav-suche nav-tip-anker"');
    expect(suche).toBeGreaterThan(marke);
    expect(suche).toBeLessThan(html.indexOf('class="nav-toggle"'));
    expect(suche).toBeLessThan(html.indexOf('id="hauptmenue"'));
    const knopf = html.slice(suche, html.indexOf("</button>", suche));
    expect(knopf).toContain('aria-keyshortcuts="Control+K Meta+K /"');
    expect(knopf).toContain('data-icon="search"');
    expect(knopf).toContain('<span class="nav-suche-text">Suche</span>');
    expect(knopf).toContain('<span aria-hidden="true" class="kuerzel nav-kbd"><kbd>Strg</kbd><kbd>K</kbd></span>');
    expect(knopf).toContain('<span class="nav-tip" aria-hidden="true">Suche <span class="kuerzel"><kbd>Strg</kbd><kbd>K</kbd></span>');
    // Geschlossen steht die Schnellsuche nicht im Dokument
    expect(html).not.toContain("ss-dialog");
  });
});

describe("InnenRahmen ohne Adresse von Haben", () => {
  it("zeigt „Zu Haben“ nur, wenn eine Adresse gesetzt ist", () => {
    for (const habenUrl of ["", undefined]) {
      expect(renderToStaticMarkup(createElement(InnenRahmen, { habenUrl, pfad: "/", onAbmelden: () => {} }))).not.toContain("Zu Haben");
    }
  });
});

describe("KundeRahmen", () => {
  const html = renderToStaticMarkup(createElement(KundeRahmen, { titel: "Dein Angebot" }, createElement("p", null, "Inhalt")));

  it("verlinkt Impressum und Datenschutz auf www.tectovia.de", () => {
    expect(links(html)).toContain("https://www.tectovia.de/impressum/");
    expect(links(html)).toContain("https://www.tectovia.de/datenschutz/");
  });

  it("enthält keinen Link auf einen Innenpfad", () => {
    for (const href of links(html)) expect(href).toMatch(/^https:\/\//);
    expect(html).toContain("<h1");
    expect(html).toContain("Dein Angebot");
  });
});

describe("Dokument", () => {
  it('setzt lang="de" im Wurzelelement', () => {
    expect(readFileSync(new URL("../routes/__root.tsx", import.meta.url), "utf8")).toContain('<html lang="de">');
  });
});

describe("Auswahl", () => {
  it("verbindet Feldname und Auswahlliste", () => {
    const html = renderToStaticMarkup(createElement(Auswahl, { label: "Art", name: "art", optionen: [["a", "Eins"]] }));
    const id = /<select[^>]*\sid="([^"]*)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`for="${id}"`);
    expect(html).toContain('<option value="a">Eins</option>');
  });
});

describe("Ansprache im Kundenteil", () => {
  it("duzt nicht: weder Rahmen noch Seiten enthalten du, dich, dir, dein", () => {
    const text = [renderToStaticMarkup(createElement(UngueltigerLink)), renderToStaticMarkup(createElement(KundeRahmen, { titel: "Titel" }))].join(" ");
    expect(text).not.toMatch(/\b(du|dich|dir|dein\w*)\b/i);
    expect(text).toContain("Bitte melden Sie sich bei mir");
  });
});

describe("Rückfragen und Rückmeldungen", () => {
  it("Rückfrage zum Entfernen: Frage mit Objekt, Abbrechen zuerst, Aktion rot und benannt", () => {
    const html = renderToStaticMarkup(
      createElement(
        ConfirmDialogInhalt,
        { title: "Zuschlag „2. OG“ entfernen?", confirmLabel: "Entfernen", danger: true, onConfirm: () => {}, onClose: () => {} },
        createElement("p", null, "Folgen"),
      ),
    );
    expect(html).toContain("<h2");
    const mitId = renderToStaticMarkup(
      createElement(ConfirmDialogInhalt, { title: "t", confirmLabel: "Entfernen", onConfirm: () => {}, onClose: () => {}, bodyId: "koerper" }, "x"),
    );
    expect(mitId).toContain('id="koerper" class="confirm-dialog-body"');
    expect(html).toContain("Zuschlag „2. OG“ entfernen?");
    expect(html.indexOf("Abbrechen")).toBeLessThan(html.indexOf("Entfernen"));
    expect(html).toContain('class="btn btn-destructive"');
    expect(html).not.toContain(">OK<");
  });

  it("zeigt „Gespeichert.“ als Status-Banner mit Symbol, Fehler als Hinweis; kein Toast", () => {
    const ok = renderToStaticMarkup(createElement(Meldung, { art: "ok" }, "Gespeichert."));
    expect(ok).toMatch(/<div role="status" class="banner banner-ok"><svg.*<\/svg><span>Gespeichert\.<\/span><\/div>/);
    expect(renderToStaticMarkup(createElement(Meldung, { art: "fehler" }, "Fehler"))).toContain('role="alert" class="banner banner-danger"');
  });
});

describe("Strg+B", () => {
  it("wirkt nur am Desktop, nicht in Feldern und nicht über einem Dialog", () => {
    expect(einklappenErlaubt({ desktop: true, imFeld: false, imDialog: false })).toBe(true);
    expect(einklappenErlaubt({ desktop: false, imFeld: false, imDialog: false })).toBe(false);
    expect(einklappenErlaubt({ desktop: true, imFeld: true, imDialog: false })).toBe(false);
    expect(einklappenErlaubt({ desktop: true, imFeld: false, imDialog: true })).toBe(false);
  });
});

describe("Flyout-Zustand (Logik von NavFlyout)", () => {
  it("Klick auf das Symbol öffnet, ein zweiter schließt; ein überfahrenes Flyout heftet der Klick an", () => {
    expect(wegNachKlick(null, 1)).toBe("klick");
    expect(wegNachKlick(null, 0)).toBe("tastatur");
    expect(wegNachKlick("klick", 1)).toBeNull();
    expect(wegNachKlick("zeiger", 1)).toBe("klick");
    expect(wegNachKlick("zeiger", 0)).toBe("tastatur");
  });

  it("Esc legt den Fokus zurück auf das Symbol, wenn er im Flyout lag", () => {
    expect(fokusNachEscape(true)).toBe("symbol");
    expect(fokusNachEscape(false)).toBe("bleibt");
  });

  it("Pfeiltasten wandern im Kreis von Link zu Link", () => {
    const fokus: string[] = [];
    const el = (name: string) => ({ focus: () => fokus.push(name) }) as unknown as HTMLElement;
    const liste = [el("a"), el("b"), el("c")];
    vi.stubGlobal("document", { activeElement: liste[2] });
    weiter(liste, 1);
    vi.stubGlobal("document", { activeElement: liste[0] });
    weiter(liste, -1);
    vi.unstubAllGlobals();
    expect(fokus).toEqual(["a", "c"]);
  });

  it("markiert den aktiven Bereich der Einstellungen genau einmal", () => {
    expect(aktiverBereich("/einstellungen", "anfahrt")).toBe("anfahrt");
    expect(aktiverBereich("/einstellungen", "konto")).toBe("konto");
    expect(aktiverBereich("/einstellungen", undefined)).toBe("leistungen");
    expect(aktiverBereich("/einstellungen/leistungen/fenster", undefined)).toBe("leistungen");
    expect(aktiverBereich("/", undefined)).toBeNull();
  });
});

describe("Fehlerseiten", () => {
  it("zeigt im Innenteil ein Banner mit Symbol, deutschem Text und Knopf zum erneuten Versuch", () => {
    const html = renderToStaticMarkup(createElement(InnenFehler, { onNeuLaden: () => {} }));
    expect(html).toContain('role="alert" class="banner banner-danger"');
    expect(html).toContain("<svg");
    expect(html).toContain("Etwas ist schiefgelaufen");
    expect(html).toContain("Erneut versuchen");
  });

  it("„Nicht gefunden“ im Innenteil wie in Haben: Überschrift, Erklärung, Knopf zurück", () => {
    const zurueck = createElement("a", { href: "/eingang", className: "btn" }, "Zum Eingang");
    const html = renderToStaticMarkup(createElement(InnenNichtGefunden, { titel: "Anfrage nicht gefunden", text: "Gibt es nicht.", zurueck }));
    expect(html).toContain('<div class="nicht-gefunden"><h1>Anfrage nicht gefunden</h1><p class="muted">Gibt es nicht.</p><div class="actions">');
    expect(links(html)).toEqual(["/eingang"]);
  });

  it("die Seite einer Anfrage und einer Leistung nutzen die Seite „Nicht gefunden“", () => {
    for (const datei of ["../routes/_innen/anfragen/$id.tsx", "../routes/_innen/einstellungen/leistungen.$schluessel.tsx"]) {
      const quelle = readFileSync(new URL(datei, import.meta.url), "utf8");
      expect(quelle).toMatch(/notFoundComponent: \(\) => \(\s*<InnenNichtGefunden/);
    }
  });

  it("Fehler bei Preis und Minuten der Fenstertypen sind rot (feld-fehler)", () => {
    const quelle = readFileSync(new URL("./einstellungen/TypenKarte.tsx", import.meta.url), "utf8");
    const meldungen = [...quelle.matchAll(/<small[^>]*role="alert"[^>]*>/g)].map((m) => m[0]);
    expect(meldungen).toHaveLength(2);
    for (const m of meldungen) expect(m).toContain('className="feld-fehler"');
  });

  it("zeigt im Kundenteil einen neutralen Text in Sie-Form ohne Verweise in die App", () => {
    const html = renderToStaticMarkup(createElement(KundeFehler));
    expect(html).toContain("Bitte versuchen Sie es");
    expect(links(html).every((l) => l?.startsWith("https://www.tectovia.de/"))).toBe(true);
    expect(html).not.toMatch(/Haben|Betrieb|Einstellungen|anmelden/i);
  });

  it("die Standard-Fehlerseite verrät nichts vom Innenteil", () => {
    const html = renderToStaticMarkup(createElement(StandardFehler));
    expect(html).not.toMatch(/Haben|Betrieb|Einstellungen|anmelden|<a /i);
  });
});

describe("Handy-Variablen", () => {
  const nav = readFileSync(new URL("../styles/nav.css", import.meta.url), "utf8");
  const innen = readFileSync(new URL("../styles/innen.css", import.meta.url), "utf8");
  it("Vorgaben stehen vor der Handy-Regel und innen.css überschreibt sie nicht", () => {
    const vorgabe = nav.indexOf("--main-pad-x: 40px");
    const handy = nav.indexOf("--main-pad-x: 16px");
    expect(vorgabe).toBeGreaterThan(-1);
    expect(handy).toBeGreaterThan(vorgabe);
    expect(innen).not.toMatch(/--main-pad-x:|--nav-height:/);
  });
});
