// Home banner: hero buttons + a fan of three real Hero cards (rebuilt when the card catalog arrives).
(function () {
  document.querySelectorAll('.banner [data-go]').forEach(b => b.onclick = () => {
    const t = b.dataset.go; go(t);
    if (t === 'feed') $('feedBtn').click();
    if (t === 'portfolio') $('loadWallet').click();
  });
  const fan = document.getElementById('heroFan'); if (!fan) return;
  const pick = () => {
    let ids = [];
    try { ids = Object.values(CATALOG).filter(c => /^hero$/i.test(c.kind)).map(c => c.id); } catch (e) {}
    if (ids.length < 3) return [1, 2, 3];
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    return ids.slice(0, 3);
  };
  const render = () => { fan.innerHTML = pick().map(id => `<img src="${CARD_IMG(id)}" alt="" decoding="async" onerror="this.style.visibility='hidden'">`).join(''); };
  render();
  addEventListener('ed:catalog', render);
})();

// With the saved database behind everything, tabs load themselves the first time they are opened.
(function () {
  if (!backendOn()) return;
  const auto = { feed: () => $('feedBtn').click(), board: () => $('lbBtn').click(), wquests: () => { if ($('wqWallet').value.trim()) $('wqBtn').click(); } };
  const done = new Set();
  document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => {
    const t = b.dataset.t; if (auto[t] && !done.has(t)) { done.add(t); setTimeout(auto[t], 0); }
  }));
})();
