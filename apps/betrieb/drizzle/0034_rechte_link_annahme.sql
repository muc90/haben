-- Von Hand geschrieben (drizzle-kit generate --custom).
-- 1. betrieb_kunde (aus dem Internet erreichbar) darf in kunde.link nur Foto-Links anlegen. Ein Link mit zweck 'angebot' öffnet die
--    Seite eines Versands, sobald er besteht und dessen ID nennt; die Rolle könnte sonst für jeden Versand einen eigenen Token anlegen.
--    Ein Trigger statt einer CHECK-Bedingung: Der Innenteil (betrieb_innen) muss Links zum Angebot anlegen, eine CHECK-Bedingung kennt
--    die Rolle nicht. Die Rollennamen sind fest (0001). Keine SECURITY DEFINER: current_user ist hier die Rolle, die einfügt.
CREATE FUNCTION kunde.link_nur_fotos_fuer_kunde() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_user = 'betrieb_kunde' AND NEW.zweck <> 'fotos' THEN
    RAISE EXCEPTION 'betrieb_kunde darf nur Foto-Links anlegen' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER link_nur_fotos_fuer_kunde BEFORE INSERT ON kunde.link FOR EACH ROW EXECUTE FUNCTION kunde.link_nur_fotos_fuer_kunde();
--> statement-breakpoint
-- 2. Keine Annahme zu einem beendeten (stornierten oder ersetzten) Versand, auch nicht im Wettlauf mit dem Inhaber: Die Zeile des
--    Versands wird FOR SHARE gesperrt; das verträgt sich nicht mit dem UPDATE von beendet. Läuft das Storno gerade, wartet die Annahme
--    und sieht danach beendet; kam die Annahme zuerst, findet der Inhaber sie vor. SECURITY DEFINER mit festem search_path, weil
--    betrieb_kunde versand nicht sperren darf (kein UPDATE-Recht); die Funktion gehört dem Eigentümer der Migrationen. Fehlercode BE001
--    mit dem Stand in der Meldung („versand_beendet:storniert“), den kunde/angebot.ts und versand/zusage.ts übersetzen.
CREATE FUNCTION kunde.annahme_nur_offener_versand() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  stand text;
BEGIN
  SELECT v.beendet INTO stand FROM kunde.versand v WHERE v.id = NEW.versand_id FOR SHARE;
  IF stand IS NOT NULL THEN
    RAISE EXCEPTION 'versand_beendet:%', stand USING ERRCODE = 'BE001';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION kunde.annahme_nur_offener_versand() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION kunde.annahme_nur_offener_versand() TO betrieb_innen, betrieb_kunde;
--> statement-breakpoint
CREATE TRIGGER annahme_nur_offener_versand BEFORE INSERT ON kunde.annahme FOR EACH ROW EXECUTE FUNCTION kunde.annahme_nur_offener_versand();
--> statement-breakpoint
-- 3. Die Marke der Mails an den Inhaber zieht aus fehler in die eigene Spalte kennung (0033). Bisher stand sie allein (gesendet) oder
--    vorn mit „: <Grund>“ (gescheitert). Die Marke enthält keine Leerzeichen, der Grund folgt nach „: “. Bereits gesendete Mails gelten so
--    weiter als gesendet.
UPDATE innen.mail_versand
SET kennung = split_part(fehler, ': ', 1),
    fehler = nullif(substr(fehler, length(split_part(fehler, ': ', 1)) + 3), '')
WHERE art = 'kunde_meldung' AND fehler LIKE 'annahme:%';
