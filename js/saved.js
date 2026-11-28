// Saved tab: what the app has stored (browser + server), wallet tracking, and exports.
(function () {
  const dl = (name, text, type) => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  const csvCell = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const iso = t => t ? new Date(t * 1000).toISOString() : '';
  function runsCsv(runs) {
    const head = ['run', 'player', 'quest', 'status', 'started', 'resolved', 'settled', 'party_heroes', 'survivors', 'result', 'draws', 'start_tx', 'resolve_tx', 'settle_tx'];
    const rows = Object.values(runs).sort((a, b) => (b.settled || b.resolved || b.started || 0) - (a.settled || a.resolved || a.started || 0)).map(r => [
      r.run, r.player, r.quest, r.status, iso(r.started), iso(r.resolved), iso(r.settled),
      (r.party || []).map(p => p.hero).join(' '), r.survivors ? r.survivors.filter(Boolean).length + '/' + r.survivors.length : '',
      r.survivors ? (r.survivors.some(Boolean) ? 'WIN' : 'LOSS') : '', (r.draws || []).join(' '), r.startSig, r.resolveSig, r.settleSig]);
    return [head, ...rows].map(r => r.map(csvCell).join(',')).join('\n');
  }
  const status = m => { $('svStatus').textContent = m; };
  window.renderSaved = async function () {
    const local = PROG_TXS.size, w = getWallet();
    let srv = null; if (backendOn()) { try { srv = await backend('txs', { stats: true }); } catch (e) {} }
    const k = (l, v) => `<div><div class="mut">${l}</div><div class="big">${v}</div></div>`;
    $('svStats').innerHTML = k('In this browser', fmt(local) + ' txs') +
      (srv ? k('On the server', fmt(srv.txs) + ' txs') + k('Tracked wallets', fmt(srv.tracked)) : '');
    const p = srv && srv.program;
    $('svNote').textContent = backendOn()
      ? (p && p.updated_at ? `Quest program last synced ${new Date(p.updated_at).toLocaleString()} · background sync runs every minute` : 'Server index is starting up…')
      : 'Backend not configured: set API_URL and ANON_KEY in js/env.js';
    $('svTrack').textContent = w ? `Tracking ${short(w)} — kept in sync automatically.` : 'Set your wallet in the header to start tracking it.';
  };
  document.addEventListener('click', e => { if (e.target.closest('#tabs button[data-t="saved"]')) renderSaved(); });
  $('svRefresh').onclick = async () => {
    status('Refreshing…');
    try { await refreshProg(PROG_TXS.size ? progOldest() : Math.floor(Date.now() / 1000) - 3600); } catch (e) { status(e.message); return; }
    status('Up to date'); renderSaved();
  };
  $('svRunsCsv').onclick = async () => {
    await SAVED_READY; if (!PROG_TXS.size) { status('Nothing saved yet — open the Quest Feed first.'); return; }
    const runs = buildRuns([...PROG_TXS.values()], {}); dl('everdraw-quest-runs.csv', runsCsv(runs), 'text/csv'); status(`Exported ${Object.keys(runs).length} runs`);
  };
  $('svTxJson').onclick = async () => {
    await SAVED_READY; if (!PROG_TXS.size) { status('Nothing saved yet.'); return; }
    dl('everdraw-quest-txs.json', JSON.stringify([...PROG_TXS.values()]), 'application/json'); status(`Exported ${PROG_TXS.size} txs`);
  };
  const walletTxs = async () => { const w = getWallet(); if (!w) { status('Set your wallet in the header first.'); return null; } status('Loading wallet txs…'); return { w, txs: await addrTxs(w, 1000, null, 0) }; };
  $('svWalletJson').onclick = async () => { try { const r = await walletTxs(); if (r) { dl(`wallet-${r.w.slice(0, 6)}-txs.json`, JSON.stringify(r.txs), 'application/json'); status(`Exported ${r.txs.length} txs`); } } catch (e) { status(e.message); } };
  $('svWalletCsv').onclick = async () => { try { const r = await walletTxs(); if (r) { const runs = buildRuns(r.txs, {}); dl(`wallet-${r.w.slice(0, 6)}-runs.csv`, runsCsv(runs), 'text/csv'); status(`Exported ${Object.keys(runs).length} runs`); } } catch (e) { status(e.message); } };
})();
