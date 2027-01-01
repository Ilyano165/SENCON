// Modul Bilder: Prüfen, Bereinigen, Speichern und Ausliefern hochgeladener Bilder (Logo, Titelbild).
// Erlaubt sind nur PNG und JPEG. Geprüft werden die tatsächlichen Dateibytes, nicht die Angabe des Browsers.
// Metadaten (EXIF mit GPS-Position, XMP, Kommentare, Textblöcke) werden vor dem Speichern entfernt.
// SVG ist bewusst nicht erlaubt (kann Skripte enthalten).
import { createHash, randomUUID } from 'node:crypto';
import { HttpError, RawResponse } from '../http.js';

export const MEDIA_MAX_BYTES = 2 * 1024 * 1024;
export const MEDIA_TYPES = ['image/png', 'image/jpeg'];
const MAX_SIDE = 6000;
const MAX_PIXELS = 24_000_000;

const invalid = (m = 'Das Bild konnte nicht gelesen werden. Bitte verwenden Sie eine PNG- oder JPEG-Datei.') => new HttpError(422, 'invalid_image', m, { image: m });

// ---------- PNG ----------
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
// Nur Blöcke, die für die Darstellung nötig sind; alles andere (tEXt, iTXt, zTXt, eXIf, tIME …) fällt weg
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'pHYs', 'sBIT']);
function cleanPng(buf) {
  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIG)) throw invalid();
  const out = [PNG_SIG]; let pos = 8; let width = 0; let height = 0; let end = false; let first = true;
  while (pos + 12 <= buf.length) {
    const len = buf.readUInt32BE(pos); const type = buf.toString('latin1', pos + 4, pos + 8);
    const next = pos + 12 + len;
    if (len > buf.length || next > buf.length) throw invalid();
    if (first) { if (type !== 'IHDR' || len !== 13) throw invalid(); width = buf.readUInt32BE(pos + 8); height = buf.readUInt32BE(pos + 12); first = false; }
    if (PNG_KEEP.has(type)) out.push(buf.subarray(pos, next));
    pos = next;
    if (type === 'IEND') { end = true; break; }
  }
  if (!end) throw invalid();
  return { data: Buffer.concat(out), width, height };
}

// ---------- JPEG ----------
// Behalten: APP0 (JFIF), APP2 (Farbprofil), APP14 (Adobe-Farbinformation). Entfernt: APP1 (EXIF/XMP mit GPS), APP13 (IPTC), COM und übrige APPn.
const JPEG_KEEP_APP = new Set([0xe0, 0xe2, 0xee]);
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
function cleanJpeg(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) throw invalid();
  const out = [buf.subarray(0, 2)]; let pos = 2; let width = 0; let height = 0;
  while (pos < buf.length) {
    if (buf[pos] !== 0xff) throw invalid();
    let marker = buf[pos + 1];
    while (marker === 0xff) { pos += 1; marker = buf[pos + 1]; } // Füllbytes
    if (marker === undefined) throw invalid();
    if (marker === 0xd9) { out.push(buf.subarray(pos, pos + 2)); pos += 2; break; }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { out.push(buf.subarray(pos, pos + 2)); pos += 2; continue; }
    if (pos + 4 > buf.length) throw invalid();
    const len = buf.readUInt16BE(pos + 2); const next = pos + 2 + len;
    if (len < 2 || next > buf.length) throw invalid();
    if (SOF.has(marker)) { if (len < 7) throw invalid(); height = buf.readUInt16BE(pos + 5); width = buf.readUInt16BE(pos + 7); }
    const isApp = marker >= 0xe0 && marker <= 0xef;
    if (marker === 0xda) { out.push(buf.subarray(pos)); pos = buf.length; break; } // ab Start of Scan: Bilddaten bis zum Ende
    if (!(isApp && !JPEG_KEEP_APP.has(marker)) && marker !== 0xfe) out.push(buf.subarray(pos, next));
    pos = next;
  }
  if (!width || !height) throw invalid();
  return { data: Buffer.concat(out), width, height };
}

/** Prüft Format, Maße und entfernt Metadaten. Wirft 422, wenn etwas nicht stimmt. */
export function inspectImage(declaredType, buf) {
  const isPng = buf.subarray(0, 8).equals(PNG_SIG); const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const actual = isPng ? 'image/png' : isJpeg ? 'image/jpeg' : null;
  if (!actual) throw invalid();
  if (actual !== declaredType) throw invalid('Dateiendung und Inhalt passen nicht zusammen. Bitte speichern Sie das Bild neu als PNG oder JPEG.');
  const r = isPng ? cleanPng(buf) : cleanJpeg(buf);
  if (!(r.width >= 16 && r.height >= 16)) throw invalid('Das Bild ist zu klein (mindestens 16 × 16 Pixel).');
  if (r.width > MAX_SIDE || r.height > MAX_SIDE || r.width * r.height > MAX_PIXELS) throw invalid(`Das Bild ist zu groß (höchstens ${MAX_SIDE} Pixel je Seite).`);
  return { mime: actual, ...r };
}

export function createMedia({ on, db, clock, currentUser, storage }) {
  const canSee = {}; // owner_type → (row, user) => boolean
  /** Speichert ein geprüftes Bild; läuft in der Transaktion des Aufrufers. Die Bytes gehen in den eingestellten Speicher (server/storage.js). */
  async function store({ ownerType, ownerId, purpose, upload, userId }) {
    const img = inspectImage(upload.type, upload.data);
    const id = `m-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const sha = createHash('sha256').update(img.data).digest('hex');
    // Bei der Datenbank-Ablage verweist media_blobs auf media: erst Metadaten, dann Bytes (beides in derselben Transaktion)
    await db.prepare('INSERT INTO media (id, owner_type, owner_id, purpose, mime, width, height, size, sha256, created_by, created_at, storage, storage_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(id, ownerType, ownerId, purpose, img.mime, img.width, img.height, img.data.length, sha, userId, clock().toISOString(), storage.active, id);
    await storage.put(id, img.data);
    return { id, width: img.width, height: img.height, size: img.data.length };
  }
  async function remove(id) {
    if (!id) return;
    const row = await db.prepare('SELECT id, storage, storage_key FROM media WHERE id = ?').get(id);
    if (!row) return;
    await db.prepare('DELETE FROM media WHERE id = ?').run(id);
    await storage.delete(row);
  }
  /** Entfernt mehrere Bilder nach Bedingung (z. B. ungenutzte Uploads); gleiche Regeln wie remove() */
  async function removeWhere(where, ...args) {
    for (const r of await db.prepare(`SELECT id FROM media WHERE ${where}`).all(...args)) await remove(r.id);
  }

  on('GET', '/api/media/:id', async ({ req, params }) => {
    const row = await db.prepare('SELECT id, owner_type, owner_id, mime, sha256, storage, storage_key FROM media WHERE id = ?').get(params.id);
    const check = row && canSee[row.owner_type];
    const vis = check ? await check(row, await currentUser(req)) : false;
    if (!vis) throw new HttpError(404, 'not_found', 'Dieses Bild gibt es nicht.');
    const data = await storage.read(row);
    if (!data) throw new HttpError(404, 'not_found', 'Dieses Bild ist nicht mehr verfügbar.');
    return new RawResponse(row.mime, data, vis === 'public' ? 'public, max-age=3600' : 'private, no-store');
  });
  return { store, remove, removeWhere, sweep: () => storage.sweep(), url: (id) => (id ? `/api/media/${id}` : null), registerOwner(type, fn) { canSee[type] = fn; } };
}
