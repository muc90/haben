CREATE TABLE "innen"."baustein_favorit" (
	"schluessel" text PRIMARY KEY NOT NULL,
	"reihenfolge" integer
);
--> statement-breakpoint
CREATE TABLE "innen"."hoehe" (
	"schluessel" text PRIMARY KEY NOT NULL,
	"prozent" integer NOT NULL,
	CONSTRAINT "hoehe_schluessel" CHECK ("innen"."hoehe"."schluessel" in ('ug', 'eg', 'og1', 'og2', 'og3', 'dg', 'dach', 'hand')),
	CONSTRAINT "hoehe_prozent" CHECK ("innen"."hoehe"."prozent" between 0 and 50000)
);
--> statement-breakpoint
INSERT INTO "innen"."hoehe" ("schluessel", "prozent") VALUES ('ug', 0), ('eg', 0), ('og1', 2000), ('og2', 2500), ('og3', 3000), ('dg', 2500), ('dach', 3000), ('hand', 2000);
--> statement-breakpoint
INSERT INTO "innen"."baustein_favorit" ("schluessel", "reihenfolge") VALUES ('fenster:normal', 1), ('fenster:tuer', 2), ('fenster:dach', 3);
