// Saved tab: what the database holds, wallet tracking, and exports (all served from saved runs).
(function () {
  const dl = (name, text, type) => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  const csvCell = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const iso = t => t ? new Date(t * 1000).toISOString() : '';
  function runsCsv(list) {
    const head = ['run', 'player', 'quest', 'status', 'started', 'resolved', 'settled', 'party_heroes', 'survivors', 'result', 'draws', 'start_tx', 'resolve_tx', 'settle_tx'];
    const rows = list.map(r => [
      r.run, r.player, r.quest, r.status, iso(r.started), iso(r.resolved), iso(r.settled),
      (r.party || []).map(p => p.hero).join(' '), r.survivors ? r.survivors.filter(Boolean).length + '/' + r.survivors.length : '',
      r.survivors ? (r.survivors.some(Boolean) ? 'WIN' : 'LOSS') : '', (r.draws || []).join(' '), r.startSig, r.resolveSig, r.settleSig]);
    return [head, ...rows].map(r => r.map(csvCell).join(',')).join('\n');
  }
  const status = m => { $('svStatus').textContent = m; };
  window.renderSaved = async function () {
    const w = getWallet();
    let srv = null; if (backendOn()) { try { srv = await backend('txs', { stats: true }); } catch (e) {} }
    const k = (l, v) => `<div><div class="mut">${l}</div><div class="big">${v}</div></div>`;
    $('svStats').innerHTML = k('Runs in this browser', fmt(Object.keys(RUNS).length)) +
      (srv ? k('Runs in the database', fmt(srv.runs)) + k('Card catalog', fmt(srv.cards)) + k('Tracked wallets', fmt(srv.tracked)) : '');
    const p = srv && srv.program;
    $('svNote').textContent = !backendOn() ? 'Backend not configured: set API_URL and ANON_KEY in js/env.js'
      : !p ? 'Server index is starting up…'
      : `Quest program synced ${p.updated_at ? new Date(p.updated_at).toLocaleTimeString() : '–'} · history ${p.oldest_time === 0 ? 'fully indexed' : 'indexed back to ' + (p.oldest_time ? new Date(p.oldest_time * 1000).toLocaleString() : '–') + ' (backfilling)'}` +
        (srv.undecoded ? ` · ${fmt(srv.undecoded)} txs waiting to be decoded` : ' · all decoded');
    $('svTrack').textContent = w ? `Tracking ${short(w)} — kept in sync automatically.` : 'Set your wallet in the header to start tracking it.';
  };
  document.addEventListener('click', e => { if (e.target.closest('#tabs button[data-t="saved"]')) renderSaved(); });
  $('svRefresh').onclick = async () => {
    status('Refreshing…');
    try { await loadRuns(Math.floor(Date.now() / 1000) - 6 * 3600); } catch (e) { status(e.message); return; }
    status('Up to date'); renderSaved();
  };
  const allRuns = async since => { if (backendOn()) { status('Loading all runs from the database…'); return (await pullWindow(since, null, (a, b) => status(`Loading ${a}${b ? '/' + b : ''}…`))).list; } return Object.values(RUNS); };
  $('svRunsCsv').onclick = async () => { try { const l = await allRuns(0); if (!l.length) { status('Nothing saved yet.'); return; } dl('everdraw-quest-runs.csv', runsCsv(l), 'text/csv'); status(`Exported ${l.length} runs`); } catch (e) { status(e.message); } };
  $('svTxJson').onclick = async () => { try { const l = await allRuns(0); if (!l.length) { status('Nothing saved yet.'); return; } dl('everdraw-quest-runs.json', JSON.stringify(l), 'application/json'); status(`Exported ${l.length} runs`); } catch (e) { status(e.message); } };
  const walletRuns = async () => { const w = getWallet(); if (!w) { status('Set your wallet in the header first.'); return null; } status('Loading wallet runs…'); return { w, list: await loadPlayerRuns(w, 0) }; };
  $('svWalletCsv').onclick = async () => { try { const r = await walletRuns(); if (r) { dl(`wallet-${r.w.slice(0, 6)}-runs.csv`, runsCsv(r.list), 'text/csv'); status(`Exported ${r.list.length} runs`); } } catch (e) { status(e.message); } };
  $('svWalletJson').onclick = async () => { try { const w = getWallet(); if (!w) { status('Set your wallet in the header first.'); return; } status('Loading wallet txs…'); const txs = await addrTxs(w, 1000, null, 0); dl(`wallet-${w.slice(0, 6)}-txs.json`, JSON.stringify(txs), 'application/json'); status(`Exported ${txs.length} txs`); } catch (e) { status(e.message); } };
})();
