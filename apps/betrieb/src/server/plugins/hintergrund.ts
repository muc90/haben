import { definePlugin } from "nitro";
import { env } from "../env.ts";

const ERSTER_LAUF_MS = 10_000;
const ABSTAND_MS = 60_000;
const WETTER_ABSTAND_MS = 3_600_000;

async function lauf(): Promise<void> {
  try {
    const [{ hintergrundLaufGeschuetzt }, { db }] = await Promise.all([import("../anfragen/hintergrund.ts"), import("../db/index.ts")]);
    await hintergrundLaufGeschuetzt(db);
  } catch (error) {
    console.error("Hintergrundlauf: Start fehlgeschlagen", { fehler: error instanceof Error ? error.name : typeof error });
  }
}

/** Wetter stündlich; ein Fehler hier stört den Hintergrundlauf nicht (wetterLauf wirft nie, der Rest fängt der Aufrufer ab) */
async function wetter(): Promise<void> {
  try {
    const [{ wetterLauf }, { db }] = await Promise.all([import("../plan/wetter.ts"), import("../db/index.ts")]);
    await wetterLauf(db);
  } catch (error) {
    console.error("Wetterlauf: Start fehlgeschlagen", { fehler: error instanceof Error ? error.name : typeof error });
  }
}

// Nur im Innenteil und nie unter vitest. Die Timer halten den Prozess nicht am Leben (unref).
export default definePlugin(() => {
  if (env().teil !== "innen" || process.env.VITEST) return;
  // Der Dev-Server lädt Nitro-Plugins je Umgebung; die Zeitgeber laufen trotzdem nur einmal je Prozess
  const g = globalThis as { betriebHintergrund?: boolean };
  if (g.betriebHintergrund) return;
  g.betriebHintergrund = true;
  console.info("Hintergrundlauf: gestartet (Anfragen jede Minute, Wetter stündlich)");
  setTimeout(() => {
    void lauf();
    setInterval(() => void lauf(), ABSTAND_MS).unref();
    void wetter();
    setInterval(() => void wetter(), WETTER_ABSTAND_MS).unref();
  }, ERSTER_LAUF_MS).unref();
});
