-- Erzeugt mit db:generate, die Datenumwandlung von Hand ergänzt (Spec Angebotsblatt §3): ein Bereich gehört zu genau einer Leistung,
-- Leistungen und freie Zeilen teilen sich eine Reihenfolge je Angebot. Preise und Mengen bleiben unverändert.
ALTER TABLE "innen"."angebot" ADD COLUMN "einleitung" text;--> statement-breakpoint
ALTER TABLE "innen"."angebot" ADD COLUMN "schluss" text;--> statement-breakpoint
ALTER TABLE "innen"."angebot_bereich" ADD COLUMN "leistung_id" uuid;--> statement-breakpoint
ALTER TABLE "innen"."angebot_bereich" ADD COLUMN "notiz" text;--> statement-breakpoint
ALTER TABLE "innen"."angebot_position" ADD COLUMN "mass" text;--> statement-breakpoint
ALTER TABLE "innen"."kalkulation" ADD COLUMN "reihenfolge" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "innen"."kalkulation" ADD COLUMN "text" text;--> statement-breakpoint
-- Je Bereich und Leistung seiner Positionen eine Zeile; nr 1 = erste Leistung nach der Reihenfolge der Positionen, sie behält den Bereich
CREATE TEMP TABLE "bereich_leistung" AS
SELECT p."bereich_id", p."leistung_id", gen_random_uuid() AS "neu_id",
	row_number() OVER (PARTITION BY p."bereich_id" ORDER BY min(p."reihenfolge"), min(l."reihenfolge"), p."leistung_id") AS "nr"
FROM "innen"."angebot_position" p JOIN "innen"."leistung" l ON l."id" = p."leistung_id"
GROUP BY p."bereich_id", p."leistung_id";--> statement-breakpoint
UPDATE "innen"."angebot_bereich" b SET "leistung_id" = bl."leistung_id"
FROM "bereich_leistung" bl WHERE bl."bereich_id" = b."id" AND bl."nr" = 1;--> statement-breakpoint
-- Jede weitere Leistung bekommt eine Kopie des Bereichs (Art, Name, Ebene, Zuschläge, Reihenfolge gleich) mit ihren Positionen
INSERT INTO "innen"."angebot_bereich" ("id", "angebot_id", "leistung_id", "art", "name", "ebene", "zuschlaege", "reihenfolge")
SELECT bl."neu_id", b."angebot_id", bl."leistung_id", b."art", b."name", b."ebene", b."zuschlaege", b."reihenfolge"
FROM "bereich_leistung" bl JOIN "innen"."angebot_bereich" b ON b."id" = bl."bereich_id" WHERE bl."nr" > 1;--> statement-breakpoint
UPDATE "innen"."angebot_position" p SET "bereich_id" = bl."neu_id"
FROM "bereich_leistung" bl
WHERE bl."nr" > 1 AND p."bereich_id" = bl."bereich_id" AND p."leistung_id" = bl."leistung_id";--> statement-breakpoint
DROP TABLE "bereich_leistung";--> statement-breakpoint
-- Positionen je Bereich lückenlos durchzählen (nach dem Aufteilen fehlen die der anderen Leistung)
UPDATE "innen"."angebot_position" p SET "reihenfolge" = n."nr"
FROM (SELECT "id", row_number() OVER (PARTITION BY "bereich_id" ORDER BY "reihenfolge", "id") - 1 AS "nr" FROM "innen"."angebot_position") n
WHERE n."id" = p."id";--> statement-breakpoint
-- Leere Bereiche: Leistung der ersten Kalkulation des Angebots nach der Reihenfolge der Leistungen; ohne Kalkulation fallen sie weg
UPDATE "innen"."angebot_bereich" b SET "leistung_id" = (
	SELECT k."leistung_id" FROM "innen"."kalkulation" k JOIN "innen"."leistung" l ON l."id" = k."leistung_id"
	WHERE k."angebot_id" = b."angebot_id" ORDER BY l."reihenfolge", l."id" LIMIT 1
)
WHERE b."leistung_id" IS NULL;--> statement-breakpoint
DELETE FROM "innen"."angebot_bereich" WHERE "leistung_id" IS NULL;--> statement-breakpoint
ALTER TABLE "innen"."angebot_bereich" ALTER COLUMN "leistung_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "innen"."angebot_bereich" ADD CONSTRAINT "angebot_bereich_leistung_id_leistung_id_fk" FOREIGN KEY ("leistung_id") REFERENCES "innen"."leistung"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Eine Zählung je Angebot: erst die Leistungen (nach ihrer Reihenfolge), dann Zusatz-, dann optionale Zeilen, je in alter Reihenfolge
UPDATE "innen"."kalkulation" k SET "reihenfolge" = n."nr"
FROM (
	SELECT k2."id", row_number() OVER (PARTITION BY k2."angebot_id" ORDER BY l."reihenfolge", l."id") - 1 AS "nr"
	FROM "innen"."kalkulation" k2 JOIN "innen"."leistung" l ON l."id" = k2."leistung_id"
) n
WHERE n."id" = k."id";--> statement-breakpoint
UPDATE "innen"."angebot_zeile" z SET "reihenfolge" = n."nr"
FROM (
	SELECT z2."id",
		(SELECT count(*) FROM "innen"."kalkulation" k WHERE k."angebot_id" = z2."angebot_id")
			+ row_number() OVER (PARTITION BY z2."angebot_id" ORDER BY z2."art" = 'optional', z2."reihenfolge" NULLS LAST, z2."id") - 1 AS "nr"
	FROM "innen"."angebot_zeile" z2
) n
WHERE n."id" = z."id";--> statement-breakpoint
-- Bereiche zählen innerhalb ihrer Leistung lückenlos
UPDATE "innen"."angebot_bereich" b SET "reihenfolge" = n."nr"
FROM (
	SELECT "id", row_number() OVER (PARTITION BY "angebot_id", "leistung_id" ORDER BY "reihenfolge", "id") - 1 AS "nr"
	FROM "innen"."angebot_bereich"
) n
WHERE n."id" = b."id";
