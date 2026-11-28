// Background worker: keeps saved runs fresh with tiny delta syncs and re-renders the open tab when data lands.
(function () {
  const pill = document.getElementById('syncPill');
  const setPill = (cls, txt) => { if (pill) { pill.className = 'syncpill ' + cls; pill.textContent = txt; } };
  addEventListener('ed:sync', e => {
    const d = e.detail || {};
    if (d.ok) setPill(d.stale ? 'warn' : 'ok', (d.stale ? '● saved data · ' : '● synced · ') + new Date(d.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    else setPill('warn', '● saved data · retrying');
  });
  const activeTab = () => ((document.querySelector('#tabs button.on') || {}).dataset || {}).t;
  addEventListener('ed:runs', () => { // new/changed runs arrived -> refresh visible views from saved data (no spinners)
    try {
      const t = activeTab();
      if (t === 'feed' && typeof lastCutoff !== 'undefined' && lastCutoff) renderFeed(lastCutoff);
      if (t === 'home' && $('hLive') && $('hLive').dataset.ready) loadHomeLive();
      if (t === 'saved' && window.renderSaved) renderSaved();
      if (t === 'quest' && window.renderRecent) renderRecent();
    } catch (e) { console.warn(e); }
  });
  if (!backendOn()) return;
  setPill('', '● saved');
  const now = () => Math.floor(Date.now() / 1000);
  // warm start: saved runs are already in memory; top up the last 6 h and fetch the catalog in the background
  RUNS_READY.then(() => loadRuns(now() - 6 * 3600).catch(() => {}));
  backend('catalog', {}).then(j => {
    if (j.cards && Object.keys(j.cards).length > 20) {
      CATALOG = j.cards; store.set('ed_cards_v1', JSON.stringify({ t: Date.now(), cards: CATALOG }));
      fillPickers(); emit('ed:catalog');
    }
  }).catch(() => {});
  setInterval(() => { if (!document.hidden && RUN_SYNC.cursor) syncRuns().catch(() => {}); }, 30000);
  addEventListener('online', () => { if (RUN_SYNC.cursor) syncRuns().catch(() => {}); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && RUN_SYNC.cursor && Date.now() - RUN_SYNC.at > 15000) syncRuns().catch(() => {}); });
})();
