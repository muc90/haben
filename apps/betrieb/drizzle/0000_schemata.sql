CREATE SCHEMA "innen";
--> statement-breakpoint
CREATE SCHEMA "kunde";
--> statement-breakpoint
CREATE TABLE "kunde"."link" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"zweck" text NOT NULL,
	"gueltig_bis" timestamp with time zone NOT NULL,
	"erstellt_am" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "link_token_hash_unique" UNIQUE("token_hash")
);
