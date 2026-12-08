import { KundeRahmen } from "./KundeRahmen.tsx";

/** Seite für einen Kundenlink, der abgelaufen oder unvollständig ist; Ansprache wie auf der Website: Sie, der Inhaber in der Ich-Form */
export function UngueltigerLink() {
  return (
    <KundeRahmen titel="Dieser Link ist ungültig">
      <p>Dieser Link ist abgelaufen oder nicht vollständig. Bitte melden Sie sich bei mir, ich schicke Ihnen gern einen neuen.</p>
    </KundeRahmen>
  );
}
