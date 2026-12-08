CREATE TABLE "innen"."anfahrt" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"inklusive_km" integer DEFAULT 20 NOT NULL,
	"pauschale_cent" integer DEFAULT 0 NOT NULL,
	"cent_je_km_darueber" integer DEFAULT 0 NOT NULL,
	"startort" text DEFAULT 'Hausham' NOT NULL,
	CONSTRAINT "anfahrt_eine_zeile" CHECK ("innen"."anfahrt"."id" = 1),
	CONSTRAINT "anfahrt_nicht_negativ" CHECK ("innen"."anfahrt"."inklusive_km" >= 0 and "innen"."anfahrt"."pauschale_cent" >= 0 and "innen"."anfahrt"."cent_je_km_darueber" >= 0)
);
--> statement-breakpoint
CREATE TABLE "innen"."leistung" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"schluessel" text NOT NULL,
	"name" text NOT NULL,
	"haben_artikel_id" uuid,
	"eingabe_einheit" text NOT NULL,
	"mindestpreis_cent" integer DEFAULT 0 NOT NULL,
	"minuten_je_10_einheiten" integer DEFAULT 0 NOT NULL,
	"ruestzeit_minuten" integer DEFAULT 0 NOT NULL,
	"erinnerung_monate" integer,
	"aktiv" boolean DEFAULT true NOT NULL,
	"reihenfolge" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "leistung_schluessel_unique" UNIQUE("schluessel"),
	CONSTRAINT "leistung_einheit" CHECK ("innen"."leistung"."eingabe_einheit" in ('m2', 'modul', 'meter', 'pauschale')),
	CONSTRAINT "leistung_nicht_negativ" CHECK ("innen"."leistung"."mindestpreis_cent" >= 0 and "innen"."leistung"."minuten_je_10_einheiten" >= 0 and "innen"."leistung"."ruestzeit_minuten" >= 0),
	CONSTRAINT "leistung_erinnerung" CHECK ("innen"."leistung"."erinnerung_monate" is null or "innen"."leistung"."erinnerung_monate" > 0)
);
--> statement-breakpoint
CREATE TABLE "innen"."zuschlag" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"leistung_id" uuid NOT NULL,
	"gruppe" text NOT NULL,
	"name" text NOT NULL,
	"art" text NOT NULL,
	"wert" integer NOT NULL,
	"reihenfolge" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "zuschlag_gruppe" CHECK ("innen"."zuschlag"."gruppe" in ('hoehe', 'verschmutzung', 'erschwernis', 'erstreinigung')),
	CONSTRAINT "zuschlag_art" CHECK ("innen"."zuschlag"."art" in ('prozent', 'cent_je_einheit', 'cent_fest')),
	CONSTRAINT "zuschlag_wert" CHECK ("innen"."zuschlag"."wert" >= 0 and ("innen"."zuschlag"."art" <> 'prozent' or "innen"."zuschlag"."wert" <= 50000))
);
--> statement-breakpoint
ALTER TABLE "innen"."zuschlag" ADD CONSTRAINT "zuschlag_leistung_id_leistung_id_fk" FOREIGN KEY ("leistung_id") REFERENCES "innen"."leistung"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "zuschlag_leistung_idx" ON "innen"."zuschlag" USING btree ("leistung_id");