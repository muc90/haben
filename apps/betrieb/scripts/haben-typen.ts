// Holt die OpenAPI-Beschreibung der laufenden Haben-Instanz und erzeugt daraus die TypeScript-Typen.
// Aufruf: HABEN_API_URL=http://app:3000 bun run haben:typen
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const verzeichnis = resolve(dirname(fileURLToPath(import.meta.url)), "../src/server/haben");
const basis = process.env.HABEN_API_URL;
if (!basis) {
  console.error("HABEN_API_URL fehlt");
  process.exit(1);
}

const antwort = await fetch(`${basis.replace(/\/+$/, "")}/api/v1/openapi.json`);
if (!antwort.ok) {
  console.error(`OpenAPI-Beschreibung nicht abrufbar: HTTP ${antwort.status}`);
  process.exit(1);
}
const beschreibung = await antwort.json();

mkdirSync(verzeichnis, { recursive: true });
const jsonDatei = resolve(verzeichnis, "openapi.json");
const typenDatei = resolve(verzeichnis, "api.d.ts");
writeFileSync(jsonDatei, `${JSON.stringify(beschreibung, null, 2)}\n`);

function lauf(befehl: string, argumente: string[]): void {
  const ergebnis = spawnSync(befehl, argumente, { stdio: "inherit" });
  if (ergebnis.status !== 0) process.exit(ergebnis.status ?? 1);
}

lauf("bunx", ["openapi-typescript", jsonDatei, "-o", typenDatei]);
// Einheitliches Format, damit Biome die erzeugten Dateien nicht beanstandet
lauf("bunx", ["biome", "format", "--write", jsonDatei, typenDatei]);
console.log(`Typen geschrieben nach ${verzeichnis}`);
