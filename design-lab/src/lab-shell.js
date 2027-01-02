// Steuerung des Lab-Rahmens: baut die iframes und hält die Auswahl im eigenen Hash (teilbar).
(() => {
  const stage = document.getElementById('stage');
  const q = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  const S = { c: q.c || 'a', t: q.t || 'light', s: q.s || 'feed', st: q.st || 'normal', v: q.v || 'split' };
  const SIZES = { desktop: [1440, 900], tablet: [820, 1180], phone: [390, 844] };
  const src = (c) => `app.html#${new URLSearchParams({ c: c || S.c, t: S.t, s: S.s, st: S.st })}`;
  function frame(kind, c) {
    const [w, h] = SIZES[kind];
    const label = `${kind === 'desktop' ? 'Desktop' : kind === 'tablet' ? 'Tablet' : 'Smartphone'} · ${w} × ${h}${c ? ' · Konzept ' + c.toUpperCase() : ''}`;
    return `<div class="lab-frame ${kind === 'phone' ? 'lab-phone' : ''}" data-kind="${kind}"><div class="lab-frame__label"><span>${label}</span><a href="${src(c)}" target="_blank" rel="noopener" style="color:inherit">einzeln öffnen</a></div><div class="lab-scale"><iframe title="${label}" src="${src(c)}" width="${w}" height="${h}" style="width:${w}px;height:${h}px"></iframe></div></div>`;
  }
  function build() {
    stage.dataset.view = S.v;
    stage.style.gridTemplateColumns = '';
    if (S.v === 'split') { stage.innerHTML = frame('desktop') + frame('phone'); stage.style.gridTemplateColumns = 'minmax(0,1fr) 416px'; }
    else if (S.v === 'compare') { stage.innerHTML = ['a', 'b', 'c'].map((c) => frame('phone', c)).join(''); stage.style.gridTemplateColumns = 'repeat(3, 416px)'; }
    else { stage.innerHTML = frame(S.v); stage.style.gridTemplateColumns = S.v === 'phone' ? '416px' : 'minmax(0,1fr)'; }
    fit();
    for (const [id, key] of [['ctl-c', 'c'], ['ctl-t', 't'], ['ctl-v', 'v']]) document.querySelectorAll(`#${id} button`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === S[key])));
    document.getElementById('ctl-s').value = S.s; document.getElementById('ctl-st').value = S.st;
    document.getElementById('ctl-c').closest('.lab-group').style.opacity = S.v === 'compare' ? .45 : 1;
    history.replaceState(null, '', '#' + new URLSearchParams(S));
  }
  function fit() {
    stage.querySelectorAll('.lab-frame').forEach((f) => {
      const ifr = f.querySelector('iframe'), box = f.querySelector('.lab-scale');
      if (f.dataset.kind === 'phone') { box.style.height = ''; ifr.style.transform = ''; return; }
      const w = +ifr.width, h = +ifr.height, avail = f.clientWidth, s = Math.min(1, avail / w);
      ifr.style.transform = `scale(${s})`; ifr.style.transformOrigin = '0 0'; box.style.height = `${h * s}px`; box.style.overflow = 'hidden';
    });
  }
  function sendAll() { stage.querySelectorAll('iframe').forEach((f) => { const c = f.closest('[data-kind]') && S.v === 'compare' ? f.src.match(/c=(\w)/)[1] : S.c; f.src = src(c); }); }
  document.querySelectorAll('#ctl-c button').forEach((b) => b.addEventListener('click', () => { S.c = b.dataset.v; sendAll(); build(); }));
  document.querySelectorAll('#ctl-t button').forEach((b) => b.addEventListener('click', () => { S.t = b.dataset.v; sendAll(); build(); }));
  document.querySelectorAll('#ctl-v button').forEach((b) => b.addEventListener('click', () => { S.v = b.dataset.v; build(); }));
  document.getElementById('ctl-s').addEventListener('change', (e) => { S.s = e.target.value; sendAll(); build(); });
  document.getElementById('ctl-st').addEventListener('change', (e) => { S.st = e.target.value; sendAll(); build(); });
  window.addEventListener('message', (e) => { const d = e.data; if (d && d.lab === 'state' && S.v !== 'compare') { let ch = false; for (const k of ['t', 's']) if (d[k] && d[k] !== S[k]) { S[k] = d[k]; ch = true; } if (ch) { for (const [id, key] of [['ctl-t', 't']]) document.querySelectorAll(`#${id} button`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === S[key]))); document.getElementById('ctl-s').value = S.s; history.replaceState(null, '', '#' + new URLSearchParams(S)); } } });
  window.addEventListener('resize', fit);
  build();
})();
