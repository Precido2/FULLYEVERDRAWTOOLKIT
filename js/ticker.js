// Live card feed: cards from the newest quest runs (quest + heroes + gear) slide across the top.
// Hover (or tap) a card: it grows and a panel shows the big art and its details.
(function () {
  const root = document.getElementById('ticker'); if (!root) return;
  const track = document.getElementById('tkTrack'), pop = document.getElementById('tkPop'), cnt = document.getElementById('tkCount');
  let ITEMS = [], sig = '';
  const ago = t => { const s = Math.max(0, Math.floor(Date.now() / 1000) - t); return s < 90 ? s + 's ago' : s < 5400 ? Math.round(s / 60) + 'm ago' : Math.round(s / 3600) + 'h ago'; };
  function build() {
    const out = [], seen = new Set();
    const runs = Object.values(RUNS).filter(r => r.party && r.party.length).sort((a, b) => runTime(b) - runTime(a)).slice(0, 80);
    const push = (id, role, r) => {
      if (!id || seen.has(id)) return; seen.add(id);
      const res = r.survivors ? (r.survivors.some(Boolean) ? 'WIN' : 'LOSS') : r.status;
      out.push({ id, role, run: r, res });
    };
    for (const r of runs) { push(r.quest, 'quest', r); r.party.forEach(p => { push(p.hero, 'hero', r); push(p.equip, 'gear', r); }); if (out.length >= 40) break; }
    if (out.length < 16) { // quiet period: pad with catalog cards, rarest first
      const RK = { Legendary: 3, Epic: 2, Rare: 1, Common: 0 };
      Object.values(CATALOG).filter(c => /hero|quest|equip/i.test(c.kind)).sort((a, b) => (RK[b.rarity] ?? -1) - (RK[a.rarity] ?? -1) || Math.random() - .5)
        .some(c => { if (!seen.has(c.id)) { seen.add(c.id); out.push({ id: c.id, role: 'catalog' }); } return out.length >= 24; });
    }
    if (out.length < 8) for (let i = 1; out.length < 16; i++) if (!seen.has(i)) { seen.add(i); out.push({ id: i, role: 'catalog' }); }
    return out;
  }
  function render() {
    const items = build(), s = items.map(i => i.id + i.role + (i.res || '')).join();
    if (s === sig) return; sig = s; ITEMS = items;
    // keep the scroll position when the strip is rebuilt
    let frac = 0;
    try { const m = new DOMMatrix(getComputedStyle(track).transform); const w = track.scrollWidth / 2; if (w) frac = Math.min(1, Math.max(0, -m.m41 / w)); } catch (e) {}
    const html = items.map((it, i) => {
      const c = card(it.id) || {};
      return `<div class="tk r-${c.rarity || ''}" data-i="${i}"><img src="${CARD_IMG(it.id)}" width="64" height="90" alt="" decoding="async" onerror="this.style.visibility='hidden'">${it.res ? `<i class="tk-b ${it.res}"></i>` : ''}</div>`;
    }).join('');
    const dur = Math.max(40, items.length * 3.2);
    track.style.animationDuration = dur + 's'; track.style.animationDelay = `-${(frac * dur).toFixed(2)}s`;
    track.innerHTML = html + html;
    const live = Object.values(RUNS).filter(r => runTime(r) >= Date.now() / 1000 - 900).length;
    cnt.textContent = live ? ` ${live} quests / 15m` : '';
  }
  const roleLabel = { quest: 'quest card', hero: 'hero', gear: 'equipment' };
  function show(el) {
    const it = ITEMS[+el.dataset.i]; if (!it) return;
    const c = card(it.id) || { name: 'Card #' + it.id }, r = it.run;
    pop.innerHTML = `<img src="${CARD_IMG(it.id)}" alt="" decoding="async"><div class="tk-info">
      <div class="nm">${esc(c.name || '#' + it.id)}</div>
      <div>${c.rarity ? `<span class="pill ${c.rarity}">${c.rarity}</span>` : ''}${c.kind ? `<span class="pill">${esc(c.kind)}</span>` : ''}<span class="pill">#${it.id}</span></div>
      ${c.skill || c.trait ? `<div class="meta">${c.skill ? 'Skill <b>' + esc(c.skill) + '</b>' : ''}${c.trait ? ' · Trait <b>' + esc(c.trait) + '</b>' : ''}</div>` : ''}
      ${c.desc ? `<p>${esc(c.desc)}</p>` : ''}
      ${r ? `<div class="ctx">${roleLabel[it.role] || ''} in a run by <b>${r.player ? short(r.player) : '–'}</b> · ${it.res === 'WIN' ? '🏆 win' : it.res === 'LOSS' ? '💀 loss' : esc(it.res)} · ${ago(runTime(r))}</div>` : '<div class="ctx mut">From the card catalog</div>'}</div>`;
    const b = el.getBoundingClientRect(), pw = Math.min(380, innerWidth - 16);
    pop.style.width = pw + 'px';
    pop.style.left = Math.max(8, Math.min(innerWidth - pw - 8, b.left + b.width / 2 - pw / 2)) + 'px';
    pop.style.top = (b.bottom + 12) + 'px';
    pop.classList.add('on');
  }
  const hide = () => pop.classList.remove('on');
  root.addEventListener('mouseover', e => { const el = e.target.closest('.tk'); if (el) show(el); });
  root.addEventListener('mouseout', e => { if (!e.relatedTarget || !e.relatedTarget.closest || !e.relatedTarget.closest('.tk')) hide(); });
  root.addEventListener('click', e => { const el = e.target.closest('.tk'); if (!el) return; pop.classList.contains('on') && pop.dataset.i === el.dataset.i ? hide() : (pop.dataset.i = el.dataset.i, show(el)); });
  addEventListener('scroll', hide, { passive: true });
  let t; const later = () => { clearTimeout(t); t = setTimeout(render, 1500); };
  addEventListener('ed:runs', later); addEventListener('ed:catalog', later);
  RUNS_READY.then(render);
  render();
})();
