# Entwurf: Vorschlag an Speicherstadt/haben

> Nur ein Entwurf. Wird erst nach Freigabe durch den Inhaber als Issue eröffnet.

**Titel:** REST-API: Angebot festschreiben und Antwort des Kunden setzen

**Text:**

Wir nutzen Haben für einen kleinen Dienstleistungsbetrieb und binden ein eigenes Werkzeug für Anfragen, Angebote und
Termine über die REST-API und „Eigene Seiten“ an. Kunden nehmen Angebote dort online an. Zwei Schritte gehen dafür bisher
nur in der Oberfläche:

1. **Angebotsentwurf festschreiben.** Vorschlag: `POST /angebote/{id}/festschreiben` mit eigenem Recht
   (`angebote:festschreiben`), ruft `finalizeQuote` auf. Analog zu `POST /rechnungen/{id}/festschreiben` nur für
   Entwürfe mit externer Referenz, also aus der API, damit ein Token keine von Hand angelegten Entwürfe festschreibt.
   Idempotent; `422` mit den Hinweisen aus `quoteIssues`. Angebote werden nicht gebucht, das Risiko ist deshalb kleiner
   als bei Rechnungen.
2. **Antwort des Kunden festhalten.** Vorschlag: `POST /angebote/{id}/antwort` mit `{ decision: "angenommen" |
   "abgelehnt" | null, choices?: number[] }` und eigenem Recht (`angebote:antwort`), ruft `setQuoteDecision` auf. Ohne
   das steht ein online angenommenes Angebot in Haben bis zur Rechnung auf „offen“.

Beides ruft nur vorhandene Funktionen auf, ohne Änderung an Datenbank oder Triggern; das Änderungsprotokoll zeigt den
Token als Akteur. Eine Umsetzung mit Tests (Rechte, Fehlerfälle, OpenAPI, ein Ablauf von Angebot bis Rechnung) liegt in
unserem Fork vor; gern als Pull Request, wenn ihr die Richtung mitgehen wollt, oder angepasst an eure Benennung.
