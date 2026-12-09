import { definePlugin } from "nitro";
import { env } from "../env.ts";

const ERSTER_LAUF_MS = 10_000;
const ABSTAND_MS = 60_000;

async function lauf(): Promise<void> {
  try {
    const [{ hintergrundLaufGeschuetzt }, { db }] = await Promise.all([import("../anfragen/hintergrund.ts"), import("../db/index.ts")]);
    await hintergrundLaufGeschuetzt(db);
  } catch (error) {
    console.error("Hintergrundlauf: Start fehlgeschlagen", { fehler: error instanceof Error ? error.name : typeof error });
  }
}

// Nur im Innenteil und nie unter vitest. Die Timer halten den Prozess nicht am Leben (unref).
export default definePlugin(() => {
  if (env().teil !== "innen" || process.env.VITEST) return;
  setTimeout(() => {
    void lauf();
    setInterval(() => void lauf(), ABSTAND_MS).unref();
  }, ERSTER_LAUF_MS).unref();
});
