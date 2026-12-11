// Der Kundenteil ist aus dem Internet erreichbar. Was seine Routen laden, darf nie Haben, Mail, Anmeldung, PDF-Bau oder die Module
// des Innenteils für Angebote und Plantafel erreichen: Prüft die relativen Importe ab jeder Route unter /k und /api/kunde.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const VERBOTEN = [
  /^server\/haben\//,
  /^server\/mail\//,
  /^server\/auth\.ts$/,
  /^server\/angebote\//,
  /^server\/pdf\//,
  /^server\/plan\//,
  /^server\/versand\/(?!ablage\.ts$)/,
  /^server\/einstellungen\/(?!schema\.ts$)/,
];

function dateienIn(ordner: string): string[] {
  return readdirSync(ordner).flatMap((name) => {
    const pfad = join(ordner, name);
    return statSync(pfad).isDirectory() ? dateienIn(pfad) : [pfad];
  });
}

/** Relative Importe einer Datei, ohne reine Typ-Importe (die verschwinden beim Bauen) */
function importe(datei: string): string[] {
  const text = readFileSync(datei, "utf8");
  const treffer = [
    ...text.matchAll(/^\s*(?:import|export)\s+(?!type\s)(?:[^"';]*?\sfrom\s+)?["'](\.[^"']+)["']/gm),
    ...text.matchAll(/import\(\s*["'](\.[^"']+)["']\s*\)/g),
  ];
  return treffer.map((m) => resolve(dirname(datei), (m[1] as string).replace(/\?.*$/, ""))).filter((p) => existsSync(p) && statSync(p).isFile());
}

function erreichbar(start: string[]): Set<string> {
  const gesehen = new Set<string>();
  const offen = [...start];
  while (offen.length > 0) {
    const datei = offen.pop() as string;
    if (gesehen.has(datei)) continue;
    gesehen.add(datei);
    if (/\.(ts|tsx)$/.test(datei)) offen.push(...importe(datei));
  }
  return gesehen;
}

describe("Grenze des Kundenteils", () => {
  it("die Routen unter /k und /api/kunde laden kein Modul des Innenteils", () => {
    const routen = [...dateienIn(join(SRC, "routes/k")), ...dateienIn(join(SRC, "routes/api/kunde"))];
    expect(routen.some((r) => r.includes("/k/a/"))).toBe(true);
    const geladen = [...erreichbar(routen)].map((p) => relative(SRC, p));
    expect(geladen).toContain("server/kunde/angebot.ts");
    expect(geladen.filter((p) => VERBOTEN.some((v) => v.test(p)))).toEqual([]);
  });
});
