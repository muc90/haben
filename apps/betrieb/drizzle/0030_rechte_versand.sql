-- Von Hand geschrieben. Rechte für die Tabellen von Versand und Annahme und die Startwerte der Rechtstexte.
-- betrieb_innen bekommt die neuen Tabellen über ALTER DEFAULT PRIVILEGES (0001) automatisch; betrieb_kunde bekommt seit 0002 nichts
-- automatisch (aus dem Internet erreichbar) und braucht je Tabelle und Spalte eine ausdrückliche Freigabe. Weder UPDATE noch DELETE:
-- Was der Kunde einträgt, ändert nur der Innenteil. innen.rechtstext bleibt für betrieb_kunde unerreichbar (kein Recht auf das Schema innen).

GRANT SELECT ON kunde.versand, kunde.terminvorschlag, kunde.buchung, kunde.annahme, kunde.meldung TO betrieb_kunde;
--> statement-breakpoint
-- Die technische Sperre „eine Buchung pro Termin“: Der Kunde trägt den Termin ein, der Primärschlüssel (datum, block) entscheidet.
GRANT INSERT ON kunde.buchung TO betrieb_kunde;
--> statement-breakpoint
-- Nur die Spalten, die die Annahmeseite füllt; verarbeitet_am, haben_gemeldet_am, bestaetigt_am und angenommen_am setzt der Innenteil bzw. die Vorgabe.
GRANT INSERT (id, versand_id, weg, name, unterschrift, ip, sofort_beginnen, optionen, datum, block) ON kunde.annahme TO betrieb_kunde;
--> statement-breakpoint
GRANT INSERT (id, versand_id, art, name, text, ip) ON kunde.meldung TO betrieb_kunde;
--> statement-breakpoint
-- Startwerte: eine Zeile, bis die Anwältin die Texte geprüft hat und der Inhaber sie einträgt
INSERT INTO innen.rechtstext (id, agb, widerruf, datenschutz, geprueft)
VALUES (1, 'Platzhalter, noch nicht vom Anwalt geprüft', 'Platzhalter, noch nicht vom Anwalt geprüft', 'Platzhalter, noch nicht vom Anwalt geprüft', false)
ON CONFLICT (id) DO NOTHING;
