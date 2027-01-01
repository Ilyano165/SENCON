-- Phase 14: Eigene Inhalte bleiben für die Verfasserin lesbar, auch nach Verlassen einer Community oder Verlust des
-- Chatzugangs – Voraussetzung für den vollständigen persönlichen Datenexport (Art. 15/20 DSGVO).
-- Zusätzliche (permissive) Leserichtlinien, ODER-verknüpft mit denen aus Migration 012. Schreibrechte ändern sich nicht;
-- die API prüft Mitgliedschaften für Anzeige und Bearbeitung weiterhin im Code (Feeds, Chats zeigen also nichts Neues).
CREATE POLICY chat_messages_own_read ON chat_messages FOR SELECT USING (author_id = ciruno_ctx_user());
CREATE POLICY community_posts_own_read ON community_posts FOR SELECT USING (author_id = ciruno_ctx_user());
CREATE POLICY post_comments_own_read ON post_comments FOR SELECT USING (author_id = ciruno_ctx_user());
