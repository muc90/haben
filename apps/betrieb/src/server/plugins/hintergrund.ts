import { definePlugin } from "nitro";
import { env } from "../env.ts";

const ERSTER_LAUF_MS = 10_000;
const ABSTAND_MS = 60_000;

// Nur im Innenteil und nie unter vitest. Die Timer halten den Prozess nicht am Leben (unref).
export default definePlugin(() => {
  if (env().teil !== "innen" || process.env.VITEST) return;
  const lauf = () => void import("../anfragen/hintergrund.ts").then(async (m) => m.hintergrundLaufGeschuetzt((await import("../db/index.ts")).db));
  setTimeout(() => {
    lauf();
    setInterval(lauf, ABSTAND_MS).unref();
  }, ERSTER_LAUF_MS).unref();
});
