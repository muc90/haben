-- Von Hand geschrieben: Rechte für betrieb_kunde (aus dem Internet erreichbar) an den neuen Tabellen, je Tabelle ausdrücklich und so knapp wie möglich.
-- betrieb_innen bekommt alles automatisch über die Default Privileges aus 0001.

-- kunde.anfrage: Das Website-Formular legt Anfragen an. Kein SELECT (Daten anderer Kunden bleiben unlesbar), also ohne RETURNING; die App vergibt die ID.
-- Fremdschlüsselprüfungen von link, angabe und foto auf anfrage brauchen kein SELECT.
GRANT INSERT ON kunde.anfrage TO betrieb_kunde;
--> statement-breakpoint

-- kunde.link: Nachschlagen über den Hash. Anfrage und Hash legt der Formular-Endpunkt an (INSERT).
-- UPDATE nur auf die Spalten, die der Kundenablauf setzt; Hash, Zweck, Gültigkeit und Sperre bleiben dem Innenteil.
GRANT SELECT, INSERT ON kunde.link TO betrieb_kunde;
--> statement-breakpoint
GRANT UPDATE (erledigt_am, zuletzt_benutzt_am) ON kunde.link TO betrieb_kunde;
--> statement-breakpoint

-- kunde.angabe: Der Kunde trägt Mengen und Hinweise ein und korrigiert sie bis zum Abschluss; Löschen nicht nötig.
GRANT SELECT, INSERT, UPDATE ON kunde.angabe TO betrieb_kunde;
--> statement-breakpoint

-- kunde.foto: Der Kunde lädt Fotos hoch, sieht seine eigenen und entfernt eines wieder; ändern nicht nötig.
GRANT SELECT, INSERT, DELETE ON kunde.foto TO betrieb_kunde;
