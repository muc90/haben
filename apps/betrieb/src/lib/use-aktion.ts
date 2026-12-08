// Portiert aus apps/web/src/lib/use-action.ts (Haben), ohne die SSO-Ausnahme; Fehlertexte über fehlerText
import { useState } from "react";
import { fehlerText } from "./anfrage-seite.ts";

export type Meldung = { ton: "ok" | "danger"; text: string } | null;

/**
 * Zustand einer Aktion: `busy` sperrt die Knöpfe gegen Doppelklick, Fehler landen als Meldung auf der Seite statt still im
 * Nichts (keine Toasts). `run` liefert true, wenn die Arbeit ohne Fehler durchlief.
 */
export function useAktion() {
  const [busy, setBusy] = useState(false);
  const [meldung, setMeldung] = useState<Meldung>(null);

  async function run(arbeit: () => Promise<unknown>, erfolg?: string): Promise<boolean> {
    setBusy(true);
    setMeldung(null);
    try {
      await arbeit();
      if (erfolg) setMeldung({ ton: "ok", text: erfolg });
      return true;
    } catch (error) {
      setMeldung({ ton: "danger", text: fehlerText(error) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { busy, meldung, setMeldung, run };
}
