-- Bildablage von den Metadaten trennen (Speicher-Abstraktion, siehe server/storage.js).
-- media enthält nur noch Metadaten und einen Verweis (storage, storage_key); die Bytes liegen im gewählten Speicher:
--   database   → Tabelle media_blobs (Voreinstellung, keine zusätzliche Infrastruktur)
--   filesystem → Datei unter CIRUNO_MEDIA_DIR
--   object     → später ein Objektspeicher (S3-kompatibel); ohne Änderung der Module
CREATE TABLE media_blobs (
  media_id TEXT PRIMARY KEY,
  data     BYTEA NOT NULL
);
ALTER TABLE media ADD COLUMN storage TEXT NOT NULL DEFAULT 'database' CHECK (storage IN ('database', 'filesystem', 'object'));
ALTER TABLE media ADD COLUMN storage_key TEXT;
INSERT INTO media_blobs (media_id, data) SELECT id, bytes FROM media;
UPDATE media SET storage_key = id;
ALTER TABLE media ALTER COLUMN storage_key SET NOT NULL;
ALTER TABLE media DROP COLUMN bytes;
-- Prüfsumme bleibt in media.sha256; Bytes werden beim Speichern und beim Übernehmen dagegen geprüft.
ALTER TABLE media_blobs ADD CONSTRAINT fk_media_blobs_media FOREIGN KEY (media_id) REFERENCES media(id) ON DELETE CASCADE DEFERRABLE INITIALLY IMMEDIATE;
CREATE UNIQUE INDEX uq_media_storage_key ON media (storage, storage_key);
