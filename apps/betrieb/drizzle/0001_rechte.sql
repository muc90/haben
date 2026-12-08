-- Von Hand geschrieben. Die Rollen betrieb_innen und betrieb_kunde legt der Betreiber an (apps/betrieb/scripts/rollen-dev.ts
-- in der Entwicklung); sie müssen vor dieser Migration existieren.
-- Default Privileges gelten für Tabellen, die der Eigentümer (diese Migration läuft als er) künftig anlegt.

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON SCHEMA innen FROM betrieb_kunde;
--> statement-breakpoint

-- Schema innen: nur der Innenteil
GRANT USAGE ON SCHEMA innen TO betrieb_innen;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA innen TO betrieb_innen;
--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA innen TO betrieb_innen;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA innen GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO betrieb_innen;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA innen GRANT USAGE, SELECT ON SEQUENCES TO betrieb_innen;
--> statement-breakpoint

-- Schema kunde: beide Teile
GRANT USAGE ON SCHEMA kunde TO betrieb_innen, betrieb_kunde;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA kunde TO betrieb_innen, betrieb_kunde;
--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA kunde TO betrieb_innen, betrieb_kunde;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA kunde GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO betrieb_innen, betrieb_kunde;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA kunde GRANT USAGE, SELECT ON SEQUENCES TO betrieb_innen, betrieb_kunde;
