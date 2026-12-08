-- Von Hand geschrieben: Startdaten. Preise und Zuschläge legt der Inhaber selbst fest.
INSERT INTO "innen"."leistung" ("schluessel", "name", "eingabe_einheit", "reihenfolge") VALUES
	('fenster', 'Fensterreinigung', 'm2', 1),
	('wintergarten', 'Wintergartenreinigung', 'm2', 2),
	('solar', 'Solarreinigung', 'modul', 3),
	('stein', 'Steinreinigung', 'm2', 4),
	('dachrinne', 'Dachrinnenreinigung', 'meter', 5);
--> statement-breakpoint
INSERT INTO "innen"."anfahrt" ("id", "inklusive_km", "startort") VALUES (1, 20, 'Hausham');
