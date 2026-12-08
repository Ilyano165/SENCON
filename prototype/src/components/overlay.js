// Dialoge (natives <dialog>, mit Fokusfalle des Browsers) und Kurzmeldungen (Toast)
import { icon, esc } from './ui.js';

let toastTimer;
export function toast(text, ic = 'check-circle-2') {
  const region = document.getElementById('toasts');
  if (!region) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `${icon(ic)}<span>${esc(text)}</span>`;
  region.appendChild(el);
  while (region.children.length > 2) region.firstElementChild.remove();
  clearTimeout(toastTimer);
  setTimeout(() => el.remove(), 4200);
}

/**
 * Öffnet einen Dialog.
 * body: HTML · actions: [{label, variant, value}] · onAction(value, dialogEl) → false verhindert Schließen
 */
export function openDialog({ title, body, actions = [{ label: 'Schließen', value: 'close', variant: 'secondary' }], sheet = true, onAction, onOpen }) {
  const dlg = document.createElement('dialog');
  dlg.className = `dialog ${sheet ? 'dialog--sheet' : ''}`;
  const titleId = `dlg-${Math.random().toString(36).slice(2, 8)}`;
  dlg.setAttribute('aria-labelledby', titleId);
  dlg.innerHTML = `
    <div class="dialog__head"><h2 class="dialog__title" id="${titleId}">${title}</h2>
      <button class="icon-btn" type="button" data-dlg="close" aria-label="Dialog schließen">${icon('x')}</button></div>
    <div class="dialog__body">${body}</div>
    ${actions.length ? `<div class="dialog__foot">${actions.map((a) => `<button type="button" class="btn ${a.variant ? 'btn--' + a.variant : ''}" data-dlg="${a.value}">${a.label}</button>`).join('')}</div>` : ''}`;
  document.body.appendChild(dlg);
  const close = () => { dlg.close(); };
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dlg]');
    if (e.target === dlg) { close(); return; }
    if (!b) return;
    const v = b.dataset.dlg;
    if (v === 'close') { close(); return; }
    const keep = onAction ? onAction(v, dlg) === false : false;
    if (!keep) close();
  });
  dlg.showModal();
  if (onOpen) onOpen(dlg);
  return dlg;
}

/** Bestätigungsdialog. Liefert ein Promise<boolean>. */
export function confirmDialog({ title, text, confirm = 'Ja', cancel = 'Abbrechen', danger = false }) {
  return new Promise((resolve) => {
    let result = false;
    const dlg = openDialog({
      title, body: `<p>${text}</p>`,
      actions: [{ label: cancel, value: 'no', variant: 'secondary' }, { label: confirm, value: 'yes', variant: danger ? 'danger' : '' }],
      onAction: (v) => { result = v === 'yes'; },
    });
    dlg.addEventListener('close', () => resolve(result));
  });
}
