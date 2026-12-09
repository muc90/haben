-- Von Hand geschrieben: Die Fensterreinigung rechnet nach Typen; die Preise legt der Inhaber selbst fest.
UPDATE "innen"."leistung" SET "eingabe_einheit" = 'typen' WHERE "schluessel" = 'fenster';
--> statement-breakpoint
INSERT INTO "innen"."leistung_typ" ("leistung_id", "schluessel", "name", "einheit", "reihenfolge")
SELECT l."id", t."schluessel", t."name", t."einheit", t."reihenfolge"
FROM "innen"."leistung" l
CROSS JOIN (VALUES
	('klein', 'Fenster klein', 'stueck', 1),
	('normal', 'Fenster normal', 'stueck', 2),
	('gross', 'Fenster groß oder bodentief', 'stueck', 3),
	('tuer', 'Balkon- oder Terrassentür', 'stueck', 4),
	('schiebetuer', 'Hebeschiebetür', 'stueck', 5),
	('dach', 'Dachfenster', 'stueck', 6),
	('gelaender', 'Glasgeländer', 'm2', 7),
	('vordach', 'Vordach', 'm2', 8),
	('sonstiges', 'Schaufenster oder Sonstiges', 'm2', 9)
) AS t("schluessel", "name", "einheit", "reihenfolge")
WHERE l."schluessel" = 'fenster';
