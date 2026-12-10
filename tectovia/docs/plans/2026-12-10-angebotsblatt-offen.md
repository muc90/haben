# Angebotsblatt: offene Punkte und Ergebnisse

- **Anrede vor der Einleitung (Task 3):** Haben setzt vor `intro` eines Angebots keine Anrede. Geprüft im Quelltext von Haben:
  `packages/dokumente/templates/layout-basis.typ`, `einleitung()` druckt nur die Einleitung; eine Anrede (`salutation`) gibt es nur
  bei Mahnungen. Darum beginnt `VORGABE_EINLEITUNG` jetzt mit „Guten Tag,“ und einer Leerzeile. Offen: einmal in der
  Haben-Vorschau (`/angebote/{id}/vorschau`) mit echtem Entwurf ansehen (nicht im Browser geprüft).
