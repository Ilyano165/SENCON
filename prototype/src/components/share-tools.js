// Link kopieren, Kalenderdatei, Route (Phase 15) – vorher Attrappen.
// Grundsatz: Eine Erfolgsmeldung erscheint nur, wenn der Schritt wirklich gelungen ist.
import { openDialog, toast } from './overlay.js';
import { esc, icon, alertBox } from './ui.js';

/** Öffentlicher CIRUNO-Link zu einer Seite der App (Hash-Route), auf Basis der tatsächlich geöffneten Adresse */
export const appLink = (hashPath) => `${location.origin}${location.pathname}#${hashPath.startsWith('/') ? hashPath : `/${hashPath}`}`;

/**
 * Text in die Zwischenablage. Reihenfolge: Clipboard-API (nur in sicherem Kontext, also https oder localhost) →
 * altes execCommand('copy') (ältere Safari-Versionen) → false (dann zeigt die Oberfläche den Link zum Selbstkopieren).
 */
export async function copyText(text) {
  try {
    if (window.isSecureContext && navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* abgelehnt (z. B. keine Berechtigung) → Ersatzweg */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; ta.style.top = '0';
    document.body.append(ta);
    ta.select(); ta.setSelectionRange(0, text.length); // iOS braucht die ausdrückliche Auswahl
    const ok = document.execCommand && document.execCommand('copy');
    ta.remove();
    return !!ok;
  } catch { return false; }
}

/** Dialog „Teilen“ mit echtem Link: Kopieren, auf dem Smartphone zusätzlich das Teilen-Menü des Systems */
export function shareDialog({ title, path, intro = 'Schicken Sie den Link zum Beispiel per Messenger oder E-Mail.' }) {
  const url = appLink(path);
  const canShare = typeof navigator.share === 'function';
  openDialog({
    title: 'Teilen',
    body: `<p>${esc(intro)}</p>
      <div class="card card--soft card--pad mt-4"><strong>${esc(title)}</strong>
        <label class="field mt-2" data-field="share-url"><span class="field__label sr-only">Link</span>
          <input class="input" id="share-url" type="url" readonly value="${esc(url)}" aria-describedby="share-hint" data-testid="share-url"></label>
        <p class="small muted mt-2" id="share-hint" data-share-hint>Der Link führt direkt zu dieser Seite.</p></div>`,
    actions: [{ label: 'Schließen', value: 'close', variant: 'secondary' }, ...(canShare ? [{ label: 'Teilen …', value: 'native', variant: 'secondary' }] : []), { label: 'Link kopieren', value: 'copy' }],
    // Der Dialog ruft onAction synchron auf: false hält ihn offen; geschlossen wird erst nach bestätigtem Kopieren.
    // Kopieren und Teilen starten noch im Klick (Benutzergeste), sonst verweigern Safari und Chrome den Zugriff.
    onAction: (v, dlg) => {
      if (v === 'native') {
        navigator.share({ title, url }).catch((err) => { if (err?.name !== 'AbortError') toast('Teilen ist auf diesem Gerät gerade nicht möglich. Bitte kopieren Sie den Link.', 'circle-alert'); });
        return false;
      }
      if (v !== 'copy') return undefined;
      copyText(url).then((ok) => {
        if (ok) { toast('Link kopiert.', 'check'); dlg.close(); return; }
        // Ersatz: Link markieren, damit er von Hand kopiert werden kann – keine Erfolgsmeldung
        const input = dlg.querySelector('#share-url'); input.focus(); input.select();
        const hint = dlg.querySelector('[data-share-hint]');
        hint.textContent = 'Kopieren ist hier nicht möglich. Der Link ist markiert – bitte lange darauf tippen bzw. Strg+C drücken.';
        hint.classList.add('field__error');
      });
      return false;
    },
  });
}

/**
 * Kalenderdatei öffnen. Erst prüfen, ob es sie gibt (sonst sähe man eine Fehlerseite statt einer Meldung),
 * dann die echte Adresse aufrufen: So zeigt iOS-Safari direkt „Zum Kalender hinzufügen“, Desktop-Browser laden die Datei.
 */
export async function openCalendar(url) {
  let res;
  try { res = await fetch(url, { credentials: 'same-origin' }); } catch {
    toast('Keine Verbindung zu CIRUNO. Die Kalenderdatei konnte nicht geladen werden.', 'circle-alert'); return false;
  }
  if (!res.ok) {
    let msg = 'Die Kalenderdatei ist für diesen Termin nicht verfügbar.';
    try { msg = (await res.json()).message || msg; } catch { /* keine JSON-Antwort */ }
    toast(msg, 'circle-alert'); return false;
  }
  location.assign(url);
  toast('Kalenderdatei geöffnet. Ihr Kalender fragt, ob der Termin eingetragen werden soll.', 'calendar-plus');
  return true;
}

/** Kartendienste. Die Adresse geht nur an den Dienst, den die Person auswählt. */
export const MAP_SERVICES = [
  ['OpenStreetMap', (q) => `https://www.openstreetmap.org/search?query=${encodeURIComponent(q)}`],
  ['Apple Karten', (q) => `https://maps.apple.com/?daddr=${encodeURIComponent(q)}`],
  ['Google Maps', (q) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`],
];

/** Route zur tatsächlichen Adresse. Ohne Adresse (z. B. private Einladung, Adresse verborgen) gibt es keine Route. */
export function routeDialog({ name, address }) {
  if (!address) { toast('Für diesen Ort ist keine Adresse freigegeben.', 'circle-alert'); return; }
  const q = [name, address].filter(Boolean).join(', ');
  openDialog({
    title: 'Route anzeigen',
    body: `<p><strong>${esc(name || '')}</strong><br><span class="muted">${esc(address)}</span></p>
      <div class="action-list mt-4" role="list">${MAP_SERVICES.map(([label, link]) => `<a class="action-row" role="listitem" href="${esc(link(q))}" target="_blank" rel="noopener noreferrer" data-map="${esc(label)}">
        <span class="action-row__icon">${icon('route')}</span><span class="action-row__text"><span class="action-row__title">${esc(label)}</span><span class="action-row__sub">Route öffnen</span></span>${icon('chevron-right')}</a>`).join('')}</div>
      <div class="mt-4">${alertBox('', 'Öffnet sich in einem neuen Fenster bzw. in der Karten-App. Die Adresse geht nur an den Dienst, den Sie auswählen.', 'info', 'shield-check')}</div>`,
    actions: [{ label: 'Schließen', value: 'close', variant: 'secondary' }],
  });
}
