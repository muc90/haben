CREATE TABLE "innen"."angebot_bereich" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"angebot_id" uuid NOT NULL,
	"art" text NOT NULL,
	"name" text NOT NULL,
	"ebene" text,
	"zuschlaege" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reihenfolge" integer NOT NULL,
	CONSTRAINT "angebot_bereich_art" CHECK ("innen"."angebot_bereich"."art" in ('geschoss', 'dach', 'aussen', 'wintergarten')),
	CONSTRAINT "angebot_bereich_ebene" CHECK ("innen"."angebot_bereich"."ebene" is null or "innen"."angebot_bereich"."ebene" in ('ug', 'eg', 'og1', 'og2', 'og3', 'dg'))
);
--> statement-breakpoint
CREATE TABLE "innen"."angebot_position" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bereich_id" uuid NOT NULL,
	"leistung_id" uuid NOT NULL,
	"art" text NOT NULL,
	"menge_zehntel" integer NOT NULL,
	"hand_preis_cent" integer,
	"zuschlaege" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"aus" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"hoehe_hand" boolean DEFAULT false NOT NULL,
	"reihenfolge" integer NOT NULL,
	CONSTRAINT "angebot_position_menge" CHECK ("innen"."angebot_position"."menge_zehntel" >= 0),
	CONSTRAINT "angebot_position_hand_preis" CHECK ("innen"."angebot_position"."hand_preis_cent" is null or "innen"."angebot_position"."hand_preis_cent" >= 0)
);
--> statement-breakpoint
ALTER TABLE "innen"."kalkulation" ALTER COLUMN "eingabe" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "innen"."angebot_bereich" ADD CONSTRAINT "angebot_bereich_angebot_id_angebot_id_fk" FOREIGN KEY ("angebot_id") REFERENCES "innen"."angebot"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innen"."angebot_position" ADD CONSTRAINT "angebot_position_bereich_id_angebot_bereich_id_fk" FOREIGN KEY ("bereich_id") REFERENCES "innen"."angebot_bereich"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innen"."angebot_position" ADD CONSTRAINT "angebot_position_leistung_id_leistung_id_fk" FOREIGN KEY ("leistung_id") REFERENCES "innen"."leistung"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "angebot_bereich_angebot_idx" ON "innen"."angebot_bereich" USING btree ("angebot_id");--> statement-breakpoint
CREATE INDEX "angebot_position_bereich_idx" ON "innen"."angebot_position" USING btree ("bereich_id");