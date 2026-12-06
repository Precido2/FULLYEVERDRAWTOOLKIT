// Bulk image downloader (Cards tab -> "Download images"): tick cards / quests / equipment + the app's main art, get one ZIP.
// ZIP is built in the browser (stored, no compression) so there is nothing to install. If the image host refuses
// cross-origin fetches (no CORS header) we fall back to direct links the user can open / save by hand.
(function () {
  const MAX = 60;
  const MAIN = [
    { id: 'bg-temple-1920', name: 'Background - Temple 1920', path: 'assets/bg/temple-1920.jpg' },
    { id: 'bg-temple-1080', name: 'Background - Temple 1080', path: 'assets/bg/temple-1080.jpg' },
    { id: 'bg-world-1920', name: 'Background - World 1920', path: 'assets/bg/world-1920.jpg' },
    { id: 'bg-world-1080', name: 'Background - World 1080', path: 'assets/bg/world-1080.jpg' },
    { id: 'icon', name: 'App icon (SVG)', path: 'assets/favicon.svg' },
  ];
  const slug = s => String(s || '').normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'card';
  const picked = new Set(), mainPicked = new Set();
  let kind = '', rar = '';

  // ---- tiny ZIP writer (store only) ----
  const T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = u => { let c = ~0; for (let i = 0; i < u.length; i++) c = T[(c ^ u[i]) & 255] ^ (c >>> 8); return (~c) >>> 0; };
  function makeZip(files) {
    const enc = new TextEncoder(), parts = [], cd = [], d = new Date();
    const dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), tm = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    let off = 0;
    for (const f of files) {
      const n = enc.encode(f.name), crc = crc32(f.data), sz = f.data.length;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(10, tm, true); lh.setUint16(12, dt, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, sz, true); lh.setUint32(22, sz, true); lh.setUint16(26, n.length, true);
      parts.push(lh, n, f.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(12, tm, true); ch.setUint16(14, dt, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, sz, true); ch.setUint32(24, sz, true); ch.setUint16(28, n.length, true); ch.setUint32(42, off, true);
      cd.push(ch, n); off += 30 + n.length + sz;
    }
    const size = cd.reduce((a, p) => a + p.byteLength, 0), end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, off, true);
    return new Blob([...parts, ...cd, end], { type: 'application/zip' });
  }
  function save(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }

  // ---- modal ----
  const modal = document.createElement('div'); modal.className = 'pk-modal'; modal.id = 'dlModal'; modal.hidden = true;
  modal.innerHTML = `<div class="pk-box" role="dialog" aria-modal="true" aria-labelledby="dlTitle">
    <div class="pk-head"><h3 id="dlTitle">Download images</h3><button type="button" class="sec pk-x" aria-label="Close">✕</button></div>
    <div class="pk-tools"><input id="dlSearch" type="search" placeholder="Search name, skill, trait or #id…" autocomplete="off">
      <div class="chips" id="dlKind"></div><div class="chips" id="dlRar"></div></div>
    <div class="dl-main"><b>Main art</b><span id="dlMain"></span></div>
    <div class="dl-bar"><span id="dlCount" class="meta"></span>
      <span class="dl-btns"><button type="button" class="sec" id="dlTen">Select 10</button><button type="button" class="sec" id="dlThirty">Select 30</button><button type="button" class="sec" id="dlAll">Select all shown</button><button type="button" class="sec" id="dlClear">Clear</button></span></div>
    <div class="pk-grid" id="dlGrid"></div>
    <div class="dl-foot"><span id="dlMsg" class="meta"></span><span class="dl-btns"><button type="button" class="sec" id="dlEach">Save one by one</button><button type="button" id="dlZip">Download ZIP</button></span></div>
    <div id="dlLinks" class="dl-links" hidden></div></div>`;
  document.body.appendChild(modal);
  const $m = id => modal.querySelector('#' + id);
  const cat = () => Object.values(CATALOG);

  function shown() {
    const q = $m('dlSearch').value.trim().toLowerCase();
    return cat().filter(c => (!kind || c.kind === kind) && (!rar || c.rarity === rar) &&
      (!q || c.name.toLowerCase().includes(q) || (c.skill || '').toLowerCase().includes(q) || (c.trait || '').toLowerCase().includes(q) || String(c.id) === q.replace('#', '')))
      .sort((a, b) => (RANK[b.rarity] ?? -1) - (RANK[a.rarity] ?? -1) || a.id - b.id);
  }
  function counts() {
    const n = picked.size + mainPicked.size;
    $m('dlCount').textContent = `${picked.size} card${picked.size === 1 ? '' : 's'} + ${mainPicked.size} main art selected (max ${MAX} cards)`;
    $m('dlZip').disabled = $m('dlEach').disabled = !n;
  }
  function renderGrid() {
    if (!cat().length) { $m('dlGrid').innerHTML = '<div class="empty">Card catalog not loaded yet — loading…</div>'; return; }
    const list = shown();
    $m('dlGrid').innerHTML = list.slice(0, 240).map(c => `<button type="button" class="pk-card ${picked.has(c.id) ? 'sel dl-on' : ''}" data-id="${c.id}" title="${esc(c.name)}">
      <img class="r-${esc(c.rarity)}" src="${CARD_IMG(c.id)}" alt="" loading="lazy" decoding="async" onerror="this.style.opacity=.2">
      <div class="pk-n">${esc(c.name)}</div><div><span class="pill ${esc(c.rarity)}">${esc(c.rarity)}</span><span class="pill">#${c.id}</span></div></button>`).join('')
      + (list.length > 240 ? `<div class="empty">+${list.length - 240} more — search or filter to narrow</div>` : '') + (list.length ? '' : '<div class="empty">No cards match.</div>');
    counts();
  }
  function build() {
    const kinds = [...new Set(cat().map(c => c.kind).filter(Boolean))].sort();
    $m('dlKind').innerHTML = ['', ...kinds].map(k => `<button type="button" class="chip ${k === kind ? 'on' : ''}" data-k="${esc(k)}">${esc(k || 'All kinds')}</button>`).join('');
    $m('dlRar').innerHTML = ['', 'Common', 'Rare', 'Epic', 'Legendary'].map(r => `<button type="button" class="chip ${r ? 'c-' + r : ''} ${r === rar ? 'on' : ''}" data-r="${r}">${r || 'Any rarity'}</button>`).join('');
    $m('dlMain').innerHTML = MAIN.map(m => `<label class="dl-chk"><input type="checkbox" data-m="${m.id}" ${mainPicked.has(m.id) ? 'checked' : ''}> ${esc(m.name)}</label>`).join('');
    renderGrid();
  }
  function open() {
    modal.hidden = false; document.body.classList.add('pk-lock'); $m('dlLinks').hidden = true; $m('dlMsg').textContent = '';
    if (!cat().length && typeof loadCatalog === 'function') loadCatalog();
    build();
  }
  const close = () => { modal.hidden = true; document.body.classList.remove('pk-lock'); };

  modal.addEventListener('click', e => {
    if (e.target === modal || e.target.closest('.pk-x')) return close();
    const k = e.target.closest('#dlKind .chip'); if (k) { kind = k.dataset.k; return build(); }
    const r = e.target.closest('#dlRar .chip'); if (r) { rar = r.dataset.r; return build(); }
    const c = e.target.closest('.pk-card');
    if (c) {
      const id = +c.dataset.id;
      if (picked.has(id)) picked.delete(id);
      else if (picked.size >= MAX) return toast(`Max ${MAX} cards per download`);
      else picked.add(id);
      c.classList.toggle('sel'); c.classList.toggle('dl-on'); return counts();
    }
    if (e.target.id === 'dlTen') { shown().slice(0, 10).forEach(x => picked.size < MAX && picked.add(x.id)); return renderGrid(); }
    if (e.target.id === 'dlThirty') { shown().slice(0, 30).forEach(x => picked.size < MAX && picked.add(x.id)); return renderGrid(); }
    if (e.target.id === 'dlAll') { shown().slice(0, MAX).forEach(x => picked.size < MAX && picked.add(x.id)); return renderGrid(); }
    if (e.target.id === 'dlClear') { picked.clear(); mainPicked.clear(); return build(); }
    if (e.target.id === 'dlZip') return run(true);
    if (e.target.id === 'dlEach') return run(false);
  });
  modal.addEventListener('change', e => { const m = e.target.dataset && e.target.dataset.m; if (m) { e.target.checked ? mainPicked.add(m) : mainPicked.delete(m); counts(); } });
  $m('dlSearch').addEventListener('input', renderGrid);
  document.addEventListener('keydown', e => { if (!modal.hidden && e.key === 'Escape') close(); });
  addEventListener('ed:catalog', () => { if (!modal.hidden) build(); });

  // ---- fetch + save ----
  async function grab(url) { const r = await fetch(url, { mode: 'cors' }); if (!r.ok) throw new Error(r.status); return r.blob(); }
  const extOf = (blob, url) => ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/gif': 'gif' }[blob.type] || (url.split('?')[0].split('.').pop() || 'png'));
  async function run(asZip) {
    const jobs = [...picked].map(id => { const c = card(id) || { id, name: '#' + id, kind: 'card' }; return { url: CARD_IMG(id), dir: ({ Hero: 'heroes', Equipment: 'equipment', 'Resource Quest': 'quests' }[c.kind] || slug(c.kind).toLowerCase()), base: `${String(id).padStart(4, '0')}_${slug(c.kind)}_${slug(c.name)}`, card: true }; })
      .concat(MAIN.filter(m => mainPicked.has(m.id)).map(m => ({ url: m.path, dir: 'main-art', base: slug(m.id), card: false })));
    if (!jobs.length) return;
    const msg = $m('dlMsg'), done = [], failed = []; let n = 0;
    $m('dlZip').disabled = $m('dlEach').disabled = true; $m('dlLinks').hidden = true;
    const next = async () => { for (let j; (j = jobs[n++]);) { try { const b = await grab(j.url); done.push({ j, b }); } catch (e) { failed.push(j); } msg.textContent = `Fetching ${done.length + failed.length}/${jobs.length}…`; } };
    await Promise.all([next(), next(), next(), next()]);
    $m('dlZip').disabled = $m('dlEach').disabled = false;
    const used = new Set(), nameFor = ({ j, b }) => { let f = `${j.base}.${extOf(b, j.url)}`, i = 2; while (used.has(j.dir + f)) f = `${j.base}-${i++}.${extOf(b, j.url)}`; used.add(j.dir + f); return f; };
    if (done.length) {
      if (asZip) {
        const files = []; for (const d of done) files.push({ name: `everdraw-images/${d.j.dir}/${nameFor(d)}`, data: new Uint8Array(await d.b.arrayBuffer()) });
        save(makeZip(files), `everdraw-images-${files.length}.zip`);
      } else done.forEach((d, i) => setTimeout(() => save(d.b, nameFor(d)), i * 350));
    }
    msg.textContent = `${done.length} downloaded${failed.length ? `, ${failed.length} blocked` : ''}.`;
    if (failed.length) {
      // most likely the image host sends no CORS header, so the browser will not let a script read the files; plain links still work
      $m('dlLinks').hidden = false;
      $m('dlLinks').innerHTML = `<div class="meta">The image host blocked in-page downloads for ${failed.length} file(s). Open each link, then right-click → Save image:</div>` +
        failed.map(j => `<a href="${esc(j.url)}" target="_blank" rel="noopener">${esc(j.base)}</a>`).join('') +
        `<button type="button" class="sec" id="dlCopy">Copy all links</button>`;
      $m('dlCopy').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(failed.map(j => j.url).join('\n')).then(() => toast('Links copied')); };
    }
  }

  // button on the Cards tab: its own prominent row at the top, so it can't get lost in the filter toolbar
  const tab = document.getElementById('cards');
  if (tab) {
    const bar = document.createElement('div'); bar.className = 'row dl-top';
    bar.innerHTML = '<button type="button" id="dlOpen">⬇ Download images (ZIP)</button><span class="meta">Pick 30+ cards, quests, equipment and main art → one zipped folder</span>';
    bar.querySelector('#dlOpen').onclick = open; tab.insertBefore(bar, tab.firstChild);
  }
})();
