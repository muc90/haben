# Architektur-Notiz: Betriebssoftware für Tectovia

Stand: 08.12.2026, Entwurf vor dem ersten Code, überarbeitet nach Prüfung des Haben-Codes

## 1. Worum es geht

Tectovia wird eine GmbH für Außenreinigung: Glasflächen und Solaranlagen. Am Anfang arbeitet nur der Gründer,
später vielleicht ein bis zwei Mitarbeiter.

Gesucht ist **ein System** für Kunden, Angebote, Einsätze, Rechnungen und Buchhaltung, das den deutschen
Steuergesetzen und der GoBD entspricht. Es soll kein Gespann aus zwei Programmen sein, die sich abgleichen
müssen, wie bei der Kombination aus eigenem CRM und Lexware.

Die `tectovia-app` dient **nicht** als Vorlage, weder für das Design noch für die Abläufe. Die Abläufe kommen von
etablierter Software für Fensterputzer und Außendienst (Jobber, Squeegee, ServiceM8). Sie sollen bewusst einfach
bleiben.

## 2. Begriffe: Buchhaltung, CRM, ERP

| Begriff | Frage, die er beantwortet | Bei Tectovia | Wo |
|---|---|---|---|
| **Buchhaltung** | Was muss das Finanzamt über das Geld wissen? | Rechnungen festschreiben, Belege, Bank, Umsatzsteuer, Bilanz, E-Bilanz | **Haben** |
| **CRM** (Kundenbeziehung) | Wer ist Kunde, was will er, wie bleibt er Kunde? | Anfragen, Kunden, Objekte, Angebote nachfassen, Erinnerung „Reinigung fällig“, Bewertungsbitte | **Betrieb** (Kunden selbst in Haben) |
| **ERP** (Betriebsplanung) | Wie, wann und womit wird die Arbeit erledigt? | Einsätze, Touren, Termine, später Mitarbeiter, Arbeitszeit, Fahrzeug, Material, Nachkalkulation | **Betrieb** |

Ein Dienstleister dieser Größe braucht kein volles ERP mit Lager, Einkauf und Produktion. Die Branche nennt den
benötigten Teil „Field Service Management“ oder „Handwerkersoftware“: CRM und Einsatzplanung in einem.
Genau das ist die App **Betrieb**.

## 3. Grundentscheidungen

Überarbeitet am 08.12.2026 nach der Prüfung des Haben-Codes (Abschnitt 9). Die erste Fassung sah eine gemeinsame
Datenbank vor. Das ist verworfen, Begründung in 9.1.

1. **Haben ist der Kern** für Kunden, Angebote, Rechnungen und Buchhaltung. Der Fork bleibt nah am Original
   (`Speicherstadt/haben`), damit Updates zu Steuern und ELSTER weiter übernommen werden können.
   **Am Code von Haben wird so wenig wie möglich geändert.** Ausnahme seit 08.12.2026: zwei Erweiterungen der
   REST-API (Angebot festschreiben, Antwort des Kunden setzen), in eigenen Dateien mit eigenen Tests; Details in
   `docs/superpowers/specs/2026-12-08-betrieb-v1-design.md`, Abschnitt 10a.
2. **Betrieb ist eine eigene App mit eigener Datenbank.** Sie liegt im selben Repo (`apps/betrieb`), läuft auf
   demselben Server und in derselben `compose.yml`, bekommt aber eine eigene Postgres-Datenbank. Haben
   selbst sieht genau das vor: CRM, Projekt- und Teamplanung gehören laut Roadmap „in eigene Werkzeuge“, die
   über die REST-API angebunden werden.
3. **Betrieb spricht mit Haben nur über die REST-API `/api/v1`.** Es gibt keinen direkten Zugriff auf die
   Haben-Datenbank, weder lesend noch schreibend. Die API ist versioniert und bleibt stabil, auch wenn Haben als
   Beta sein Datenmodell ändert. Jeder Aufruf steht mit dem Token als Akteur im Audit-Log von Haben.
4. **Jede Information gibt es genau einmal.** Betrieb speichert von Haben-Daten nur die **ID** (Kunde, Angebot,
   Rechnung, wiederkehrende Rechnung) und liest den Rest beim Anzeigen live über die API. Es wird nichts kopiert
   und nichts abgeglichen. Das unterscheidet die Lösung von der Lexware-Variante.
5. **Eine Zwischenschicht** (`apps/betrieb/src/haben/`) ist die einzige Stelle, die die API kennt. Sie nutzt die
   OpenAPI-Beschreibung von Haben (`/api/v1/openapi.json`) für typsichere Aufrufe.
