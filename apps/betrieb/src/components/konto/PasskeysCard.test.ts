// Angelehnt an apps/web/src/components/PasskeysCard.test.ts (Haben): Zeilen, Namen, Dialog. Hinzufügen und Entfernen im Browser prüft der Inhaber.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PASSKEY_NAME_MAX } from "../../lib/passkey-name.ts";

const passkeys = vi.hoisted(() => ({ list: [] as { id: string; name: string | null; createdAt: Date }[], email: "inhaber@example.de" }));
vi.mock("../../lib/auth-client.ts", () => ({
  authClient: { useListPasskeys: () => ({ data: passkeys.list }), useSession: () => ({ data: { user: { email: passkeys.email } } }) },
  fehlertext: (_e: unknown, ersatz: string) => ersatz,
}));

const { PasskeysCard } = await import("./PasskeysCard.tsx");
const { PasskeyNameInhalt } = await import("./PasskeyNameDialog.tsx");
const { KontoBereich } = await import("./KontoBereich.tsx");

const knoepfe = (html: string) => [...html.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map((m) => m[1]);
const zeilen = (html: string) =>
  html
    .split('class="history-row"')
    .slice(1)
    .map((zeile) => zeile.slice(0, zeile.indexOf("</div></div>", zeile.indexOf('class="actions"'))));
const passkey = (id: string, name: string | null) => ({ id, name, createdAt: new Date("2026-11-30T10:00:00Z") });

describe("Karte Passkeys", () => {
  it("jede Zeile hat „Umbenennen“ vor „Entfernen“, ein Passkey ohne Namen heißt „Passkey“, mit Anlegedatum", () => {
    passkeys.list = [passkey("a", "Safari auf iPhone"), passkey("b", null)];
    const html = renderToStaticMarkup(createElement(PasskeysCard));
    expect(zeilen(html).map(knoepfe)).toEqual([
      ["Umbenennen", "Entfernen"],
      ["Umbenennen", "Entfernen"],
    ]);
    expect(html).toContain("Safari auf iPhone");
    expect(html).toContain(">Passkey</span>");
    expect(html).toContain("angelegt 30.11.2026");
    expect(html).toContain('aria-label="Passkey „Safari auf iPhone“ umbenennen"');
    expect(html).toContain('aria-label="Passkey „Passkey“ entfernen"');
    expect(knoepfe(html).at(-1)).toBe("Passkey hinzufügen");
  });

  it("ohne Passkey steht ein Hinweis und der Knopf „Passkey hinzufügen“", () => {
    passkeys.list = [];
    const html = renderToStaticMarkup(createElement(PasskeysCard));
    expect(html).toContain("Noch kein Passkey.");
    expect(knoepfe(html)).toEqual(["Passkey hinzufügen"]);
  });
});

describe("Bereich Konto", () => {
  it("zeigt die E-Mail des Kontos nur lesend über den Passkeys", () => {
    passkeys.list = [];
    const html = renderToStaticMarkup(createElement(KontoBereich));
    expect(html).toContain("inhaber@example.de");
    expect(html).not.toContain("<input");
    expect(html.indexOf("inhaber@example.de")).toBeLessThan(html.indexOf("Passkeys</h3>"));
  });
});

describe("Namensdialog", () => {
  const render = (target: Parameters<typeof PasskeyNameInhalt>[0]["target"]) =>
    renderToStaticMarkup(createElement(PasskeyNameInhalt, { target, save: async () => {}, onDone: () => {}, onClose: () => {} }));

  it("Hinzufügen: Feld „Name“ mit dem Vorschlag, Höchstlänge aus der Konstante, ohne Autofill", () => {
    const html = render({ kind: "add", name: "Firefox auf Linux" });
    expect(html).toContain('<h2 id="passkey-name-titel">Passkey hinzufügen</h2>');
    expect(html).toMatch(/<label[^>]*>Name<\/label>/);
    const input = html.match(/<input[^>]*>/)?.[0];
    expect(input).toContain('value="Firefox auf Linux"');
    expect(input).toContain(`maxlength="${PASSKEY_NAME_MAX}"`);
    expect(input).toContain('autocomplete="off"');
    expect(html).toContain(`Höchstens ${PASSKEY_NAME_MAX} Zeichen.`);
    expect(knoepfe(html)).toEqual(["Abbrechen", "Hinzufügen"]);
  });

  it("Umbenennen: derselbe Dialog mit dem bisherigen Namen", () => {
    const html = render({ kind: "rename", id: "a", name: "Betrieb" });
    expect(html).toContain("Passkey umbenennen</h2>");
    expect(html.match(/<input[^>]*>/)?.[0]).toContain('value="Betrieb"');
    expect(knoepfe(html)).toEqual(["Abbrechen", "Umbenennen"]);
  });
});
