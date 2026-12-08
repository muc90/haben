-- Knappere Rechte für betrieb_kunde (aus dem Internet erreichbar): Nur das, was der Kundenablauf braucht, je Tabelle ausdrücklich.
-- Künftige Tabellen in kunde bekommen nur betrieb_innen automatisch; für betrieb_kunde braucht jede eine eigene Freigabe.
-- 0001 bleibt wie angewendet; diese Migration nimmt zurück, was dort zu viel vergeben wurde.

ALTER DEFAULT PRIVILEGES IN SCHEMA kunde REVOKE ALL ON TABLES FROM betrieb_kunde;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA kunde REVOKE ALL ON SEQUENCES FROM betrieb_kunde;
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA kunde FROM betrieb_kunde;
--> statement-breakpoint
REVOKE ALL ON ALL SEQUENCES IN SCHEMA kunde FROM betrieb_kunde;
--> statement-breakpoint

-- kunde.link: Der Kundenteil schlägt Links über den Hash nach. Anlegen und Löschen übernimmt der Innenteil.
-- UPDATE kommt erst mit der Spalte für "benutzt/abgelaufen" (noch keine vorhanden).
GRANT SELECT ON kunde.link TO betrieb_kunde;
