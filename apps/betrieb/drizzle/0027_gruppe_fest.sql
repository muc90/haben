ALTER TABLE "innen"."kalkulation" ADD COLUMN "fest_haupt_leistung_id" uuid;--> statement-breakpoint
ALTER TABLE "innen"."kalkulation" ADD CONSTRAINT "kalkulation_fest_haupt_leistung_id_leistung_id_fk" FOREIGN KEY ("fest_haupt_leistung_id") REFERENCES "innen"."leistung"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Schon festgeschriebene und ersetzte Angebote: die Gruppe, wie Betrieb sie bisher gezeigt und an Haben geschickt hat (nach den
-- Einstellungen von heute; Unterleistungen gibt es erst seit Migration 0024). Gruppe nur, wenn die Hauptleistung im selben Angebot
-- steckt und selbst keine Unterleistung ist (wie hauptJeKalkulation).
UPDATE "innen"."kalkulation" k
SET "fest_haupt_leistung_id" = h."leistung_id"
FROM "innen"."angebot" a, "innen"."leistung" lk, "innen"."kalkulation" h, "innen"."leistung" lh
WHERE a."id" = k."angebot_id"
  AND a."status" <> 'entwurf'
  AND lk."id" = k."leistung_id"
  AND h."angebot_id" = k."angebot_id"
  AND h."leistung_id" = lk."haupt_leistung_id"
  AND h."id" <> k."id"
  AND lh."id" = h."leistung_id"
  AND lh."haupt_leistung_id" IS NULL;
