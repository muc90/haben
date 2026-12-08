import { definePlugin } from "nitro";
import { env } from "../env.ts";

const fehler = (error: unknown) => console.error(`Einrichtungscode: Prüfung fehlgeschlagen (${error instanceof Error ? error.name : "unbekannt"})`);

// Solange es kein Konto gibt, steht der Einrichtungscode im Log; nur im Innenteil. Das Modul erst hier laden, damit eine
// falsche Umgebung zuerst von umgebung.ts gemeldet wird und der Kundenteil es nie lädt. Ohne zu warten, wie in Haben.
export default definePlugin(() => {
  if (env().teil !== "innen") return;
  void import("../setup-code.ts").then(({ announceSetupCode }) => announceSetupCode()).catch(fehler);
});
