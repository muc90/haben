CREATE TABLE "innen"."leistung_typ" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"leistung_id" uuid NOT NULL,
	"schluessel" text NOT NULL,
	"name" text NOT NULL,
	"einheit" text NOT NULL,
	"preis_cent" integer DEFAULT 0 NOT NULL,
	"minuten_je_10_einheiten" integer DEFAULT 0 NOT NULL,
	"aktiv" boolean DEFAULT true NOT NULL,
	"reihenfolge" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "leistung_typ_schluessel" UNIQUE("leistung_id","schluessel"),
	CONSTRAINT "leistung_typ_einheit" CHECK ("innen"."leistung_typ"."einheit" in ('stueck', 'm2')),
	CONSTRAINT "leistung_typ_nicht_negativ" CHECK ("innen"."leistung_typ"."preis_cent" >= 0 and "innen"."leistung_typ"."minuten_je_10_einheiten" >= 0)
);
--> statement-breakpoint
ALTER TABLE "innen"."leistung" DROP CONSTRAINT "leistung_einheit";--> statement-breakpoint
ALTER TABLE "innen"."leistung_typ" ADD CONSTRAINT "leistung_typ_leistung_id_leistung_id_fk" FOREIGN KEY ("leistung_id") REFERENCES "innen"."leistung"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "innen"."leistung" ADD CONSTRAINT "leistung_einheit" CHECK ("innen"."leistung"."eingabe_einheit" in ('m2', 'modul', 'meter', 'pauschale', 'typen'));