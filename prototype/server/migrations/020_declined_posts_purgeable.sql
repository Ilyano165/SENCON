-- Phase 21: Nicht freigegebene Beiträge (status 'declined') dürfen nach Ablauf ihrer Frist geleert werden.
-- Bisher verlangte die Prüfregel für 'declined' einen nicht leeren Text. Das stündliche Aufräumen leert abgelehnte Beiträge
-- aber nach 30 Tagen (wie entfernte nach 90) – die Regel brach dann das GANZE Aufräumen ab (auch entfernte Beiträge und
-- Kommentare blieben stehen), und schon der Start eines Servers scheiterte. Gleiche Regel wie für 'removed'/'deleted'.
ALTER TABLE community_posts DROP CONSTRAINT community_posts_check;
ALTER TABLE community_posts ADD CONSTRAINT community_posts_check
  CHECK (status IN ('removed', 'deleted', 'declined') OR length(trim(body)) > 0 OR length(trim(title)) > 0 OR event_id IS NOT NULL OR offer_id IS NOT NULL OR shared_post_id IS NOT NULL);
