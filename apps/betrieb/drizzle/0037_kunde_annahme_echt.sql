-- Von Hand geschrieben (drizzle-kit generate --custom). Was die Kundenseiten über HTTP nie anlegen, lehnt auch die Datenbank ab, wenn
-- es als betrieb_kunde (aus dem Internet erreichbar) kommt: Eine Lücke im Kundenteil könnte sonst eine Zusage „am Telefon“ ohne
-- Unterschrift fälschen (der Lauf legte den Auftrag an und meldete Haben „angenommen“), ein abgelaufenes Angebot annehmen oder ohne
-- Annahme widerrufen. Wie 0034 (link_nur_fotos_fuer_kunde) ohne SECURITY DEFINER: current_user ist die Rolle, die einfügt, und
-- betrieb_kunde darf versand und annahme (id, versand_id) lesen. Der Innenteil (Zusage von Hand, auch nach Ablauf) bleibt frei.
-- Fehlercodes: BE001 „versand_beendet:<stand>“ wie in 0034 (kunde/angebot.ts und kunde/meldung.ts übersetzen ihn), BE002 für die Annahme
-- („annahme_kunde:<grund>“), BE003 für eine Meldung ohne Annahme.

-- 1. Annahme als Kunde: nur online, mit Unterschrift und IP, und nur, solange der Versand am heutigen Tag in Deutschland gilt. Der
--    Name ordnet den Trigger nach annahme_nur_offener_versand ein (gleiche Zeit, alphabetisch): ein beendeter Versand meldet BE001.
CREATE FUNCTION kunde.annahme_kunde_pruefen() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  bis date;
BEGIN
  IF current_user <> 'betrieb_kunde' THEN
    RETURN NEW;
  END IF;
  IF NEW.weg <> 'online' THEN
    RAISE EXCEPTION 'annahme_kunde:weg' USING ERRCODE = 'BE002';
  END IF;
  IF NEW.unterschrift IS NULL THEN
    RAISE EXCEPTION 'annahme_kunde:unterschrift' USING ERRCODE = 'BE002';
  END IF;
  IF NEW.ip IS NULL THEN
    RAISE EXCEPTION 'annahme_kunde:ip' USING ERRCODE = 'BE002';
  END IF;
  SELECT v.gueltig_bis INTO bis FROM kunde.versand v WHERE v.id = NEW.versand_id;
  IF bis IS NULL OR bis < (now() AT TIME ZONE 'Europe/Berlin')::date THEN
    RAISE EXCEPTION 'annahme_kunde:abgelaufen' USING ERRCODE = 'BE002';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER annahme_pruefen_kunde BEFORE INSERT ON kunde.annahme FOR EACH ROW EXECUTE FUNCTION kunde.annahme_kunde_pruefen();
--> statement-breakpoint
-- 2. Meldung als Kunde (Widerruf, früher beginnen, Terminwünsche): nur zu einem angenommenen, nicht beendeten Versand
CREATE FUNCTION kunde.meldung_kunde_pruefen() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  stand text;
BEGIN
  IF current_user <> 'betrieb_kunde' THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM kunde.annahme a WHERE a.versand_id = NEW.versand_id) THEN
    RAISE EXCEPTION 'meldung_ohne_annahme' USING ERRCODE = 'BE003';
  END IF;
  SELECT v.beendet INTO stand FROM kunde.versand v WHERE v.id = NEW.versand_id;
  IF stand IS NOT NULL THEN
    RAISE EXCEPTION 'versand_beendet:%', stand USING ERRCODE = 'BE001';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER meldung_pruefen_kunde BEFORE INSERT ON kunde.meldung FOR EACH ROW EXECUTE FUNCTION kunde.meldung_kunde_pruefen();
--> statement-breakpoint
-- 3. Buchung als Kunde (Termin bei der Annahme oder aus neuen Vorschlägen): nur zu einem nicht beendeten Versand
CREATE FUNCTION kunde.buchung_kunde_pruefen() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  stand text;
BEGIN
  IF current_user <> 'betrieb_kunde' THEN
    RETURN NEW;
  END IF;
  SELECT v.beendet INTO stand FROM kunde.versand v WHERE v.id = NEW.versand_id;
  IF stand IS NOT NULL THEN
    RAISE EXCEPTION 'versand_beendet:%', stand USING ERRCODE = 'BE001';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER buchung_pruefen_kunde BEFORE INSERT ON kunde.buchung FOR EACH ROW EXECUTE FUNCTION kunde.buchung_kunde_pruefen();
