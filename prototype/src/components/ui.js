// Grundbausteine des Designsystems als Funktionen, die HTML-Text liefern.
import { ICONS } from './icon-paths.js';

/** HTML-Sonderzeichen maskieren (alle Nutzereingaben laufen hierdurch) */
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export const html = (strings, ...vals) => strings.reduce((out, s, i) => out + s + (i < vals.length ? (Array.isArray(vals[i]) ? vals[i].join('') : vals[i] ?? '') : ''), '');

export function icon(name, cls = '') {
  const body = ICONS[name] || ICONS['circle-help'];
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

/** Schaltfläche. href → Link, sonst <button>. */
export function btn(label, { variant = '', href, action, icon: ic, iconRight, size = '', block = false, attrs = '', type = 'button', disabled = false } = {}) {
  const cls = ['btn', variant && `btn--${variant}`, size && `btn--${size}`, block && 'btn--block'].filter(Boolean).join(' ');
  const inner = `${ic ? icon(ic) : ''}<span>${label}</span>${iconRight ? icon(iconRight) : ''}`;
  if (href) return `<a class="${cls}" href="${href}" ${attrs}>${inner}</a>`;
  return `<button class="${cls}" type="${type}" ${action ? `data-action="${action}"` : ''} ${disabled ? 'disabled' : ''} ${attrs}>${inner}</button>`;
}

export function badge(label, variant = '', ic) {
  return `<span class="badge ${variant ? 'badge--' + variant : ''}">${ic ? icon(ic) : ''}${label}</span>`;
}

export function avatar(person, size = '') {
  if (!person) return '';
  return `<span class="avatar ${size ? 'avatar--' + size : ''} ${person.color || ''}" aria-hidden="true">${esc(person.initials || person.name?.[0] || '?')}</span>`;
}

export function alertBox(title, text, variant = 'info', ic) {
  const icons = { info: 'info', success: 'check-circle-2', warning: 'triangle-alert', danger: 'circle-alert', welcome: 'hand-heart' };
  return `<div class="alert alert--${variant}" role="${variant === 'danger' ? 'alert' : 'status'}">${icon(ic || icons[variant])}<div>${title ? `<strong class="alert__title">${title}</strong>` : ''}${text ? `<span>${text}</span>` : ''}</div></div>`;
}

export function empty({ ic = 'search', title, text, action = '', h1 = false }) {
  const t = h1 ? 'h1' : 'p';
  return `<div class="empty"><div class="empty__icon">${icon(ic, 'icon--lg')}</div><${t} class="empty__title">${title}</${t}><p class="empty__text">${text}</p>${action}</div>`;
}

export function loading(text = 'Wird geladen …') {
  return `<div class="loading-block" role="status"><span class="spinner" aria-hidden="true"></span><span>${text}</span></div>`;
}

export function skeletonCards(n = 3) {
  return `<div class="grid-3" aria-hidden="true">${Array.from({ length: n }, () => `<div class="card skeleton-card"><div class="skeleton skeleton-media"></div><div class="skeleton skeleton-line" style="width:40%"></div><div class="skeleton skeleton-line" style="width:80%"></div><div class="skeleton skeleton-line" style="width:60%;margin-bottom:20px"></div></div>`).join('')}</div>`;
}

/** Textfeld mit Beschriftung, Hinweis und Fehlermeldung */
export function field({ id, label, type = 'text', value = '', hint = '', error = '', optional = false, attrs = '', textarea = false, rows = 4, inputClass = '' }) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-err`].filter(Boolean).join(' ');
  const control = textarea
    ? `<textarea class="textarea" id="${id}" name="${id}" rows="${rows}" ${describedBy ? `aria-describedby="${describedBy}"` : ''} ${error ? 'aria-invalid="true"' : ''} ${attrs}>${esc(value)}</textarea>`
    : `<input class="input ${inputClass}" id="${id}" name="${id}" type="${type}" value="${esc(value)}" ${describedBy ? `aria-describedby="${describedBy}"` : ''} ${error ? 'aria-invalid="true"' : ''} ${attrs}>`;
  return `<div class="field ${error ? 'field--error' : ''}" data-field="${id}">
    <label class="field__label" for="${id}">${label}${optional ? ' <span class="field__optional">(freiwillig)</span>' : ''}</label>
    ${hint ? `<span class="field__hint" id="${id}-hint">${hint}</span>` : ''}
    ${control}
    ${error ? `<p class="field__error" id="${id}-err">${icon('circle-alert')}<span>${error}</span></p>` : ''}
  </div>`;
}

export function choice({ name, value, label, desc = '', checked = false, radio = false, attrs = '' }) {
  return `<label class="choice ${radio ? 'choice--radio' : ''}">
    <input type="${radio ? 'radio' : 'checkbox'}" name="${name}" value="${esc(value)}" ${checked ? 'checked' : ''} ${attrs}>
    <span class="choice__box">${radio ? '' : icon('check')}</span>
    <span class="choice__body"><span class="choice__title">${label}</span>${desc ? `<span class="choice__desc">${desc}</span>` : ''}</span>
  </label>`;
}

export function segmented(name, options, current) {
  return `<div class="segmented" role="radiogroup">${options.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}" ${String(current) === String(v) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
}

