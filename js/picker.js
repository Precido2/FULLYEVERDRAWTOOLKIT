// QUEST ODDS card picker: visual replacement for the quest / hero / equipment dropdowns.
// The original <select>s stay in the DOM (hidden) so odds.js / catalog.js keep working unchanged;
// this file only draws a button per select and a searchable image grid that writes back to it.
(function () {
  const KINDS = { qCard: k => /quest/i.test(k), heroPick: k => /^hero$/i.test(k), equipPick: k => /equip/i.test(k) };
  const LABEL = { qCard: 'quest', heroPick: 'hero', equipPick: 'equipment' };
  const typeOf = s => s.id === 'qCard' ? 'qCard' : s.classList.contains('heroPick') ? 'heroPick' : 'equipPick';
  const RARS = ['Common', 'Rare', 'Epic', 'Legendary'];
  const selects = [...document.querySelectorAll('#quest #qCard, #quest .heroPick, #quest .equipPick')];
  if (!selects.length) return;

  // ---- modal (built once) ----
  const modal = document.createElement('div');
  modal.id = 'pkModal'; modal.className = 'pk-modal'; modal.hidden = true;
  modal.innerHTML = `<div class="pk-box" role="dialog" aria-modal="true" aria-labelledby="pkTitle">
    <div class="pk-head"><h3 id="pkTitle">Pick a card</h3><button type="button" class="sec pk-x" aria-label="Close">✕</button></div>
    <div class="pk-tools"><input id="pkSearch" type="search" placeholder="Search by name, skill, trait or #id…" autocomplete="off">
      <div class="chips pk-rar" id="pkRar"></div></div>
    <div class="pk-count meta" id="pkCount"></div>
    <div class="pk-grid" id="pkGrid"></div></div>`;
  document.body.appendChild(modal);
  const $m = id => modal.querySelector('#' + id);
  let cur = null, rarF = '';

  const cardOf = id => (typeof card === 'function' ? card(id) : null);
  const imgOf = id => CARD_IMG(id);

  function renderGrid() {
    if (!cur) return;
    const t = typeOf(cur), test = KINDS[t];
    const all = Object.values(CATALOG).filter(c => test(c.kind));
    if (!all.length) {
      $m('pkCount').textContent = '';
      $m('pkGrid').innerHTML = `<div class="empty">Card catalog not loaded yet — loading…</div>`;
      return;
    }
    const q = $m('pkSearch').value.trim().toLowerCase();
    const list = all.filter(c => (!rarF || c.rarity === rarF) &&
      (!q || c.name.toLowerCase().includes(q) || (c.skill || '').toLowerCase().includes(q) || (c.trait || '').toLowerCase().includes(q) || String(c.id) === q.replace('#', '')))
      .sort((a, b) => (RANK[b.rarity] ?? -1) - (RANK[a.rarity] ?? -1) || a.name.localeCompare(b.name));
    $m('pkCount').textContent = `${list.length} of ${all.length} ${LABEL[t]} cards`;
    const none = t === 'qCard' ? '' : `<button type="button" class="pk-card pk-none" data-id=""><div class="pk-ph">∅</div><div class="pk-n">${t === 'heroPick' ? 'Any hero' : 'No equipment'}</div><div class="meta">Set rarity by hand</div></button>`;
    $m('pkGrid').innerHTML = none + (list.length ? list.slice(0, 240).map(c => `<button type="button" class="pk-card ${String(c.id) === cur.value ? 'sel' : ''}" data-id="${c.id}" title="${esc(c.name)}">
      <img class="r-${esc(c.rarity)}" src="${imgOf(c.id)}" alt="" loading="lazy" decoding="async" onerror="this.style.opacity=.2">
      <div class="pk-n">${esc(c.name)}</div>
      <div><span class="pill ${esc(c.rarity)}">${esc(c.rarity)}</span><span class="pill">#${c.id}</span></div>
      ${c.skill ? `<div class="meta">${esc(c.skill)} · ${esc(c.trait)}</div>` : ''}</button>`).join('') : `<div class="empty">No cards match “${esc(q)}”.</div>`)
      + (list.length > 240 ? `<div class="empty">+${list.length - 240} more — keep typing to narrow</div>` : '');
  }

  function open(sel) {
    cur = sel; rarF = '';
    $m('pkTitle').textContent = `Pick a ${LABEL[typeOf(sel)]} card`;
    $m('pkSearch').value = '';
    $m('pkRar').innerHTML = ['', ...RARS].map(r => `<button type="button" class="chip ${r ? 'c-' + r : ''} ${r === rarF ? 'on' : ''}" data-r="${r}">${r || 'All'}</button>`).join('');
    modal.hidden = false; document.body.classList.add('pk-lock');
    if (!Object.keys(CATALOG).length && typeof loadCatalog === 'function') loadCatalog();
    renderGrid(); setTimeout(() => $m('pkSearch').focus(), 30);
  }
  function close() { modal.hidden = true; document.body.classList.remove('pk-lock'); cur = null; }

  function choose(id) {
    if (!cur) return;
    // make sure the (hidden) select actually has this option, then fire the same events the dropdown did
    if (id && ![...cur.options].some(o => o.value === String(id))) cur.insertAdjacentHTML('beforeend', `<option value="${id}">${esc((cardOf(id) || {}).name || '#' + id)}</option>`);
    cur.value = String(id);
    cur.dispatchEvent(new Event('change', { bubbles: true }));
    close();
  }

  modal.addEventListener('click', e => {
    if (e.target === modal || e.target.closest('.pk-x')) return close();
    const r = e.target.closest('#pkRar .chip');
    if (r) { rarF = r.dataset.r; $m('pkRar').querySelectorAll('.chip').forEach(b => b.classList.toggle('on', b === r)); return renderGrid(); }
    const c = e.target.closest('.pk-card'); if (c) choose(c.dataset.id);
  });
  $m('pkSearch').addEventListener('input', renderGrid);
  document.addEventListener('keydown', e => { if (!modal.hidden && e.key === 'Escape') close(); });
  addEventListener('ed:catalog', () => { if (!modal.hidden) renderGrid(); syncAll(); });

  // ---- trigger buttons (one per select) ----
  const btns = new Map();
  function syncBtn(sel) {
    const b = btns.get(sel), t = typeOf(sel), c = sel.value ? cardOf(sel.value) : null;
    const empty = t === 'qCard' ? 'Choose a quest card' : t === 'heroPick' ? 'Choose a hero card' : 'Choose equipment';
    b.classList.toggle('has', !!sel.value);
    b.innerHTML = `<span class="pk-thumb">${sel.value ? `<img src="${imgOf(sel.value)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : '＋'}</span>
      <span class="pk-txt"><b>${sel.value ? esc(c ? c.name : '#' + sel.value) : empty}</b>
      <small>${sel.value ? (c ? `${esc(c.rarity)}${c.skill ? ' · ' + esc(c.skill) + '/' + esc(c.trait) : ''}` : 'loading details…') : '<i>Tap to browse &amp; search</i>'}</small></span><span class="pk-chev">⌕</span>`;
  }
  function syncAll() { selects.forEach(syncBtn); }
  selects.forEach(sel => {
    sel.hidden = true;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'pickbtn sec';
    b.onclick = () => open(sel); sel.insertAdjacentElement('afterend', b); btns.set(sel, b);
    sel.addEventListener('change', () => syncBtn(sel));
  });
  // programmatic changes (recent-party buttons) call applyPicks without a change event: refresh after it runs
  if (typeof applyPicks === 'function') { const _ap = applyPicks; window.applyPicks = applyPicks = function () { _ap(); syncAll(); }; }
  syncAll();
})();
