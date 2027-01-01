-- Phase 14: Gruppenkonten mit bestätigten Abholungen lassen sich löschen.
-- Bisher verwies pickups.user_id ohne Löschregel auf users(id); das Löschen eines Gruppenkontos (durch das Team)
-- scheiterte, sobald das Konto einmal eine Abholung bestätigt hatte. Alle anderen Verweise auf users haben eine Regel.
--
-- Entscheidung: Die Bestätigung bleibt erhalten (Veranstaltung, Termin, bestätigte Person als Ansprechpersonen-Schlüssel
-- confirmed_by, Zeitpunkt) – sie ist Teil der Nachvollziehbarkeit des Termins. Entfernt wird nur der Verweis auf das
-- gelöschte Konto (wer im Gruppenkonto geklickt hat): ON DELETE SET NULL, wie bei allen anderen Verlaufsdaten
-- (z. B. tickets.checked_in_by, chat_messages.author_id). So entstehen keine verwaisten Verweise.
ALTER TABLE pickups ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE pickups DROP CONSTRAINT fk_pickups_user_id;
ALTER TABLE pickups ADD CONSTRAINT fk_pickups_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL DEFERRABLE INITIALLY IMMEDIATE;

-- Gefunden beim Test der Kontolöschung (Phase 14): Der Schutz „Verfasser/in einer Chatnachricht ist fest“ blockierte
-- auch das Leeren des Verweises durch ON DELETE SET NULL. Folge: Jedes Konto (auch von Personen), das je eine
-- Chatnachricht geschrieben hatte, ließ sich nicht löschen. Neu: Kanal und Zeitpunkt bleiben unveränderlich;
-- Verfasser/in und Antwortbezug dürfen sich nur noch zu NULL ändern (Konto bzw. Nachricht gelöscht), nie umgeschrieben werden.
DROP TRIGGER chat_messages_fixed ON chat_messages;
CREATE TRIGGER chat_messages_fixed BEFORE UPDATE OF channel_id, author_id, reply_to, created_at ON chat_messages FOR EACH ROW
  WHEN (NEW.channel_id IS DISTINCT FROM OLD.channel_id OR NEW.created_at IS DISTINCT FROM OLD.created_at
        OR (NEW.author_id IS DISTINCT FROM OLD.author_id AND NEW.author_id IS NOT NULL)
        OR (NEW.reply_to IS DISTINCT FROM OLD.reply_to AND NEW.reply_to IS NOT NULL))
  EXECUTE FUNCTION ciruno_forbid('Kanal, Verfasser/in und Antwortbezug einer Nachricht sind fest.');
