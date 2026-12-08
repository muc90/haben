// Holt die OpenAPI-Beschreibung der laufenden Haben-Instanz und erzeugt daraus die TypeScript-Typen.
// Aufruf: HABEN_API_URL=http://app:3000 bun run haben:typen
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const verzeichnis = resolve(dirname(fileURLToPath(import.meta.url)), "../haben-api");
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

function lauf(befehl: string, argumente: string[], cwd?: string): void {
  const ergebnis = spawnSync(befehl, argumente, { stdio: "inherit", cwd });
  if (ergebnis.status !== 0) process.exit(ergebnis.status ?? 1);
}

// openapi-typescript braucht die JavaScript-Schnittstelle von TypeScript 5; im Repository liegt TypeScript 7. Darum läuft es aus einem
// Ordner außerhalb des Repositories, wo bunx TypeScript 5 selbst mitbringt (die Version steht in package.json)
const version = "7.13.0";
lauf("bunx", [`openapi-typescript@${version}`, jsonDatei, "-o", typenDatei], tmpdir());
// Einheitliches Format, damit Biome die erzeugten Dateien nicht beanstandet
lauf("bunx", ["biome", "format", "--write", jsonDatei, typenDatei]);
console.log(`Typen geschrieben nach ${verzeichnis}`);
