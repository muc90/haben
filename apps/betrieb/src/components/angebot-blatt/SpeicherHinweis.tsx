import type { SpeicherStatus } from "../rechner/use-rechner-stand.ts";

/** „wird gespeichert …“, „✓ gespeichert“ oder der Fehler, wie in Phase 4 */
export function SpeicherHinweis({ status }: { status?: SpeicherStatus }) {
  if (!status) return null;
  const fehler = status.art === "fehler";
  return (
    <span className={fehler ? "rechner-status rechner-status-fehler" : "rechner-status"} aria-hidden={!fehler}>
      {fehler ? status.meldung : status.art === "speichert" ? "wird gespeichert …" : "✓ gespeichert"}
    </span>
  );
}
