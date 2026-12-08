import { definePlugin } from "nitro";
import { startPruefung } from "../env.ts";

// Der Kundenteil startet nicht, wenn HABEN_API_TOKEN oder BETRIEB_AUTH_SECRET gesetzt sind
export default definePlugin(() => {
  startPruefung();
});