6. **Festschreiben bleibt in Haben.** Betrieb legt Angebote und Rechnungen als **Entwurf** an. Geprüft, festgeschrieben
   und versendet wird in Haben mit einem Klick. Das ist eine bewusste Sicherung: Eine Rechnung entsteht nie ohne
   Blick darauf.
7. **Eine Oberfläche über „Eigene Seiten“.** Betrieb wird in Haben unter Einstellungen › Eigene Seiten ins Menü
   eingehängt. Haben zeigt die Seite dann neben dem eigenen Menü an, ohne dass Haben-Code geändert wird. Auf dem
   Handy wird Betrieb direkt geöffnet.
8. **Anmeldung:** Zum Start hat Betrieb eine eigene einfache Anmeldung (Passkey). Mit dem ersten Mitarbeiter
   kommt ein gemeinsamer Anmeldedienst (OIDC, z. B. Authelia). Haben läuft dann im SSO-Modus und gibt nur der
   Gruppe „Inhaber“ Zugang; Mitarbeiter sehen nur Betrieb.
9. **Mobil zuerst:** Betrieb wird vor Ort auf dem Handy benutzt (Objekt aufnehmen, Fotos, Einsatz abschließen).
   Haben bleibt die Büro-Oberfläche.
10. **Lizenz:** Für die eigene Nutzung ist die AGPL unproblematisch. Sollte Betrieb je verkauft oder als SaaS
    angeboten werden, muss der Quellcode offengelegt werden.

## 4. Zuständigkeiten

| Daten | Liegt in | Betrieb darf (über die REST-API) |
|---|---|---|
| Kunde (Kontakt, Adresse, Kundennummer) | Haben | lesen, anlegen, ändern (`kontakte:schreiben`) |
| Angebot | Haben | lesen, Entwürfe anlegen und ändern (`angebote:entwuerfe`) |
| Rechnung | Haben | lesen inkl. Zahlstand und PDF, Entwürfe anlegen, PDF anhängen (`rechnungen:entwuerfe`) |
| Rechnung aus Angebot | Haben | erzeugen (`POST /angebote/{id}/rechnung`) |
| Wiederkehrende Rechnung | Haben | lesen; anlegen und ändern (`rechnungen:vorlagen-*`) |
| Artikel und Preise (€/m² Glas, €/Modul) | Haben, Artikelkatalog | lesen; Pflege in Haben |
| Buchungen, Steuern, Bank | Haben | nichts |
| Objekt (Adresse des Einsatzorts, Flächen, Zugang) | Betrieb | alles |
| Anfrage | Betrieb | alles |
| Auftrag (einmalig oder mit Intervall) | Betrieb | alles |
| Einsatz (Termin, Checkliste, Fotos, Notiz) | Betrieb | alles |

## 5. Datenmodell Betrieb (erste Version)

```
Kunde (Haben) 1─n Objekt 1─n Fläche
                    │
Anfrage ──► Angebot (Haben) ──► Auftrag 1─n Einsatz 1─n Foto
                                   │            │
                                   │            └─► Rechnung (Haben)
                                   └─► wiederkehrende Rechnung (Haben), optional
```

- **Objekt:** Verweis auf den Kunden in Haben, Adresse, Geo-Koordinaten, Zugang und Hinweise (Leiter, Hubsteiger,
  Wasseranschluss, Schlüssel), Fotos.
- **Fläche:** zum Objekt gehörend; Art (Glas innen/außen, Wintergarten, Solar auf Dach oder Freifläche), Menge
  (m² oder Anzahl Module), Höhe oder Etage, Verschmutzungsgrad.
- **Anfrage:** Kanal (Website, Telefon, WhatsApp, E-Mail, manuell), Kontaktdaten, Wunsch, Status (neu,
  Besichtigung, Angebot verschickt, gewonnen, verloren).
- **Auftrag:** Verweis auf Objekt und angenommenes Angebot in Haben. Die zu reinigenden Flächen werden aus dem
  Objekt ausgewählt. Intervall: einmalig oder alle n Wochen bzw. Monate, mit Saison-Fenster (z. B. Solar März bis
  Oktober). Abrechnung: pro Einsatz oder über eine verknüpfte wiederkehrende Rechnung in Haben.
- **Einsatz:** Termin, Status (geplant, verschoben, erledigt, abgesagt), Checkliste, Vorher- und Nachher-Fotos,
  Notiz, optional Unterschrift. Verweis auf die Rechnung in Haben, sobald es eine gibt.