export function steps(current, total, label) {
  return `<div class="steps"><span>${label || `Schritt ${current} von ${total}`}</span><span class="steps__bar" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<span class="${i < current ? 'is-done' : ''}"></span>`).join('')}</span></div>`;
}

export function photo(name, alt, pos = 'center') {
  if (!name) return '';
  return `<img src="assets/img/${name}.jpg" alt="${esc(alt || '')}" loading="lazy" style="object-position:${pos}">`;
}

/** Logo: Wortmarke + Zeichen (zwei Bögen, die sich begegnen) */
export function logo(sub = '') {
  return `<span class="logo__mark" aria-hidden="true"><svg viewBox="0 0 40 40" width="34" height="34"><circle cx="20" cy="20" r="19" fill="#1F5248"/><path d="M11 25.5c2.2-6.8 6.5-10.5 9-10.5s6.8 3.7 9 10.5" fill="none" stroke="#F3CF7A" stroke-width="3.2" stroke-linecap="round"/><circle cx="14.5" cy="14" r="3.1" fill="#fff"/><circle cx="25.5" cy="14" r="3.1" fill="#F8E6DD"/></svg></span><span><span class="logo__word">ciruno</span>${sub ? `<span class="logo__sub">${sub}</span>` : ''}</span>`;
}

/** Schematische Lageskizze, wenn kein Foto des Treffpunkts vorliegt */
export function mapSketch(kind, label) {
  const shapes = {
    kiosk: '<rect x="150" y="70" width="70" height="44" rx="4" fill="#D7CDB9"/><text x="185" y="97" font-size="12" text-anchor="middle" fill="#4A5550">Kiosk</text><path d="M0 150 H320" stroke="#fff" stroke-width="16"/><path d="M40 0 V230" stroke="#fff" stroke-width="10"/><circle cx="70" cy="40" r="22" fill="#B9CDB2"/><circle cx="260" cy="40" r="26" fill="#B9CDB2"/><circle cx="280" cy="190" r="22" fill="#B9CDB2"/>',
    eingang: '<rect x="90" y="40" width="160" height="80" rx="4" fill="#D7CDB9"/><rect x="155" y="104" width="30" height="16" fill="#1F5248"/><text x="170" y="80" font-size="12" text-anchor="middle" fill="#4A5550">Gebäude</text><path d="M0 160 H320" stroke="#fff" stroke-width="18"/>',
    bahnhof: '<rect x="40" y="40" width="240" height="60" rx="4" fill="#D7CDB9"/><text x="160" y="76" font-size="12" text-anchor="middle" fill="#4A5550">Bahnhof</text><rect x="230" y="110" width="50" height="26" rx="3" fill="#22557C"/><path d="M0 170 H320" stroke="#fff" stroke-width="18"/>',
    parkplatz: '<rect x="60" y="60" width="160" height="90" rx="6" fill="#DCD5C8"/><text x="140" y="110" font-size="18" font-weight="700" text-anchor="middle" fill="#8C8476">P</text><path d="M0 190 H320" stroke="#fff" stroke-width="14"/><circle cx="270" cy="60" r="30" fill="#B9CDB2"/><circle cx="40" cy="30" r="22" fill="#B9CDB2"/>',
    tor: '<rect x="40" y="30" width="240" height="120" rx="6" fill="#C9DABE"/><text x="160" y="90" font-size="12" text-anchor="middle" fill="#4A5550">Garten</text><rect x="140" y="146" width="40" height="8" fill="#2D6A43"/><path d="M0 185 H320" stroke="#fff" stroke-width="16"/>',
  };
  return `<svg class="mapsketch" viewBox="0 0 320 230" role="img" aria-label="Lageskizze: ${esc(label)}"><rect width="320" height="230" fill="#EAE5DA"/>${shapes[kind] || shapes.eingang}
    <g transform="translate(160 150)"><circle r="20" fill="#B4472A" opacity="0.18"/><path d="M0 -34c-9 0-15 6.5-15 14.5C-15-9 0 4 0 4s15-13 15-23.5C15-27.5 9-34 0-34z" fill="#B4472A"/><circle cy="-20" r="5" fill="#fff"/></g>
    <rect x="10" y="10" width="${Math.min(300, label.length * 7.4 + 20)}" height="28" rx="6" fill="#fff"/><text x="20" y="29" font-size="13" font-weight="700" fill="#1B2420">${esc(label)}</text></svg>`;
}

/** Umschalter zwischen verwandten Ansichten (z. B. Aktivitäten | Veranstaltungen). items: [[label, href, aktiv]] */
export function viewSwitch(label, items) {
  return `<nav class="view-switch" aria-label="${label}">${items.map(([l, h, on]) => `<a href="${h}" ${on ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
}
