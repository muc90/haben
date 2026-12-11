ALTER TABLE "kunde"."meldung" ADD COLUMN "uebernommen_am" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "kunde"."versand" ADD COLUMN "termin_stand" text;--> statement-breakpoint
ALTER TABLE "kunde"."versand" ADD COLUMN "termin_datum" date;--> statement-breakpoint
ALTER TABLE "kunde"."versand" ADD COLUMN "termin_block" text;--> statement-breakpoint
ALTER TABLE "kunde"."versand" ADD CONSTRAINT "versand_termin_stand" CHECK ("kunde"."versand"."termin_stand" in ('geplant', 'offen'));--> statement-breakpoint
ALTER TABLE "kunde"."versand" ADD CONSTRAINT "versand_termin_block" CHECK ("kunde"."versand"."termin_block" in ('vormittag', 'nachmittag'));--> statement-breakpoint
ALTER TABLE "kunde"."versand" ADD CONSTRAINT "versand_termin_geplant" CHECK (("kunde"."versand"."termin_stand" = 'geplant') = ("kunde"."versand"."termin_datum" is not null and "kunde"."versand"."termin_block" is not null) or "kunde"."versand"."termin_stand" is null);