**Reinigen und Abrechnen sind getrennt.** Wann gereinigt wird (Einsätze im Auftrag), ist unabhängig davon, wann
abgerechnet wird (Rechnung je Einsatz oder wiederkehrende Rechnung in Haben). Beides ist nur verknüpft.

## 6. Abläufe

**Neukunde**
1. Anfrage kommt herein (Formular auf der Website über einen Webhook, Rest von Hand).
2. Bei Bedarf eine Besichtigung: Objekt und Flächen mit Fotos anlegen.
3. Angebot erzeugen: Flächen × Preise aus dem Artikelkatalog ergeben Positionen, gegliedert nach Objekt bzw.
   Fläche (Überschriften, Zwischensummen). Betrieb legt den Entwurf über die API an; in Haben wird er geprüft,
   festgeschrieben und versendet.
4. Das Angebot wird angenommen; daraus wird ein Auftrag mit Intervall angelegt.

**Wiederkehrend**
1. Betrieb zeigt fällige Einsätze nach Woche und Gegend. Bei Regen wird verschoben.
2. Einsatz vor Ort abschließen: Fotos, Checkliste, erledigt.
3. Rechnung: entweder „Rechnung aus Einsatz“ (über Haben) oder sie läuft schon über die wiederkehrende Rechnung
   in Haben.

**In Haben angelegt, in Betrieb sichtbar**
Wird eine wiederkehrende Rechnung direkt in Haben angelegt, zeigt Betrieb sie beim Kunden. Gibt es keinen
verknüpften Auftrag, erscheint der Hinweis: „Abrechnung vorhanden, keine Einsätze geplant. Jetzt planen?“

## 7. Betrieb (Infrastruktur)

- Ein Server. Die `compose.yml` von Haben wird um die Dienste `betrieb` und `betrieb-db` ergänzt, später um
  den Anmeldedienst.
- Eigene Subdomain, z. B. `betrieb.example.de` neben `haben.example.de`. Das ist Pflicht für „Eigene Seiten“, mit
  dem Header `Content-Security-Policy: frame-ancestors https://haben.example.de`.
- Das API-Token für Haben liegt nur auf dem Server von Betrieb, nie im Browser. Es bekommt nur die Rechte aus
  Abschnitt 4, **nicht** `rechnungen:festschreiben`. Es gilt höchstens ein Jahr, also eine Erinnerung zum
  Erneuern einplanen.
- Fotos im eigenen Dateispeicher von Betrieb. Das Backup sichert Haben (eigenes Backup-Skript) und Betrieb (Datenbank
  und Fotos) getrennt, aber im selben Lauf.
- Backup vor jedem Update von Haben (Hinweis in dessen README).

## 8. Umfang der ersten Version

**In Version 1:** Objekte mit Flächen, Anfragen (manuell und über das Website-Formular), Angebot aus Flächen über
Haben, Aufträge mit Intervall, Einsatzliste und Kalender, Abschluss eines Einsatzes mit Fotos, Rechnung aus einem
Einsatz über Haben, Anzeige der Haben-Daten beim Kunden.

**Bewusst noch nicht:** WhatsApp, Telefonanbindung, Routenoptimierung, Wetter-Automatik, Mitarbeiter und
Zeiterfassung, Kundenportal, Material und Fahrzeug, KI.

## 9. Ergebnis der Prüfung im Haben-Code (08.12.2026)

Geprüft am Fork `muc90/haben`, Stand `a780683` vom 07.12.2026, anhand von `docs/` und des Codes.

### 9.1 Gemeinsame Datenbank: verworfen

- Haben schützt seine Datenbank streng: GoBD-Sperren als Postgres-Trigger, Hash-Kette im Audit-Log, Siegel und
  getrennte Rollen für App und Migration (`docs/architektur.md`, `docs/architektur-datenmodell.md`).
- Die Integritätsprüfung von Haben vergleicht den Katalog mit einem Sollbestand und meldet selbst angelegte Objekte.
  Fremde Tabellen in derselben Datenbank würden diesen Nachweis mindestens verwässern.
- Das Datenmodell ist Beta und ändert sich; die REST-API dagegen ist versioniert.
- Haben sieht für CRM, Projekt- und Teamplanung ausdrücklich eigene Werkzeuge mit REST-API vor (`docs/roadmap.md`,
  „Bewusst nicht“).

**Folge:** eigene Datenbank für Betrieb, Verbindung nur über die REST-API (Abschnitt 3).

### 9.2 Prüfliste

