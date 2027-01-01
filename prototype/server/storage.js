// Dateiablage für Bilder: trennt Metadaten (Tabelle media) von den Bytes.
// Module rufen nur media.store/remove/read auf; welcher Speicher dahinter liegt, entscheidet CIRUNO_MEDIA_STORAGE.
//   database   → Tabelle media_blobs (Voreinstellung; Bytes liegen in derselben Transaktion wie die Metadaten)
//   filesystem → Dateien unter CIRUNO_MEDIA_DIR, Name = media.id (keine Pfade aus Nutzereingaben)
// Ein Objektspeicher (S3-kompatibel) wird später als weiterer Treiber mit denselben vier Funktionen ergänzt.
// Jede Zeile in media merkt sich ihren Speicher (media.storage). Ein Wechsel des Treibers macht alte Bilder nicht kaputt:
// gelesen wird immer aus dem Speicher, in dem das Bild liegt.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

const SAFE_KEY = /^[A-Za-z0-9_-]{1,80}$/;
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function databaseDriver(db) {
  return {
    name: 'database',
    async put(key, data) { await db.prepare('INSERT INTO media_blobs (media_id, data) VALUES (?, ?)').run(key, data); },
    async get(key) { return (await db.prepare('SELECT data FROM media_blobs WHERE media_id = ?').get(key))?.data ?? null; },
    // Zeile in media_blobs fällt per ON DELETE CASCADE mit der media-Zeile weg
    async delete() {},
    async sweep() { return 0; },
  };
}

function filesystemDriver(db, dir) {
  const path = (key) => { if (!SAFE_KEY.test(key)) throw new Error('Ungültiger Speicherschlüssel'); return join(dir, key); };
  return {
    name: 'filesystem',
    // Vor dem Eintrag in media schreiben: Bricht die Transaktion ab, bleibt höchstens eine verwaiste Datei, die sweep() entfernt.
    async put(key, data) {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const tmp = `${path(key)}.tmp-${process.pid}`;
      await writeFile(tmp, data, { mode: 0o600 });
      await rename(tmp, path(key));
    },
    async get(key) { try { return await readFile(path(key)); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } },
    // Erst nach dem COMMIT löschen, damit ein Abbruch kein Bild ohne Datei hinterlässt
    async delete(key) { db.afterCommit(() => { rm(path(key), { force: true }).catch(() => {}); }); },
    /** Entfernt Dateien ohne Eintrag in media, die älter als olderThanMs sind (abgebrochene Uploads) */
    async sweep(olderThanMs = 60 * 60 * 1000) {
      let names; try { names = await readdir(dir); } catch { return 0; }
      const known = new Set((await db.prepare("SELECT storage_key FROM media WHERE storage = 'filesystem'").all()).map((r) => r.storage_key));
      let removed = 0;
      for (const n of names) {
        const key = n.replace(/\.tmp-\d+$/, '');
        if (known.has(n)) continue;
        try { if (Date.now() - (await stat(join(dir, n))).mtimeMs < olderThanMs) continue; } catch { continue; }
        if (SAFE_KEY.test(key)) { await rm(join(dir, n), { force: true }); removed += 1; }
      }
      return removed;
    },
  };
}

/** Liefert die Ablage. config.mediaStorage wählt den Treiber für neue Bilder. */
export function createStorage(db, config) {
  const drivers = { database: databaseDriver(db), filesystem: filesystemDriver(db, config.mediaDir) };
  const active = drivers[config.mediaStorage || 'database'];
  if (!active) throw new Error(`Unbekannter Bildspeicher "${config.mediaStorage}". Erlaubt: database, filesystem.`);
  return {
    active: active.name,
    async put(key, data) { await active.put(key, data); return { storage: active.name, key }; },
    /** Liest die Bytes und prüft sie gegen die gespeicherte Prüfsumme (erkennt beschädigte oder vertauschte Dateien) */
    async read(row) {
      const d = drivers[row.storage];
      if (!d) return null;
      const data = await d.get(row.storage_key);
      if (!data) return null;
      const buf = Buffer.from(data);
      if (row.sha256 && sha256(buf) !== row.sha256) { console.error(`Bild ${row.id}: Prüfsumme stimmt nicht.`); return null; }
      return buf;
    },
    async delete(row) { await drivers[row.storage]?.delete(row.storage_key); },
    async sweep() { let n = 0; for (const d of Object.values(drivers)) n += await d.sweep(); return n; },
    sha256,
  };
}
