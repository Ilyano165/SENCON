// Inhaltsregeln (PRODUCT_REQUIREMENTS §6.5, SAF-21): keine Links, Kontonummern oder Zahlungsaufforderungen.
// Wird im Browser (Hinweise beim Tippen) und auf dem Server (verbindliche Prüfung) verwendet.

/** Liefert die gefundenen Verstöße als Wortgruppen, z. B. ['einen Link'] */
export function contentFlags(text) {
  const flags = [];
  const t = String(text || '');
  if (/(https?:\/\/|www\.|\.de\b|\.com\b)/i.test(t)) flags.push('einen Link');
  if (/\bDE\d{2}[\s\d]{12,}/i.test(t) || /\bIBAN\b/i.test(t)) flags.push('eine Kontonummer');
  if (/(überweis|vorkasse|im voraus|vorab bezahl|paypal)/i.test(t)) flags.push('eine Zahlungsaufforderung');
  return flags;
}
