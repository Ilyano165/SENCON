// CIRUNO Design Lab – Renderer für die drei Konzepte. Reines Browser-JS, keine Abhängigkeiten, keine Netzwerkanfragen.
// Zustand steht im Hash: #c=a|b|c & t=light|dark & s=feed|community|post|discover|profile|chats & st=normal|loading|empty|error
(() => {
  const D = window.LAB_DATA;
  const root = document.getElementById('app');
  const st = { liked: new Set(['p5']), saved: new Set(['p1']), joined: new Set(['garten', 'chor', 'wander', 'schach', 'gemeinde']), collapsed: new Set(),
    likeDelta: {}, feedFilter: 'alle', cTab: 'beitraege', dTab: 'events', evFilter: 'alle', pTab: 'communities', extraPosts: [], ticketTaken: new Set(), commentDraft: '' };

  // ---------- Hilfen ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ic = (n, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${window.ICONS[n] || ''}</svg>`;
  const P = (k) => D.people[k];
  const C = (k) => D.communities[k];
  const E = (k) => D.events.find((e) => e.id === k);
  const av = (k, size = '') => { const p = P(k) || D.me; return `<span class="avatar ${size ? 'avatar--' + size : ''}" data-tone="${p.tone}" aria-hidden="true">${esc(p.initials)}</span>`; };
  const cm = (k, size = '') => { const c = C(k); return `<span class="cmark ${size ? 'cmark--' + size : ''}" data-hue="${c.hue}" ${c.official ? 'data-official' : ''} aria-hidden="true">${esc(c.short)}</span>`; };
  const params = () => Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  const go = (patch) => { const p = { ...params(), ...patch }; location.hash = new URLSearchParams(p).toString(); };
  const link = (s, extra = '') => `#${new URLSearchParams({ ...params(), s, ...(extra ? Object.fromEntries(new URLSearchParams(extra)) : {}) }).toString()}`;
  const likes = (p) => p.likes + (st.likeDelta[p.id] || 0);
  const allPosts = () => [...st.extraPosts, ...D.posts];
  const logo = `<a class="logo" href="${'#'}" data-go="feed" aria-label="CIRUNO – Start"><svg viewBox="0 0 32 32" aria-hidden="true"><circle class="ring" cx="15" cy="17" r="10.5" fill="none" stroke-width="3"/><circle class="spot" cx="23.5" cy="8.5" r="4.5"/></svg><span class="logo__word">ciruno</span></a>`;

  let toastTimer;
  function toast(msg, iconName = 'check-circle-2') {
    document.querySelector('.toast')?.remove();
    const t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status'); t.innerHTML = `${ic(iconName)}<span>${esc(msg)}</span>`;
    root.querySelector('.app').appendChild(t);
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), 3200);
  }

  // ---------- Navigation ----------
  const NAV = [['feed', 'home', 'Start'], ['discover', 'compass', 'Entdecken'], ['chats', 'message-circle', 'Chats', 3], ['profile', 'user', 'Profil']];
  const navCurrent = (s) => (s === 'community' || s === 'post' ? 'feed' : s);
  function navLinks(cur, withIcons = true) {
    return NAV.map(([s, i, label, n]) => `<a class="nav-link" href="${link(s)}" ${navCurrent(cur) === s ? 'aria-current="page"' : ''}>${withIcons ? ic(i) : ''}<span>${label}</span>${n ? `<span class="dot-count" aria-label="${n} ungelesen">${n}</span>` : ''}</a>`).join('');
  }
  const themeBtn = (t) => `<button class="icon-btn" data-act="theme" aria-label="${t === 'dark' ? 'Helle Darstellung' : 'Dunkle Darstellung'}">${ic(t === 'dark' ? 'sun' : 'moon')}</button>`;
  const bell = (align = 'right') => `<div class="menu" data-menu><button class="icon-btn" data-act="menu" aria-haspopup="true" aria-expanded="false" aria-label="Benachrichtigungen, 2 neu">${ic('bell')}<span class="dot-count" aria-hidden="true">2</span></button>
    <div class="menu__list" role="menu" style="${align === 'left' ? 'left:0;right:auto;' : ''}min-width:300px">
      <p class="muted" style="font-size:var(--fs-xs);font-weight:700;padding:6px 12px">Neu</p>
      <a class="menu__item" role="menuitem" href="${link('post', 'id=p1')}">${cm('wander')}<span><strong style="display:block;font-size:var(--fs-s)">Helga hat auf Ihre Frage geantwortet</strong><span class="muted" style="font-size:var(--fs-xs)">Wanderfreunde · vor 25 Min.</span></span></a>
      <a class="menu__item" role="menuitem" href="${link('discover')}">${cm('gemeinde')}<span><strong style="display:block;font-size:var(--fs-s)">Neujahrssingen: Ihr Ticket ist gültig</strong><span class="muted" style="font-size:var(--fs-xs)">Stadt Musterstadt · gestern</span></span></a>
      <div class="menu__sep"></div>
      <button class="menu__item" role="menuitem" data-act="lab-note" data-msg="Das Postfach ist im Produkt vorhanden, aber nicht Teil dieses Labs.">${ic('inbox')}Alle Benachrichtigungen</button>
    </div></div>`;

  function frame(cur, t, inner, rail) {
    const topbar = `<header class="topbar">${logo}<div class="topbar__tools">${bell()}${themeBtn(t)}</div></header>`;
    const tabbar = `<nav class="tabbar" aria-label="Hauptnavigation">
      <a class="nav-link" href="${link('feed')}" ${navCurrent(cur) === 'feed' ? 'aria-current="page"' : ''}>${ic('home')}<span>Start</span></a>
      <a class="nav-link" href="${link('discover')}" ${cur === 'discover' ? 'aria-current="page"' : ''}>${ic('compass')}<span>Entdecken</span></a>
      <button class="nav-link create" data-act="create" aria-label="Erstellen">${ic('plus')}<span style="color:var(--text-2)">Erstellen</span></button>
      <a class="nav-link" href="${link('chats')}" ${cur === 'chats' ? 'aria-current="page"' : ''}>${ic('message-circle')}<span>Chats</span><span class="dot-count" aria-label="3 ungelesen">3</span></a>
      <a class="nav-link" href="${link('profile')}" ${cur === 'profile' ? 'aria-current="page"' : ''}>${ic('user')}<span>Profil</span></a></nav>`;
    const c = params().c;
    if (c === 'a') {
      return `<div class="shell">${topbar}<header class="masthead"><div class="masthead__in">${logo}<nav aria-label="Hauptnavigation">${navLinks(cur, false)}</nav>
        <div class="masthead__tools"><button class="btn btn--primary" data-act="create">${ic('plus')}Erstellen</button>${bell()}${themeBtn(t)}<a href="${link('profile')}" aria-label="Ihr Profil">${av('mira', 's')}</a></div></div></header>
        <main class="main" id="main"><div class="layout"><div>${inner}</div>${rail ? `<aside class="rail" aria-label="Nebenspalte">${rail}</aside>` : ''}</div></main>${tabbar}</div>`;
    }
    const side = `<aside class="sidebar" aria-label="Hauptnavigation">${logo}
      <nav style="display:grid;gap:2px">${navLinks(cur)}</nav>
      <button class="btn btn--primary btn--block" data-act="create">${ic('plus')}<span>Erstellen</span></button>
      ${c === 'b' ? `<div><p class="sidebar__label">Ihre Communities</p>${D.me.circles.map((k) => `<a class="circle-link" data-hue="${C(k).hue}" href="${link('community', 'id=' + k)}"><i></i>${esc(C(k).name)}${k === 'wander' ? '<em>2</em>' : ''}</a>`).join('')}</div>` : ''}
      <div class="${c === 'c' ? 'sidebar__foot' : ''}" style="${c === 'b' ? 'margin-top:auto;display:flex;gap:4px;align-items:center' : ''}">${c === 'c' ? `${av('mira', 's')}<div><strong style="display:block">Mira Albers</strong><span class="muted">Nordviertel</span></div><span style="margin-left:auto;display:flex">` : ''}${bell('left')}${themeBtn(t)}${c === 'c' ? '</span>' : ''}</div></aside>`;
    if (c === 'c') return `<div class="shell">${side}<main class="main" id="main">${topbar}<div class="layout"><div class="col">${inner}</div>${rail ? `<aside class="rail" aria-label="Nebenspalte">${rail}</aside>` : ''}</div></main>${tabbar}</div>`;
    return `<div class="shell">${side}<main class="main" id="main">${topbar}<div class="layout"><div>${inner}</div>${rail ? `<aside class="rail" aria-label="Nebenspalte">${rail}</aside>` : ''}</div></main>${tabbar}</div>`;
  }

  // ---------- Bausteine ----------
  function reactBar(p) {
    const on = st.liked.has(p.id), sv = st.saved.has(p.id);
    return `<div class="react">
      <button class="react__btn" data-act="like" data-id="${p.id}" aria-pressed="${on}" aria-label="Gefällt mir, ${likes(p)}">${ic('heart')}<span class="num">${likes(p)}</span></button>
      <a class="react__btn" href="${link('post', 'id=' + p.id)}" aria-label="${p.comments} Kommentare">${ic('message-square')}<span class="num">${p.comments}</span></a>
      <button class="react__btn" data-act="share" aria-label="Link kopieren">${ic('link')}<span class="${params().c === 'b' ? '' : 'sr-only'}">Teilen</span></button>
      <span class="react__spacer"></span>
      <button class="react__btn" data-act="save" data-id="${p.id}" aria-pressed="${sv}" aria-label="${sv ? 'Gespeichert' : 'Speichern'}">${ic('bookmark')}</button></div>`;
  }
  function postMenu(p) {
    return `<div class="menu" data-menu><button class="icon-btn" data-act="menu" aria-haspopup="true" aria-expanded="false" aria-label="Weitere Aktionen zum Beitrag">${ic('ellipsis')}</button>
      <div class="menu__list" role="menu">
        <button class="menu__item" role="menuitem" data-act="save" data-id="${p.id}">${ic('bookmark')}${st.saved.has(p.id) ? 'Nicht mehr speichern' : 'Speichern'}</button>
        <button class="menu__item" role="menuitem" data-act="share">${ic('link')}Link kopieren</button>
        <button class="menu__item" role="menuitem" data-act="mute" data-c="${p.c}">${ic('bell-off')}Community stummschalten</button>
        <div class="menu__sep"></div>
        <button class="menu__item menu__item--danger" role="menuitem" data-act="report">${ic('flag')}Beitrag melden</button></div></div>`;
  }
  function linkedEvent(p) {
    if (!p.event) return '';
    const e = E(p.event);
    return `<a class="linked" href="${link('discover', 'ev=' + e.id)}" data-act="event" data-id="${e.id}"><img src="${e.image}" alt=""><span><strong>${esc(e.title)}</strong><span>${e.day}, ${e.dnum}. ${e.month} · ${e.time} · ${esc(e.place)}</span></span>${ic('chevron-right')}</a>`;
  }
  const roleBadge = (role) => (role === 'Offiziell' ? `<span class="badge badge--official">${ic('badge-check')}Offiziell</span>` : role && role !== 'Mitglied' ? `<span class="badge">${esc(role)}</span>` : '');

  function post(p, opts = {}) {
    const c = params().c, com = C(p.c), by = P(p.by) || D.me, full = !!opts.full;
    const title = p.title ? (full ? `<h1>${esc(p.title)}</h1>` : `<a href="${link('post', 'id=' + p.id)}">${esc(p.title)}</a>`) : '';
    const media = p.image ? `<div class="post-media"><img src="${p.image}" alt="${esc(p.alt || 'Foto zum Beitrag')}" loading="lazy"></div>` : '';
    const pin = p.pinned ? `<span class="badge badge--accent">${ic('megaphone')}Angeheftet</span>` : '';
    if (c === 'a') {
      const head = `<div class="byline"><a class="kicker" href="${link('community', 'id=' + p.c)}">${esc(com.name)}</a><span aria-hidden="true">·</span><span>${p.time}</span>${pin}<span style="margin-left:auto">${postMenu(p)}</span></div>`;
      const body = full ? `${head}${title}<p class="story__text">${esc(p.text)}</p>${media}${linkedEvent(p)}` : `${head}${p.title ? `<h2 class="story__title">${title}</h2>` : ''}<p class="story__text">${esc(p.text)}</p>${media}${linkedEvent(p)}`;
      return `<article class="${full ? 'article' : 'story'} ${p.role === 'Offiziell' && !full ? 'story--official' : ''}" style="${full ? 'display:grid;gap:14px' : ''}">${body}
        <div class="byline">${av(p.by, 's')}<span><strong style="color:var(--text)">${esc(by.name)}</strong></span>${roleBadge(p.role)}</div>${reactBar(p)}</article>`;
    }
    if (c === 'b') {
      return `<article class="card pcard" data-hue="${com.hue}"><div class="pcard__head">${av(p.by)}<div style="min-width:0;flex:1"><div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><strong>${esc(by.name)}</strong>${roleBadge(p.role)}</div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:2px"><a class="pcard__where" href="${link('community', 'id=' + p.c)}"><i></i>${esc(com.name)}</a><span class="muted" style="font-size:var(--fs-xs)">${p.time}</span>${pin}</div></div>${postMenu(p)}</div>
        ${p.title ? (full ? title.replace('<h1', '<h1 style="font-size:var(--fs-2xl)"') : `<h3>${title}</h3>`) : ''}<p>${esc(p.text)}</p>${media}${linkedEvent(p)}${reactBar(p)}</article>`;
    }
    const wrapCls = full ? 'article' : `row-post ${p.pinned ? 'pinned' : ''}`;
    const meta = `<div class="row-post__meta"><a href="${link('community', 'id=' + p.c)}">${esc(com.name)}</a>${com.official ? `<span class="badge badge--official">${ic('badge-check')}Offiziell</span>` : ''}<span class="muted">· ${esc(by.name)}${p.role && p.role !== 'Mitglied' && p.role !== 'Offiziell' ? ' · ' + esc(p.role) : ''} · ${p.time}</span>${p.pinned ? '<span class="mark">Angeheftet</span>' : ''}</div>`;
    if (full) return `<article class="article"><div style="display:flex;gap:12px;align-items:center"><span class="kmark">${cm(p.c)}${av(p.by)}</span><div style="flex:1;min-width:0">${meta}</div>${postMenu(p)}</div>${title}<p style="font-size:var(--fs-l)">${esc(p.text)}</p>${media}${linkedEvent(p)}${reactBar(p)}</article>`;
    return `<article class="${wrapCls}"><span class="kmark">${cm(p.c)}${av(p.by)}</span><div style="min-width:0"><div style="display:flex;align-items:flex-start;gap:8px"><div style="flex:1;min-width:0">${meta}</div><div style="margin:-10px -12px 0 0">${postMenu(p)}</div></div>
      ${p.title ? `<h3>${title}</h3>` : ''}<p>${esc(p.text)}</p>${media}${linkedEvent(p)}${reactBar(p)}</div></article>`;
  }

  function stateBlock(kind, what) {
    if (kind === 'loading') return `<div aria-busy="true" aria-label="${what} werden geladen" style="display:grid;gap:18px;padding:16px 0">${[1, 2, 3].map(() => `<div style="display:grid;gap:10px"><div style="display:flex;gap:10px;align-items:center"><span class="skeleton" style="width:40px;height:40px;border-radius:50%"></span><span class="skeleton" style="width:40%;height:14px"></span></div><span class="skeleton" style="width:80%;height:20px"></span><span class="skeleton" style="width:100%;height:14px"></span><span class="skeleton" style="width:64%;height:14px"></span></div>`).join('')}<span class="sr-only" role="status">${what} werden geladen …</span></div>`;
    if (kind === 'empty') return `<div style="text-align:center;padding:48px 16px;display:grid;gap:12px;justify-items:center">${ic(what === 'Beiträge' ? 'users' : 'calendar', '')}<h2 style="font-size:var(--fs-xl)">${what === 'Beiträge' ? 'Noch ruhig hier' : 'Keine Veranstaltungen gefunden'}</h2><p class="t2" style="max-width:40ch">${what === 'Beiträge' ? 'Beiträge erscheinen hier, sobald Sie einer Community beitreten. In Musterstadt gibt es gerade 38 öffentliche Communities.' : 'Mit diesen Filtern gibt es nichts in den nächsten vier Wochen. Versuchen Sie „Alle“.'}</p><a class="btn btn--primary" href="${link('discover', 'st=normal')}">${what === 'Beiträge' ? 'Communities entdecken' : 'Alle Veranstaltungen'}</a></div>`;
    return `<div class="notice notice--danger" role="alert" style="margin:16px 0">${ic('wifi-off')}<div><strong style="display:block">${what} konnten nicht geladen werden</strong>Keine Verbindung zum Server. Bereits geladene Inhalte bleiben sichtbar, es wurde nichts verändert.<div style="margin-top:10px"><a class="btn btn--secondary" href="${link(params().s, 'st=normal')}">${ic('refresh-cw')}Erneut versuchen</a></div></div></div>`;
  }

  // ---------- Nebenspalte ----------
  function rail() {
    const next = D.events.filter((e) => e.status !== 'cancelled').slice(0, 3);
    return `<section class="rail-block"><h2>Demnächst</h2>${next.map((e) => `<a class="rail-item" href="${link('discover', 'ev=' + e.id)}" data-act="event" data-id="${e.id}"><span class="cmark" data-hue="${C(e.c).hue}" style="border-radius:var(--radius-m);${params().c === 'a' ? 'background:var(--surface-subtle);color:var(--text)' : ''}">${e.dnum}</span><span><strong>${esc(e.title)}</strong><span>${e.day}, ${e.dnum}. ${e.month} · ${e.time.split('–')[0]} Uhr</span></span></a>`).join('')}</section>
      <section class="rail-block"><h2>Ihre Communities</h2>${D.me.circles.slice(0, 4).map((k) => `<a class="rail-item" href="${link('community', 'id=' + k)}">${cm(k)}<span><strong>${esc(C(k).name)}</strong><span>${C(k).members.toLocaleString('de-DE')} Mitglieder</span></span></a>`).join('')}</section>
      <section class="rail-block"><p class="private-note">${ic('lock')}Keine Direktnachrichten: Gespräche laufen in Communities und Veranstaltungen.</p></section>`;
  }

  // ---------- Screens ----------
  function feed() {
    const p = params(), c = p.c, s = p.st || 'normal';
    const filters = [['alle', 'Alle'], ['ankuendigungen', 'Ankündigungen'], ['termine', 'Mit Termin']];
    let list = allPosts().filter((x) => st.joined.has(x.c));
    if (st.feedFilter === 'ankuendigungen') list = list.filter((x) => x.role === 'Offiziell' || x.kind);
    if (st.feedFilter === 'termine') list = list.filter((x) => x.event);
    const chips = `<div class="chips" role="group" aria-label="Beiträge filtern">${filters.map(([k, l]) => `<button class="chip" data-act="feed-filter" data-k="${k}" aria-pressed="${st.feedFilter === k}">${l}</button>`).join('')}</div>`;
    const composer = `<button class="${c === 'b' ? 'card' : ''}" data-act="compose" style="display:flex;gap:12px;align-items:center;width:100%;text-align:left;cursor:pointer;border:${c === 'b' ? '1px solid var(--border)' : '0'};${c === 'a' ? 'border:1px solid var(--border);border-radius:var(--radius-m);background:var(--surface);' : c === 'c' ? 'background:none;' : ''}padding:${c === 'c' ? '14px 20px' : '12px 14px'};color:var(--text-2);min-height:56px">${av('mira', 's')}<span style="flex:1">In einer Ihrer Communities schreiben …</span>${ic('image')}</button>`;
    const body = s === 'normal' ? (list.length ? list.map((x) => post(x)).join('') : stateBlock('empty', 'Beiträge')) : stateBlock(s, 'Beiträge');
    const sub = `Aus Ihren ${st.joined.size} Communities in Musterstadt`;
    if (c === 'a') return frame('feed', p.t, `<p class="kicker" style="color:var(--text-2)">Samstag, 2. Januar</p><h1 class="page-title" style="margin:4px 0 6px">Was in Ihren Kreisen los ist</h1><p class="t2" style="margin-bottom:18px">${sub}</p>${composer}<div style="margin:16px 0 4px">${chips}</div>${body}`, rail());
    if (c === 'b') return frame('feed', p.t, `<div class="page-head"><div><h1 class="page-title">Start</h1><p class="t2">${sub}</p></div></div>${composer}<div style="margin:16px 0">${chips}</div>${body}`, `<div class="card">${rail()}</div>`);
    return frame('feed', p.t, `<div class="col-head"><h1 class="page-title">Start</h1><p class="muted" style="font-size:var(--fs-s)">${sub}</p><div style="margin:10px 0 12px">${chips}</div></div>${composer}<div style="border-top:1px solid var(--divider)">${body}</div>`, rail());
  }

  function community() {
    const p = params(), c = p.c, k = p.id && C(p.id) ? p.id : 'wander', com = C(k), joined = st.joined.has(k);
    const joinBtn = joined ? `<button class="btn btn--secondary" data-act="join" data-id="${k}" aria-pressed="true">${ic('check')}Mitglied</button>` : `<button class="btn btn--primary" data-act="join" data-id="${k}" aria-pressed="false">${ic('plus')}${com.join === 'Mit Anfrage' ? 'Beitritt anfragen' : 'Beitreten'}</button>`;
    const chatBtn = `<button class="btn btn--secondary" data-act="lab-note" data-msg="Der Community-Chat ist im Produkt vorhanden, aber nicht Teil dieses Labs." ${joined ? '' : 'disabled title="Nur für Mitglieder"'}>${ic('message-circle')}Chat</button>`;
    const menu = `<div class="menu" data-menu><button class="icon-btn" data-act="menu" aria-haspopup="true" aria-expanded="false" aria-label="Weitere Aktionen zur Community">${ic('ellipsis')}</button><div class="menu__list" role="menu"><button class="menu__item" role="menuitem" data-act="share">${ic('link')}Link kopieren</button><button class="menu__item" role="menuitem" data-act="mute" data-c="${k}">${ic('bell-off')}Stummschalten</button><div class="menu__sep"></div><button class="menu__item menu__item--danger" role="menuitem" data-act="report">${ic('flag')}Community melden</button></div></div>`;
    const badges = `<span class="badge">${esc(com.category)}</span><span class="badge">${ic(com.visibility === 'Öffentlich' ? 'globe' : 'lock')}${com.visibility}</span>${com.official ? `<span class="badge badge--official">${ic('badge-check')}Offizielle Gemeinde-Community</span>` : ''}`;
    const facts = `<span class="t2" style="display:inline-flex;gap:14px;flex-wrap:wrap;font-size:var(--fs-s)"><span style="display:inline-flex;gap:6px;align-items:center">${ic('users')}${com.members.toLocaleString('de-DE')} Mitglieder</span><span style="display:inline-flex;gap:6px;align-items:center">${ic('map-pin')}${esc(com.place)}</span><span style="display:inline-flex;gap:6px;align-items:center">${ic('building-2')}${esc(com.operator)}</span></span>`;
    const tabs = [['beitraege', 'Beiträge'], ['ueber', 'Über'], ['veranstaltungen', 'Veranstaltungen'], ['mitglieder', 'Mitglieder']];
    const tabBar = `<div class="tabs" role="tablist" aria-label="Bereiche der Community">${tabs.map(([t, l]) => `<button class="tab" role="tab" id="tab-${t}" aria-controls="panel" aria-selected="${st.cTab === t}" data-act="ctab" data-k="${t}">${l}</button>`).join('')}</div>`;
    const extra = k === 'wander' ? [{ id: 'p6', c: 'wander', by: 'ole', role: 'Mitglied', time: 'vor 2 Tagen', title: null, text: 'Hat jemand am Samstag eine blaue Trinkflasche am Parkplatz gefunden? Aufkleber vom Reparatur-Café drauf.', likes: 3, comments: 2 }] : [];
    let panel;
    if (st.cTab === 'beitraege') {
      const list = [...st.extraPosts.filter((x) => x.c === k), ...D.posts.filter((x) => x.c === k), ...extra];
      panel = joined ? `<button data-act="compose" data-c="${k}" class="btn btn--secondary btn--block" style="justify-content:flex-start;margin:16px ${c === 'c' ? '20px;width:calc(100% - 40px)' : '0'};color:var(--text-2);font-weight:600">${ic('pencil')}In ${esc(com.name)} schreiben …</button>${list.map((x) => post(x)).join('')}` : `<div class="notice" style="margin:16px 0">${ic('info')}<div>Lesen können Sie öffentliche Beiträge auch ohne Mitgliedschaft. Schreiben und kommentieren können nur Mitglieder.</div></div>${list.map((x) => post(x)).join('')}`;
    } else if (st.cTab === 'ueber') {
      panel = `<div style="display:grid;gap:18px;padding:18px 0"><p style="font-size:var(--fs-l);max-width:62ch">${esc(com.about)}</p>${com.rules.length ? `<div><h2 style="font-size:var(--fs-l);margin-bottom:8px">Regeln dieser Community</h2><ol style="margin:0;padding-left:20px;display:grid;gap:6px">${com.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ol></div>` : ''}<dl style="display:grid;grid-template-columns:max-content 1fr;gap:6px 16px;margin:0"><dt class="muted">Betrieben von</dt><dd style="margin:0">${esc(com.operator)}</dd><dt class="muted">Beitritt</dt><dd style="margin:0">${com.join}</dd><dt class="muted">Veröffentlichen</dt><dd style="margin:0">Alle Mitglieder · Moderation durch 3 Personen</dd><dt class="muted">Gegründet</dt><dd style="margin:0">März 2026</dd></dl></div>`;
    } else if (st.cTab === 'veranstaltungen') {
      panel = `<div style="padding-top:8px">${eventList(D.events.filter((e) => e.c === k).concat(k === 'wander' ? [] : []))}</div>`;
    } else {
      panel = joined ? `<div style="padding:12px 0"><p class="private-note" style="margin-bottom:8px">${ic('lock')}Nur für Mitglieder sichtbar</p>${['helga', 'paul', 'ole', 'tarik', 'jana'].map((m, i) => `<div class="rail-item" style="border-bottom:1px solid var(--divider);padding:10px 0">${av(m)}<span style="flex:1"><strong>${esc(P(m).name)}</strong><span>${i === 0 ? 'Administration' : i === 1 ? 'Moderation' : 'Mitglied'}</span></span></div>`).join('')}<p class="muted" style="font-size:var(--fs-s);padding-top:10px">und ${com.members - 5} weitere</p></div>` : `<div class="notice" style="margin:16px 0">${ic('lock')}<div>Die Mitgliederliste sehen nur Mitglieder. So bleibt sichtbar, wer dazugehört, ohne es Fremden zu zeigen.</div></div>`;
    }
    const cover = `<img src="${com.cover}" alt="">`;
    let head;
    if (c === 'a') head = `<div class="c-hero">${cover}</div><div class="c-head"><a class="kicker" href="${link('discover', 'dtab=communities')}">← Communities</a><div style="display:flex;gap:8px;flex-wrap:wrap">${badges}</div><h1>${esc(com.name)}</h1>${facts}<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px">${joinBtn}${chatBtn}${menu}</div></div>`;
    else if (c === 'b') head = `<div class="c-cover">${cover}</div><div class="c-head" data-hue="${com.hue}">${cm(k, 'l')}<div><h1>${esc(com.name)}</h1>${facts}</div><div style="display:flex;gap:8px;align-items:center">${joinBtn}${chatBtn}${menu}</div></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px">${badges}</div>`;
    else head = `<div class="c-cover">${cover}</div><div class="c-head"><div class="c-head__top">${cm(k, 'l')}<div><h1>${esc(com.name)}</h1><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${badges}</div></div>${menu}</div>${facts}<div style="display:flex;gap:8px;flex-wrap:wrap">${joinBtn}${chatBtn}</div></div>`;
    const inner = c === 'c' ? `${head}<div style="padding:0 12px">${tabBar}</div><div id="panel" role="tabpanel" aria-labelledby="tab-${st.cTab}" style="${st.cTab === 'beitraege' ? '' : 'padding:0 20px'}">${panel}</div>` : `${head}${tabBar}<div id="panel" role="tabpanel" aria-labelledby="tab-${st.cTab}">${panel}</div>`;
    const side = `<section class="rail-block"><h2>Über diese Community</h2><p style="font-size:var(--fs-s)">${esc(com.about)}</p></section><section class="rail-block"><h2>Nächster Termin</h2>${D.events.filter((e) => e.c === k).slice(0, 1).map((e) => `<a class="rail-item" href="#" data-act="event" data-id="${e.id}"><span class="cmark" data-hue="${com.hue}" style="border-radius:var(--radius-m)">${e.dnum}</span><span><strong>${esc(e.title)}</strong><span>${e.day}, ${e.dnum}. ${e.month} · ${e.time}</span></span></a>`).join('') || '<p class="muted" style="font-size:var(--fs-s)">Kein Termin geplant</p>'}</section>`;
    return frame('community', p.t, inner, c === 'b' ? `<div class="card">${side}</div>` : side);
  }

  function comment(k, depth = 0) {
    const by = P(k.by), collapsed = st.collapsed.has(k.id);
    if (k.moderated) return `<li class="comment"><p class="muted" style="display:flex;gap:8px;align-items:center;font-size:var(--fs-s)">${ic('shield-check')}Dieser Kommentar wurde von der Moderation entfernt (Regel 2: Fotos anderer nur mit Einverständnis).</p></li>`;
    const replies = k.replies?.length ? (collapsed ? `<button class="comment__collapse" data-act="collapse" data-id="${k.id}" aria-expanded="false">${ic('chevron-down')} ${k.replies.length} ${k.replies.length === 1 ? 'Antwort' : 'Antworten'} einblenden</button>` : `<button class="comment__collapse" data-act="collapse" data-id="${k.id}" aria-expanded="true">Antworten ausblenden</button><ul class="thread">${k.replies.map((r) => comment(r, depth + 1)).join('')}</ul>`) : '';
    return `<li class="comment"><div class="comment__head">${av(k.by, 's')}<strong>${esc(by.name)}</strong>${roleBadge(k.role)}<span class="muted">${k.time}</span></div><p class="comment__body">${esc(k.text)}</p>
      <div class="react"><button class="react__btn" data-act="like" data-id="${k.id}" aria-pressed="${st.liked.has(k.id)}" aria-label="Gefällt mir, ${k.likes + (st.likeDelta[k.id] || 0)}">${ic('heart')}<span class="num">${k.likes + (st.likeDelta[k.id] || 0)}</span></button><button class="react__btn" data-act="reply" data-name="${esc(by.first)}">${ic('reply')}Antworten</button></div>${replies}</li>`;
  }

  function postScreen() {
    const p = params(), c = p.c, item = allPosts().find((x) => x.id === p.id) || D.posts[0];
    const list = [...(D.comments[item.id] || D.comments.p1), { id: 'k6', moderated: true }];
    const back = `<a class="${c === 'a' ? 'kicker' : 'btn btn--ghost'}" href="${link('community', 'id=' + item.c)}" style="${c === 'a' ? '' : 'margin:0 0 8px -10px'}">${c === 'a' ? '← ' : ic('arrow-left')}${esc(C(item.c).name)}</a>`;
    const form = `<form class="field" data-act="comment-form" style="margin:12px 0 8px"><label for="cmt">Kommentar schreiben</label><textarea class="textarea" id="cmt" placeholder="Als Mira in ${esc(C(item.c).name)} antworten …" style="min-height:84px">${esc(st.commentDraft)}</textarea><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span class="hint">Sichtbar für alle, die diese Community lesen können.</span><button class="btn btn--primary" type="submit" ${st.commentDraft.trim() ? '' : 'disabled'}>${ic('send')}Senden</button></div></form>`;
    const comments = `<section aria-labelledby="ch"><h2 id="ch" class="comments-head" style="${c === 'a' ? '' : 'font-size:var(--fs-l);margin:20px 0 4px'}">${item.comments} Kommentare</h2>${form}<ul class="thread">${list.map((k) => comment(k)).join('')}</ul></section>`;
    if (c === 'c') return frame('post', p.t, `<div class="col-head" style="padding-bottom:10px">${back}</div>${post(item, { full: true })}<div class="comments">${comments}</div>`, rail());
    if (c === 'b') return frame('post', p.t, `${back}${post(item, { full: true })}<div class="card" style="padding:4px 16px 12px">${comments}</div>`, `<div class="card">${rail()}</div>`);
    return frame('post', p.t, `${back}${post(item, { full: true })}${comments}`, rail());
  }

  const stateLabel = (e) => ({ free: ['check-circle-2', e.spots], few: ['hourglass', e.spots], full: ['ban', 'Ausgebucht'], cancelled: ['circle-alert', 'Abgesagt'] }[e.status]);
  function eventList(list) {
    const c = params().c;
    if (!list.length) return stateBlock('empty', 'Veranstaltungen');
    const st8 = (e) => { const [i, l] = stateLabel(e); return `<span class="state state--${e.status}">${ic(i)}${esc(l)}</span>`; };
    const taken = (e) => (st.ticketTaken.has(e.id) || D.me.tickets.some((t) => t.e === e.id) ? `<span class="badge badge--success">${ic('ticket')}Ihr Ticket</span>` : '');
    if (c === 'b') return `<div class="ev-grid">${list.map((e) => `<a class="card ev-card ${e.status === 'cancelled' ? 'is-cancelled' : ''}" href="#" data-act="event" data-id="${e.id}" data-hue="${C(e.c).hue}"><div class="ev-card__media"><img src="${e.image}" alt=""><span class="ev-date"><span>${e.day}</span><strong>${e.dnum}</strong><span>${e.month}</span></span></div><div class="ev-card__body"><span class="pcard__where" style="justify-self:start;display:inline-flex;gap:6px;align-items:center;font-size:var(--fs-xs);font-weight:700;padding:2px 8px;border-radius:999px;background:var(--hue-soft);color:var(--hue)">${esc(C(e.c).name)}</span><span class="ev-title">${esc(e.title)}</span><span class="t2" style="font-size:var(--fs-s)">${e.time} · ${esc(e.place)}</span>${st8(e)}${taken(e)}</div></a>`).join('')}</div>`;
    if (c === 'c') {
      let out = '', last = '';
      list.forEach((e) => { const m = e.month === 'Jan' ? 'Januar 2027' : 'Februar 2027'; if (m !== last) { out += `<h2 class="day-head">${m}</h2>`; last = m; }
        out += `<a class="ev-row ${e.status === 'cancelled' ? 'is-cancelled' : ''}" href="#" data-act="event" data-id="${e.id}"><span class="ev-date"><span>${e.day}</span><strong>${e.dnum}</strong></span><span style="display:grid;gap:3px;min-width:0"><span class="row-post__meta"><span style="font-weight:700">${esc(C(e.c).name)}</span></span><span class="ev-title">${esc(e.title)}</span><span class="t2" style="font-size:var(--fs-s)">${e.time} · ${esc(e.place)}</span><span style="display:flex;gap:8px;flex-wrap:wrap">${st8(e)}${taken(e)}</span></span><img src="${e.image}" alt=""></a>`; });
      return out;
    }
    return `<div class="ev-list">${list.map((e) => `<a class="ev-row ${e.status === 'cancelled' ? 'is-cancelled' : ''}" href="#" data-act="event" data-id="${e.id}"><span class="ev-date"><strong>${e.dnum}</strong><span>${e.day} · ${e.month}</span></span><span style="display:grid;gap:4px;min-width:0"><span class="kicker">${esc(C(e.c).name)}</span><span class="ev-title">${esc(e.title)}</span><span class="t2">${e.time} · ${esc(e.place)}</span><span style="display:flex;gap:10px;flex-wrap:wrap;margin-top:2px">${st8(e)}${taken(e)}</span></span><img src="${e.image}" alt=""></a>`).join('')}</div>`;
  }

  function discover() {
    const p = params(), c = p.c, s = p.st || 'normal';
    const dtab = p.dtab || st.dTab;
    const seg = `<div class="tabs" role="tablist" aria-label="Was entdecken"><button class="tab" role="tab" aria-selected="${dtab === 'events'}" data-act="dtab" data-k="events">Veranstaltungen</button><button class="tab" role="tab" aria-selected="${dtab === 'communities'}" data-act="dtab" data-k="communities">Communities</button></div>`;
    let body;
    if (dtab === 'events') {
      const f = [['alle', 'Alle'], ['woche', 'Nächste 7 Tage'], ['frei', 'Ohne Anmeldung'], ['meine', 'Aus meinen Communities']];
      let list = D.events.slice().sort((a, b) => a.date.localeCompare(b.date));
      if (st.evFilter === 'woche') list = list.filter((e) => e.date <= '2027-01-09');
      if (st.evFilter === 'frei') list = list.filter((e) => e.spots === 'Ohne Anmeldung');
      if (st.evFilter === 'meine') list = list.filter((e) => st.joined.has(e.c));
      const chips = `<div class="chips" role="group" aria-label="Veranstaltungen filtern" style="margin:14px 0 ${c === 'b' ? '16px' : '4px'};${c === 'c' ? 'padding:0 20px' : ''}">${f.map(([k, l]) => `<button class="chip" data-act="ev-filter" data-k="${k}" aria-pressed="${st.evFilter === k}">${l}</button>`).join('')}</div>`;
      body = chips + (s === 'normal' ? eventList(list) : `<div style="${c === 'c' ? 'padding:0 20px' : ''}">${stateBlock(s, 'Veranstaltungen')}</div>`) + `<p class="private-note" style="margin:16px ${c === 'c' ? '20px' : '0'}">${ic('info')}Tickets sind im Pilot ausschließlich kostenlos. Bezahlte Tickets sind vorbereitet, aber nicht aktiv.</p>`;
    } else {
      const list = Object.keys(D.communities);
      body = `<div style="display:grid;gap:${c === 'b' ? '12px' : '0'};margin-top:12px;${c === 'b' ? 'grid-template-columns:repeat(auto-fill,minmax(260px,1fr))' : ''}">${list.map((k) => { const com = C(k), j = st.joined.has(k);
        return `<div class="${c === 'b' ? 'card' : ''}" data-hue="${com.hue}" style="display:grid;grid-template-columns:auto 1fr auto;gap:12px;align-items:center;padding:${c === 'b' ? '14px' : c === 'c' ? '14px 20px' : '16px 0'};${c === 'b' ? '' : 'border-bottom:1px solid var(--divider)'}">${cm(k)}<a href="${link('community', 'id=' + k)}" style="text-decoration:none;min-width:0"><strong style="display:block">${esc(com.name)}</strong><span class="muted" style="font-size:var(--fs-s)">${esc(com.category)} · ${com.members.toLocaleString('de-DE')} Mitglieder</span></a><button class="btn ${j ? 'btn--secondary' : 'btn--primary'}" data-act="join" data-id="${k}" aria-pressed="${j}" aria-label="${j ? 'Mitglied in ' + esc(com.name) : 'Beitreten: ' + esc(com.name)}">${j ? ic('check') : ''}${j ? 'Mitglied' : com.official ? 'Folgen' : 'Beitreten'}</button></div>`; }).join('')}</div>`;
    }
    const title = c === 'a' ? `<p class="kicker" style="color:var(--text-2)">Musterstadt und Umgebung</p><h1 class="page-title" style="margin:4px 0 12px">Entdecken</h1>` : `<h1 class="page-title">Entdecken</h1><p class="muted" style="font-size:var(--fs-s)">Musterstadt und Umgebung</p>`;
    if (c === 'c') return frame('discover', p.t, `<div class="col-head">${title}${seg}</div>${body}`, rail());
    return frame('discover', p.t, `${title}${seg}${body}`, c === 'b' ? `<div class="card">${rail()}</div>` : rail());
  }

  function profile() {
    const p = params(), c = p.c, me = D.me;
    const tabs = [['communities', 'Communities'], ['beitraege', 'Beiträge'], ['tickets', 'Tickets'], ['gespeichert', 'Gespeichert']];
    const tabBar = `<div class="tabs" role="tablist" aria-label="Profilbereiche" style="${c === 'c' ? 'padding:0 12px' : ''}">${tabs.map(([t, l]) => `<button class="tab" role="tab" aria-selected="${st.pTab === t}" data-act="ptab" data-k="${t}">${l}</button>`).join('')}</div>`;
    let panel;
    const pad = c === 'c' ? 'padding:0 20px' : '';
    if (st.pTab === 'communities') panel = me.circles.map((k) => `<a class="rail-item" href="${link('community', 'id=' + k)}" style="border-bottom:1px solid var(--divider);padding:12px 0">${cm(k)}<span style="flex:1"><strong>${esc(C(k).name)}</strong><span>${k === 'garten' ? 'Moderation' : 'Mitglied'} · ${esc(C(k).place)}</span></span>${ic('chevron-right')}</a>`).join('');
    else if (st.pTab === 'beitraege') panel = [['garten', 'Gießplan für die Osterferien steht', 'vor 4 Tagen'], ['chor', 'Wer fährt am Donnerstag aus dem Nordviertel?', 'vor 1 Woche']].map(([k, t, d]) => `<a class="rail-item" href="${link('community', 'id=' + k)}" style="border-bottom:1px solid var(--divider);padding:12px 0">${cm(k)}<span style="flex:1"><strong>${t}</strong><span>${esc(C(k).name)} · ${d}</span></span></a>`).join('') + `<p class="private-note" style="margin-top:10px">${ic('lock')}Andere sehen hier nur Beiträge aus Communities, die sie selbst lesen dürfen.</p>`;
    else if (st.pTab === 'tickets') panel = me.tickets.map((t) => { const e = E(t.e); return `<div style="display:grid;grid-template-columns:auto 1fr;gap:14px;align-items:center;padding:14px 0;border-bottom:1px solid var(--divider)"><span class="ev-date" style="min-width:56px;${c === 'a' ? '' : 'border:1px solid var(--border);border-radius:var(--radius-m);padding:6px 0'}"><strong style="display:block;font-size:1.5rem">${e.dnum}</strong><span style="font-size:11px;font-weight:700;text-transform:uppercase">${e.month}</span></span><div><strong style="display:block">${esc(e.title)}</strong><span class="t2" style="font-size:var(--fs-s)">${e.day}, ${e.dnum}. Januar · ${e.time} · ${esc(e.place)}</span><div style="display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap"><span class="badge badge--success">${ic('check-circle-2')}${t.state}</span><span class="badge">Kostenlos</span><button class="btn btn--secondary" data-act="ticket" data-code="${t.code}" data-id="${e.id}">${ic('qr-code')}Ticket öffnen</button></div></div></div>`; }).join('');
    else panel = [...st.saved].map((id) => allPosts().find((x) => x.id === id)).filter(Boolean).map((x) => `<a class="rail-item" href="${link('post', 'id=' + x.id)}" style="border-bottom:1px solid var(--divider);padding:12px 0">${cm(x.c)}<span style="flex:1"><strong>${esc(x.title || x.text.slice(0, 60) + ' …')}</strong><span>${esc(C(x.c).name)}</span></span>${ic('bookmark')}</a>`).join('') || `<p class="t2" style="padding:20px 0">Noch nichts gespeichert. Tippen Sie bei einem Beitrag auf das Lesezeichen.</p>`;
    const stats = `<div class="stat-row"><div><strong class="num">${me.circles.length}</strong><span>Communities</span></div><div><strong class="num">${me.posts}</strong><span>Beiträge</span></div><div><strong class="num">${me.comments}</strong><span>Kommentare</span></div></div>`;
    const actions = `<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn--secondary" data-act="lab-note" data-msg="Profil bearbeiten ist im Produkt vorhanden, aber nicht Teil dieses Labs.">${ic('pencil')}Profil bearbeiten</button><button class="btn btn--ghost" data-act="lab-note" data-msg="Einstellungen, Datenexport und Kontolöschung sind im Produkt vorhanden.">${ic('settings')}Einstellungen</button></div>`;
    const vis = `<p class="private-note">${ic('eye')}Sichtbar für Mitglieder gemeinsamer Communities · E-Mail-Adresse nie öffentlich</p>`;
    const head = c === 'b'
      ? `<div class="card profile-head">${av('mira', 'xl')}<h1 style="font-size:var(--fs-2xl)">${me.name}</h1><p class="t2">${me.place} · ${me.since}</p><p style="max-width:44ch">${esc(me.bio)}</p>${stats}${actions}${vis}</div>`
      : `<div class="profile-head">${av('mira', 'xl')}<div style="display:grid;gap:8px"><h1>${me.name}</h1><p class="t2">${me.place} · ${me.since}</p><p style="max-width:52ch">${esc(me.bio)}</p>${stats}${actions}${vis}</div></div>`;
    const inner = `${head}<div style="${c === 'b' ? 'margin-top:16px' : ''}">${tabBar}</div><div role="tabpanel" style="${pad}">${panel}</div>`;
    return frame('profile', p.t, inner, c === 'b' ? `<div class="card">${rail()}</div>` : rail());
  }

  function chats() {
    const p = params(), c = p.c;
    const rows = [['wander', 'Community-Chat', 'Ole: Wir sind zu dritt mit Kinderwagen', '09:12', 2], ['wander', 'Ankündigungen', 'Helga: Samstag Mühlbach-Runde statt Kammweg', '08:40', 1], ['gemeinde', 'Veranstaltungs-Chat · Neujahrssingen', 'Pressestelle: Einlass ab 17:30 Uhr', 'gestern', 0], ['garten', 'Community-Chat', 'Tarik: Setzlinge stehen im Schuppen', 'Mi', 0]];
    const list = rows.map(([k, kind, last, time, n]) => `<button data-act="lab-note" data-msg="Die Nachrichtenansicht ist im Produkt vorhanden, aber nicht Teil dieses Labs." style="display:grid;grid-template-columns:auto 1fr auto;gap:12px;align-items:center;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--divider);padding:14px ${c === 'c' ? '20px' : '4px'};cursor:pointer">${cm(k)}<span style="min-width:0"><strong style="display:block">${esc(C(k).name)}</strong><span class="muted" style="font-size:var(--fs-xs);display:flex;gap:4px;align-items:center">${ic(kind.startsWith('Ank') ? 'megaphone' : kind.startsWith('Veranst') ? 'ticket' : 'message-circle', '')}${kind}</span><span class="t2" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:var(--fs-s)">${esc(last)}</span></span><span style="display:grid;justify-items:end;gap:4px"><span class="muted" style="font-size:var(--fs-xs)">${time}</span>${n ? `<span class="badge badge--accent" aria-label="${n} ungelesen">${n}</span>` : ''}</span></button>`).join('');
    const note = `<div class="notice" style="margin:16px ${c === 'c' ? '20px' : '0'}">${ic('shield-check')}<div>Bei CIRUNO gibt es bewusst keine privaten Nachrichten zwischen einzelnen Personen. Gesprochen wird in Communities und Veranstaltungen – mit Moderation.</div></div>`;
    const title = `<h1 class="page-title" style="${c === 'a' ? 'margin-bottom:12px' : ''}">Chats</h1>`;
    if (c === 'c') return frame('chats', p.t, `<div class="col-head" style="padding-bottom:12px">${title}</div>${list}${note}`, rail());
    return frame('chats', p.t, `${title}<div class="${c === 'b' ? 'card' : ''}" style="${c === 'b' ? 'padding:0 12px;margin-top:12px' : ''}">${list}</div>${note}`, c === 'b' ? `<div class="card">${rail()}</div>` : rail());
  }

  // ---------- Dialoge ----------
  let lastFocus = null;
  function dialog(title, body, foot = '') {
    closeDialog();
    lastFocus = document.activeElement;
    const back = document.createElement('div');
    back.className = 'dialog-back'; back.dataset.dialog = '1';
    back.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-t"><div class="dialog__head"><h2 id="dlg-t">${title}</h2><button class="icon-btn" data-act="close" aria-label="Schließen">${ic('x')}</button></div><div class="dialog__body">${body}</div>${foot ? `<div class="dialog__foot">${foot}</div>` : ''}</div>`;
    root.querySelector('.app').appendChild(back);
    (back.querySelector('select, textarea, input, .dialog__foot .btn--primary') || back.querySelector('[data-act="close"]')).focus();
  }
  function closeDialog() { const d = root.querySelector('[data-dialog]'); if (d) { d.remove(); lastFocus?.focus?.(); } }
  function composeDialog(pre = '') {
    const allowed = D.me.circles.filter((k) => !C(k).official);
    dialog('Beitrag schreiben', `<div class="field" id="f-c"><label for="c-sel">Community <span class="muted">(Pflicht)</span></label><select class="select" id="c-sel"><option value="">Community wählen …</option>${allowed.map((k) => `<option value="${k}" ${pre === k ? 'selected' : ''}>${esc(C(k).name)}</option>`).join('')}</select><span class="hint">Auf CIRUNO gehört jeder Beitrag zu genau einer Community. In der offiziellen Gemeinde-Community veröffentlicht nur die Stadt.</span></div>
      <div class="field"><label for="c-title">Überschrift <span class="muted">(optional)</span></label><input class="input" id="c-title" maxlength="120" placeholder="Zum Beispiel: Wer hat eine Leiter übrig?"></div>
      <div class="field"><label for="c-text">Text</label><textarea class="textarea" id="c-text" placeholder="Was möchten Sie teilen?"></textarea></div>
      <button class="btn btn--ghost" type="button" data-act="lab-note" data-msg="Bild-Upload ist im Produkt vorhanden, im Lab aber nicht aktiv." style="justify-self:start">${ic('image')}Bild hinzufügen</button>`,
    `<button class="btn btn--secondary" data-act="close">Abbrechen</button><button class="btn btn--primary" data-act="publish">${ic('send')}Veröffentlichen</button>`);
  }
  function createDialog() {
    dialog('Erstellen', `<div style="display:grid;gap:8px">
      <button class="btn btn--secondary btn--block" style="justify-content:flex-start;min-height:64px" data-act="compose">${ic('pencil')}<span style="text-align:left"><strong style="display:block">Beitrag</strong><span class="t2" style="font-weight:400;font-size:var(--fs-s)">In einer Ihrer Communities</span></span></button>
      <button class="btn btn--secondary btn--block" style="justify-content:flex-start;min-height:64px" data-act="lab-note" data-msg="Veranstaltung anlegen ist im Produkt vorhanden, aber nicht Teil dieses Labs.">${ic('calendar-plus')}<span style="text-align:left"><strong style="display:block">Veranstaltung</strong><span class="t2" style="font-weight:400;font-size:var(--fs-s)">Für eine Community oder Organisation, die Sie verwalten</span></span></button>
      <button class="btn btn--secondary btn--block" style="justify-content:flex-start;min-height:64px" disabled aria-describedby="c-hint">${ic('users')}<span style="text-align:left"><strong style="display:block">Community gründen</strong><span class="t2" id="c-hint" style="font-weight:400;font-size:var(--fs-s)">Im Pilot nur für freigegebene Organisationen</span></span></button></div>`);
  }
  function eventDialog(id) {
    const e = E(id), com = C(e.c), mine = st.ticketTaken.has(id) || D.me.tickets.some((t) => t.e === id);
    const [i, l] = stateLabel(e);
    const needsTicket = e.price.includes('Ticket');
    let cta;
    if (e.status === 'cancelled') cta = `<div class="notice notice--danger">${ic('circle-alert')}<div><strong style="display:block">Abgesagt</strong>Die Stadtbibliothek sucht einen Ersatztermin. Wer sich angemeldet hatte, wird benachrichtigt.</div></div>`;
    else if (mine) cta = `<div class="notice">${ic('ticket')}<div><strong style="display:block">Sie haben ein Ticket</strong>Unter Profil › Tickets finden Sie den QR-Code für den Einlass.</div></div>`;
    else if (e.status === 'full') cta = `<button class="btn btn--primary btn--block" disabled>Ausgebucht</button><p class="hint" style="margin-top:-8px">Eine Warteliste ist im Pilot nicht vorgesehen.</p>`;
    else if (needsTicket) cta = `<button class="btn btn--primary btn--block" data-act="take-ticket" data-id="${id}">${ic('ticket')}Kostenloses Ticket holen</button>`;
    else cta = `<button class="btn btn--primary btn--block" data-act="going" data-id="${id}">${ic('calendar-plus')}Vormerken</button><p class="hint" style="margin-top:-8px">Ohne Anmeldung – einfach hinkommen.</p>`;
    dialog(esc(e.title), `<img src="${e.image}" alt="" style="border-radius:var(--radius-m);aspect-ratio:16/9;object-fit:cover;width:100%">
      <dl style="display:grid;grid-template-columns:auto 1fr;gap:10px 12px;margin:0;align-items:start">
      <dt>${ic('calendar')}<span class="sr-only">Datum</span></dt><dd style="margin:0">${e.day}, ${e.dnum}. ${e.month === 'Jan' ? 'Januar' : 'Februar'} 2027 · ${e.time} Uhr</dd>
      <dt>${ic('map-pin')}<span class="sr-only">Ort</span></dt><dd style="margin:0">${esc(e.place)}</dd>
      <dt>${ic('users')}<span class="sr-only">Veranstalter</span></dt><dd style="margin:0">${esc(com.name)}${com.official ? ` <span class="badge badge--official">${ic('badge-check')}Offiziell</span>` : ''}</dd>
      <dt>${ic(i)}<span class="sr-only">Status</span></dt><dd style="margin:0"><span class="state state--${e.status}">${esc(l)}</span> · ${esc(e.price)}</dd></dl>${cta}`);
  }
  function qrSvg(code) {
    let seed = [...code].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) >>> 0; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
    const n = 25, cells = []; const finder = (x, y) => (x < 7 && y < 7) || (x > n - 8 && y < 7) || (x < 7 && y > n - 8);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (finder(x, y)) { const lx = x > n - 8 ? x - (n - 7) : x, ly = y > n - 8 ? y - (n - 7) : y; const on = lx === 0 || lx === 6 || ly === 0 || ly === 6 || (lx > 1 && lx < 5 && ly > 1 && ly < 5); if (on) cells.push(`M${x} ${y}h1v1h-1z`); } else if (rnd() > .52) cells.push(`M${x} ${y}h1v1h-1z`); }
    return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" width="220" height="220" role="img" aria-label="Beispiel-QR-Code, kein gültiges Ticket" style="background:#fff;border-radius:8px"><path d="${cells.join('')}" fill="#0E1513"/></svg>`;
  }

  // ---------- Rendern ----------
  const SCREENS = { feed, community, post: postScreen, discover, profile, chats };
  function render() {
    const p = params();
    if (!p.c || !p.t || !p.s) { go({ c: p.c || 'a', t: p.t || 'light', s: p.s || 'feed' }); return; }
    if (p.dtab) st.dTab = p.dtab;
    const html = (SCREENS[p.s] || feed)();
    root.innerHTML = `<div class="app" data-concept="${p.c}" data-theme="${p.t}"><a class="sr-only" href="#main">Zum Inhalt</a>${html}</div>`;
    document.documentElement.style.colorScheme = p.t === 'dark' ? 'dark' : 'light';
    document.title = `CIRUNO Lab · Konzept ${p.c.toUpperCase()} · ${{ feed: 'Start', community: 'Community', post: 'Beitrag', discover: 'Entdecken', profile: 'Profil', chats: 'Chats' }[p.s] || ''}`;
    if (p.ev) { const ev = p.ev; history.replaceState(null, '', '#' + new URLSearchParams({ ...p, ev: '' }).toString().replace(/&?ev=/, '')); eventDialog(ev); }
    try { parent.postMessage({ lab: 'state', c: p.c, t: p.t, s: p.s }, '*'); } catch (e) { /* ohne Rahmen geöffnet */ }
  }
  function rerender(keepFocusSel) { const y = window.scrollY; render(); window.scrollTo(0, y); if (keepFocusSel) root.querySelector(keepFocusSel)?.focus(); }

  root.addEventListener('click', (ev) => {
    const a = ev.target.closest('[data-act], [data-go]');
    if (!a) { root.querySelectorAll('.menu.is-open').forEach((m) => { m.classList.remove('is-open'); m.querySelector('[aria-expanded]')?.setAttribute('aria-expanded', 'false'); }); return; }
    if (a.dataset.go) { ev.preventDefault(); go({ s: a.dataset.go }); return; }
    const act = a.dataset.act, id = a.dataset.id;
    if (act !== 'menu') root.querySelectorAll('.menu.is-open').forEach((m) => m.classList.remove('is-open'));
    switch (act) {
      case 'theme': go({ t: params().t === 'dark' ? 'light' : 'dark' }); break;
      case 'menu': { ev.stopPropagation(); const m = a.closest('[data-menu]'); const open = !m.classList.contains('is-open'); root.querySelectorAll('.menu.is-open').forEach((x) => x.classList.remove('is-open')); m.classList.toggle('is-open', open); a.setAttribute('aria-expanded', String(open)); if (open) m.querySelector('.menu__item')?.focus(); break; }
      case 'like': { const on = st.liked.has(id); on ? st.liked.delete(id) : st.liked.add(id); st.likeDelta[id] = (st.likeDelta[id] || 0) + (on ? -1 : 1); rerender(`[data-act="like"][data-id="${id}"]`); if (!on) root.querySelector(`[data-act="like"][data-id="${id}"]`)?.classList.add('pop'); break; }
      case 'save': { const on = st.saved.has(id); on ? st.saved.delete(id) : st.saved.add(id); rerender(`[data-act="save"][data-id="${id}"]`); toast(on ? 'Nicht mehr gespeichert' : 'Gespeichert – unter Profil › Gespeichert', 'bookmark'); break; }
      case 'share': toast('Link kopiert (nur im Lab simuliert)', 'link'); break;
      case 'mute': toast(`${C(a.dataset.c).name} stummgeschaltet – Sie bleiben Mitglied`, 'bell-off'); break;
      case 'report': dialog('Beitrag melden', `<p>Warum melden Sie diesen Beitrag? Die Moderation der Community und das CIRUNO-Team sehen Ihre Meldung, die Person selbst nicht.</p><div style="display:grid;gap:8px">${['Verstößt gegen die Regeln der Community', 'Beleidigung oder Bedrohung', 'Persönliche Daten anderer', 'Werbung oder Spam'].map((r, i) => `<label style="display:flex;gap:10px;align-items:center;min-height:44px;padding:0 12px;border:1px solid var(--border);border-radius:var(--radius-m)"><input type="radio" name="r" ${i === 0 ? 'checked' : ''}>${r}</label>`).join('')}</div>`, `<button class="btn btn--secondary" data-act="close">Abbrechen</button><button class="btn btn--primary" data-act="report-send">Meldung senden</button>`); break;
      case 'report-send': closeDialog(); toast('Meldung eingegangen (Lab: nichts gesendet)', 'flag'); break;
      case 'compose': closeDialog(); composeDialog(a.dataset.c || ''); break;
      case 'create': createDialog(); break;
      case 'close': closeDialog(); break;
      case 'publish': {
        const sel = root.querySelector('#c-sel'), text = root.querySelector('#c-text').value.trim(), title = root.querySelector('#c-title').value.trim();
        const f = root.querySelector('#f-c'); f.classList.remove('field--error'); f.querySelector('.field__error')?.remove();
        if (!sel.value) { f.classList.add('field--error'); sel.setAttribute('aria-invalid', 'true'); sel.insertAdjacentHTML('afterend', `<span class="field__error" id="c-err">${ic('circle-alert')}Bitte wählen Sie eine Community.</span>`); sel.setAttribute('aria-describedby', 'c-err'); sel.focus(); break; }
        if (!text) { root.querySelector('#c-text').focus(); toast('Bitte schreiben Sie einen Text.', 'info'); break; }
        st.extraPosts.unshift({ id: 'n' + Date.now(), c: sel.value, by: 'mira', role: 'Mitglied', time: 'gerade eben', title: title || null, text, likes: 0, comments: 0 });
        closeDialog(); st.feedFilter = 'alle'; rerender(); toast(`In ${C(sel.value).name} veröffentlicht – nur im Lab, nicht gespeichert`); break; }
      case 'join': { const on = st.joined.has(id); on ? st.joined.delete(id) : st.joined.add(id); rerender(`[data-act="join"][data-id="${id}"]`); toast(on ? `${C(id).name} verlassen` : C(id).join === 'Mit Anfrage' ? 'Anfrage gesendet – die Administration entscheidet' : `Willkommen in ${C(id).name}`, on ? 'log-out' : 'check-circle-2'); break; }
      case 'feed-filter': st.feedFilter = a.dataset.k; rerender(`[data-act="feed-filter"][data-k="${a.dataset.k}"]`); break;
      case 'ev-filter': st.evFilter = a.dataset.k; rerender(`[data-act="ev-filter"][data-k="${a.dataset.k}"]`); break;
      case 'ctab': st.cTab = a.dataset.k; rerender(`[data-act="ctab"][data-k="${a.dataset.k}"]`); break;
      case 'ptab': st.pTab = a.dataset.k; rerender(`[data-act="ptab"][data-k="${a.dataset.k}"]`); break;
      case 'dtab': { st.dTab = a.dataset.k; const p = params(); if (p.dtab) { delete p.dtab; history.replaceState(null, '', '#' + new URLSearchParams(p)); } rerender(`[data-act="dtab"][data-k="${a.dataset.k}"]`); break; }
      case 'collapse': st.collapsed.has(id) ? st.collapsed.delete(id) : st.collapsed.add(id); rerender(`[data-act="collapse"][data-id="${id}"]`); break;
      case 'reply': { const t = root.querySelector('#cmt'); t.value = `@${a.dataset.name} `; st.commentDraft = t.value; t.focus(); root.querySelector('[data-act="comment-form"] [type="submit"]').disabled = false; break; }
      case 'event': ev.preventDefault(); eventDialog(id); break;
      case 'take-ticket': { a.disabled = true; a.innerHTML = `${ic('refresh-cw')}Wird gesichert …`; setTimeout(() => { st.ticketTaken.add(id); eventDialog(id); toast('Ticket gesichert – Lab, nicht gespeichert', 'ticket'); }, 700); break; }
      case 'going': a.classList.add('is-done'); a.innerHTML = `${ic('check')}Vorgemerkt`; toast('Vorgemerkt – nur im Lab', 'calendar-plus'); break;
      case 'ticket': dialog('Ihr Ticket', `<div style="display:grid;justify-items:center;gap:12px;text-align:center">${qrSvg(a.dataset.code)}<strong style="font-size:var(--fs-xl)">${esc(E(id).title)}</strong><span class="t2">${E(id).day}, ${E(id).dnum}. Januar · ${E(id).time} · ${esc(E(id).place)}</span><span class="badge badge--success">${ic('check-circle-2')}Gültig · nicht eingelöst</span><p class="private-note">${ic('info')}Beispielcode im Lab. Echte Codes erzeugt und prüft nur der Server.</p></div>`); break;
      case 'lab-note': toast(a.dataset.msg, 'info'); break;
    }
  });
  root.addEventListener('input', (ev) => { if (ev.target.id === 'cmt') { st.commentDraft = ev.target.value; const b = root.querySelector('[data-act="comment-form"] [type="submit"]'); if (b) b.disabled = !ev.target.value.trim(); } });
  root.addEventListener('submit', (ev) => { ev.preventDefault(); if (ev.target.dataset.act === 'comment-form') { st.commentDraft = ''; rerender(); toast('Kommentar gesendet – nur im Lab', 'send'); } });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') { if (root.querySelector('[data-dialog]')) closeDialog(); root.querySelectorAll('.menu.is-open').forEach((m) => { m.classList.remove('is-open'); m.querySelector('[aria-expanded]')?.focus(); }); }
    if (ev.key === 'Tab' && root.querySelector('[data-dialog]')) { const f = [...root.querySelectorAll('[data-dialog] button:not([disabled]), [data-dialog] select, [data-dialog] input, [data-dialog] textarea, [data-dialog] a')]; if (!f.length) return; const first = f[0], last = f[f.length - 1]; if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); } else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); } }
  });
  root.addEventListener('click', (ev) => { if (ev.target.matches('.dialog-back')) closeDialog(); });
  window.addEventListener('hashchange', () => { window.scrollTo(0, 0); render(); });
  render();
})();
