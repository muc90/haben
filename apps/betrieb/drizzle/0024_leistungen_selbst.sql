ALTER TABLE "innen"."leistung_typ" DROP CONSTRAINT "leistung_typ_einheit";--> statement-breakpoint
ALTER TABLE "innen"."leistung" ALTER COLUMN "eingabe_einheit" SET DEFAULT 'typen';--> statement-breakpoint
ALTER TABLE "innen"."leistung" ADD COLUMN "haupt_leistung_id" uuid;--> statement-breakpoint
ALTER TABLE "innen"."leistung" ADD COLUMN "start_art" text DEFAULT 'geschoss' NOT NULL;--> statement-breakpoint
ALTER TABLE "innen"."leistung" ADD COLUMN "gruppen_name" text DEFAULT 'Reinigung' NOT NULL;--> statement-breakpoint
ALTER TABLE "innen"."leistung_typ" ADD COLUMN "material_cent" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "innen"."leistung" ADD CONSTRAINT "leistung_haupt_leistung_id_leistung_id_fk" FOREIGN KEY ("haupt_leistung_id") REFERENCES "innen"."leistung"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innen"."leistung" ADD CONSTRAINT "leistung_start_art" CHECK ("innen"."leistung"."start_art" in ('geschoss', 'dach', 'aussen', 'wintergarten'));--> statement-breakpoint
ALTER TABLE "innen"."leistung_typ" ADD CONSTRAINT "leistung_typ_material" CHECK ("innen"."leistung_typ"."material_cent" >= 0);--> statement-breakpoint
ALTER TABLE "innen"."leistung_typ" ADD CONSTRAINT "leistung_typ_einheit" CHECK ("innen"."leistung_typ"."einheit" in ('stueck', 'm2', 'meter', 'pauschale'));--> statement-breakpoint
-- Von Hand geschrieben: Ab hier rechnet jede Leistung über Arten (leistung_typ). Jede Leistung mit einer einzigen Menge („menge“) bekommt
-- genau eine Art mit ihrem bisherigen Preis und ihren Minuten; Positionen, Favoriten, alte Eingaben (Phase 4) und Schnappschüsse der
-- Regeln zeigen danach auf diese Art. So rechnet jedes Angebot denselben Festpreis wie vorher, und ein Entwurf meldet kein „Neu rechnen?“.
UPDATE "innen"."leistung" SET "start_art" = CASE "schluessel"
	WHEN 'solar' THEN 'dach'
	WHEN 'dachrinne' THEN 'dach'
	WHEN 'stein' THEN 'aussen'
	WHEN 'wintergarten' THEN 'wintergarten'
	ELSE 'geschoss'
END;
--> statement-breakpoint
INSERT INTO "innen"."leistung_typ" ("leistung_id", "schluessel", "name", "einheit", "preis_cent", "minuten_je_10_einheiten", "reihenfolge")
SELECT l."id", a."schluessel", a."name", a."einheit", l."grundpreis_cent", l."minuten_je_10_einheiten", 1
FROM "innen"."leistung" l
CROSS JOIN LATERAL (
	SELECT
		CASE l."eingabe_einheit"
			WHEN 'modul' THEN 'modul'
			WHEN 'meter' THEN 'rinne'
			WHEN 'pauschale' THEN 'pauschale'
			ELSE CASE WHEN l."schluessel" = 'wintergarten' THEN 'glas' ELSE 'flaeche' END
		END AS "schluessel",
		CASE l."eingabe_einheit"
			WHEN 'modul' THEN 'Solarmodul'
			WHEN 'meter' THEN 'Dachrinne'
			WHEN 'pauschale' THEN 'Pauschale'
			ELSE CASE WHEN l."schluessel" = 'wintergarten' THEN 'Glasfläche' ELSE 'Fläche' END
		END AS "name",
		CASE l."eingabe_einheit" WHEN 'modul' THEN 'stueck' ELSE l."eingabe_einheit" END AS "einheit"
) a
WHERE l."eingabe_einheit" <> 'typen';
--> statement-breakpoint
UPDATE "innen"."angebot_position" p SET "art" = t."schluessel"
FROM "innen"."leistung" l
JOIN "innen"."leistung_typ" t ON t."leistung_id" = l."id"
WHERE p."leistung_id" = l."id" AND p."art" = 'menge' AND l."eingabe_einheit" <> 'typen';
--> statement-breakpoint
UPDATE "innen"."baustein_favorit" f SET "schluessel" = l."schluessel" || ':' || t."schluessel"
FROM "innen"."leistung" l
JOIN "innen"."leistung_typ" t ON t."leistung_id" = l."id"
WHERE f."schluessel" = l."schluessel" || ':menge' AND l."eingabe_einheit" <> 'typen';
--> statement-breakpoint
-- Alte Eingaben (Phase 4, noch nicht übernommen): „menge“ heißt jetzt wie die Art; eine Pauschale galt immer einmal
UPDATE "innen"."kalkulation" k SET "eingabe" = jsonb_set(
	k."eingabe",
	'{mengen}',
	CASE
		WHEN t."einheit" = 'pauschale' THEN jsonb_build_object(t."schluessel", 10)
		WHEN k."eingabe" -> 'mengen' ? 'menge' THEN (k."eingabe" -> 'mengen') - 'menge' || jsonb_build_object(t."schluessel", k."eingabe" -> 'mengen' -> 'menge')
		ELSE k."eingabe" -> 'mengen'
	END
)
FROM "innen"."leistung" l
JOIN "innen"."leistung_typ" t ON t."leistung_id" = l."id"
WHERE k."leistung_id" = l."id" AND l."eingabe_einheit" <> 'typen' AND jsonb_typeof(k."eingabe" -> 'mengen') = 'object';
--> statement-breakpoint
-- Schnappschüsse der Regeln im neuen Format: ohne Eingabeeinheit und Grundpreis, mit Startart, Arten mit Material 0
UPDATE "innen"."kalkulation" k SET "regeln" = (k."regeln" - 'leistung' - 'typen') || jsonb_build_object(
	'leistung', jsonb_build_object(
		'schluessel', k."regeln" -> 'leistung' -> 'schluessel',
		'startArt', l."start_art",
		'mindestpreisCent', k."regeln" -> 'leistung' -> 'mindestpreisCent',
		'ruestzeitMinuten', k."regeln" -> 'leistung' -> 'ruestzeitMinuten'
	),
	'typen', CASE
		WHEN t."id" IS NULL THEN coalesce(
			(SELECT jsonb_agg(x || '{"materialCent": 0}'::jsonb) FROM jsonb_array_elements(k."regeln" -> 'typen') x),
			'[]'::jsonb
		)
		ELSE jsonb_build_array(jsonb_build_object(
			'schluessel', t."schluessel",
			'name', t."name",
			'einheit', t."einheit",
			'preisCent', k."regeln" -> 'leistung' -> 'grundpreisCent',
			'materialCent', 0,
			'minutenJe10Einheiten', k."regeln" -> 'leistung' -> 'minutenJe10Einheiten',
			'aktiv', true
		))
	END
)
FROM "innen"."leistung" l
LEFT JOIN "innen"."leistung_typ" t ON t."leistung_id" = l."id" AND l."eingabe_einheit" <> 'typen'
WHERE k."leistung_id" = l."id" AND jsonb_typeof(k."regeln" -> 'leistung') = 'object';
--> statement-breakpoint
UPDATE "innen"."leistung" SET "eingabe_einheit" = 'typen', "grundpreis_cent" = 0, "minuten_je_10_einheiten" = 0 WHERE "eingabe_einheit" <> 'typen';
