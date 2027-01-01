-- Gemessen (test/perf-measure.mjs, 2000 Beiträge): Community-Beitragsliste und persönlicher Feed lasen alle Beiträge
-- (Seq Scan) und sortierten danach, weil der vorhandene Index nach created_at statt nach published_at geordnet ist.
-- Dieser Teilindex deckt genau die Abfrage „veröffentlichte Beiträge einer Community, neueste zuerst“ ab.
CREATE INDEX idx_posts_community_published ON community_posts (community_id, published_at DESC) WHERE status = 'published';
