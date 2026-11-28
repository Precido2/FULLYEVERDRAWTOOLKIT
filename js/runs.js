// Quest runs come DECODED from the database (quest_runs). No raw tx fetching/decoding in the browser.
// RUNS is saved in IndexedDB, shown instantly, then topped up with tiny delta syncs ("what changed since my cursor").
const RUN_SYNC = { cursor: 0, from: Infinity, at: 0 };
const RUNS_READY = (async () => {
  const v = await idb.get('runs');
  if (v && v.runs) { Object.assign(RUNS, v.runs); RUN_SYNC.cursor = v.cursor || 0; RUN_SYNC.from = v.from || Infinity; }
})();
let _rpT;
function persistRuns() {
  clearTimeout(_rpT);
  _rpT = setTimeout(() => {
    const cut = Date.now() / 1000 - 8 * 86400, keep = {};
    for (const [k, r] of Object.entries(RUNS)) if (runTime(r) >= cut) keep[k] = r;
    idb.set('runs', { cursor: RUN_SYNC.cursor, from: RUN_SYNC.from, runs: keep });
  }, 1500);
}
function mergeRuns(list) {
  let n = 0;
  for (const r of list) { const o = RUNS[r.run]; if (!o || (r.upd || 0) >= (o.upd || 0)) { RUNS[r.run] = r; n++; } }
  return n;
}
// every run whose last activity is in [since, now], paged; also returns the delta cursor captured before reading
async function pullWindow(since, extra, onProg) {
  let off = 0, total = null, cursor = 0, list = [];
  for (;;) {
    const j = await backend('runs', { since, limit: 1000, offset: off, ...(extra || {}) });
    if (!off) cursor = j.cursor || 0;
    if (j.total != null) total = j.total;
    list = list.concat(j.runs); onProg && onProg(list.length, total);
    if (!j.more) break; off = j.nextOffset;
  }
  return { list, cursor };
}
let _syncing = null;
function syncRuns() { // delta: only runs that changed since our cursor
  if (_syncing) return _syncing;
  _syncing = (async () => {
    let added = 0;
    for (;;) {
      const j = await backend('runs', { changedSince: RUN_SYNC.cursor, limit: 2000 });
      added += mergeRuns(j.runs); RUN_SYNC.cursor = j.cursor || RUN_SYNC.cursor;
      if (!j.more) break;
    }
    RUN_SYNC.at = Date.now(); persistRuns();
    if (added) emit('ed:runs', { added });
    return added;
  })().finally(() => { _syncing = null; });
  return _syncing;
}
// make sure RUNS covers [since, now]; saved data is never thrown away on a network hiccup
async function loadRuns(since, onProg) {
  await RUNS_READY;
  try {
    if (!RUN_SYNC.cursor || since < RUN_SYNC.from) {
      const { list, cursor } = await pullWindow(since, null, onProg);
      mergeRuns(list); if (!RUN_SYNC.cursor) RUN_SYNC.cursor = cursor;
      RUN_SYNC.from = Math.min(RUN_SYNC.from, since);
    }
    if (RUN_SYNC.cursor) await syncRuns();
    persistRuns();
  } catch (e) { if (!Object.keys(RUNS).length) throw e; }
}
// everything one wallet ever did (all time, no tx-count limits)
async function loadPlayerRuns(player, since, onProg) {
  const { list } = await pullWindow(since || 0, { player }, onProg);
  mergeRuns(list); persistRuns();
  return list.sort((a, b) => runTime(b) - runTime(a));
}
