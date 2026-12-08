import { definePlugin } from "nitro";
import { env } from "../env.ts";

const fehler = (error: unknown) => console.error(`Einrichtungscode: Prüfung fehlgeschlagen (${error instanceof Error ? error.name : "unbekannt"})`);

// Solange es kein Konto gibt, steht der Einrichtungscode im Log; nur im Innenteil. Dieses Plugin ruft den Code nur im
// Innenteil ab. setup-code.ts selbst lädt auch der Kundenteil (die Auth-Routen binden es ein), es hat beim Laden aber keine
// Nebenwirkung: erzeugt und gelesen wird der Code erst bei Gebrauch. Eine falsche Umgebung meldet umgebung.ts zuerst. Ohne zu warten, wie in Haben.
export default definePlugin(() => {
  if (env().teil !== "innen") return;
  void import("../setup-code.ts").then(({ announceSetupCode }) => announceSetupCode()).catch(fehler);
});