| Frage | Ergebnis |
|---|---|
| Wie lassen sich Angebote und Rechnungen von außen erzeugen? | **REST-API `/api/v1`** mit Token und Rechten je Bereich (`docs/api.md`). Angebote und Rechnungen als Entwurf, Rechnung aus Angebot, wiederkehrende Rechnungen, Kontakte, Artikel, Zeiteinträge, PDF-Anhänge. OpenAPI unter `/api/v1/openapi.json`. Festschreiben über die API nur für bereits bezahlte Rechnungen; sonst in Haben. |
| Unterpositionen in Rechnung und Angebot? | **Ja, als Gliederung:** Überschrift über Positionen (Gruppe), Zwischensumme, „Preis ausblenden“ für Paketpreise und gegliederte Nummerierung 1, 2.1, 2.2 (`docs/rechnungen.md`, „Überschriften, Zwischensummen und Paketpreise“). Über die API mit `heading`, `subtotalAfter` und `hidePrice`. Echte verschachtelte Positionen mit eigenem Preis je Ebene gibt es nicht. Korrektur zu einer früheren Annahme: `parent_id` betrifft nur den Privatanteil bei Belegen, nicht Rechnungspositionen. |
| Liefert die API alles, was Betrieb anzeigen will? | **Ja:** Rechnungen nach Kunde und Vorlage filterbar (`contactId`, `recurringId`), mit Zahlstand (`paid`, `open`, `listStatus`); Angebote mit Status (offen, angenommen, abgerechnet …); wiederkehrende Rechnungen mit nächstem Termin und Status. |
| OIDC-Anmeldung? | **Ja**, als SSO-Modus (`OIDC_ONLY=true`, `docs/installation-sso.md`). Entweder nur SSO oder nur lokal, kein gemischter Modus. Rollen nur Inhaber und Steuerberatung. |
| Artikelkatalog für Preise? | **Ja**, mit Einheiten, eigenen Einheiten und Preisen, über die API lesbar und schreibbar (`artikel:*`). |
| Entwürfe vor dem Festschreiben? | **Ja.** Alles aus der API ist Entwurf, bis es in Haben festgeschrieben wird. |
| Einbindung in die Oberfläche von Haben? | **Ja, über „Eigene Seiten“** (`docs/eigene-seiten.md`): Menüeintrag mit Rahmen oder neuem Tab. Bedingung: eigene Subdomain und `frame-ancestors`. Haben gibt der Seite bewusst keine Sitzung mit. |
| Schema neben Haben in derselben Datenbank? | Nicht mehr nötig, siehe 9.1. |

### 9.3 Nebenbefunde, die für Tectovia wichtig sind

- **§ 35a EStG:** Haben kann auf Rechnung, Angebot und wiederkehrender Rechnung den Anteil der Arbeits-, Maschinen-
  und Fahrtkosten ausweisen. Privatkunden können diesen Anteil steuerlich geltend machen, etwa bei Fensterreinigung
  als haushaltsnaher Dienstleistung. Ob das im Einzelfall gilt, klärt die Steuerberatung.
- **Zeiteinträge** gibt es mit Stundensatz je Kunde und „Abrechnen“. Für Arbeit, die nach Aufwand abgerechnet wird,
  könnte Betrieb Einsatzzeiten dorthin schicken (`POST /leistungen`).
- **Grenzen wiederkehrender Rechnungen:** ohne Bestellnummer, Lieferanschrift (also ohne eigene Objektadresse),
  Rabatte und Anhänge (`docs/rechnungen.md`, „Grenzen“). Für Wartungsverträge mit Objektadresse auf der Rechnung ist
  „Rechnung je Einsatz aus Betrieb“ deshalb eventuell der bessere Weg. Das wird bei den Funktionen entschieden.
- **Keine Benachrichtigung von Haben an Betrieb** (keine ausgehenden Webhooks). Betrieb liest beim Anzeigen live;
  für Hinweise wie „Rechnung bezahlt“ fragt ein kleiner Zeitplan regelmäßig ab.

### 9.4 Noch offen

- [ ] Testlauf: ein bis zwei Wochen Jobber oder Squeegee und zum Vergleich PlanCraft mit erfundenen Kunden. Danach
      Abschnitt 5 und 6 anpassen.
- [ ] Funktionen der ersten Version gemeinsam festlegen (Abschnitt 8 ist bisher nur ein Vorschlag).
- [ ] Mit einer lokalen Haben-Instanz die API einmal ausprobieren: Angebot mit Überschriften aus Betrieb anlegen,
      in Haben festschreiben, Rechnung daraus erzeugen.
