// Background worker: keeps saved quest txs fresh and re-renders whatever tab is open when new data lands.
(function () {
  const pill = document.getElementById('syncPill');
  const setPill = (cls, txt) => { if (pill) { pill.className = 'syncpill ' + cls; pill.textContent = txt; } };
  addEventListener('ed:sync', e => {
    const d = e.detail || {};
    if (d.ok) setPill(d.stale ? 'warn' : 'ok', (d.stale ? '● saved data · ' : '● synced · ') + new Date(d.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    else setPill('warn', '● saved data · retrying');
  });
  const activeTab = () => document.querySelector('#tabs button.on')?.dataset.t;
  // new txs arrived in the background -> refresh the visible views from saved data (no network, no spinners)
  addEventListener('ed:txs', () => {
    try {
      const t = activeTab();
      if (t === 'feed' && typeof lastCutoff !== 'undefined' && lastCutoff) {
        buildRuns([...PROG_TXS.values()].filter(x => x.tx.blockTime >= lastCutoff), RUNS); renderFeed(lastCutoff);
      }
      if (t === 'home' && $('hLive') && $('hLive').dataset.ready) loadHomeLive();
      if (t === 'saved' && window.renderSaved) renderSaved();
    } catch (e) { console.warn(e); }
  });
  if (!backendOn()) return;
  setPill('', '● saved');
  const now = () => Math.floor(Date.now() / 1000);
  // warm start: pull the last hour so every tab has data the moment it opens
  SAVED_READY.then(() => refreshProg(now() - 3600).catch(() => {}));
  // keep it fresh while the page is open (delta only)
  setInterval(() => {
    if (document.hidden) return;
    refreshProg(PROG_TXS.size ? progOldest() : now() - 3600).catch(() => {});
  }, 45000);
  addEventListener('online', () => refreshProg(PROG_TXS.size ? progOldest() : now() - 3600).catch(() => {}));
})();
