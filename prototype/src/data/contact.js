// Prüfung und Normalisierung von E-Mail-Adressen und Handynummern.
// Wird im Browser (Formularhinweise) und auf dem Server (verbindliche Prüfung) verwendet.

/** 'email' | 'sms' (deutsche Mobilnummer) | 'foreign' | 'landline' | null */
export function contactType(v) {
  const raw = String(v || '');
  const t = raw.replace(/[\s/()-]/g, '');
  if (/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(raw.trim())) return 'email';
  if (/^(\+49|0049|0)1[5-7]\d{7,10}$/.test(t)) return 'sms';
  if (/^(\+|00)\d{6,}$/.test(t)) return 'foreign';
  if (/^0\d{6,}$/.test(t)) return 'landline';
  return null;
}

/** Eindeutige Schreibweise: E-Mail in Kleinbuchstaben, Handynummer als +49… */
export function normalizeContact(v) {
  const type = contactType(v);
  if (type === 'email') return String(v).trim().toLowerCase();
  if (type === 'sms') return String(v).replace(/[\s/()-]/g, '').replace(/^(0049|0)/, '+49');
  return null;
}

/** Fehlermeldung in einfacher Sprache oder null */
export function contactError(v) {
  const ct = contactType(v || '');
  if (!v || !String(v).trim()) return 'Bitte geben Sie eine E-Mail-Adresse oder Handynummer ein.';
  if (ct === 'foreign') return 'Handynummern aus dem Ausland können wir noch nicht nutzen. Bitte verwenden Sie Ihre E-Mail-Adresse.';
  if (ct === 'landline') return 'Das sieht nach einer Festnetznummer aus. Dorthin können wir keine SMS schicken. Bitte geben Sie eine Handynummer oder E-Mail-Adresse an.';
  if (!ct) return 'Bitte prüfen Sie die Eingabe, z. B. name@example.org oder 0151 23456789.';
  if (String(v).length > 254) return 'Diese Angabe ist zu lang.';
  return null;
}
