ALTER TABLE "innen"."angebot" ADD COLUMN "anfahrt_regel" jsonb;--> statement-breakpoint
ALTER TABLE "innen"."kalkulation" ADD COLUMN "ueberschrieben_von_cent" integer;